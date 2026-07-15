import { useEffect, useState } from "react";
import { toast } from "sonner";
import { actions, flushCloudSync, useTabNest } from "@/lib/tabnest-store";
import type { OpenWindow, SessionType } from "@/lib/tabnest-types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { sendExtensionMessage } from "@/lib/tabnest-extension";
import { cn } from "@/lib/utils";

const ICONS = ["📑", "🔬", "💼", "🎨", "📚", "🎯", "🚀", "🧠", "🌙", "⚡", "🎬", "☕"];
const COLORS = ["#38BDF8", "#A78BFA", "#34D399", "#FBBF24", "#F97373", "#F472B6"];
const TYPES: SessionType[] = ["Research", "Client Work", "Design", "Content", "Learning", "Personal", "Temporary", "Other"];

type Props = {
  window: OpenWindow | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  closeTabsAfter?: boolean;
};

function suggestType(win: OpenWindow | null): SessionType {
  if (!win) return "Other";
  const domains = win.tabs.map((t) => t.url).join(" ");
  if (/youtube|vimeo|behance|dribbble|figma/.test(domains)) return "Design";
  if (/scholar|arxiv|wikipedia|research/.test(domains)) return "Research";
  if (/docs\.google|notion|linear|jira|slack/.test(domains)) return "Client Work";
  if (/coursera|udemy|khan|mdn/.test(domains)) return "Learning";
  return "Other";
}

export function SaveSessionDialog({ window: win, open, onOpenChange, closeTabsAfter }: Props) {
  const state = useTabNest();
  const [name, setName] = useState("");
  const [space, setSpace] = useState<string>(state.spaces[0]?.name ?? "Personal");
  const [icon, setIcon] = useState("📑");
  const [color, setColor] = useState("#38BDF8");
  const [type, setType] = useState<SessionType>("Other");
  const [tags, setTags] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!open || !win) return;
    const groupTitle = (win.tabGroups ?? win.groups ?? [])[0]?.title;
    setName(groupTitle || win.name);
    setType(suggestType(win));
    setIcon("📑");
    setColor("#38BDF8");
    setTags("");
    setDescription("");
  }, [open, win]);

  if (!win) return null;

  const submit = async () => {
    const session = actions.saveSession(win.id, name.trim() || win.name, {
      createCollection: false,
      meta: {
        icon,
        color,
        space,
        type,
        description: description.trim() || undefined,
        tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      },
    });
    if (!session) {
      toast("No regular browser tabs to save");
      return;
    }
    await flushCloudSync();
    if (closeTabsAfter) {
      window.postMessage(
        { __tabnest: true, from: "app", payload: { type: "closeTabs", tabIds: session.tabs.map((t) => t.id) } },
        window.location.origin,
      );
      // fire-and-forget via extension bridge
      await sendExtensionMessage({ type: "closeTabs", tabIds: session.tabs.map((t) => t.id) }, 2000).catch(() => {});
    }
    toast.success(`Saved “${session.name}”`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Save current session</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="grid h-11 w-11 place-items-center rounded-md border border-border text-[20px]" style={{ background: `${color}22` }}>
              {icon}
            </div>
            <Input
              placeholder="Session name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>

          <div>
            <div className="mb-1.5 text-[11px] text-muted-foreground">Icon</div>
            <div className="flex flex-wrap gap-1">
              {ICONS.map((i) => (
                <button
                  key={i}
                  onClick={() => setIcon(i)}
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-md text-[16px] hover:bg-surface-hover",
                    icon === i && "bg-surface-hover ring-1 ring-primary",
                  )}
                >
                  {i}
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
                  className={cn("h-6 w-6 rounded-full ring-2 ring-transparent hover:scale-110", color === c && "ring-primary")}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="mb-1.5 text-[11px] text-muted-foreground">Space</div>
              <select
                value={space}
                onChange={(e) => setSpace(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2 text-sm"
              >
                {state.spaces.map((s) => (
                  <option key={s.id} value={s.name}>{s.icon} {s.name}</option>
                ))}
              </select>
            </div>
            <div>
              <div className="mb-1.5 text-[11px] text-muted-foreground">Type</div>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as SessionType)}
                className="h-9 w-full rounded-md border border-border bg-surface px-2 text-sm"
              >
                {TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
          </div>

          <Input placeholder="Tags (comma separated)" value={tags} onChange={(e) => setTags(e.target.value)} />
          <Textarea placeholder="Description (optional)" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit}>Save session</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
