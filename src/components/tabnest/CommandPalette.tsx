import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Bookmark, Folder, Layers, Settings, Star, Plus, ExternalLink } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { useTabNest } from "@/lib/tabnest-store";
import { restoreSession } from "@/lib/tabnest-restore";
import { toast } from "sonner";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const state = useTabNest();
  const navigate = useNavigate();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const go = (to: string) => {
    setOpen(false);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    navigate({ to } as any);
  };

  const tabs = state.collections.flatMap((c) =>
    c.links.map((l) => ({ c, l })),
  );

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Search sessions, collections, tabs, spaces…" />
      <CommandList>
        <CommandEmpty>No results</CommandEmpty>

        <CommandGroup heading="Quick actions">
          <CommandItem onSelect={() => go("/sessions")}>
            <Bookmark className="mr-2 h-4 w-4" /> Go to Sessions
          </CommandItem>
          <CommandItem onSelect={() => go("/")}>
            <Folder className="mr-2 h-4 w-4" /> Go to Collections
          </CommandItem>
          <CommandItem onSelect={() => go("/open-tabs")}>
            <ExternalLink className="mr-2 h-4 w-4" /> Open tabs
          </CommandItem>
          <CommandItem onSelect={() => go("/starred")}>
            <Star className="mr-2 h-4 w-4" /> Starred
          </CommandItem>
          <CommandItem onSelect={() => go("/settings")}>
            <Settings className="mr-2 h-4 w-4" /> Settings
          </CommandItem>
        </CommandGroup>

        {state.sessions.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Sessions">
              {state.sessions.slice(0, 20).map((s) => (
                <CommandItem
                  key={s.id}
                  value={`session ${s.name} ${s.tags?.join(" ") ?? ""}`}
                  onSelect={async () => {
                    setOpen(false);
                    try {
                      const res = await restoreSession(s);
                      if (!res.blocked) toast.success(`Opened “${s.name}”`);
                    } catch (e) {
                      toast.error(e instanceof Error ? e.message : "Open failed");
                    }
                  }}
                >
                  <span className="mr-2 text-[15px]">{s.icon ?? "📑"}</span>
                  <span className="flex-1 truncate">{s.name}</span>
                  <span className="ml-2 text-[10px] uppercase text-muted-foreground">Session</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {state.collections.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Collections">
              {state.collections.slice(0, 20).map((c) => (
                <CommandItem
                  key={c.id}
                  value={`collection ${c.name}`}
                  onSelect={() => go(`/collections/${c.id}`)}
                >
                  <Folder className="mr-2 h-4 w-4" />
                  <span className="flex-1 truncate">{c.name}</span>
                  <span className="ml-2 text-[10px] uppercase text-muted-foreground">{c.links.length}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {state.spaces.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Spaces">
              {state.spaces.map((sp) => (
                <CommandItem
                  key={sp.id}
                  value={`space ${sp.name}`}
                  onSelect={() => {
                    setOpen(false);
                    // eslint-disable-next-line @typescript-eslint/no-require-imports
                    import("@/lib/tabnest-store").then((m) => m.actions.setActiveSpace(sp.name));
                    go("/");
                  }}
                >
                  <span className="mr-2">{sp.icon ?? "•"}</span>
                  <span className="flex-1 truncate">{sp.name}</span>
                </CommandItem>
              ))}
              <CommandItem onSelect={() => go("/settings")}>
                <Plus className="mr-2 h-4 w-4" /> Create new space…
              </CommandItem>
            </CommandGroup>
          </>
        )}

        {tabs.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Saved tabs">
              {tabs.slice(0, 30).map(({ c, l }) => (
                <CommandItem
                  key={l.id}
                  value={`tab ${l.title} ${l.url}`}
                  onSelect={() => {
                    setOpen(false);
                    window.open(l.url, "_blank", "noopener,noreferrer");
                  }}
                >
                  <Layers className="mr-2 h-4 w-4" />
                  <span className="flex-1 truncate">{l.title}</span>
                  <span className="ml-2 truncate text-[10px] text-muted-foreground">{c.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
