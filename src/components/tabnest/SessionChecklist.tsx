import { useState } from "react";
import { Check, Plus, X } from "lucide-react";
import { actions, flushCloudSync } from "@/lib/tabnest-store";
import type { SavedSession } from "@/lib/tabnest-types";
import { cn } from "@/lib/utils";

type Props = {
  session: SavedSession;
  readOnly?: boolean;
};

export function SessionChecklist({ session, readOnly }: Props) {
  const items = session.checklistItems ?? [];
  const [draft, setDraft] = useState("");

  const add = () => {
    const t = draft.trim();
    if (!t) return;
    actions.addChecklistItem(session.id, t);
    setDraft("");
    void flushCloudSync();
  };

  const done = items.filter((i) => i.done).length;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span>Checklist</span>
        {items.length > 0 && <span>{done}/{items.length}</span>}
      </div>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.id} className="group flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-surface-hover">
            <button
              disabled={readOnly}
              onClick={() => { actions.toggleChecklistItem(session.id, item.id); void flushCloudSync(); }}
              className={cn(
                "grid h-4 w-4 shrink-0 place-items-center rounded border text-[10px] transition-colors",
                item.done ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/60",
              )}
              aria-label={item.done ? "Mark not done" : "Mark done"}
            >
              {item.done && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
            </button>
            <span className={cn("flex-1 text-[12px]", item.done && "text-muted-foreground line-through")}>{item.text}</span>
            {!readOnly && (
              <button
                onClick={() => { actions.removeChecklistItem(session.id, item.id); void flushCloudSync(); }}
                className="opacity-0 transition-opacity group-hover:opacity-100"
                aria-label="Remove item"
              >
                <X className="h-3 w-3 text-muted-foreground hover:text-destructive" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {!readOnly && (
        <div className="flex items-center gap-1.5">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
            placeholder="Add a task…"
            className="flex-1 rounded-md border border-border bg-surface/60 px-2 py-1 text-[12px] outline-none focus:border-primary/60"
          />
          <button
            onClick={add}
            className="grid h-6 w-6 place-items-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground"
            aria-label="Add checklist item"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
