import { useEffect, useState } from "react";
import { Check, Copy, Link2, Loader2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { actions } from "@/lib/tabnest-store";
import type { SavedSession } from "@/lib/tabnest-types";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";

type Props = {
  session: SavedSession | null;
  onClose: () => void;
};

export function ShareSessionDialog({ session, onClose }: Props) {
  const [showChecklist, setShowChecklist] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [allowClone, setAllowClone] = useState(true);
  const [busy, setBusy] = useState(false);
  const [shareId, setShareId] = useState<string | undefined>();

  useEffect(() => {
    if (!session) return;
    setShareId(session.shareId);
    setShowChecklist(!!session.shareSettings?.showChecklist);
    setShowNotes(!!session.shareSettings?.showNotes);
    setAllowClone(session.shareSettings?.allowClone ?? true);
  }, [session]);

  if (!session) return null;

  const link = shareId ? `${window.location.origin}/s/${shareId}` : "";

  const create = async () => {
    setBusy(true);
    try {
      const id = await actions.createShareLink(session.id, { allowClone, showChecklist, showNotes });
      setShareId(id);
      toast.success("Share link ready");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const updateSettings = async (patch: { allowClone?: boolean; showChecklist?: boolean; showNotes?: boolean }) => {
    try {
      await actions.updateShareSettings(session.id, patch);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const revoke = async () => {
    setBusy(true);
    try {
      await actions.revokeShareLink(session.id);
      setShareId(undefined);
      toast("Link revoked");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!session} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 className="h-4 w-4" /> Share session
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 text-sm">
          <p className="text-[12px] text-muted-foreground">
            Anyone with the link can view this session's tabs and open them in their browser. Your account stays private.
          </p>

          {shareId ? (
            <div className="flex items-center gap-2 rounded-md border border-border bg-surface/60 p-2">
              <input readOnly value={link} className="flex-1 truncate bg-transparent text-[12px] outline-none" />
              <Button
                size="sm"
                variant="outline"
                onClick={() => { navigator.clipboard?.writeText(link); toast.success("Copied"); }}
                className="gap-1.5"
              >
                <Copy className="h-3.5 w-3.5" /> Copy
              </Button>
            </div>
          ) : (
            <Button onClick={create} disabled={busy} className="w-full gap-1.5">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Create shareable link
            </Button>
          )}

          <div className="space-y-3 rounded-md border border-border p-3">
            <label className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[12px] font-medium">Allow clone to my TabNest</div>
                <div className="text-[11px] text-muted-foreground">Viewers can copy this session into their own account.</div>
              </div>
              <Switch checked={allowClone} onCheckedChange={(v) => { setAllowClone(v); if (shareId) void updateSettings({ allowClone: v }); }} />
            </label>
            <label className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[12px] font-medium">Include checklist</div>
                <div className="text-[11px] text-muted-foreground">Show your session checklist publicly.</div>
              </div>
              <Switch checked={showChecklist} onCheckedChange={(v) => { setShowChecklist(v); if (shareId) void updateSettings({ showChecklist: v }); }} />
            </label>
            <label className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[12px] font-medium">Include notes</div>
                <div className="text-[11px] text-muted-foreground">Show notes and description.</div>
              </div>
              <Switch checked={showNotes} onCheckedChange={(v) => { setShowNotes(v); if (shareId) void updateSettings({ showNotes: v }); }} />
            </label>
          </div>
        </div>

        <DialogFooter>
          {shareId && (
            <Button variant="outline" onClick={revoke} disabled={busy} className="gap-1.5">
              <ShieldOff className="h-3.5 w-3.5" /> Revoke link
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
