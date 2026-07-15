import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { AppSettings, Collection, OpenTab, OpenWindow, SavedLink, SavedSession, Space, TabGroupInfo, TabNestState } from "./tabnest-types";
import { DEFAULT_SETTINGS, DEFAULT_SPACES } from "./tabnest-types";
import { autoTagsFor } from "./tabnest-autotag";
import { applyRulesToSession } from "./tabnest-rules";

const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : ([1e7] as unknown as string).toString() + "-xxxx-4xxx-yxxx".replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
      });
const STORAGE_PREFIX = "tabnest:v2:";
const PENDING_STORAGE_KEY = "tabnest:v2:pending";
const DELETED_SESSIONS_PREFIX = `${STORAGE_PREFIX}deleted-sessions:`;

function domainFor(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function faviconFor(url: string): string {
  const d = domainFor(url);
  return `https://www.google.com/s2/favicons?domain=${d}&sz=64`;
}

function isReopenableTab(tab: OpenTab): boolean {
  if (!tab.url || !/^https?:\/\//i.test(tab.url)) return false;
  try {
    const url = new URL(tab.url);
    const host = url.hostname;
    const currentHost = typeof window !== "undefined" ? window.location.hostname : "";
    const isCurrentApp = currentHost && host === currentHost;
    const isPublishedApp = host === "tabcollection.lovable.app";
    const isLovablePreview = host.endsWith(".lovableproject.com") && /tabnest/i.test(tab.title);
    return !isCurrentApp && !isPublishedApp && !isLovablePreview;
  } catch {
    return false;
  }
}

function windowTitleFromTabs(tabs: OpenTab[], fallback: string) {
  const first = tabs.find(isReopenableTab) ?? tabs[0];
  const title = first?.title?.trim();
  if (!title) return fallback;
  return title.length > 42 ? `${title.slice(0, 39)}…` : title;
}

function tabSort(a: OpenTab, b: OpenTab) {
  return (Number(b.pinned) - Number(a.pinned)) || ((a.index ?? 0) - (b.index ?? 0));
}

function groupsForWindow(win: Pick<OpenWindow, "groups" | "tabGroups"> | undefined): TabGroupInfo[] {
  return (win?.tabGroups ?? win?.groups ?? []).map((g) => ({
    id: Number(g.id),
    title: g.title ?? "",
    color: g.color ?? "grey",
    collapsed: !!g.collapsed,
    windowId: g.windowId,
  }));
}

function tabsToLinks(tabs: OpenTab[], groups: TabGroupInfo[] = []): SavedLink[] {
  const groupMeta = new Map(groups.map((g) => [g.id, g]));
  return tabs.filter(isReopenableTab).sort(tabSort).map((t) => {
    const g = typeof t.groupId === "number" && t.groupId >= 0 ? groupMeta.get(t.groupId) : undefined;
    return {
      id: uid(),
      title: t.title,
      url: t.url,
      favicon: t.favicon || faviconFor(t.url),
      pinned: !!t.pinned,
      groupId: typeof t.groupId === "number" && t.groupId >= 0 ? String(t.groupId) : null,
      groupTitle: g?.title,
      groupColor: g?.color,
      groupCollapsed: g?.collapsed,
      tabIndex: typeof t.index === "number" ? t.index : undefined,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
  });
}

const emptyState: TabNestState = {
  collections: [],
  windows: [],
  sessions: [],
  spaces: DEFAULT_SPACES,
  settings: DEFAULT_SETTINGS,
  activeSpace: "All",
  extensionConnected: false,
};

let state: TabNestState = emptyState;
let currentUserId: string | null = null;
let liveChannel: ReturnType<typeof supabase.channel> | null = null;
const listeners = new Set<() => void>();

function hasUserData(s: Partial<TabNestState> | null | undefined) {
  return !!((s?.collections?.length ?? 0) > 0 || (s?.sessions?.length ?? 0) > 0);
}

function freshness(item: { createdAt?: number; updatedAt?: number }) {
  return item.updatedAt ?? item.createdAt ?? 0;
}

function mergeLinks(preferred: SavedLink[] = [], fallback: SavedLink[] = []) {
  const merged = new Map<string, SavedLink>();
  for (const link of [...fallback, ...preferred]) {
    if (!deletedLinkIds.has(link.id)) merged.set(link.id, link);
  }
  return preferred
    .filter((link) => merged.has(link.id))
    .map((link) => merged.get(link.id)!)
    .concat(fallback.filter((link) => !preferred.some((p) => p.id === link.id) && merged.has(link.id)));
}

function mergeCollection(preferred: Collection, fallback?: Collection): Collection {
  if (!fallback) return preferred;
  const newer = freshness(preferred) >= freshness(fallback) ? preferred : fallback;
  const older = newer === preferred ? fallback : preferred;
  return {
    ...newer,
    links: mergeLinks(newer.links, older.links),
  };
}

function mergeSession(preferred: SavedSession, fallback?: SavedSession): SavedSession {
  if (!fallback) return preferred;
  return freshness(preferred) >= freshness(fallback) ? preferred : fallback;
}

function mergeUserData(base: TabNestState, incoming: Partial<TabNestState> | null | undefined): TabNestState {
  if (!incoming) return base;
  const baseCollections = new Map(base.collections.map((c) => [c.id, c]));
  const baseSessions = new Map(base.sessions.map((s) => [s.id, s]));
  const incomingCollectionIds = new Set((incoming.collections ?? []).map((c) => c.id));
  const incomingSessionIds = new Set((incoming.sessions ?? []).map((s) => s.id));
  return {
    ...base,
    collections: [
      ...(incoming.collections ?? [])
        .filter((c) => !deletedCollectionIds.has(c.id))
        .map((c) => mergeCollection(c, baseCollections.get(c.id))),
      ...base.collections.filter((c) => !incomingCollectionIds.has(c.id) && !deletedCollectionIds.has(c.id)),
    ],
    sessions: [
      ...(incoming.sessions ?? [])
        .filter((s) => !deletedSessionIds.has(s.id))
        .map((s) => mergeSession(s, baseSessions.get(s.id))),
      ...base.sessions.filter((s) => !incomingSessionIds.has(s.id) && !deletedSessionIds.has(s.id)),
    ],
    activeSpace: incoming.activeSpace ?? base.activeSpace,
  };
}

function touchCollection(collection: Collection, patch: Partial<Collection> = {}) {
  return { ...collection, ...patch, updatedAt: Date.now() };
}

function touchSession(session: SavedSession, patch: Partial<SavedSession> = {}) {
  return { ...session, ...patch, updatedAt: Date.now() };
}

function storageKey() {
  return currentUserId ? STORAGE_PREFIX + currentUserId : PENDING_STORAGE_KEY;
}

function load() {
  const key = storageKey();
  if (!key || typeof window === "undefined") {
    state = emptyState;
    return;
  }
  try {
    const raw = localStorage.getItem(key);
    let next = raw
      ? { ...emptyState, ...JSON.parse(raw) }
      : { ...emptyState };
    // Ensure settings always includes new keys (rules, autoTagging, etc.)
    next.settings = { ...DEFAULT_SETTINGS, ...(next.settings ?? {}) };
    if (!Array.isArray(next.settings.rules)) next.settings.rules = [];
    if (Array.isArray(next.collections)) {
      next.collections = next.collections.map((c: Collection) =>
        c.collapsed === undefined ? { ...c, collapsed: true } : c,
      );
    }
    if (Array.isArray(next.sessions)) {
      next.sessions = filterDeletedSessions(next.sessions);
    }
    if (currentUserId) {
      const pendingRaw = localStorage.getItem(PENDING_STORAGE_KEY);
      if (pendingRaw) {
        next = mergeUserData(next, JSON.parse(pendingRaw));
        localStorage.removeItem(PENDING_STORAGE_KEY);
        cloudDirty = true;
        pendingLocalMerge = true;
      }
      if (hasUserData(state)) {
        next = mergeUserData(next, state);
        cloudDirty = true;
        pendingLocalMerge = true;
      }
    }
    state = { ...next, sessions: filterDeletedSessions(next.sessions ?? []) };
  } catch {
    state = { ...emptyState };
  }
}
function persist() {
  const key = storageKey();
  if (!key || typeof window === "undefined") return;
  try {
    // Don't persist live windows; those come from the extension in realtime.
    const { windows, extensionConnected, ...rest } = state;
    void windows; void extensionConnected;
    if (key === PENDING_STORAGE_KEY && !hasUserData(rest)) return;
    localStorage.setItem(key, JSON.stringify({ ...rest, sessions: filterDeletedSessions(rest.sessions ?? []) }));
  } catch {}
}

function set(updater: (s: TabNestState) => TabNestState, opts?: { skipCloud?: boolean }) {
  state = updater(state);
  persist();
  listeners.forEach((l) => l());
  if (!opts?.skipCloud) {
    cloudDirty = true;
    mutationVersion += 1;
    scheduleCloudSync();
  }
}

// -------- Cloud sync (Supabase)
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncing = false;
let pendingSync = false;
let hydrated = false;
let cloudDirty = false;
let pendingLocalMerge = false;
let mutationVersion = 0;
let clearCloudRequested = false;
let hydratePromise: Promise<void> | null = null;
const deletedCollectionIds = new Set<string>();
const deletedLinkIds = new Set<string>();
const deletedSessionIds = new Set<string>();

function debugDeleteSession(event: string, details: Record<string, unknown> = {}) {
  console.info(`[TabNest deleteSession] ${event}`, details);
}

function deletedSessionsStorageKey(userId: string | null = currentUserId) {
  return userId ? `${DELETED_SESSIONS_PREFIX}${userId}` : null;
}

function filterDeletedSessions<T extends { id: string }>(sessions: T[] = []) {
  if (deletedSessionIds.size === 0) return sessions;
  return sessions.filter((session) => !deletedSessionIds.has(session.id));
}

function loadDeletedSessionTombstones(userId: string | null) {
  deletedSessionIds.clear();
  if (!userId || typeof window === "undefined") return;
  const key = deletedSessionsStorageKey(userId);
  if (!key) return;
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    if (Array.isArray(parsed)) {
      parsed.filter((id): id is string => typeof id === "string" && id.length > 0).forEach((id) => deletedSessionIds.add(id));
    }
  } catch {}
}

function persistDeletedSessionTombstones(userId: string | null = currentUserId) {
  if (!userId || typeof window === "undefined") return;
  const key = deletedSessionsStorageKey(userId);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify([...deletedSessionIds]));
  } catch {}
}

