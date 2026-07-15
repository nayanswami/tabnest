import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, Search as SearchIcon } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/tabnest/AppShell";
import { LinkCard } from "@/components/tabnest/LinkCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTabNest } from "@/lib/tabnest-store";

export const Route = createFileRoute("/_authenticated/collections/$id")({
  head: ({ params }) => ({
    meta: [
      { title: `Collection — TabNest` },
      { name: "description", content: `Manage saved tabs in this TabNest collection (${params.id}).` },
    ],
  }),
  component: CollectionDetail,
});

function CollectionDetail() {
  const { id } = Route.useParams();
  const state = useTabNest();
  const collection = state.collections.find((c) => c.id === id);
  const [search, setSearch] = useState("");
  const [innerSearch, setInnerSearch] = useState("");
  const [sort, setSort] = useState<"new" | "old" | "az">("new");

  if (!collection) {
    return (
      <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
        <div className="mx-auto max-w-2xl px-6 py-16 text-center">
          <p className="text-sm text-muted-foreground">Collection not found.</p>
          <Link to="/" className="mt-3 inline-block text-sm text-primary">Back to collections</Link>
        </div>
      </AppShell>
    );
  }

  let links = collection.links;
  if (innerSearch) {
    const q = innerSearch.toLowerCase();
    links = links.filter((l) => l.title.toLowerCase().includes(q) || l.url.toLowerCase().includes(q));
  }
  links = [...links].sort((a, b) => {
    if (sort === "new") return b.createdAt - a.createdAt;
    if (sort === "old") return a.createdAt - b.createdAt;
    return a.title.localeCompare(b.title);
  });

  const openAll = () => {
    collection.links.forEach((l) => window.open(l.url, "_blank", "noopener,noreferrer"));
    toast(`Opening ${collection.links.length} tabs…`);
  };

  return (
    <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
      <div className="mx-auto max-w-5xl px-6 py-8">
        <Link to="/" className="mb-4 inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-3 w-3" /> All collections
        </Link>

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{collection.name}</h1>
            {collection.description && (
              <p className="mt-1 max-w-xl text-sm text-muted-foreground">{collection.description}</p>
            )}
            <div className="mt-2 flex flex-wrap gap-1">
              <Badge variant="outline" className="border-border bg-surface text-[10px]">{collection.space}</Badge>
              {collection.tags.map((t) => (
                <Badge key={t} variant="outline" className="border-border bg-surface text-[10px]">{t}</Badge>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Select value={sort} onValueChange={(v) => setSort(v as "new" | "old" | "az")}>
              <SelectTrigger className="w-36 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="new">Newest first</SelectItem>
                <SelectItem value="old">Oldest first</SelectItem>
                <SelectItem value="az">A – Z</SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" onClick={openAll} className="gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" /> Open all
            </Button>
          </div>
        </div>

        <div className="relative mt-4">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search inside this collection…"
            value={innerSearch}
            onChange={(e) => setInnerSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {links.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface/30 p-12 text-center text-sm text-muted-foreground">
            No links match.
          </div>
        ) : (
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {links.map((l) => (
              <LinkCard key={l.id} collectionId={collection.id} link={l} view="grid" />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
