import { useState } from "react";
import { Plus } from "lucide-react";
import { actions, useTabNest } from "@/lib/tabnest-store";
import { cn } from "@/lib/utils";
import { SpaceEditorDialog } from "./SpaceEditorDialog";

export function SpaceTabs() {
  const state = useTabNest();
  const [editorOpen, setEditorOpen] = useState(false);
  const active = state.activeSpace;
  const spaces = [...state.spaces].filter((s) => !s.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  return (
    <div className="scrollbar-thin flex items-center gap-1 overflow-x-auto py-1">
      <button
        onClick={() => actions.setActiveSpace("All")}
        className={cn(
          "flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors",
          active === "All"
            ? "bg-surface-hover text-foreground"
            : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
        )}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/60" />
        All
      </button>
      {spaces.map((s) => (
        <button
          key={s.id}
          onClick={() => actions.setActiveSpace(s.name)}
          className={cn(
            "group flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors",
            active === s.name
              ? "bg-surface-hover text-foreground"
              : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
          )}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color ?? "#737987" }} />
          {s.name}
        </button>
      ))}
      <button
        onClick={() => setEditorOpen(true)}
        title="Add space"
        className="ml-1 grid h-7 w-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
      <SpaceEditorDialog open={editorOpen} onOpenChange={setEditorOpen} />
    </div>
  );
}
