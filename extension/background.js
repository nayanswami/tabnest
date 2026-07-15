// TabNest background service worker
// Streams window/tab state to the configured TabNest instance.

const DEFAULT_ENDPOINT = "https://tabcollection.lovable.app/api/public/live-tabs";
const EXTENSION_VERSION = "1.1.1";
const DEBUG_LIMIT = 80;
const windowCreatedAt = new Map();
let lastRestoreSignature = null;
let lastRestoreUrlsSignature = null;
let lastRestoreAt = 0;

function getRestoreSignature(msg) {
  return JSON.stringify({
    sessionId: msg.sessionId || null,
    urls: msg.urls || [],
    groups: (msg.groups || []).map((g) => ({
      title: g.title || "",
      color: g.color || "grey",
      collapsed: !!g.collapsed,
      tabIndices: g.tabIndices || [],
    })),
  });
}

function getRestoreUrlsSignature(msg) {
  return JSON.stringify({ urls: msg.urls || [] });
}

async function debugLog(event, details = {}) {
  const entry = { ts: new Date().toISOString(), event, details };
  console.info("[TabNest]", event, details);
  try {
    const { tabnestDebugLog = [] } = await chrome.storage.local.get(["tabnestDebugLog"]);
    await chrome.storage.local.set({ tabnestDebugLog: [entry, ...tabnestDebugLog].slice(0, DEBUG_LIMIT) });
  } catch {}
}

async function getConfig() {
  const { endpoint, token } = await chrome.storage.local.get(["endpoint", "token"]);
  return { endpoint: endpoint || DEFAULT_ENDPOINT, token: token || null };
}

async function snapshot() {
  const windows = await chrome.windows.getAll({ populate: true, windowTypes: ["normal"] });
  const now = Date.now();
  const liveIds = new Set(windows.map((w) => String(w.id)));
  for (const key of windowCreatedAt.keys()) {
    if (!liveIds.has(key)) windowCreatedAt.delete(key);
  }
  const out = [];
  for (const w of windows) {
    const id = String(w.id);
    if (!windowCreatedAt.has(id)) windowCreatedAt.set(id, now);
    const tabs = (w.tabs || []).map((t) => ({
      id: String(t.id),
      title: t.title || t.url || "Untitled",
      url: t.url || "",
      favicon: t.favIconUrl || "",
      active: !!t.active,
      pinned: !!t.pinned,
      index: typeof t.index === "number" ? t.index : 0,
      lastAccessed: t.lastAccessed || 0,
      groupId: typeof t.groupId === "number" && t.groupId >= 0 ? t.groupId : null,
    }));
    let groups = [];
    try {
      if (chrome.tabGroups?.query) {
        const g = await chrome.tabGroups.query({ windowId: w.id });
        groups = g.map((gr) => ({
          id: gr.id,
          title: gr.title || "",
          color: gr.color,
          collapsed: !!gr.collapsed,
          windowId: w.id,
        }));
      }
    } catch (e) {
      await debugLog("tabGroups.query failed", { windowId: w.id, message: String(e?.message || e) });
    }
    const groupMembers = groups.map((g) => ({
      id: g.id,
      title: g.title,
      color: g.color,
      collapsed: g.collapsed,
      tabIds: tabs.filter((t) => t.groupId === g.id).map((t) => t.id),
      tabIndexes: tabs.filter((t) => t.groupId === g.id).map((t) => t.index),
    }));
    await debugLog("snapshot window", {
      windowId: w.id,
      tabs: tabs.length,
      pinned: tabs.filter((t) => t.pinned).length,
      groups: groupMembers,
    });
    const first = tabs.find((t) => /^https?:\/\//i.test(t.url)) || tabs[0];
    const title = first?.title || `Window ${w.id}`;
    out.push({
      id,
      name: title.length > 42 ? `${title.slice(0, 39)}…` : title,
      focused: !!w.focused,
      createdAt: windowCreatedAt.get(id),
      lastActive: Math.max(0, ...tabs.map((t) => t.lastAccessed || 0)),
      tabs,
      groups,
      tabGroups: groups,
      extensionVersion: EXTENSION_VERSION,
    });
  }
  return out.sort((a, b) => Number(b.focused) - Number(a.focused) || (b.lastActive || 0) - (a.lastActive || 0) || (b.createdAt || 0) - (a.createdAt || 0));
}

let pushTimer = null;
async function schedulePush() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(pushNow, 400);
}
async function pushNow() {
  try {
    const { endpoint, token } = await getConfig();
    if (!token) return;
    const windows = await snapshot();
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-tabnest-token": token },
      body: JSON.stringify({ extensionVersion: EXTENSION_VERSION, windows }),
    });
    await debugLog("push complete", { endpoint, status: res.status, windows: windows.length });
  } catch (e) {
    console.warn("[TabNest] push failed", e);
    await debugLog("push failed", { message: String(e?.message || e) });
  }
}