function cleanupSessionLocalCache(sessionId: string) {
  const result = { keysChecked: 0, keysUpdated: 0, removedSessions: 0, updatedKeys: [] as string[] };
  if (typeof window === "undefined") return result;
  const keys = new Set<string>([PENDING_STORAGE_KEY]);
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(STORAGE_PREFIX) && !key.startsWith(DELETED_SESSIONS_PREFIX)) keys.add(key);
    }
  } catch {}
  for (const key of keys) {
    result.keysChecked += 1;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as Partial<TabNestState>;
      if (!Array.isArray(parsed.sessions)) continue;
      const nextSessions = parsed.sessions.filter((session) => session.id !== sessionId && !deletedSessionIds.has(session.id));
      const removed = parsed.sessions.length - nextSessions.length;
      if (removed <= 0) continue;
      localStorage.setItem(key, JSON.stringify({ ...parsed, sessions: nextSessions }));
      result.keysUpdated += 1;
      result.removedSessions += removed;
      result.updatedKeys.push(key);
    } catch {}
  }
  return result;
}

async function waitForCloudSyncIdle() {
  let attempts = 0;
  while (syncing && attempts < 50) {
    attempts += 1;
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
  if (syncing) throw new Error("A sync is still running. Please try deleting again in a moment.");
}

function scheduleCloudSync() {
  if (!currentUserId) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void runCloudSync();
  }, 0);
}

export async function flushCloudSync() {
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (currentUserId && !hydrated && hydratePromise) {
    await hydratePromise;
  }
  await runCloudSync();
  let attempts = 0;
  while ((pendingSync || (hydrated && cloudDirty)) && attempts < 3) {
    attempts += 1;
    pendingSync = false;
    await runCloudSync();
  }
}

