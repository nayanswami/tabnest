import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ChevronsDownUp,
  ChevronsUpDown,
  Filter,
  LayoutGrid,
  List,
  MoveHorizontal,
  Search as SearchIcon,
} from "lucide-react";
import { AppShell } from "@/components/tabnest/AppShell";
import { CollectionSection } from "@/components/tabnest/CollectionSection";
import { AddCollectionDialog } from "@/components/tabnest/AddCollectionDialog";
import { SpaceTabs } from "@/components/tabnest/SpaceTabs";
import { actions, useTabNest } from "@/lib/tabnest-store";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/")({
  head: () => ({
    meta: [
      { title: "TabNest — Calm workspace for browser sessions" },
      {
        name: "description",
        content: "TabNest is a Notion-style tab workspace. Save browser sessions with pinned tabs and Chrome tab groups, organize with spaces, and restore in one click.",
      },
      { property: "og:title", content: "TabNest — Calm workspace for browser sessions" },
      { property: "og:description", content: "Save, organize, and restore browser sessions with pinned tabs and Chrome tab groups." },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const state = useTabNest();
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [dragMode, setDragMode] = useState(true);
  const [tagFilter, setTagFilter] = useState<string[]>([]);

  const allTags = useMemo(
    () => Array.from(new Set(state.collections.flatMap((c) => c.tags))).sort(),
    [state.collections],
  );

  const visibleCollections = state.collections.filter((c) => {
    if (state.activeSpace !== "All" && c.space !== state.activeSpace) return false;
    if (tagFilter.length && !c.tags.some((t) => tagFilter.includes(t))) return false;
    return true;
  });

  return (
    <AppShell search={search} onSearch={setSearch}>
      <div className="min-h-full">
        {/* Breadcrumb / header */}
        <header className="flex h-11 items-center justify-between border-b border-border px-6">
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span className="text-foreground">Collections</span>
            <span>·</span>
            <span>{visibleCollections.length}</span>
            {state.activeSpace !== "All" && (
              <>
                <span>·</span>
                <span>{state.activeSpace}</span>
              </>
            )}
          </div>
          <AddCollectionDialog triggerLabel="Add collection" />
        </header>

        {/* Space tabs row */}
        <div className="border-b border-border px-4">
          <SpaceTabs />
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center gap-0.5 border-b border-border px-4 py-1.5">
          <button
            onClick={() => setDragMode((v) => !v)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors",
              dragMode ? "text-foreground bg-surface-hover" : "text-muted-foreground hover:text-foreground hover:bg-surface-hover",
            )}
          >
            <MoveHorizontal className="h-3.5 w-3.5" />
            Drag & drop
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground">
                <Filter className="h-3.5 w-3.5" />
                Tags {tagFilter.length > 0 && `· ${tagFilter.length}`}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-72 w-52 overflow-auto">
              <DropdownMenuLabel>Filter by tag</DropdownMenuLabel>
              {allTags.length === 0 && (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">No tags yet</div>
              )}
              {allTags.map((t) => (
                <DropdownMenuCheckboxItem
                  key={t}
                  checked={tagFilter.includes(t)}
                  onCheckedChange={(v) =>
                    setTagFilter((prev) => (v ? [...prev, t] : prev.filter((x) => x !== t)))
                  }
                >
                  {t}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground">
                {view === "grid" ? <LayoutGrid className="h-3.5 w-3.5" /> : <List className="h-3.5 w-3.5" />}
                View
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-40">
              <DropdownMenuCheckboxItem checked={view === "grid"} onCheckedChange={() => setView("grid")}>Grid</DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={view === "list"} onCheckedChange={() => setView("list")}>List</DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="mx-1 h-4 w-px bg-border" />

          <button
            onClick={() => actions.setAllCollapsed(false)}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground"
          >
            <ChevronsUpDown className="h-3.5 w-3.5" /> Expand
          </button>
          <button
            onClick={() => actions.setAllCollapsed(true)}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground"
          >
            <ChevronsDownUp className="h-3.5 w-3.5" /> Collapse
          </button>
        </div>

        <div className="px-6 py-5">
          {visibleCollections.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-surface/30 p-14 text-center">
              <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-surface text-muted-text">
                <SearchIcon className="h-4 w-4" />
              </div>
              <div className="text-[14px] font-medium text-foreground">No collections here</div>
              <p className="mx-auto mt-1 max-w-sm text-[12px] text-muted-foreground">
                Create your first collection, or save a browser session from the Open tabs panel.
              </p>
              <div className="mt-4 inline-block">
                <AddCollectionDialog triggerLabel="Create collection" />
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {visibleCollections.map((c) => (
                <CollectionSection key={c.id} collection={c} view={view} search={search} />
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
