import { useEffect, useState, type ReactNode } from "react";
import { Menu, X } from "lucide-react";
import { Sidebar } from "./Sidebar";
import { RightPanel } from "./RightPanel";
import { CommandPalette } from "./CommandPalette";
import { cn } from "@/lib/utils";

type Props = {
  children: ReactNode;
  search: string;
  onSearch: (v: string) => void;
  showRightPanel?: boolean;
};

export function AppShell({ children, search, onSearch, showRightPanel = true }: Props) {
  const [leftOpen, setLeftOpen] = useState(false);
  const [rightOpen, setRightOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex items-center justify-between border-b border-border bg-sidebar px-3 py-2 lg:hidden">
        <button onClick={() => setLeftOpen(true)} className="grid h-8 w-8 place-items-center rounded-md text-muted-foreground hover:bg-surface-hover">
          <Menu className="h-4 w-4" />
        </button>
        <span className="text-sm font-semibold">TabNest</span>
        {showRightPanel ? (
          <button onClick={() => setRightOpen(true)} className="text-xs text-primary">
            Open tabs
          </button>
        ) : (
          <span />
        )}
      </div>

      {/* Left */}
      <div className="hidden lg:block">
        <Sidebar search={search} onSearch={onSearch} />
      </div>
      {leftOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setLeftOpen(false)} />
          <div className="absolute left-0 top-0 h-full">
            <Sidebar search={search} onSearch={onSearch} />
          </div>
        </div>
      )}

      <main className={cn("scrollbar-thin flex-1 overflow-y-auto pt-12 lg:pt-0")}>{children}</main>

      {showRightPanel && (
        <>
          <div className="hidden xl:block">
            <RightPanel />
          </div>
          {rightOpen && (
            <div className="fixed inset-0 z-40 xl:hidden">
              <div className="absolute inset-0 bg-black/50" onClick={() => setRightOpen(false)} />
              <div className="absolute right-0 top-0 h-full">
                <button
                  onClick={() => setRightOpen(false)}
                  className="absolute -left-10 top-3 grid h-8 w-8 place-items-center rounded-md bg-sidebar text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
                <RightPanel />
              </div>
            </div>
          )}
        </>
      )}

      <CommandPalette />
    </div>
  );
}
