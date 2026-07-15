import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { actions, useTabNest } from "@/lib/tabnest-store";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const EMOJIS = ["🌱", "💼", "🔬", "🎨", "📚", "🚀", "🧠", "🎯", "🏗️", "🎬", "📷", "🍿", "🧪", "☕", "🌙", "⚡"];
const COLORS = ["#38BDF8", "#A78BFA", "#34D399", "#FBBF24", "#F97373", "#F472B6", "#818CF8", "#F59E0B", "#10B981"];

export function SpaceEditorDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const state = useTabNest();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("🌱");
  const [color, setColor] = useState("#38BDF8");

  const reset = () => {
    setEditingId(null);
    setName("");
    setIcon("🌱");
    setColor("#38BDF8");
  };

  const save = () => {
    if (!name.trim()) return;
    if (editingId) {
      actions.updateSpace(editingId, { name: name.trim(), icon, color });
      toast.success("Space updated");
    } else {
      actions.addSpace({ name: name.trim(), icon, color });
      toast.success("Space created");
    }
    reset();
  };

  const startEdit = (id: string) => {
    const sp = state.spaces.find((s) => s.id === id);
    if (!sp) return;
    setEditingId(id);
    setName(sp.name);
    setIcon(sp.icon ?? "🌱");
    setColor(sp.color ?? "#38BDF8");
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editingId ? "Edit space" : "Manage spaces"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="max-h-52 space-y-1 overflow-auto">
            {state.spaces.map((s) => (
              <div
                key={s.id}
                className="flex items-center gap-2 rounded-md border border-border bg-surface/60 px-2 py-1.5"
              >
                <span className="text-[15px]">{s.icon ?? "•"}</span>
                <span className="h-2 w-2 rounded-full" style={{ background: s.color ?? "#A0A7B8" }} />
                <button
                  className="flex-1 text-left text-sm hover:text-primary"
                  onClick={() => startEdit(s.id)}
                >
                  {s.name}
                </button>
                <button
                  onClick={() => {
                    if (confirm(`Delete space "${s.name}"? Items in this space stay put.`)) {
                      actions.deleteSpace(s.id);
                    }
                  }}
                  className="grid h-6 w-6 place-items-center text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-3 border-t border-border pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {editingId ? "Edit space" : "New space"}
            </div>
            <Input
              placeholder="Space name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
            <div>
              <div className="mb-1.5 text-[11px] text-muted-foreground">Icon</div>
              <div className="flex flex-wrap gap-1.5">
                {EMOJIS.map((e) => (
                  <button
                    key={e}
                    onClick={() => setIcon(e)}
                    className={cn(
                      "grid h-8 w-8 place-items-center rounded-md text-[16px] hover:bg-surface-hover",
                      icon === e && "bg-surface-hover ring-1 ring-primary",
                    )}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[11px] text-muted-foreground">Color</div>
              <div className="flex flex-wrap gap-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    onClick={() => setColor(c)}
                    className={cn(
                      "h-6 w-6 rounded-full ring-2 ring-transparent transition-all hover:scale-110",
                      color === c && "ring-primary",
                    )}
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              {editingId && (
                <Button variant="ghost" size="sm" onClick={reset}>Cancel</Button>
              )}
              <Button size="sm" onClick={save} disabled={!name.trim()}>
                {editingId ? "Save" : "Add space"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
