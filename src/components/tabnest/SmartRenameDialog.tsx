import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { actions, flushCloudSync } from "@/lib/tabnest-store";
import type { SavedSession } from "@/lib/tabnest-types";
import { smartRenameSession } from "@/lib/tabnest-ai.functions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Props = {
  session: SavedSession | null;
  onClose: () => void;
};

export function SmartRenameDialog({ session, onClose }: Props) {
  const [suggestion, setSuggestion] = useState<string>("");
  const [summary, setSummary] = useState<string>("");
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    if (!session) return;
    setLoading(true);
    try {
      const res = await smartRenameSession({
        data: {
          currentName: session.name,
          tabs: session.tabs.map((t) => ({ title: t.title ?? "", url: t.url })),
        },
      });
      setSuggestion(res.name);
      setSummary(res.summary ?? "");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Smart rename failed");
    } finally {
      setLoading(false);
    }
  };

  const apply = async () => {
    if (!session || !suggestion.trim()) return;
    actions.recordSmartRename(session.id, session.name, suggestion.trim());
    await flushCloudSync();
    toast.success("Renamed");
    onClose();
  };

  return (
    <Dialog open={!!session} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Smart rename
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="rounded-md border border-border bg-surface/50 p-2 text-[12px] text-muted-foreground">
            Current: <span className="text-foreground">{session?.name}</span>
          </div>

          {suggestion ? (
            <>
              <div>
                <div className="mb-1 text-[11px] font-medium text-muted-foreground">Suggested name</div>
                <Input value={suggestion} onChange={(e) => setSuggestion(e.target.value)} autoFocus />
              </div>
              {summary && (
                <div className="rounded-md border border-border bg-surface/40 p-2 text-[12px] text-muted-foreground">{summary}</div>
              )}
            </>
          ) : (
            <p className="text-[12px] text-muted-foreground">
              Analyze this session's tabs and suggest a clear name. This uses AI credits from your workspace.
            </p>
          )}
        </div>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {!suggestion ? (
            <Button onClick={generate} disabled={loading} className="gap-1.5">
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              Generate
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={generate} disabled={loading} className="gap-1.5">
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                Regenerate
              </Button>
              <Button onClick={apply}>Apply</Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