async function runCloudSync() {
  if (!currentUserId) return;
  if (!hydrated) {
    // Never push before we've read from the cloud — would clobber remote data.
    pendingSync = true;
    return;
  }
  if (!cloudDirty) return;
  if (syncing) {
    pendingSync = true;
    return;
  }
  syncing = true;
  const userId = currentUserId;
  const syncVersion = mutationVersion;
  const snapshot = state.collections;
  const sessionsSnapshot = state.sessions;
  const clearRequested = clearCloudRequested;
  const collectionDeletes = [...deletedCollectionIds];
  const linkDeletes = [...deletedLinkIds];
  const sessionDeletes = [...deletedSessionIds];
  try {
    if (clearRequested) {
      const { error: lErr } = await supabase.from("links").delete().eq("user_id", userId);
      if (lErr) throw lErr;
      const { error: cErr } = await supabase.from("collections").delete().eq("user_id", userId);
      if (cErr) throw cErr;
      const { error: sErr } = await supabase.from("tab_sessions").delete().eq("user_id", userId);
      if (sErr) throw sErr;
    } else {
      if (linkDeletes.length > 0) {
        const { error } = await supabase.from("links").delete().eq("user_id", userId).in("id", linkDeletes);
        if (error) throw error;
      }
      if (collectionDeletes.length > 0) {
        const { error } = await supabase.from("collections").delete().eq("user_id", userId).in("id", collectionDeletes);
        if (error) throw error;
      }
      if (sessionDeletes.length > 0) {
        const { error } = await supabase
          .from("tab_sessions")
          .delete()
          .eq("user_id", userId)
          .in("id", sessionDeletes);
        if (error) throw error;
      }
    }
    if (snapshot.length > 0) {
      const rows = snapshot.map((c, i) => ({
        id: c.id,
        user_id: userId,
        name: c.name,
        description: c.description ?? "",
        space: c.space,
        color: c.color ?? null,
        tags: c.tags ?? [],
        starred: !!c.starred,
        position: i,
        updated_at: new Date(c.updatedAt ?? c.createdAt).toISOString(),
      }));
      const { error: cErr } = await supabase.from("collections").upsert(rows as never, { onConflict: "id" });
      if (cErr) throw cErr;
      const linkRows = snapshot.flatMap((c) =>
        c.links.map((l, i) => ({
          id: l.id,
          collection_id: c.id,
          user_id: userId,
          title: l.title,
          url: l.url,
          favicon: l.favicon ?? null,
          note: l.note ?? null,
          tag: l.tag ?? null,
          starred: !!l.starred,
          pinned: !!l.pinned,
          group_id: l.groupId ?? null,
          group_title: l.groupTitle ?? null,
          group_color: l.groupColor ?? null,
          group_collapsed: l.groupCollapsed ?? null,
          tab_index: typeof l.tabIndex === "number" ? l.tabIndex : null,
          position: i,
          created_at: new Date(l.createdAt).toISOString(),
        })),
      );
      if (linkRows.length > 0) {
        const { error: lErr } = await supabase.from("links").upsert(linkRows as never, { onConflict: "id" });
        if (lErr) throw lErr;
      }
    }
    const writableSessionsSnapshot = filterDeletedSessions(sessionsSnapshot);
    if (writableSessionsSnapshot.length > 0) {
      const sessionRows = writableSessionsSnapshot.map((s, i) => ({
        id: s.id,
        user_id: userId,
        name: s.name,
        note: s.note ?? null,
        tabs: {
          schemaVersion: 4,
          tabs: s.tabs,
          groups: s.groups ?? [],
          windows: s.windows ?? [{ windowId: s.id, name: s.name, tabs: s.tabs, tabGroups: s.groups ?? [] }],
          meta: {
            icon: s.icon,
            color: s.color,
            space: s.space,
            type: s.type,
            tags: s.tags,
            userTags: s.userTags,
            autoTags: s.autoTags,
            description: s.description,
            starred: s.starred,
            archived: s.archived,
            lastOpenedAt: s.lastOpenedAt,
            checklistItems: s.checklistItems,
            linkHealth: s.linkHealth,
            lastLinkCheckAt: s.lastLinkCheckAt,
            smartRenameHistory: s.smartRenameHistory,
          },
        },
        share_id: s.shareId ?? null,
        share_settings: s.shareSettings ?? {},
        position: i,
        created_at: new Date(s.createdAt).toISOString(),
        updated_at: new Date(s.updatedAt ?? s.createdAt).toISOString(),
        deleted_at: null,
      }));
      const { error: sErr } = await supabase.from("tab_sessions").upsert(sessionRows as never, { onConflict: "id" });
      if (sErr) throw sErr;
    }
    if (clearRequested) clearCloudRequested = false;
    collectionDeletes.forEach((id) => deletedCollectionIds.delete(id));
    linkDeletes.forEach((id) => deletedLinkIds.delete(id));
    persistDeletedSessionTombstones(userId);
    cloudDirty = mutationVersion !== syncVersion;
  } catch (e) {
    console.warn("[TabNest] cloud sync failed", e);
    pendingSync = true;
  } finally {
    syncing = false;
    if (pendingSync) {
      pendingSync = false;
      scheduleCloudSync();
    } else if (cloudDirty) {
      scheduleCloudSync();
    }
  }
}

