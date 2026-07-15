import { useEffect, useState, type MouseEvent } from "react";
import {
  AppWindow,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  GripVertical,
  MoreVertical,
  Pencil,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { actions, domainFor, flushCloudSync, useTabNest } from "@/lib/tabnest-store";
import { sendExtensionMessage, TABNEST_EXTENSION_VERSION } from "@/lib/tabnest-extension";
import { restoreSession } from "@/lib/tabnest-restore";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import type { OpenTab, SavedSession, TabGroupInfo } from "@/lib/tabnest-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

async function pushToExtension(payload: unknown) {
  const { data } = await supabase.auth.getUser();
  if (!data.user) return;
  window.postMessage({ __tabnest: true, from: "app", payload }, window.location.origin);
}

function sessionUrls(session: SavedSession) {
  return session.tabs.map((t) => t.url).filter(Boolean);
}

function tabSort(a: { pinned?: boolean; index?: number }, b: { pinned?: boolean; index?: number }) {
  return (Number(b.pinned) - Number(a.pinned)) || ((a.index ?? 0) - (b.index ?? 0));
}

function windowGroups(win: { groups?: TabGroupInfo[]; tabGroups?: TabGroupInfo[] }) {
  return win.tabGroups ?? win.groups ?? [];
}

function windowOpenPayload(win: { tabs: { url: string; pinned?: boolean; groupId?: number | null; index?: number }[]; groups?: TabGroupInfo[]; tabGroups?: TabGroupInfo[] }) {
  const tabs = win.tabs.filter((t) => t.url).sort(tabSort);
  const urls = tabs.map((t) => t.url);
  const tabGroupIds = tabs.map((t) => (typeof t.groupId === "number" ? t.groupId : null));
  const pinned = tabs.map((t) => !!t.pinned);
  const groups = windowGroups(win).map((g) => {
    const tabIndices: number[] = [];
    tabs.forEach((t, i) => { if (t.groupId === g.id) tabIndices.push(i); });
    return { title: g.title, color: g.color, collapsed: g.collapsed, tabIndices };
  }).filter((g) => g.tabIndices.length > 0);
  return { type: "openTabs", urls, groups, tabGroupIds, pinned };
}

function tabSections(tabs: OpenTab[], groups: TabGroupInfo[]) {
  const sorted = [...tabs].sort(tabSort);
  const pinned = sorted.filter((t) => t.pinned);
  const rest = sorted.filter((t) => !t.pinned);
  const groupMap = new Map(groups.map((g) => [g.id, { meta: g, tabs: [] as OpenTab[] }]));
  const loose: OpenTab[] = [];
  for (const tab of rest) {
    if (typeof tab.groupId === "number" && groupMap.has(tab.groupId)) groupMap.get(tab.groupId)!.tabs.push(tab);
    else loose.push(tab);
  }
  return { pinned, groups: [...groupMap.values()].filter((g) => g.tabs.length > 0), loose };
}

export function RightPanel({ className }: { className?: string }) {
  const state = useTabNest();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [noteOpen, setNoteOpen] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const [renameSessionId, setRenameSessionId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [dragSessionId, setDragSessionId] = useState<string | null>(null);
  const [extensionVersion, setExtensionVersion] = useState<string | null>(null);
  const [extensionChecked, setExtensionChecked] = useState(false);
  const [restoringSessionId, setRestoringSessionId] = useState<string | null>(null);

  const totalTabs = state.windows.reduce((n, w) => n + w.tabs.length, 0);
  const needsExtensionUpdate = extensionChecked && extensionVersion !== TABNEST_EXTENSION_VERSION;

  useEffect(() => {
    let alive = true;
    sendExtensionMessage<{ ok?: boolean; version?: string }>({ type: "getVersion" }, 1000)
      .then((res) => {
        if (!alive) return;
        setExtensionVersion(res.version ?? null);
        setExtensionChecked(true);
      })
      .catch(() => {
        if (!alive) return;
        setExtensionVersion(null);
        setExtensionChecked(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const shareWindow = (winId: string) => {
    const w = state.windows.find((x) => x.id === winId);
    if (!w) return;
    const md = [`## ${w.name}`, ...w.tabs.map((t) => `- [${t.title}](${t.url})`)].join("\n");
    navigator.clipboard?.writeText(md);
    toast.success("Window copied");
  };

  const saveSessionAndClose = async (winId: string) => {
    const session = actions.saveSession(winId, undefined, { createCollection: true });
    if (!session) {
      toast("No regular browser tabs to save");
      return;
    }
    await flushCloudSync();
    await pushToExtension({ type: "closeTabs", tabIds: session.tabs.map((t) => t.id) });
    toast.success(`Saved “${session.name}”`);
  };

  const saveWindowToCollection = async (winId: string, collectionId: string, collectionName: string) => {
    actions.saveAllFromWindow(winId, collectionId);
    await flushCloudSync();
    toast.success(`Saved tabs to ${collectionName}`);
  };

  const openWindowTabs = (winId: string) => {
    const w = state.windows.find((x) => x.id === winId);
    if (!w) return;
    void pushToExtension(windowOpenPayload(w)).then(() =>
      toast("Opening tabs…"),
    );
  };

  const closeWindow = (winId: string) => {
    void pushToExtension({ type: "closeWindow", windowId: winId }).then(() => toast("Closing window…"));
  };

  const beginRenameSession = (session: SavedSession) => {
    setRenameSessionId(session.id);
    setRenameText(session.name);
  };

  const handleRestoreSession = async (event: MouseEvent<HTMLButtonElement>, session: SavedSession) => {
    event.preventDefault();
    event.stopPropagation();
    setRestoringSessionId(session.id);
    try {
      const result = await restoreSession(session);
      if (result.blocked) {
        toast("Restore already in progress");
      } else if (result.hasGroups) {
        toast.success("Session restored with groups");
      } else {
        toast.success("Session restored");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Session restore failed");
    } finally {
      setRestoringSessionId((current) => (current === session.id ? null : current));
    }
  };

  return (
    <aside
      className={cn(
        "flex h-screen w-88 shrink-0 flex-col border-l border-border bg-sidebar text-sidebar-foreground",
        className,
      )}
    >
      <div className="flex h-12 items-center justify-between border-b border-border px-4">
        <div className="flex items-center gap-2">
          <AppWindow className="h-4 w-4 text-muted-foreground" />
          <span className="text-[13px] font-semibold text-foreground">Open tabs</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-muted-text">
          <span>{totalTabs} tabs</span>
          <span className="flex items-center gap-1">
            <span className={cn("h-1.5 w-1.5 rounded-full", state.extensionConnected ? "bg-emerald-400" : "bg-muted-text")} />
            {state.extensionConnected ? "Live" : "Offline"}
          </span>
        </div>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto p-2.5">
        {needsExtensionUpdate && (
          <div className="mb-2 border border-primary/30 bg-primary/10 p-2 text-[11px] text-primary">
            Update the TabNest extension to v{TABNEST_EXTENSION_VERSION} to capture Chrome tab groups, colors, collapsed state, and pinned tabs.
          </div>
        )}

        {state.windows.length === 0 && (
          <div className="border border-dashed border-border bg-background/30 p-6 text-center text-[11px] text-muted-foreground">
            {state.extensionConnected ? "No browser tabs reported yet." : "Install the extension to stream open tabs."}
          </div>
        )}

        {state.windows.map((w, index) => {
          const isCollapsed = collapsed[w.id];
          return (
            <section key={w.id} className="mb-2 overflow-hidden rounded-md border border-border bg-card/40">
              <div className="flex items-center gap-2 px-3 py-2">
                <button
                  onClick={() => setCollapsed((c) => ({ ...c, [w.id]: !c[w.id] }))}
                  className="grid h-6 w-6 place-items-center text-muted-text hover:text-foreground"
                  title={isCollapsed ? "Expand" : "Collapse"}
                >
                  {isCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-foreground">{w.name}</span>
                    {w.focused && (
                      <span className="rounded-full border border-border bg-surface px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wide text-muted-foreground">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-text">
                    {w.tabs.length} tabs
                    {windowGroups(w).length > 0 && ` · ${windowGroups(w).length} groups`}
                    {w.tabs.filter((t) => t.pinned).length > 0 && ` · ${w.tabs.filter((t) => t.pinned).length} pinned`}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 opacity-70 transition-opacity hover:opacity-100">
                  <button
                    onClick={() => void saveSessionAndClose(w.id)}
                    className="rounded-md px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground"
                    title="Save session and close tabs"
                  >
                    Save session
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        className="grid h-7 w-7 place-items-center rounded-md text-muted-text hover:bg-surface-hover hover:text-foreground"
                        title="More"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuItem onClick={() => openWindowTabs(w.id)}>
                        <ExternalLink className="mr-2 h-3.5 w-3.5" /> Open in new window
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => {
                          setNoteText(w.note ?? "");
                          setNoteOpen(w.id);
                        }}
                      >
                        <Pencil className="mr-2 h-3.5 w-3.5" /> Rename / note
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => shareWindow(w.id)}>
                        <Share2 className="mr-2 h-3.5 w-3.5" /> Copy as markdown
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => {
                          const md = w.tabs.map((t) => `- [${t.title}](${t.url})`).join("\n");
                          const blob = new Blob([md], { type: "text/markdown" });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement("a");
                          a.href = url;
                          a.download = `${w.name}.md`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                      >
                        <Download className="mr-2 h-3.5 w-3.5" /> Export
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      {state.collections.length > 0 && (
                        <>
                          <DropdownMenuItem disabled className="text-[10px] uppercase tracking-wide text-muted-text">
                            Save tabs to collection
                          </DropdownMenuItem>
                          {state.collections.map((c) => (
                            <DropdownMenuItem key={c.id} onClick={() => void saveWindowToCollection(w.id, c.id, c.name)}>
                              {c.name}
                            </DropdownMenuItem>
                          ))}
                          <DropdownMenuSeparator />
                        </>
                      )}
                      <DropdownMenuItem onClick={() => closeWindow(w.id)} className="text-destructive focus:text-destructive">
                        <X className="mr-2 h-3.5 w-3.5" /> Close window
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              {w.note && <div className="border-b border-border bg-background/40 px-3 py-2 text-[11px] text-muted-foreground">{w.note}</div>}

              {!isCollapsed && (() => {
                const sections = tabSections(w.tabs, windowGroups(w));
                const renderTab = (t: OpenTab) => (
                  <div
                    key={t.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("application/x-tabnest-tab", JSON.stringify({ windowId: w.id, tabId: t.id }));
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    className="group flex cursor-grab items-center gap-2 border-b border-border/60 px-3 py-2 last:border-b-0 hover:bg-surface-hover active:cursor-grabbing"
                  >
                    {t.favicon ? (
                      <img src={t.favicon} alt="" className="h-4 w-4 shrink-0" onError={(e) => (e.currentTarget.style.display = "none")} />
                    ) : (
                      <div className="h-4 w-4 shrink-0 bg-background/60" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] text-foreground">{t.pinned ? "📌 " : ""}{t.title}</div>
                      <div className="truncate text-[10px] text-muted-foreground">{domainFor(t.url)}</div>
                    </div>
                    <div className="flex items-center opacity-0 transition-opacity group-hover:opacity-100">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button className="grid h-6 w-6 place-items-center text-muted-text hover:text-foreground" title="Save tab">
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="max-h-64 overflow-auto">
                          {state.collections.length === 0 && <DropdownMenuItem disabled>No collections yet</DropdownMenuItem>}
                          {state.collections.map((c) => (
                            <DropdownMenuItem
                              key={c.id}
                              onClick={async () => {
                                actions.saveOpenTab(w.id, t.id, c.id);
                                await flushCloudSync();
                                toast.success(`Saved to ${c.name}`);
                              }}
                            >
                              {c.name}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <button
                        onClick={() => void pushToExtension({ type: "closeTab", tabId: t.id }).then(() => toast("Closing tab…"))}
                        className="grid h-6 w-6 place-items-center text-muted-foreground hover:text-destructive"
                        title="Close tab"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
                return (
                  <div className="flex flex-col">
                    {sections.pinned.length > 0 && (
                      <div>
                        <div className="px-3 pt-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-muted-text">Pinned</div>
                        {sections.pinned.map(renderTab)}
                      </div>
                    )}
                    {sections.groups.map(({ meta, tabs }) => (
                      <div key={meta.id}>
                        <div className="flex items-center gap-2 px-3 pt-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-muted-text">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color || "#737987" }} />
                          <span>{meta.title || "Group"}</span>
                          <span>· {tabs.length}</span>
                        </div>
                        {tabs.map(renderTab)}
                      </div>
                    ))}
                    {sections.loose.length > 0 && (
                      <div>
                        {(sections.pinned.length > 0 || sections.groups.length > 0) && <div className="px-3 pt-2 pb-1 text-[10px] font-medium uppercase tracking-wide text-muted-text">Other tabs</div>}
                        {sections.loose.map(renderTab)}
                      </div>
                    )}
                  </div>
                );
              })()}
            </section>
          );
        })}

      </div>

      <div className="border-t border-border px-4 py-2.5">
        <div className="text-[11px] text-muted-text">
          Drag tabs into collections to save them.
        </div>
      </div>

      <Dialog open={noteOpen !== null} onOpenChange={(v) => !v && setNoteOpen(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Window note</DialogTitle>
          </DialogHeader>
          <Textarea value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="What is this window about?" rows={4} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNoteOpen(null)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (noteOpen) actions.setWindowNote(noteOpen, noteText);
                setNoteOpen(null);
                toast.success("Note saved");
              }}
            >
              Save note
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={renameSessionId !== null} onOpenChange={(v) => !v && setRenameSessionId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename session</DialogTitle>
          </DialogHeader>
          <Input value={renameText} onChange={(e) => setRenameText(e.target.value)} autoFocus />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenameSessionId(null)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (renameSessionId) actions.renameSession(renameSessionId, renameText);
                await flushCloudSync();
                setRenameSessionId(null);
                toast.success("Session renamed");
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </aside>
  );
}