import { useEffect, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Archive,
  Bookmark,
  ChevronDown,
  Clock,
  ExternalLink,
  Folder,
  LayoutDashboard,
  LogOut,
  Search,
  Settings,
  Star,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { actions, useTabNest } from "@/lib/tabnest-store";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

type Props = { search: string; onSearch: (v: string) => void };

const nav = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/sessions", label: "Sessions", icon: Bookmark },
  { to: "/", label: "Collections", icon: Folder },
  { to: "/open-tabs", label: "Open tabs", icon: ExternalLink },
  { to: "/starred", label: "Starred", icon: Star },
  { to: "/recent", label: "Recent", icon: Clock },
  { to: "/archived", label: "Archive", icon: Archive },
] as const;

export function Sidebar({ search, onSearch }: Props) {
  const state = useTabNest();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_, s) => setEmail(s?.user?.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth" });
  };

  const spaces = [...state.spaces].filter((s) => !s.archived).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      {/* Workspace */}
      <div className="flex items-center gap-2 px-3 py-3">
        <div className="grid h-6 w-6 place-items-center rounded-md bg-surface-hover text-foreground">
          <Bookmark className="h-3.5 w-3.5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">TabNest</div>
          <div className="truncate text-[10px] text-muted-text">workspace</div>
        </div>
        <ChevronDown className="h-3.5 w-3.5 text-muted-text" />
      </div>

      {/* Search */}
      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-text" />
          <Input
            value={search}
            onChange={(e) => onSearch(e.target.value)}
            placeholder="Search"
            className="h-7 rounded-md border-transparent bg-surface/60 pl-7 pr-10 text-[12px] placeholder:text-muted-text focus-visible:ring-1"
          />
          <kbd className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 rounded border border-border bg-background/60 px-1 py-0.5 text-[9px] text-muted-text">
            ⌘K
          </kbd>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex flex-col gap-px px-2 py-1">
        {nav.map((item, i) => {
          const Icon = item.icon;
          const isSessions = item.to === "/sessions";
          const isCollections = item.label === "Collections";
          const active =
            (isSessions && pathname === "/sessions") ||
            (isCollections && pathname === "/") ||
            (!isSessions && !isCollections && pathname === item.to);
          return (
            <Link
              key={i}
              to={item.to}
              className={cn(
                "group flex items-center gap-2 rounded-md px-2 py-1 text-[13px] transition-colors",
                active
                  ? "bg-sidebar-accent text-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
              )}
            >
              <Icon className={cn("h-3.5 w-3.5", active ? "text-foreground" : "text-muted-text")} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Spaces */}
      <div className="mt-3 px-2">
        <div className="mb-1 flex items-center justify-between px-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-text">Spaces</span>
        </div>
        <div className="flex flex-col gap-px">
          <button
            onClick={() => actions.setActiveSpace("All")}
            className={cn(
              "flex items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] transition-colors",
              state.activeSpace === "All"
                ? "bg-sidebar-accent text-foreground"
                : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
            )}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-muted-text" />
            All
          </button>
          {spaces.map((s) => (
            <button
              key={s.id}
              onClick={() => actions.setActiveSpace(s.name)}
              className={cn(
                "flex items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] transition-colors",
                state.activeSpace === s.name
                  ? "bg-sidebar-accent text-foreground"
                  : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground",
              )}
              style={state.activeSpace === s.name && s.color ? { borderLeft: `2px solid ${s.color}`, paddingLeft: "6px" } : undefined}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color ?? "#737987" }} />
              <span className="truncate">{s.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1" />

      {/* Footer */}
      <div className="border-t border-sidebar-border px-2 py-2">
        <Link
          to="/settings"
          className="flex items-center gap-2 rounded-md px-2 py-1 text-[13px] text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground"
        >
          <Settings className="h-3.5 w-3.5 text-muted-text" />
          Settings
        </Link>
        <div className="mt-1 flex items-center gap-2 rounded-md px-2 py-1.5">
          <div className="grid h-6 w-6 place-items-center rounded-full bg-surface text-[10px] font-semibold text-foreground">
            {(email ?? "?").slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11px] font-medium text-foreground">{email ?? "Signed in"}</div>
            <div className="flex items-center gap-1 text-[10px] text-muted-text">
              <span className={cn("h-1.5 w-1.5 rounded-full", state.extensionConnected ? "bg-emerald-400" : "bg-muted-text")} />
              {state.extensionConnected ? "Extension live" : "Extension offline"}
            </div>
          </div>
          <button
            onClick={signOut}
            title="Sign out"
            className="grid h-6 w-6 place-items-center rounded-md text-muted-text hover:bg-surface-hover hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
}
