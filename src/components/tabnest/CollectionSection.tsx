import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowDownAZ,
  ArrowRightLeft,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  GripVertical,
  MoreHorizontal,
  Palette,
  Pencil,
  Plus,
  Star,
  Tag as TagIcon,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { actions, faviconFor, flushCloudSync } from "@/lib/tabnest-store";
import { sendExtensionMessage } from "@/lib/tabnest-extension";
import type { Collection } from "@/lib/tabnest-types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { LinkCard } from "./LinkCard";

type Props = {
  collection: Collection;
  view: "grid" | "list";
  search: string;
};

const COLORS = [
  { name: "None", value: "" },
  { name: "Blue", value: "#38bdf8" },
  { name: "Purple", value: "#a78bfa" },
  { name: "Green", value: "#34d399" },
  { name: "Amber", value: "#fbbf24" },
  { name: "Rose", value: "#fb7185" },
];

const SPACES = ["Personal", "Work", "Research", "Design"];

function collectionOpenPayload(collection: Collection) {
  const links = [...collection.links].sort(
    (a, b) => (Number(b.pinned) - Number(a.pinned)) || ((a.tabIndex ?? 0) - (b.tabIndex ?? 0)),
  );
  const urls = links.map((l) => l.url).filter(Boolean);
  const pinned = links.map((l) => !!l.pinned);
  const groupIds = links.map((l) => l.groupId ?? null);
  const groupOrder: string[] = [];
  const groupMeta = new Map<string, { title?: string; color?: string; collapsed?: boolean; tabIndices: number[] }>();
  links.forEach((link, index) => {
    if (!link.groupId || link.pinned) return;
    if (!groupMeta.has(link.groupId)) {
      groupMeta.set(link.groupId, {
        title: link.groupTitle,
        color: link.groupColor,
        collapsed: link.groupCollapsed,
        tabIndices: [],
      });
      groupOrder.push(link.groupId);
    }
    groupMeta.get(link.groupId)!.tabIndices.push(index);
  });
  return {
    type: "openTabs",
    urls,
    pinned,
    tabGroupIds: groupIds,
    groups: groupOrder.map((id) => groupMeta.get(id)).filter(Boolean),
  };
}

