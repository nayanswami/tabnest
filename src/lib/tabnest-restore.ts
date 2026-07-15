import { sendExtensionMessage } from "./tabnest-extension";
import type { OpenTab, SavedSession, SavedSessionWindow, TabGroupInfo } from "./tabnest-types";

type LooseSession = SavedSession & {
  tabGroups?: TabGroupInfo[];
  groupMembers?: TabGroupInfo[];
};

type LooseWindow = SavedSessionWindow & {
  groups?: TabGroupInfo[];
  groupMembers?: TabGroupInfo[];
};

type OpenTabsResponse = { ok?: boolean; deduped?: boolean; error?: string };
type RestoreMethod = "grouped" | "flat";

export type RestoreSessionResult = {
  ok: boolean;
  blocked?: boolean;
  deduped?: boolean;
  hasGroups: boolean;
  method: RestoreMethod;
  urlCount: number;
  groupCount: number;
};

let isRestoring = false;

function normalizedGroupId(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const next = Number(value);
    if (Number.isFinite(next) && next >= 0) return next;
  }
  return null;
}

function tabSort(a: Pick<OpenTab, "pinned" | "index">, b: Pick<OpenTab, "pinned" | "index">) {
  return (Number(b.pinned) - Number(a.pinned)) || ((a.index ?? 0) - (b.index ?? 0));
}

function groupsFrom(value: LooseSession | LooseWindow | null | undefined): TabGroupInfo[] {
  if (!value) return [];
  const raw = value.tabGroups ?? value.groups ?? value.groupMembers ?? [];
  return raw.flatMap((group) => {
    const id = normalizedGroupId(group.id);
    if (id === null) return [];
    return [{
      id,
      title: group.title ?? "",
      color: group.color ?? "grey",
      collapsed: !!group.collapsed,
      windowId: group.windowId,
    } satisfies TabGroupInfo];
  });
}

export function sessionHasGroups(session: SavedSession) {
  const loose = session as LooseSession;
  return (
    (loose.windows ?? []).some((window) => groupsFrom(window as LooseWindow).length > 0) ||
    groupsFrom(loose).length > 0
  );
}

export function sessionSourceInfo(session: SavedSession): { tabs: OpenTab[]; groups: TabGroupInfo[] } {
  const loose = session as LooseSession;
  const windows = (loose.windows ?? []) as LooseWindow[];
  const groupedWindow = windows.find((w) => groupsFrom(w).length > 0);
  const sourceWindow = groupedWindow ?? windows[0];
  const groups = (sourceWindow ? groupsFrom(sourceWindow) : []).length > 0
    ? groupsFrom(sourceWindow!)
    : groupsFrom(loose);
  const tabs = (sourceWindow?.tabs ?? session.tabs ?? []).filter((t) => !!t?.url).sort(tabSort);
  return { tabs, groups };
}

function sourceForSession(session: SavedSession) {
  return sessionSourceInfo(session);
}

export function sessionRestorePayload(session: SavedSession) {
  const hasGroups = sessionHasGroups(session);
  const { tabs, groups: sourceGroups } = sourceForSession(session);
  const urls = tabs.map((t) => t.url).filter(Boolean);
  const tabGroupIds = tabs.map((t) => normalizedGroupId(t.groupId));
  const pinned = tabs.map((t) => !!t.pinned);
  const groups = sourceGroups
    .map((g) => {
      const tabIndices: number[] = [];
      tabs.forEach((t, i) => {
        if (!t.pinned && normalizedGroupId(t.groupId) === g.id) tabIndices.push(i);
      });
      return { title: g.title ?? "", color: g.color ?? "grey", collapsed: !!g.collapsed, tabIndices };
    })
    .filter((g) => g.tabIndices.length > 0);

  return {
    type: "openTabs",
    sessionId: session.id,
    restoreMethod: hasGroups ? "grouped" : "flat",
    urls,
    groups: hasGroups ? groups : [],
    tabGroupIds,
    pinned,
  };
}

async function sendRestore(payload: ReturnType<typeof sessionRestorePayload>, hasGroups: boolean): Promise<OpenTabsResponse> {
  const result = await sendExtensionMessage<OpenTabsResponse>(payload, hasGroups ? 5000 : 3000);
  if (!result?.ok) throw new Error(result?.error || "The TabNest extension did not restore this session.");
  return result;
}

function withLock<T>(fn: () => Promise<T>): Promise<T | { blocked: true }> {
  if (isRestoring) return Promise.resolve({ blocked: true } as { blocked: true });
  isRestoring = true;
  return fn().finally(() => {
    window.setTimeout(() => { isRestoring = false; }, 1500);
  });
}

export async function restoreSession(session: SavedSession): Promise<RestoreSessionResult> {
  const payload = sessionRestorePayload(session);
  const hasGroups = payload.groups.length > 0 || sessionHasGroups(session);
  const method: RestoreMethod = hasGroups ? "grouped" : "flat";

  if (isRestoring) {
    return { ok: true, blocked: true, hasGroups, method, urlCount: payload.urls.length, groupCount: payload.groups.length };
  }
  isRestoring = true;
  try {
    const result = await sendRestore(payload, hasGroups);
    return { ok: true, deduped: !!result.deduped, hasGroups, method, urlCount: payload.urls.length, groupCount: payload.groups.length };
  } finally {
    window.setTimeout(() => { isRestoring = false; }, 1500);
  }
}

export type SelectionOpts = {
  includePinned: boolean;
  includeOthers: boolean;
  groupIds: Set<number>;
};

export async function restoreSessionSelection(session: SavedSession, opts: SelectionOpts): Promise<RestoreSessionResult> {
  const { tabs, groups } = sessionSourceInfo(session);
  const keptGroupIds = new Set([...opts.groupIds]);
  const keptTabs: OpenTab[] = [];
  for (const t of tabs) {
    if (t.pinned) { if (opts.includePinned) keptTabs.push(t); continue; }
    const gid = normalizedGroupId(t.groupId);
    if (gid !== null && groups.some((g) => g.id === gid)) {
      if (keptGroupIds.has(gid)) keptTabs.push(t);
      continue;
    }
    if (opts.includeOthers) keptTabs.push(t);
  }
  const filteredGroups = groups.filter((g) => keptGroupIds.has(g.id));
  const virtualSession: SavedSession = {
    ...session,
    tabs: keptTabs,
    groups: filteredGroups,
    windows: [{ windowId: session.id, name: session.name, tabs: keptTabs, tabGroups: filteredGroups }],
  };
  const payload = sessionRestorePayload(virtualSession);
  const hasGroups = payload.groups.length > 0;

  if (isRestoring) {
    return { ok: true, blocked: true, hasGroups, method: hasGroups ? "grouped" : "flat", urlCount: payload.urls.length, groupCount: payload.groups.length };
  }
  if (payload.urls.length === 0) {
    return { ok: true, hasGroups, method: "flat", urlCount: 0, groupCount: 0 };
  }
  isRestoring = true;
  try {
    const result = await sendRestore(payload, hasGroups);
    return { ok: true, deduped: !!result.deduped, hasGroups, method: hasGroups ? "grouped" : "flat", urlCount: payload.urls.length, groupCount: payload.groups.length };
  } finally {
    window.setTimeout(() => { isRestoring = false; }, 1500);
  }
}

export async function restoreGroupOnly(session: SavedSession, groupId: number): Promise<RestoreSessionResult> {
  return restoreSessionSelection(session, { includePinned: false, includeOthers: false, groupIds: new Set([groupId]) });
}

void withLock;