async function hydrateFromCloud(userId: string) {
  const [{ data: cols, error: cErr }, { data: lnks, error: lErr }, { data: sessions, error: sErr }] = await Promise.all([
    supabase.from("collections").select("*").eq("user_id", userId).order("position"),
    supabase.from("links").select("*").eq("user_id", userId).order("position"),
    supabase.from("tab_sessions").select("*").eq("user_id", userId).is("deleted_at", null).order("position").order("created_at", { ascending: false }),
  ]);
  if (cErr || lErr || sErr) {
    console.warn("[TabNest] hydrate failed", cErr ?? lErr ?? sErr);
    return;
  }
  if (currentUserId !== userId) return;
  const cloudCollections = cols ?? [];
  const cloudSessions = (sessions ?? []) as Array<{
    id: string;
    name: string;
    note: string | null;
    tabs: unknown;
    share_id?: string | null;
    share_settings?: unknown;
    created_at: string;
    updated_at?: string | null;
    position?: number;
  }>;
  const linksByCol = new Map<string, SavedLink[]>();
  for (const l of (lnks ?? []) as Array<Record<string, unknown>>) {
    const cid = l.collection_id as string;
    const arr = linksByCol.get(cid) ?? [];
    arr.push({
      id: l.id as string,
      title: l.title as string,
      url: l.url as string,
      favicon: (l.favicon as string) ?? undefined,
      note: (l.note as string) ?? undefined,
      tag: (l.tag as string) ?? undefined,
      starred: !!l.starred,
      pinned: !!l.pinned,
      groupId: (l.group_id as string) ?? null,
      groupTitle: (l.group_title as string) ?? undefined,
      groupColor: (l.group_color as string) ?? undefined,
      groupCollapsed: typeof l.group_collapsed === "boolean" ? (l.group_collapsed as boolean) : undefined,
      tabIndex: typeof l.tab_index === "number" ? (l.tab_index as number) : undefined,
      createdAt: new Date(l.created_at as string).getTime(),
    });
    linksByCol.set(cid, arr);
  }
  const collections: Collection[] = cloudCollections.map((c) => ({
    id: c.id,
    name: c.name,
    description: c.description ?? "",
    tags: (c.tags as string[]) ?? [],
    space: c.space,
    color: c.color ?? undefined,
    starred: !!c.starred,
    collapsed: true,
    links: linksByCol.get(c.id) ?? [],
    createdAt: new Date(c.created_at).getTime(),
    updatedAt: new Date(c.updated_at).getTime(),
  }));
  const savedSessions: SavedSession[] = cloudSessions.map((s) => {
    const raw = (s.tabs as unknown) as { tabs?: OpenTab[]; groups?: SavedSession["groups"]; windows?: SavedSession["windows"]; meta?: Partial<SavedSession> } | OpenTab[];
    const tabs = Array.isArray(raw) ? raw : (raw?.tabs ?? raw?.windows?.flatMap((w) => w.tabs) ?? []);
    const groups = Array.isArray(raw) ? undefined : (raw?.groups ?? raw?.windows?.flatMap((w) => w.tabGroups) ?? []);
    const windows = Array.isArray(raw) ? undefined : raw?.windows;
    const meta = Array.isArray(raw) ? undefined : raw?.meta;
    const shareSettings = (s.share_settings && typeof s.share_settings === "object") ? (s.share_settings as SavedSession["shareSettings"]) : undefined;
    return {
      id: s.id,
      name: s.name,
      note: s.note ?? undefined,
      tabs: tabs.filter((t) => t?.url).sort(tabSort),
      groups,
      windows,
      icon: meta?.icon,
      color: meta?.color,
      space: meta?.space,
      type: meta?.type,
      tags: meta?.tags,
      userTags: meta?.userTags,
      autoTags: meta?.autoTags,
      description: meta?.description,
      starred: meta?.starred,
      archived: meta?.archived,
      lastOpenedAt: meta?.lastOpenedAt,
      checklistItems: meta?.checklistItems,
      linkHealth: meta?.linkHealth,
      lastLinkCheckAt: meta?.lastLinkCheckAt,
      smartRenameHistory: meta?.smartRenameHistory,
      shareId: s.share_id ?? undefined,
      shareSettings,
      createdAt: new Date(s.created_at).getTime(),
      updatedAt: s.updated_at ? new Date(s.updated_at).getTime() : new Date(s.created_at).getTime(),
    };
  });
  const visibleSavedSessions = filterDeletedSessions(savedSessions);
  const localVisibleSessions = filterDeletedSessions(state.sessions);
  const keepLocalCollections = cloudCollections.length === 0 && state.collections.length > 0;
  const keepLocalSessions = cloudSessions.length === 0 && localVisibleSessions.length > 0 && pendingLocalMerge;
  const mergeUnsyncedLocal = !clearCloudRequested && pendingLocalMerge;
  const remoteState: TabNestState = { ...state, collections, sessions: visibleSavedSessions };
  const mergedState = mergeUnsyncedLocal ? mergeUserData(remoteState, state) : remoteState;
  hydrated = true;
  pendingLocalMerge = false;
  set(
    (s) => ({
      ...s,
      collections: keepLocalCollections ? s.collections : mergedState.collections,
      sessions: keepLocalSessions ? localVisibleSessions : filterDeletedSessions(mergedState.sessions),
    }),
    { skipCloud: true },
  );
  if (pendingSync || cloudDirty || keepLocalCollections || keepLocalSessions) {
    pendingSync = false;
    cloudDirty = true;
    scheduleCloudSync();
  }
}