export function CollectionSection({ collection, view, search }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [orderOver, setOrderOver] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [newTagOpen, setNewTagOpen] = useState(false);
  const [name, setName] = useState(collection.name);
  const [newTag, setNewTag] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const filteredLinks = search
    ? collection.links.filter(
        (l) =>
          l.title.toLowerCase().includes(search.toLowerCase()) ||
          l.url.toLowerCase().includes(search.toLowerCase()),
      )
    : collection.links;

  if (search && filteredLinks.length === 0) return null;

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    setOrderOver(false);
    const rawCollection = e.dataTransfer.getData("application/x-tabnest-collection");
    if (rawCollection) {
      const { collectionId } = JSON.parse(rawCollection);
      actions.reorderCollections(collectionId, collection.id);
      void flushCloudSync();
      return;
    }
    const raw = e.dataTransfer.getData("application/x-tabnest-link");
    if (raw) {
      const { collectionId, linkId } = JSON.parse(raw);
      if (collectionId !== collection.id) {
        actions.moveLink(collectionId, linkId, collection.id);
        void flushCloudSync();
        toast.success(`Moved to ${collection.name}`);
      }
      return;
    }
    const rawTab = e.dataTransfer.getData("application/x-tabnest-tab");
    if (rawTab) {
      const { windowId, tabId } = JSON.parse(rawTab);
      actions.saveOpenTab(windowId, tabId, collection.id);
      void flushCloudSync();
      toast.success(`Saved to ${collection.name}`);
    }
  };

  const addLink = () => {
    if (!linkUrl.trim()) return;
    actions.addLink(collection.id, {
      title: linkTitle.trim() || linkUrl,
      url: linkUrl.trim(),
      favicon: faviconFor(linkUrl),
    });
    setLinkTitle("");
    setLinkUrl("");
    setAddOpen(false);
    void flushCloudSync();
    toast.success("Link added");
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(collection, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${collection.name.replace(/\s+/g, "-").toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported");
  };

  const shareMarkdown = () => {
    const md = [
      `## ${collection.name}`,
      collection.description ?? "",
      ...collection.links.map((l) => `- [${l.title}](${l.url})`),
    ].join("\n");
    navigator.clipboard?.writeText(md);
    toast.success("Copied as markdown");
  };

  const openCollection = async () => {
    if (collection.links.length === 0) {
      toast("No links to open");
      return;
    }
    const payload = collectionOpenPayload(collection);
    const hasGroups = payload.groups.length > 0;
    console.info("[TabNest] openCollection clicked", {
      collectionId: collection.id,
      hasGroups,
      method: hasGroups ? "grouped" : "flat",
      urlCount: payload.urls.length,
      groupCount: payload.groups.length,
      fallbackSkipped: true,
    });
    try {
      const result = await sendExtensionMessage<{ ok?: boolean; deduped?: boolean; error?: string }>(payload, hasGroups ? 5000 : 3000);
      if (!result?.ok) throw new Error(result?.error || "The TabNest extension did not open this collection.");
      console.info("[TabNest] openCollection complete", {
        collectionId: collection.id,
        hasGroups,
        method: hasGroups ? "grouped" : "flat",
        urlCount: payload.urls.length,
        groupCount: payload.groups.length,
        fallbackSkipped: true,
        duplicateRestoreBlocked: !!result.deduped,
      });
    } catch (error) {
      console.warn("[TabNest] openCollection failed; flat fallback skipped", {
        collectionId: collection.id,
        hasGroups,
        error,
      });
      toast.error(error instanceof Error ? error.message : "Could not open collection");
      return;
    }
    toast(`Opening ${collection.links.length} tabs…`);
  };

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        if (e.dataTransfer.types.includes("application/x-tabnest-collection")) {
          setOrderOver(true);
        } else {
          setDragOver(true);
        }
      }}
      onDragLeave={() => {
        setDragOver(false);
        setOrderOver(false);
      }}
      onDrop={onDrop}
      className={cn(
        "border border-border bg-background/25 transition-colors",
        dragOver && "border-primary/60 bg-primary/5 ring-1 ring-primary/40",
        orderOver && "border-primary/70 bg-primary/10",
      )}
      style={collection.color ? { borderLeft: `3px solid ${collection.color}` } : undefined}
    >
      <header className="flex min-h-14 items-center gap-2 border-b border-border px-4 py-3">
        <span
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData("application/x-tabnest-collection", JSON.stringify({ collectionId: collection.id }));
            e.dataTransfer.effectAllowed = "move";
          }}
          className="grid h-7 w-5 cursor-grab place-items-center text-muted-foreground opacity-70 active:cursor-grabbing"
          title="Drag to reorder collection"
        >
          <GripVertical className="h-4 w-4" />
        </span>
        <button
          onClick={() => actions.toggleCollapse(collection.id)}
          className="grid h-7 w-7 place-items-center text-primary hover:bg-surface-hover"
        >
          {collection.collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        <Link
          to="/collections/$id"
          params={{ id: collection.id }}
          className="min-w-0 truncate text-[15px] font-semibold text-foreground hover:text-primary"
        >
          {collection.name}
        </Link>
        <span className="text-sm text-muted-foreground">{collection.links.length}</span>
        {collection.starred && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />}
        <div className="ml-1 flex flex-wrap gap-1">
          {collection.tags.map((t) => (
            <Badge
              key={t}
              variant="outline"
              className="border-border bg-background/40 text-[10px] font-normal text-muted-foreground"
            >
              {t}
            </Badge>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <button
            onClick={() => void openCollection()}
            className="grid h-8 w-8 place-items-center text-primary transition-colors hover:bg-surface-hover"
            title="Open all tabs"
          >
            <ExternalLink className="h-4 w-4" />
          </button>
          <button
            onClick={exportJson}
            className="grid h-8 w-8 place-items-center text-primary transition-colors hover:bg-surface-hover"
            title="Export as JSON"
          >
            <Download className="h-4 w-4" />
          </button>
          <button
            onClick={shareMarkdown}
            className="grid h-8 w-8 place-items-center text-primary transition-colors hover:bg-surface-hover"
            title="Share (copy as markdown)"
          >
            <ArrowRightLeft className="h-4 w-4" />
          </button>
          <button
            onClick={() => {
              actions.toggleCollectionStar(collection.id);
              void flushCloudSync();
            }}
            className={cn(
              "grid h-8 w-8 place-items-center transition-colors hover:bg-surface-hover",
              collection.starred ? "text-amber-400" : "text-muted-foreground hover:text-primary",
            )}
            title={collection.starred ? "Unstar" : "Star"}
          >
            <Star className={cn("h-4 w-4", collection.starred && "fill-amber-400")} />
          </button>
          <Dialog open={addOpen} onOpenChange={setAddOpen}>
            <DialogTrigger asChild>
              <button
                className="grid h-8 w-8 place-items-center text-primary transition-colors hover:bg-surface-hover"
                title="Add link"
              >
                <Plus className="h-4 w-4" />
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add link to {collection.name}</DialogTitle>
              </DialogHeader>
              <div className="grid gap-3">
                <Input placeholder="Title (optional)" value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} />
                <Input placeholder="https://…" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setAddOpen(false)}>Cancel</Button>
                <Button onClick={addLink}>Add link</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="grid h-8 w-8 place-items-center text-primary hover:bg-surface-hover">
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => setRenameOpen(true)}>
                <Pencil className="mr-2 h-3.5 w-3.5" /> Edit title
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => {
                  actions.toggleCollectionStar(collection.id);
                  void flushCloudSync();
                }}
              >
                <Star className="mr-2 h-3.5 w-3.5" />
                {collection.starred ? "Unstar" : "Star"}
              </DropdownMenuItem>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <ArrowDownAZ className="mr-2 h-3.5 w-3.5" /> Sort
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  <DropdownMenuItem
                    onClick={() => {
                      actions.sortCollectionLinks(collection.id, "az");
                      void flushCloudSync();
                    }}
                  >
                    A → Z
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      actions.sortCollectionLinks(collection.id, "za");
                      void flushCloudSync();
                    }}
                  >
                    Z → A
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      actions.sortCollectionLinks(collection.id, "new");
                      void flushCloudSync();
                    }}
                  >
                    Newest first
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      actions.sortCollectionLinks(collection.id, "old");
                      void flushCloudSync();
                    }}
                  >
                    Oldest first
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Palette className="mr-2 h-3.5 w-3.5" /> Color
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {COLORS.map((c) => (
                    <DropdownMenuItem
                      key={c.name}
                      onClick={() => {
                        actions.setCollectionColor(collection.id, c.value || undefined);
                        void flushCloudSync();
                      }}
                    >
                      <span
                        className="mr-2 h-3 w-3 rounded-full border border-border"
                        style={{ background: c.value || "transparent" }}
                      />
                      {c.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <TagIcon className="mr-2 h-3.5 w-3.5" /> Tag
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-64 overflow-auto">
                  {collection.tags.length === 0 && (
                    <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                      No tags yet
                    </DropdownMenuLabel>
                  )}
                  {collection.tags.map((t) => (
                    <DropdownMenuItem
                      key={t}
                      onClick={() => {
                        actions.removeTagFromCollection(collection.id, t);
                        void flushCloudSync();
                      }}
                    >
                      <span className="mr-2 h-2 w-2 rounded-full bg-primary" /> Remove “{t}”
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => setNewTagOpen(true)}>
                    <Plus className="mr-2 h-3.5 w-3.5" /> NEW TAG…
                  </DropdownMenuItem>
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <ArrowRightLeft className="mr-2 h-3.5 w-3.5" /> Move to space
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {SPACES.map((s) => (
                    <DropdownMenuItem
                      key={s}
                      onClick={() => {
                        actions.moveCollectionToSpace(collection.id, s);
                        void flushCloudSync();
                        toast.success(`Moved to ${s}`);
                      }}
                    >
                      {s}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>

              <DropdownMenuItem
                onClick={() => void openCollection()}
              >
                <ExternalLink className="mr-2 h-3.5 w-3.5" /> Open all
              </DropdownMenuItem>
              <DropdownMenuItem onClick={shareMarkdown}>
                <ArrowRightLeft className="mr-2 h-3.5 w-3.5" /> Share (copy markdown)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={exportJson}>
                <Download className="mr-2 h-3.5 w-3.5" /> Export
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onClick={() => {
                  actions.deleteCollection(collection.id);
                  void flushCloudSync();
                  toast("Collection deleted");
                }}
              >
                <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit title</DialogTitle>
          </DialogHeader>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenameOpen(false)}>Cancel</Button>
            <Button
              onClick={() => {
                actions.renameCollection(collection.id, name.trim() || collection.name);
                void flushCloudSync();
                setRenameOpen(false);
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={newTagOpen} onOpenChange={setNewTagOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New tag</DialogTitle>
          </DialogHeader>
          <Input
            placeholder="tag-name"
            value={newTag}
            onChange={(e) => setNewTag(e.target.value)}
            autoFocus
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNewTagOpen(false)}>Cancel</Button>
            <Button
              onClick={() => {
                actions.addTagToCollection(collection.id, newTag);
                void flushCloudSync();
                setNewTag("");
                setNewTagOpen(false);
              }}
            >
              Add tag
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!collection.collapsed && (
        <>
          {filteredLinks.length === 0 ? (
            <div className="m-4 border border-dashed border-border bg-background/30 p-6 text-center text-xs text-muted-foreground">
              No links yet — drag a tab here or click <Plus className="mx-1 inline h-3 w-3" /> to add one.
            </div>
          ) : (
            (() => {
              // Segment: pinned first, then grouped tabs, then loose.
              const pinnedLinks = filteredLinks.filter((l) => l.pinned);
              const rest = filteredLinks.filter((l) => !l.pinned);
              const groupOrder: string[] = [];
              const groupMap = new Map<string, typeof rest>();
              const loose: typeof rest = [];
              for (const l of rest) {
                if (l.groupId) {
                  if (!groupMap.has(l.groupId)) {
                    groupMap.set(l.groupId, []);
                    groupOrder.push(l.groupId);
                  }
                  groupMap.get(l.groupId)!.push(l);
                } else {
                  loose.push(l);
                }
              }
              const gridCls = view === "grid"
                ? "grid gap-2 sm:grid-cols-2 lg:grid-cols-3"
                : "flex flex-col gap-1.5";
              return (
                <div className={cn(view === "grid" ? "p-4" : "p-3", "space-y-3")}>
                  {pinnedLinks.length > 0 && (
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        <span aria-hidden>📌</span> Pinned
                      </div>
                      <div className={gridCls}>
                        {pinnedLinks.map((l) => (
                          <LinkCard key={l.id} collectionId={collection.id} link={l} view={view} />
                        ))}
                      </div>
                    </div>
                  )}
                  {groupOrder.map((gid) => {
                    const items = groupMap.get(gid)!;
                    const meta = items[0];
                    return (
                      <div key={gid}>
                        <div className="mb-1.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: meta.groupColor || "#64748b" }}
                          />
                          <span className="text-foreground/80">Group: {meta.groupTitle || "Untitled"}</span>
                          <span className="text-muted-foreground">· {items.length}</span>
                        </div>
                        <div className={gridCls}>
                          {items.map((l) => (
                            <LinkCard key={l.id} collectionId={collection.id} link={l} view={view} />
                          ))}
                        </div>
                      </div>
                    );
                  })}
                  {loose.length > 0 && (
                    <div>
                      {(pinnedLinks.length > 0 || groupOrder.length > 0) && (
                        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Other tabs</div>
                      )}
                      <div className={gridCls}>
                        {loose.map((l) => (
                          <LinkCard key={l.id} collectionId={collection.id} link={l} view={view} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </>
      )}
    </section>
  );
}
