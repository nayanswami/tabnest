import { useEffect, useMemo, useState } from "react";
import { Pin, Layers, Files } from "lucide-react";
import { toast } from "sonner";
import type { SavedSession } from "@/lib/tabnest-types";
import { restoreSessionSelection, sessionSourceInfo } from "@/lib/tabnest-restore";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { actions } from "@/lib/tabnest-store";

type Props = {
  session: SavedSession | null;
  onClose: () => void;
};

export function SessionPreviewDialog({ session, onClose }: Props) {
  const info = useMemo(() => (session ? sessionSourceInfo(session) : null), [session]);
  const [includePinned, setIncludePinned] = useState(true);
  const [includeOthers, setIncludeOthers] = useState(true);
  const [groupIds, setGroupIds] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!info) return;
    setIncludePinned(true);
    setIncludeOthers(true);
    setGroupIds(new Set(info.groups.map((g) => g.id)));
  }, [session, info]);

  if (!session || !info) return null;

  const pinnedCount = info.tabs.filter((t) => t.pinned).length;
  const otherCount = info.tabs.filter((t) => !t.pinned && (typeof t.groupId !== "number" || !info.groups.some((g) => g.id === t.groupId))).length;

  const toggleGroup = (id: number) =>
    setGroupIds((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const openFull = async () => {
    setBusy(true);
    try {
      const res = await restoreSessionSelection(session, { includePinned: true, includeOthers: true, groupIds: new Set(info.groups.map((g) => g.id)) });
      if (res.blocked) toast("Restore already in progress");
      else toast.success("Session restored");
      actions.markSessionOpened(session.id);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Restore failed");
    } finally {
      setBusy(false);
    }
  };

  const openSelected = async () => {
    setBusy(true);
    try {
      const res = await restoreSessionSelection(session, { includePinned, includeOthers, groupIds });
      if (res.blocked) toast("Restore already in progress");
      else if (res.urlCount === 0) toast("Nothing selected");
      else toast.success(`Opened ${res.urlCount} tab${res.urlCount === 1 ? "" : "s"}`);
      actions.markSessionOpened(session.id);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Restore failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!session} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="text-[18px]">{session.icon ?? "📑"}</span>
            <span className="truncate">{session.name}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-3 gap-2 border border-border bg-surface/40 p-2 text-center">
            <div>
              <div className="text-[11px] uppercase text-muted-foreground">Pinned</div>
              <div className="text-base font-semibold">{pinnedCount}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-muted-foreground">Groups</div>
              <div className="text-base font-semibold">{info.groups.length}</div>
            </div>
            <div>
              <div className="text-[11px] uppercase text-muted-foreground">Other</div>
              <div className="text-base font-semibold">{otherCount}</div>
            </div>
          </div>

          <div className="space-y-2">
            {pinnedCount > 0 && (
              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2 hover:bg-surface-hover">
                <Checkbox checked={includePinned} onCheckedChange={(v) => setIncludePinned(!!v)} />
                <Pin className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="flex-1">Pinned tabs</span>
                <span className="text-xs text-muted-foreground">{pinnedCount}</span>
              </label>
            )}
            {info.groups.map((g) => {
              const count = info.tabs.filter((t) => !t.pinned && t.groupId === g.id).length;
              return (
                <label key={g.id} className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2 hover:bg-surface-hover">
                  <Checkbox checked={groupIds.has(g.id)} onCheckedChange={() => toggleGroup(g.id)} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: g.color || "#64748b" }} />
                  <Layers className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="flex-1 truncate">Group: {g.title || "Untitled"}</span>
                  <span className="text-xs text-muted-foreground">{count}</span>
                </label>
              );
            })}
            {otherCount > 0 && (
              <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border p-2 hover:bg-surface-hover">
                <Checkbox checked={includeOthers} onCheckedChange={(v) => setIncludeOthers(!!v)} />
                <Files className="h-3.5 w-3.5 text-muted-foreground" />
                <span className="flex-1">Other tabs</span>
                <span className="text-xs text-muted-foreground">{otherCount}</span>
              </label>
            )}
          </div>
        </div>

        <DialogFooter className="gap-1.5 sm:gap-1.5">
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant="outline" onClick={openSelected} disabled={busy}>Open selected</Button>
          <Button onClick={openFull} disabled={busy}>Open full session</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
