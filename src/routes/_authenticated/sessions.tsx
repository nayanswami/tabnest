import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bookmark, Filter, Save } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/tabnest/AppShell";
import { SpaceTabs } from "@/components/tabnest/SpaceTabs";
import { SessionCard } from "@/components/tabnest/SessionCard";
import { SessionPreviewDialog } from "@/components/tabnest/SessionPreviewDialog";
import { SaveSessionDialog } from "@/components/tabnest/SaveSessionDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { actions, flushCloudSync, useTabNest } from "@/lib/tabnest-store";
import type { SavedSession, SessionType } from "@/lib/tabnest-types";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/sessions")({
  head: () => ({
    meta: [
      { title: "Sessions — TabNest" },
      { name: "description", content: "Your saved browser sessions with pinned tabs, Chrome tab groups, and one-click restore." },
    ],
  }),
  component: SessionsPage,
});

const TYPES: SessionType[] = ["Research", "Client Work", "Design", "Content", "Learning", "Personal", "Temporary", "Other"];

function SessionsPage() {
  const state = useTabNest();
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState<SavedSession | null>(null);
  const [renaming, setRenaming] = useState<SavedSession | null>(null);
  const [renameText, setRenameText] = useState("");
  const [typeFilter, setTypeFilter] = useState<SessionType[]>([]);
  const [showArchived, setShowArchived] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);

  const currentWindow = useMemo(
    () => state.windows.find((w) => w.focused) ?? state.windows[0] ?? null,
    [state.windows],
  );

  const sessions = state.sessions
    .filter((s) => (showArchived ? true : !s.archived))
    .filter((s) => (state.activeSpace === "All" ? true : s.space === state.activeSpace))
    .filter((s) => (typeFilter.length === 0 ? true : s.type && typeFilter.includes(s.type)))
    .filter((s) => (search.trim() ? s.name.toLowerCase().includes(search.toLowerCase()) : true));

  const starred = sessions.filter((s) => s.starred);
  const rest = sessions.filter((s) => !s.starred);

  return (
    <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
      <div className="min-h-full">
        <header className="flex h-11 items-center justify-between border-b border-border px-6">
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span className="text-foreground">Sessions</span>
            <span>·</span>
            <span>{sessions.length}</span>
          </div>
          <Button
            size="sm"
            onClick={() => {
              if (!currentWindow) {
                toast("No browser window detected. Install/enable the extension.");
                return;
              }
              setSaveOpen(true);
            }}
            className="gap-1.5"
          >
            <Save className="h-3.5 w-3.5" /> Save current session
          </Button>
        </header>

        <div className="border-b border-border px-4">
          <SpaceTabs />
        </div>

        <div className="flex flex-wrap items-center gap-1 border-b border-border px-4 py-1.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-hover hover:text-foreground">
                <Filter className="h-3.5 w-3.5" />
                Type {typeFilter.length > 0 && `· ${typeFilter.length}`}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              <DropdownMenuLabel>Session type</DropdownMenuLabel>
              {TYPES.map((t) => (
                <DropdownMenuCheckboxItem
                  key={t}
                  checked={typeFilter.includes(t)}
                  onCheckedChange={(v) => setTypeFilter((p) => (v ? [...p, t] : p.filter((x) => x !== t)))}
                >
                  {t}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            onClick={() => setShowArchived((v) => !v)}
            className={cn(
              "rounded-md px-2.5 py-1 text-[11px] font-medium",
              showArchived ? "bg-surface-hover text-foreground" : "text-muted-foreground hover:bg-surface-hover hover:text-foreground",
            )}
          >
            {showArchived ? "Hiding archive off" : "Show archived"}
          </button>
        </div>

        <div className="mx-auto max-w-4xl px-6 py-5">
          {sessions.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-surface/30 p-14 text-center">
              <div className="mx-auto mb-3 grid h-10 w-10 place-items-center rounded-full bg-surface text-muted-text">
                <Bookmark className="h-4 w-4" />
              </div>
              <div className="text-[14px] font-medium text-foreground">No sessions saved yet</div>
              <p className="mx-auto mt-1 max-w-sm text-[12px] text-muted-foreground">
                Save your current browser window as a session and restore it anytime — pinned tabs and groups preserved.
              </p>
              <div className="mt-4">
                <Button size="sm" onClick={() => currentWindow && setSaveOpen(true)} className="gap-1.5">
                  <Save className="h-3.5 w-3.5" /> Save current session
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {starred.length > 0 && (
                <section>
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-text">Starred</div>
                  <div className="space-y-1.5">
                    {starred.map((s) => (
                      <SessionCard
                        key={s.id}
                        session={s}
                        onPreview={(sess) => setPreview(sess)}
                        onRename={(sess) => { setRenaming(sess); setRenameText(sess.name); }}
                      />
                    ))}
                  </div>
                </section>
              )}
              <section>
                {starred.length > 0 && (
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-text">All sessions</div>
                )}
                <div className="space-y-1.5">
                  {rest.map((s) => (
                    <SessionCard
                      key={s.id}
                      session={s}
                      onPreview={(sess) => setPreview(sess)}
                      onRename={(sess) => { setRenaming(sess); setRenameText(sess.name); }}
                    />
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      <SessionPreviewDialog session={preview} onClose={() => setPreview(null)} />
      <SaveSessionDialog window={currentWindow} open={saveOpen} onOpenChange={setSaveOpen} />

      <Dialog open={renaming !== null} onOpenChange={(v) => !v && setRenaming(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename session</DialogTitle>
          </DialogHeader>
          <Input value={renameText} onChange={(e) => setRenameText(e.target.value)} autoFocus />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRenaming(null)}>Cancel</Button>
            <Button
              onClick={async () => {
                if (renaming) actions.renameSession(renaming.id, renameText);
                await flushCloudSync();
                setRenaming(null);
                toast.success("Renamed");
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