function normalizeWindows(windows: OpenWindow[]) {
  const previousNotes = new Map(state.windows.map((w) => [w.id, w.note]));
  return [...windows]
    .map((w) => ({
      ...w,
      name: windowTitleFromTabs(w.tabs ?? [], w.name || `Window ${w.id}`),
      note: w.note ?? previousNotes.get(w.id),
      tabs: (w.tabs ?? []).sort(tabSort),
      groups: groupsForWindow(w),
      tabGroups: groupsForWindow(w),
      createdAt: w.createdAt ?? w.lastActive ?? Math.max(0, ...(w.tabs ?? []).map((t) => t.lastAccessed ?? 0)),
      lastActive: w.lastActive ?? Math.max(0, ...(w.tabs ?? []).map((t) => t.lastAccessed ?? 0)),
    }))
    .sort((a, b) => Number(b.focused) - Number(a.focused) || (b.lastActive ?? 0) - (a.lastActive ?? 0) || (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

async function attachLiveTabs(userId: string) {
  if (liveChannel) {
    await supabase.removeChannel(liveChannel);
    liveChannel = null;
  }
  // Prime from existing row
  const { data } = await supabase
    .from("live_tabs")
    .select("windows, updated_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (data?.windows) {
    const stale = data.updated_at
      ? Date.now() - new Date(data.updated_at).getTime() > 60_000
      : true;
    set((s) => ({
      ...s,
      windows: normalizeWindows((data.windows as OpenWindow[]) ?? []),
      extensionConnected: !stale,
    }), { skipCloud: true });
  }
  liveChannel = supabase
    .channel(`live_tabs:${userId}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "live_tabs", filter: `user_id=eq.${userId}` },
      (payload) => {
        const row = (payload.new ?? payload.old) as { windows?: OpenWindow[] } | null;
        set((s) => ({
          ...s,
          windows: normalizeWindows((row?.windows as OpenWindow[]) ?? []),
          extensionConnected: true,
        }), { skipCloud: true });
      },
    )
    .subscribe();
}

let bootstrapped = false;
async function bootstrap() {
  if (bootstrapped || typeof window === "undefined") return;
  bootstrapped = true;
  const { data } = await supabase.auth.getUser();
  currentUserId = data.user?.id ?? null;
  loadDeletedSessionTombstones(currentUserId);
  load();
  if (currentUserId) {
    attachLiveTabs(currentUserId);
    hydratePromise = hydrateFromCloud(currentUserId).finally(() => {
      hydratePromise = null;
    });
  }
  listeners.forEach((l) => l());

  window.addEventListener("beforeunload", () => {
    if (syncTimer || pendingSync || cloudDirty) {
      // Best-effort synchronous flush trigger; the request may finish in the background.
      void flushCloudSync();
    }
  });

  window.addEventListener("storage", (event) => {
    if (!currentUserId) return;
    if (event.key === deletedSessionsStorageKey(currentUserId)) {
      loadDeletedSessionTombstones(currentUserId);
      set((s) => ({ ...s, sessions: filterDeletedSessions(s.sessions) }), { skipCloud: true });
      return;
    }
    if (event.key !== storageKey() || !event.newValue) return;
    try {
      const incoming = JSON.parse(event.newValue) as Partial<TabNestState>;
      if (!hasUserData(incoming)) return;
      set((s) => mergeUserData(s, incoming), { skipCloud: true });
      cloudDirty = true;
      scheduleCloudSync();
    } catch {}
  });

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      currentUserId = null;
      hydrated = false;
      hydratePromise = null;
      cloudDirty = false;
      pendingLocalMerge = false;
      mutationVersion = 0;
      deletedSessionIds.clear();
      state = emptyState;
      if (liveChannel) {
        supabase.removeChannel(liveChannel);
        liveChannel = null;
      }
      listeners.forEach((l) => l());
    } else if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session?.user) {
      if (currentUserId !== session.user.id) {
        currentUserId = session.user.id;
        hydrated = false;
        cloudDirty = false;
        pendingLocalMerge = false;
        mutationVersion = 0;
        loadDeletedSessionTombstones(currentUserId);
        load();
        attachLiveTabs(currentUserId);
        hydratePromise = hydrateFromCloud(currentUserId).finally(() => {
          hydratePromise = null;
        });
        listeners.forEach((l) => l());
      }
    }
  });
}

function subscribe(cb: () => void) {
  bootstrap();
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function useTabNest() {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

async function deleteSessionPermanently(sessionId: string) {
  const id = sessionId.trim();
  debugDeleteSession("clicked session id", { sessionId: id });
  if (!id) throw new Error("Missing session id.");
  const userId = currentUserId;
  if (!userId) throw new Error("You must be signed in to delete sessions.");

  if (!hydrated && hydratePromise) {
    await hydratePromise;
  }
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
    debugDeleteSession("cleared pending sync before delete", { sessionId: id });
  }
  await waitForCloudSyncIdle();

  const hadTombstone = deletedSessionIds.has(id);
  let backendDeleteSucceeded = false;
  deletedSessionIds.add(id);
  persistDeletedSessionTombstones(userId);
  const cleanupBeforeDelete = cleanupSessionLocalCache(id);
  debugDeleteSession("local cache cleanup before backend delete", { sessionId: id, ...cleanupBeforeDelete });
  set((s) => ({ ...s, sessions: s.sessions.filter((session) => session.id !== id) }), { skipCloud: true });

  try {
    debugDeleteSession("delete request payload", { table: "tab_sessions", sessionId: id, scopedToCurrentUser: true });
    const { data, error, count, status, statusText } = await supabase
      .from("tab_sessions")
      .delete({ count: "exact" })
      .eq("user_id", userId)
      .eq("id", id)
      .select("id");
    debugDeleteSession("backend response", {
      sessionId: id,
      deletedRows: data?.length ?? 0,
      count,
      status,
      statusText,
      error: error?.message ?? null,
    });
    if (error) throw new Error(error.message || "Failed to delete session");
    backendDeleteSucceeded = true;

    const { data: refetched, error: refetchError, count: refetchCount } = await supabase
      .from("tab_sessions")
      .select("id", { count: "exact" })
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("position");
    if (refetchError) throw new Error(refetchError.message || "Failed to confirm session delete");
    const stillPresent = (refetched ?? []).some((row) => row.id === id);
    debugDeleteSession("refetch result count", {
      sessionId: id,
      count: refetchCount ?? refetched?.length ?? 0,
      stillPresent,
    });
    if (stillPresent) throw new Error("Delete did not persist. The session still exists in the backend.");

    persistDeletedSessionTombstones(userId);
    const cleanup = cleanupSessionLocalCache(id);
    debugDeleteSession("local cache cleanup result", { sessionId: id, ...cleanup });
    set((s) => ({ ...s, sessions: s.sessions.filter((session) => session.id !== id) }), { skipCloud: true });
    return { deletedRows: data?.length ?? 0, remainingRows: refetchCount ?? refetched?.length ?? 0 };
  } catch (error) {
    if (backendDeleteSucceeded) {
      persistDeletedSessionTombstones(userId);
    } else if (!hadTombstone) {
      deletedSessionIds.delete(id);
      persistDeletedSessionTombstones(userId);
    }
    debugDeleteSession("delete failed", {
      sessionId: id,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error instanceof Error ? error : new Error("Failed to delete session");
  }
}

// -------- actions
export const actions = {
  addCollection(name: string, space = "Personal", description = "", tags: string[] = []) {
    set((s) => ({
      ...s,
      collections: [
        {
          id: uid(),
          name,
          description,
          tags,
          space,
          collapsed: true,
          links: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        ...s.collections,
      ],
    }));
  },
  renameCollection(id: string, name: string) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) => (c.id === id ? touchCollection(c, { name }) : c)),
    }));
  },
  updateCollection(id: string, patch: Partial<Collection>) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) => (c.id === id ? touchCollection(c, patch) : c)),
    }));
  },
  reorderCollections(activeId: string, overId: string) {
    if (activeId === overId) return;
    set((s) => {
      const from = s.collections.findIndex((c) => c.id === activeId);
      const to = s.collections.findIndex((c) => c.id === overId);
      if (from < 0 || to < 0) return s;
      const next = [...s.collections];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, touchCollection(moved));
      return { ...s, collections: next.map((c) => (c.id === activeId ? touchCollection(c) : c)) };
    });
  },
  deleteCollection(id: string) {
    deletedCollectionIds.add(id);
    set((s) => ({ ...s, collections: s.collections.filter((c) => c.id !== id) }));
  },
  toggleCollapse(id: string) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) => (c.id === id ? touchCollection(c, { collapsed: !c.collapsed }) : c)),
    }));
  },
  setAllCollapsed(collapsed: boolean) {
    set((s) => ({ ...s, collections: s.collections.map((c) => touchCollection(c, { collapsed })) }));
  },
  toggleCollectionStar(id: string) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) => (c.id === id ? touchCollection(c, { starred: !c.starred }) : c)),
    }));
  },
  sortCollectionLinks(id: string, mode: "az" | "za" | "new" | "old") {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) => {
        if (c.id !== id) return c;
        const links = [...c.links].sort((a, b) => {
          if (mode === "az") return a.title.localeCompare(b.title);
          if (mode === "za") return b.title.localeCompare(a.title);
          if (mode === "new") return b.createdAt - a.createdAt;
          return a.createdAt - b.createdAt;
        });
        return touchCollection(c, { links });
      }),
    }));
  },
  addTagToCollection(id: string, tag: string) {
    const t = tag.trim();
    if (!t) return;
    set((s) => ({
      ...s,
      collections: s.collections.map((c) =>
        c.id === id && !c.tags.includes(t) ? touchCollection(c, { tags: [...c.tags, t] }) : c,
      ),
    }));
  },
  removeTagFromCollection(id: string, tag: string) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) =>
        c.id === id ? touchCollection(c, { tags: c.tags.filter((x) => x !== tag) }) : c,
      ),
    }));
  },
  setCollectionColor(id: string, color: string | undefined) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) => (c.id === id ? touchCollection(c, { color }) : c)),
    }));
  },
  moveCollectionToSpace(id: string, space: string) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) => (c.id === id ? touchCollection(c, { space }) : c)),
    }));
  },
  addLink(
    collectionId: string,
    link: Omit<SavedLink, "id" | "createdAt" | "favicon"> & { favicon?: string },
  ) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) =>
        c.id === collectionId
          ? touchCollection(c, {
              links: [
                {
                  ...link,
                  id: uid(),
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                  favicon: link.favicon ?? faviconFor(link.url),
                },
                ...c.links,
              ],
            })
          : c,
      ),
    }));
  },
  addLinks(collectionId: string, links: Array<{ title: string; url: string; favicon?: string }>) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) =>
        c.id === collectionId
          ? touchCollection(c, {
              links: [
                ...links.map((l) => ({
                  ...l,
                  id: uid(),
                  createdAt: Date.now(),
                  updatedAt: Date.now(),
                  favicon: l.favicon ?? faviconFor(l.url),
                })),
                ...c.links,
              ],
            })
          : c,
      ),
    }));
  },
  updateLink(collectionId: string, linkId: string, patch: Partial<SavedLink>) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) =>
        c.id === collectionId
          ? touchCollection(c, {
              links: c.links.map((l) => (l.id === linkId ? { ...l, ...patch, updatedAt: Date.now() } : l)),
            })
          : c,
      ),
    }));
  },
  deleteLink(collectionId: string, linkId: string) {
    deletedLinkIds.add(linkId);
    set((s) => ({
      ...s,
      collections: s.collections.map((c) =>
        c.id === collectionId ? touchCollection(c, { links: c.links.filter((l) => l.id !== linkId) }) : c,
      ),
    }));
  },
  toggleStar(collectionId: string, linkId: string) {
    set((s) => ({
      ...s,
      collections: s.collections.map((c) =>
        c.id === collectionId
          ? touchCollection(c, {
              links: c.links.map((l) => (l.id === linkId ? { ...l, starred: !l.starred, updatedAt: Date.now() } : l)),
            })
          : c,
      ),
    }));
  },
  moveLink(fromCollectionId: string, linkId: string, toCollectionId: string) {
    if (fromCollectionId === toCollectionId) return;
    set((s) => {
      const from = s.collections.find((c) => c.id === fromCollectionId);
      const link = from?.links.find((l) => l.id === linkId);
      if (!link) return s;
      return {
        ...s,
        collections: s.collections.map((c) => {
          if (c.id === fromCollectionId) return touchCollection(c, { links: c.links.filter((l) => l.id !== linkId) });
          if (c.id === toCollectionId) return touchCollection(c, { links: [{ ...link, updatedAt: Date.now() }, ...c.links] });
          return c;
        }),
      };
    });
  },
  saveOpenTab(windowId: string, tabId: string, toCollectionId: string) {
    set((s) => {
      const win = s.windows.find((w) => w.id === windowId);
      const tab = win?.tabs.find((t) => t.id === tabId);
      if (!tab || !win) return s;
      const groupMeta = new Map((win.groups ?? []).map((g) => [g.id, g]));
      const g = typeof tab.groupId === "number" && tab.groupId >= 0 ? groupMeta.get(tab.groupId) : undefined;
      const newLink: SavedLink = {
        id: uid(),
        title: tab.title,
        url: tab.url,
        favicon: tab.favicon,
        pinned: !!tab.pinned,
        groupId: typeof tab.groupId === "number" && tab.groupId >= 0 ? String(tab.groupId) : null,
        groupTitle: g?.title,
        groupColor: g?.color,
        groupCollapsed: g?.collapsed,
        tabIndex: typeof tab.index === "number" ? tab.index : undefined,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      return {
        ...s,
        collections: s.collections.map((c) =>
          c.id === toCollectionId ? touchCollection(c, { links: [newLink, ...c.links] }) : c,
        ),
      };
    });
  },
  closeTab(_windowId: string, _tabId: string) {
    // Tab lifecycle is owned by the browser via the extension.
  },
  saveAllFromWindow(windowId: string, toCollectionId: string) {
    set((s) => {
      const win = s.windows.find((w) => w.id === windowId);
      if (!win) return s;
      const newLinks = tabsToLinks(win.tabs, groupsForWindow(win));
      return {
        ...s,
        collections: s.collections.map((c) =>
          c.id === toCollectionId ? touchCollection(c, { links: [...newLinks, ...c.links] }) : c,
        ),
      };
    });
  },
  saveSession(
    windowId: string,
    name?: string,
    opts?: {
      createCollection?: boolean;
      meta?: Partial<Pick<SavedSession, "icon" | "color" | "space" | "type" | "tags" | "userTags" | "autoTags" | "description" | "starred" | "checklistItems">>;
    },
  ) {
    const win = state.windows.find((w) => w.id === windowId);
    if (!win) return null;
    const savedTabs = win.tabs.filter(isReopenableTab);
    if (savedTabs.length === 0) return null;
    const usedGroupIds = new Set(
      savedTabs.map((t) => t.groupId).filter((g): g is number => typeof g === "number" && g >= 0),
    );
    const savedGroups = groupsForWindow(win).filter((g) => usedGroupIds.has(g.id));
    const sessionName = name ?? windowTitleFromTabs(savedTabs, win.name ?? `Session ${new Date().toLocaleString()}`);

    // Auto-tag + apply rules based on settings.
    const autoTags = state.settings.autoTagging
      ? (opts?.meta?.autoTags ?? autoTagsFor(savedTabs))
      : (opts?.meta?.autoTags ?? []);
    const baseUserTags = opts?.meta?.userTags ?? opts?.meta?.tags ?? [];
    const draftSession: SavedSession = {
      id: "__tmp__",
      name: sessionName,
      tabs: savedTabs,
      groups: savedGroups,
      userTags: baseUserTags,
      autoTags,
      tags: [...new Set([...baseUserTags, ...autoTags])],
      space: opts?.meta?.space,
      starred: opts?.meta?.starred,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const rulePatch = state.settings.autoRulesOnSave
      ? applyRulesToSession(state.settings.rules ?? [], draftSession).patch
      : {};
    const ruleUserTags = (rulePatch.userTags as string[] | undefined) ?? baseUserTags;
    const ruleSpace = (rulePatch.space as string | undefined) ?? opts?.meta?.space;
    const ruleStarred = (rulePatch.starred as boolean | undefined) ?? opts?.meta?.starred;
    const mergedTags = [...new Set([...ruleUserTags, ...autoTags])];

    const session: SavedSession = {
      id: uid(),
      name: sessionName,
      note: win.note,
      tabs: savedTabs.sort(tabSort),
      groups: savedGroups,
      windows: [{ windowId: win.id, name: win.name, tabs: savedTabs.sort(tabSort), tabGroups: savedGroups }],
      icon: opts?.meta?.icon,
      color: opts?.meta?.color,
      space: ruleSpace,
      type: opts?.meta?.type,
      tags: mergedTags,
      userTags: ruleUserTags,
      autoTags,
      description: opts?.meta?.description,
      starred: ruleStarred,
      checklistItems: opts?.meta?.checklistItems,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const collection: Collection | null = opts?.createCollection
      ? {
          id: uid(),
          name: sessionName,
          description: win.note ?? "",
          tags: [],
          space: opts?.meta?.space ?? "Personal",
          collapsed: true,
          links: tabsToLinks(savedTabs, savedGroups),
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }
      : null;
    set((s) => ({
      ...s,
      sessions: [session, ...s.sessions],
      collections: collection ? [collection, ...s.collections] : s.collections,
    }));
    return session;
  },
  updateSession(id: string, patch: Partial<SavedSession>) {
    set((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === id ? touchSession(x, patch) : x)) }));
  },
  toggleSessionStar(id: string) {
    set((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === id ? touchSession(x, { starred: !x.starred }) : x)) }));
  },
  archiveSession(id: string) {
    set((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === id ? touchSession(x, { archived: !x.archived }) : x)) }));
  },
  markSessionOpened(id: string) {
    set((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === id ? touchSession(x, { lastOpenedAt: Date.now() }) : x)) }));
  },
  addSpace(input: { name: string; icon?: string; color?: string; description?: string }) {
    set((s) => ({
      ...s,
      spaces: [
        ...s.spaces,
        {
          id: uid(),
          name: input.name,
          icon: input.icon,
          color: input.color,
          description: input.description,
          order: s.spaces.length,
        },
      ],
    }), { skipCloud: true });
  },
  updateSpace(id: string, patch: Partial<Space>) {
    set((s) => {
      const existing = s.spaces.find((sp) => sp.id === id);
      const oldName = existing?.name;
      const nextName = patch.name ?? oldName;
      const renamed = oldName && nextName && oldName !== nextName;
      return {
        ...s,
        spaces: s.spaces.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)),
        collections: renamed
          ? s.collections.map((c) => (c.space === oldName ? touchCollection(c, { space: nextName }) : c))
          : s.collections,
        sessions: renamed
          ? s.sessions.map((x) => (x.space === oldName ? touchSession(x, { space: nextName }) : x))
          : s.sessions,
        activeSpace: renamed && s.activeSpace === oldName ? nextName : s.activeSpace,
      };
    });
  },
  deleteSpace(id: string) {
    set((s) => ({ ...s, spaces: s.spaces.filter((sp) => sp.id !== id) }), { skipCloud: true });
  },
  reorderSpaces(activeId: string, overId: string) {
    if (activeId === overId) return;
    set((s) => {
      const from = s.spaces.findIndex((sp) => sp.id === activeId);
      const to = s.spaces.findIndex((sp) => sp.id === overId);
      if (from < 0 || to < 0) return s;
      const next = [...s.spaces];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { ...s, spaces: next.map((sp, i) => ({ ...sp, order: i })) };
    }, { skipCloud: true });
  },
  setSetting<K extends keyof import("./tabnest-types").AppSettings>(key: K, value: import("./tabnest-types").AppSettings[K]) {
    set((s) => ({ ...s, settings: { ...s.settings, [key]: value } }), { skipCloud: true });
  },
  renameSession(id: string, name: string) {
    const nextName = name.trim();
    if (!nextName) return;
    set((s) => ({ ...s, sessions: s.sessions.map((x) => (x.id === id ? touchSession(x, { name: nextName }) : x)) }));
  },
  reorderSessions(activeId: string, overId: string) {
    if (activeId === overId) return;
    set((s) => {
      const from = s.sessions.findIndex((x) => x.id === activeId);
      const to = s.sessions.findIndex((x) => x.id === overId);
      if (from < 0 || to < 0) return s;
      const next = [...s.sessions];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, touchSession(moved));
      return { ...s, sessions: next };
    });
  },
  deleteSession: deleteSessionPermanently,
  deleteSessionAsync: deleteSessionPermanently,

  // Checklist
  addChecklistItem(sessionId: string, text: string) {
    const t = text.trim();
    if (!t) return;
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? touchSession(x, { checklistItems: [...(x.checklistItems ?? []), { id: uid(), text: t, done: false, createdAt: Date.now() }] })
          : x,
      ),
    }));
  },
  toggleChecklistItem(sessionId: string, itemId: string) {
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? touchSession(x, { checklistItems: (x.checklistItems ?? []).map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)) })
          : x,
      ),
    }));
  },
  removeChecklistItem(sessionId: string, itemId: string) {
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? touchSession(x, { checklistItems: (x.checklistItems ?? []).filter((i) => i.id !== itemId) })
          : x,
      ),
    }));
  },

  // Tags
  setSessionTags(sessionId: string, opts: { userTags?: string[]; autoTags?: string[] }) {
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) => {
        if (x.id !== sessionId) return x;
        const userTags = opts.userTags ?? x.userTags ?? x.tags ?? [];
        const autoTags = opts.autoTags ?? x.autoTags ?? [];
        const merged = [...new Set([...userTags, ...autoTags])];
        return touchSession(x, { userTags, autoTags, tags: merged });
      }),
    }));
  },

  // Link health
  setSessionLinkHealth(sessionId: string, health: Record<string, import("./tabnest-types").LinkHealth>) {
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) =>
        x.id === sessionId ? touchSession(x, { linkHealth: health, lastLinkCheckAt: Date.now() }) : x,
      ),
    }));
  },

  // Smart rename history
  recordSmartRename(sessionId: string, from: string, to: string) {
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) =>
        x.id === sessionId
          ? touchSession(x, {
              name: to,
              smartRenameHistory: [...(x.smartRenameHistory ?? []), { from, to, at: Date.now() }].slice(-5),
            })
          : x,
      ),
    }));
  },

  // Sharing
  async createShareLink(sessionId: string, settings?: Partial<import("./tabnest-types").ShareSettings>) {
    const userId = currentUserId;
    if (!userId) throw new Error("You must be signed in to share sessions.");
    const session = state.sessions.find((x) => x.id === sessionId);
    if (!session) throw new Error("Session not found");
    let shareId = session.shareId;
    if (!shareId) {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      shareId = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    }
    const merged = { ...(session.shareSettings ?? { allowClone: true, showChecklist: false, showNotes: false }), ...(settings ?? {}) };
    // Persist immediately (bypass debounce) so the link is live.
    const { error } = await supabase
      .from("tab_sessions")
      .update({ share_id: shareId, share_settings: merged, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", sessionId);
    if (error) throw new Error(error.message || "Failed to create share link");
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) => (x.id === sessionId ? touchSession(x, { shareId, shareSettings: merged }) : x)),
    }));
    return shareId;
  },
  async revokeShareLink(sessionId: string) {
    const userId = currentUserId;
    if (!userId) throw new Error("You must be signed in.");
    const { error } = await supabase
      .from("tab_sessions")
      .update({ share_id: null, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", sessionId);
    if (error) throw new Error(error.message || "Failed to revoke share link");
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) => (x.id === sessionId ? touchSession(x, { shareId: undefined }) : x)),
    }));
  },
  async updateShareSettings(sessionId: string, settings: Partial<import("./tabnest-types").ShareSettings>) {
    const userId = currentUserId;
    if (!userId) throw new Error("You must be signed in.");
    const current = state.sessions.find((x) => x.id === sessionId)?.shareSettings ?? { allowClone: true, showChecklist: false, showNotes: false };
    const merged = { ...current, ...settings };
    const { error } = await supabase
      .from("tab_sessions")
      .update({ share_settings: merged, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("id", sessionId);
    if (error) throw new Error(error.message || "Failed to update share settings");
    set((s) => ({
      ...s,
      sessions: s.sessions.map((x) => (x.id === sessionId ? touchSession(x, { shareSettings: merged }) : x)),
    }));
  },

  // Rules
  addRule(rule: Omit<import("./tabnest-types").Rule, "id" | "createdAt">) {
    set((s) => ({
      ...s,
      settings: {
        ...s.settings,
        rules: [...(s.settings.rules ?? []), { ...rule, id: uid(), createdAt: Date.now() }],
      },
    }), { skipCloud: true });
  },
  updateRule(id: string, patch: Partial<import("./tabnest-types").Rule>) {
    set((s) => ({
      ...s,
      settings: {
        ...s.settings,
        rules: (s.settings.rules ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)),
      },
    }), { skipCloud: true });
  },
  deleteRule(id: string) {
    set((s) => ({
      ...s,
      settings: {
        ...s.settings,
        rules: (s.settings.rules ?? []).filter((r) => r.id !== id),
      },
    }), { skipCloud: true });
  },

  setWindowNote(windowId: string, note: string) {
    set((s) => ({
      ...s,
      windows: s.windows.map((w) => (w.id === windowId ? { ...w, note } : w)),
    }), { skipCloud: true });
  },
  clearClosedTabs() {},
  setActiveSpace(space: string) {
    set((s) => ({ ...s, activeSpace: space }));
  },
  exportData() {
    return JSON.stringify(state, null, 2);
  },
  importData(json: string) {
    try {
      const parsed = JSON.parse(json);
      if (parsed?.collections) {
        clearCloudRequested = true;
        set(() => ({ ...emptyState, ...parsed }));
      }
    } catch {}
  },
  clearAll() {
    clearCloudRequested = true;
    deletedCollectionIds.clear();
    deletedLinkIds.clear();
    deletedSessionIds.clear();
    set(() => ({ ...emptyState }));
  },
  resetSeed() {
    clearCloudRequested = true;
    deletedCollectionIds.clear();
    deletedLinkIds.clear();
    deletedSessionIds.clear();
    set(() => ({ ...emptyState }));
  },
};

export function useDomain() {
  return domainFor;
}
export { domainFor };
