import { useState, type MouseEvent } from "react";
import { CheckSquare, Copy, ExternalLink, GripVertical, Link2, MoreHorizontal, Pencil, Pin, Sparkles, Star, Trash2, Layers, Files } from "lucide-react";
import { toast } from "sonner";
import { actions, flushCloudSync } from "@/lib/tabnest-store";
import { restoreGroupOnly, sessionSourceInfo } from "@/lib/tabnest-restore";
import type { SavedSession } from "@/lib/tabnest-types";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { SessionChecklist } from "./SessionChecklist";
import { LinkHealthPanel } from "./LinkHealthPanel";
import { ShareSessionDialog } from "./ShareSessionDialog";
import { SmartRenameDialog } from "./SmartRenameDialog";
import { cn } from "@/lib/utils";


type Props = {
  session: SavedSession;
  onPreview: (s: SavedSession) => void;
  onRename: (s: SavedSession) => void;
};

function timeAgo(ts?: number) {
  if (!ts) return "—";
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function SessionCard({ session, onPreview, onRename }: Props) {
  const info = sessionSourceInfo(session);
  const [expanded, setExpanded] = useState(false);
  const [busyGroup, setBusyGroup] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [smartOpen, setSmartOpen] = useState(false);
  const [showChecklist, setShowChecklist] = useState(false);

  const allTags = [...new Set([...(session.userTags ?? session.tags ?? []), ...(session.autoTags ?? [])])];
  const checklistTotal = session.checklistItems?.length ?? 0;
  const checklistDone = session.checklistItems?.filter((i) => i.done).length ?? 0;
  const brokenLinks = session.linkHealth
    ? Object.values(session.linkHealth).filter((h) => h.status === "broken").length
    : 0;
  const pinnedCount = info.tabs.filter((t) => t.pinned).length;
  const otherCount = info.tabs.filter((t) => !t.pinned && (typeof t.groupId !== "number" || !info.groups.some((g) => g.id === t.groupId))).length;

  const stop = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };

  const openGroup = async (e: MouseEvent, groupId: number, groupTitle: string) => {
    stop(e);
    setBusyGroup(groupId);
    try {
      const res = await restoreGroupOnly(session, groupId);
      if (res.blocked) toast("Restore already in progress");
      else if (res.urlCount === 0) toast("Group is empty");
      else toast.success(`Opened “${groupTitle || "Group"}”`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Group open failed");
    } finally {
      setBusyGroup(null);
    }
  };

  return (
    <>
    <article

      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-tabnest-session", session.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="group rounded-md border border-border bg-surface/40 transition-colors hover:bg-surface"
      style={session.color ? { borderLeft: `3px solid ${session.color}` } : undefined}
    >
      <div className="flex items-center gap-2 px-3 py-2.5">
        <GripVertical className="h-3.5 w-3.5 cursor-grab text-muted-foreground/50 opacity-0 transition-opacity group-hover:opacity-100" />

        <button
          onClick={() => setExpanded((v) => !v)}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-md text-[18px]"
          style={{ background: session.color ? `${session.color}22` : "var(--surface-hover)" }}
        >
          {session.icon ?? "📑"}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <button onClick={() => setExpanded((v) => !v)} className="truncate text-left text-[14px] font-medium text-foreground hover:text-primary">
              {session.name}
            </button>
            {session.starred && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />}
            <Badge variant="outline" className="border-border bg-transparent px-1.5 py-0 text-[9px] font-normal text-muted-foreground">
              Session
            </Badge>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-text">
            {session.space && <span>{session.space}</span>}
            <span className="flex items-center gap-1"><Pin className="h-3 w-3" /> {pinnedCount}</span>
            <span className="flex items-center gap-1"><Layers className="h-3 w-3" /> {info.groups.length}</span>
            <span className="flex items-center gap-1"><Files className="h-3 w-3" /> {otherCount}</span>
            {checklistTotal > 0 && (
              <span className="flex items-center gap-1"><CheckSquare className="h-3 w-3" /> {checklistDone}/{checklistTotal}</span>
            )}
            {brokenLinks > 0 && (
              <span className="flex items-center gap-1 text-destructive"><Link2 className="h-3 w-3" /> {brokenLinks} broken</span>
            )}
            <span>saved {timeAgo(session.updatedAt ?? session.createdAt)}</span>
            {session.lastOpenedAt && <span>· opened {timeAgo(session.lastOpenedAt)}</span>}
            {allTags.map((t) => (
              <span key={t} className="rounded bg-surface-hover px-1.5 py-0.5 text-[10px] text-muted-foreground">{t}</span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            onClick={(e) => { stop(e); onPreview(session); }}
            title="Preview / open"
            className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-primary"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={(e) => { stop(e); actions.toggleSessionStar(session.id); void flushCloudSync(); }}
            title={session.starred ? "Unstar" : "Star"}
            className={cn("grid h-7 w-7 place-items-center rounded-md hover:bg-surface-hover", session.starred ? "text-amber-400" : "text-muted-foreground hover:text-amber-400")}
          >
            <Star className={cn("h-3.5 w-3.5", session.starred && "fill-amber-400")} />
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button onClick={stop} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground">
                <MoreHorizontal className="h-3.5 w-3.5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => onRename(session)}>
                <Pencil className="mr-2 h-3.5 w-3.5" /> Rename
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setSmartOpen(true); }}>
                <Sparkles className="mr-2 h-3.5 w-3.5" /> Smart rename
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setShowChecklist((v) => !v); setExpanded(true); }}>
                <CheckSquare className="mr-2 h-3.5 w-3.5" /> {showChecklist ? "Hide" : "Show"} checklist
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={(e) => { e.preventDefault(); setShareOpen(true); }}>
                <Link2 className="mr-2 h-3.5 w-3.5" /> Share…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={() => {
                  navigator.clipboard?.writeText(session.tabs.map((t) => t.url).join("\n"));
                  toast.success("URLs copied");
                }}
              >
                <Copy className="mr-2 h-3.5 w-3.5" /> Copy URLs
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => { actions.archiveSession(session.id); void flushCloudSync(); toast("Archived"); }}>
                Archive
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={(e) => { e.preventDefault(); setConfirmDelete(true); }}
              >
                <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete permanently
              </DropdownMenuItem>

            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-border px-3 py-2.5">
          {session.description && (
            <p className="mb-2 text-[12px] text-muted-foreground">{session.description}</p>
          )}
          <div className="mb-2 flex flex-wrap gap-1.5">
            {info.groups.map((g) => (
              <button
                key={g.id}
                onClick={(e) => void openGroup(e, g.id, g.title ?? "")}
                disabled={busyGroup !== null}
                className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-[11px] font-medium hover:bg-surface-hover disabled:opacity-50"
              >
                <span className="h-2 w-2 rounded-full" style={{ background: g.color || "#64748b" }} />
                <span>Open: {g.title || "Group"}</span>
                <span className="text-muted-foreground">
                  · {info.tabs.filter((t) => !t.pinned && t.groupId === g.id).length}
                </span>
              </button>
            ))}
          </div>

          <div className="grid gap-1 text-[11px]">
            {pinnedCount > 0 && (
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Pinned · {pinnedCount}</div>
            )}
            {info.groups.map((g) => (
              <div key={g.id} className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Group: {g.title || "Untitled"} · {info.tabs.filter((t) => !t.pinned && t.groupId === g.id).length}
              </div>
            ))}
            {otherCount > 0 && (
              <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Other tabs · {otherCount}</div>
            )}
          </div>

          {showChecklist && (
            <div className="mt-3 border-t border-border pt-3">
              <SessionChecklist session={session} />
            </div>
          )}
          {(session.linkHealth && Object.keys(session.linkHealth).length > 0) && (
            <div className="mt-3 border-t border-border pt-3">
              <LinkHealthPanel session={session} />
            </div>
          )}
        </div>
      )}
    </article>

    <ShareSessionDialog session={shareOpen ? session : null} onClose={() => setShareOpen(false)} />
    <SmartRenameDialog session={smartOpen ? session : null} onClose={() => setSmartOpen(false)} />



    <AlertDialog open={confirmDelete} onOpenChange={(v) => !deleting && setConfirmDelete(v)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{session.name}” permanently?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the saved session and all its tabs. This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={deleting}
            onClick={async (e) => {
              e.preventDefault();
              setDeleting(true);
              try {
                await actions.deleteSessionAsync(session.id);
                toast.success("Session deleted");
                setConfirmDelete(false);
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "Failed to delete session");
              } finally {
                setDeleting(false);
              }
            }}
          >
            {deleting ? "Deleting…" : "Delete permanently"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </>
  );
}