chrome.tabs.onCreated.addListener(schedulePush);
chrome.tabs.onUpdated.addListener(schedulePush);
chrome.tabs.onRemoved.addListener(schedulePush);
chrome.tabs.onMoved.addListener(schedulePush);
chrome.tabs.onAttached.addListener(schedulePush);
chrome.tabs.onDetached?.addListener?.(schedulePush);
chrome.tabs.onActivated?.addListener?.(schedulePush);
chrome.tabs.onHighlighted?.addListener?.(schedulePush);
chrome.tabs.onReplaced?.addListener?.(schedulePush);
chrome.tabs.onGrouped?.addListener?.(schedulePush);
chrome.tabs.onUngrouped?.addListener?.(schedulePush);
chrome.tabGroups?.onCreated?.addListener?.(schedulePush);
chrome.tabGroups?.onUpdated?.addListener?.(schedulePush);
chrome.tabGroups?.onRemoved?.addListener?.(schedulePush);
chrome.windows.onCreated.addListener((w) => {
  windowCreatedAt.set(String(w.id), Date.now());
  schedulePush();
});
chrome.windows.onRemoved.addListener((id) => {
  windowCreatedAt.delete(String(id));
  schedulePush();
});
chrome.runtime.onStartup.addListener(pushNow);
chrome.runtime.onInstalled.addListener(pushNow);

// Periodic keep-alive push (every 30s) so live indicator stays green.
chrome.alarms?.create?.("tabnest-heartbeat", { periodInMinutes: 0.5 });
chrome.alarms?.onAlarm.addListener((a) => a.name === "tabnest-heartbeat" && pushNow());

