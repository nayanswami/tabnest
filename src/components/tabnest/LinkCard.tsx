import { Copy, ExternalLink, GripVertical, MoreHorizontal, Star, Trash2, ArrowRightLeft } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from "@/components/ui/dropdown-menu";
import { actions, domainFor, flushCloudSync, useTabNest } from "@/lib/tabnest-store";
import type { SavedLink } from "@/lib/tabnest-types";
import { cn } from "@/lib/utils";

type Props = {
  collectionId: string;
  link: SavedLink;
  view: "grid" | "list";
};

export function LinkCard({ collectionId, link, view }: Props) {
  const state = useTabNest();

  const openTab = () => {
    toast("Opening tab…", { description: link.title });
    window.open(link.url, "_blank", "noopener,noreferrer");
  };
  const copy = () => {
    navigator.clipboard?.writeText(link.url);
    toast.success("Link copied");
  };
  const del = () => {
    actions.deleteLink(collectionId, link.id);
    void flushCloudSync();
    toast("Link deleted");
  };
  const star = () => {
    actions.toggleStar(collectionId, link.id);
    void flushCloudSync();
  };

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-tabnest-link", JSON.stringify({ collectionId, linkId: link.id }));
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn(
        "group relative flex cursor-grab flex-col gap-2 rounded-xl border border-border bg-card p-3 transition-all",
        "hover:border-primary/40 hover:bg-surface-hover hover:shadow-lg hover:shadow-black/40 active:cursor-grabbing",
        view === "list" && "flex-row items-center gap-3 py-2.5",
      )}
    >
      <div className={cn("flex items-start gap-2.5", view === "list" && "flex-1 items-center")}>
        <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-md bg-background/60 ring-1 ring-border">
          {link.favicon ? (
            <img
              src={link.favicon}
              alt=""
              className="h-4 w-4"
              onError={(e) => ((e.currentTarget.style.display = "none"))}
            />
          ) : (
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <button
              onClick={openTab}
              className="line-clamp-1 text-left text-[14px] font-medium text-foreground hover:text-primary"
              title={link.title}
            >
              {link.title}
            </button>
            {link.starred && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" />}
          </div>
          <div className="mt-0.5 truncate text-[12px] text-muted-foreground">{domainFor(link.url)}</div>
        </div>

        <GripVertical className="h-3.5 w-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-60" />
      </div>

      {view === "grid" && link.tag && (
        <Badge variant="outline" className="w-fit border-border bg-background/40 text-[10px] font-normal text-muted-foreground">
          {link.tag}
        </Badge>
      )}

      {/* Hover actions */}
      <div
        className={cn(
          "flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100",
          view === "list" ? "ml-auto" : "absolute right-2 top-2",
        )}
      >
        <button
          onClick={star}
          className="grid h-7 w-7 place-items-center rounded-md bg-background/60 text-muted-foreground hover:bg-surface-hover hover:text-amber-400"
          title="Star"
        >
          <Star className={cn("h-3.5 w-3.5", link.starred && "fill-amber-400 text-amber-400")} />
        </button>
        <button
          onClick={openTab}
          className="grid h-7 w-7 place-items-center rounded-md bg-background/60 text-muted-foreground hover:bg-surface-hover hover:text-primary"
          title="Open"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={copy}
          className="grid h-7 w-7 place-items-center rounded-md bg-background/60 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
          title="Copy"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="grid h-7 w-7 place-items-center rounded-md bg-background/60 text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              title="More"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <ArrowRightLeft className="mr-2 h-3.5 w-3.5" /> Move to…
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-64 overflow-auto">
                {state.collections
                  .filter((c) => c.id !== collectionId)
                  .map((c) => (
                    <DropdownMenuItem
                      key={c.id}
                      onClick={() => {
                        actions.moveLink(collectionId, link.id, c.id);
                        void flushCloudSync();
                        toast.success(`Moved to ${c.name}`);
                      }}
                    >
                      {c.name}
                    </DropdownMenuItem>
                  ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={del} className="text-destructive focus:text-destructive">
              <Trash2 className="mr-2 h-3.5 w-3.5" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