// Handle commands from the web app popup
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg?.type === "openTabs" && Array.isArray(msg.urls)) {
      const sig = getRestoreSignature(msg);
      const urlSig = getRestoreUrlsSignature(msg);
      const now = Date.now();
      if ((sig === lastRestoreSignature || urlSig === lastRestoreUrlsSignature) && now - lastRestoreAt < 2000) {
        await debugLog("duplicate restore blocked", {
          sessionId: msg.sessionId || null,
          urls: msg.urls.length,
          groups: Array.isArray(msg.groups) ? msg.groups.length : 0,
          method: msg.restoreMethod || (Array.isArray(msg.groups) && msg.groups.length ? "grouped" : "flat"),
        });
        sendResponse({ ok: true, deduped: true });
        return;
      }
      lastRestoreSignature = sig;
      lastRestoreUrlsSignature = urlSig;
      lastRestoreAt = now;
      const urls = msg.urls.filter(Boolean);
      if (urls.length === 0) { sendResponse({ ok: false }); return; }
      const groups = Array.isArray(msg.groups) ? msg.groups : []; // [{title,color,collapsed,tabIndices:[...]}]
      const groupIds = Array.isArray(msg.tabGroupIds) ? msg.tabGroupIds : []; // parallel to urls
      const pinnedFlags = Array.isArray(msg.pinned) ? msg.pinned : []; // parallel to urls
      await debugLog("restore requested", {
        sessionId: msg.sessionId || null,
        urls: urls.length,
        pinned: pinnedFlags.filter(Boolean).length,
        method: msg.restoreMethod || (groups.length ? "grouped" : "flat"),
        groups: groups.map((g) => ({ title: g.title, color: g.color, collapsed: g.collapsed, tabIndices: g.tabIndices })),
      });
      // Create window with the first tab
      const win = await chrome.windows.create({ url: urls[0] });
      const createdTabs = [win.tabs?.[0]?.id].filter((x) => typeof x === "number");
      for (const url of urls.slice(1)) {
        const t = await chrome.tabs.create({ url, windowId: win.id });
        createdTabs.push(t.id);
      }
      // Restore pinned state (do this before grouping — pinned tabs can't be in a group)
      try {
        for (let i = 0; i < createdTabs.length; i++) {
          if (pinnedFlags[i]) {
            try { await chrome.tabs.update(createdTabs[i], { pinned: true }); } catch {}
          }
        }
      } catch (e) { console.warn("[TabNest] pin restore failed", e); }
      // Restore groups (skip pinned tabs — Chrome disallows grouping them)
      try {
        if (chrome.tabGroups && groups.length > 0) {
          for (const g of groups) {
            const indices = Array.isArray(g.tabIndices) ? g.tabIndices : [];
            const tabIds = indices
              .filter((i) => !pinnedFlags[i])
              .map((i) => createdTabs[i])
              .filter((x) => typeof x === "number");
            if (tabIds.length === 0) continue;
            const gid = await chrome.tabs.group({ tabIds, createProperties: { windowId: win.id } });
            await chrome.tabGroups.update(gid, {
              title: g.title || "",
              color: g.color || "grey",
              collapsed: !!g.collapsed,
            });
            await debugLog("group restored", { title: g.title, color: g.color, collapsed: !!g.collapsed, tabIds });
          }
        } else if (chrome.tabGroups && groupIds.length === urls.length) {
          const buckets = new Map();
          groupIds.forEach((gid, i) => {
            if (gid == null || pinnedFlags[i]) return;
            if (!buckets.has(gid)) buckets.set(gid, []);
            buckets.get(gid).push(createdTabs[i]);
          });
          for (const ids of buckets.values()) {
            const tabIds = ids.filter((x) => typeof x === "number");
            if (tabIds.length > 1) await chrome.tabs.group({ tabIds, createProperties: { windowId: win.id } });
          }
        }
      } catch (e) { console.warn("[TabNest] group restore failed", e); await debugLog("group restore failed", { message: String(e?.message || e) }); }
      sendResponse({ ok: true });
    } else if (msg?.type === "getVersion") {
      sendResponse({ ok: true, version: EXTENSION_VERSION });
    } else if (msg?.type === "debugSnapshot") {
      const windows = await snapshot();
      sendResponse({ ok: true, version: EXTENSION_VERSION, windows });
    } else if (msg?.type === "getDebugLog") {
      const { tabnestDebugLog = [] } = await chrome.storage.local.get(["tabnestDebugLog"]);
      sendResponse({ ok: true, version: EXTENSION_VERSION, log: tabnestDebugLog });
    } else if (msg?.type === "closeWindow" && msg.windowId) {
      try {
        await chrome.windows.remove(Number(msg.windowId));
      } catch {}
      sendResponse({ ok: true });
    } else if (msg?.type === "closeTab" && msg.tabId) {
      try {
        await chrome.tabs.remove(Number(msg.tabId));
      } catch {}
      sendResponse({ ok: true });
    } else if (msg?.type === "closeTabs" && Array.isArray(msg.tabIds)) {
      const ids = msg.tabIds.map((id) => Number(id)).filter(Number.isFinite);
      if (ids.length) {
        try {
          await chrome.tabs.remove(ids);
        } catch {}
      }
      await pushNow();
      sendResponse({ ok: true });
    } else if (msg?.type === "pushNow") {
      await pushNow();
      sendResponse({ ok: true });
    } else {
      sendResponse({ ok: false });
    }
  })();
  return true;
});
