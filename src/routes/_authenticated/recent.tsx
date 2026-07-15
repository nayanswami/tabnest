import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/tabnest/AppShell";
import { LinkCard } from "@/components/tabnest/LinkCard";
import { useTabNest } from "@/lib/tabnest-store";

export const Route = createFileRoute("/_authenticated/recent")({
  head: () => ({ meta: [{ title: "Recently Saved — TabNest" }, { name: "description", content: "The tabs you saved most recently." }] }),
  component: Recent,
});

function Recent() {
  const state = useTabNest();
  const [search, setSearch] = useState("");
  const items = state.collections
    .flatMap((c) => c.links.map((l) => ({ c, l })))
    .sort((a, b) => b.l.createdAt - a.l.createdAt)
    .slice(0, 30);

  return (
    <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
      <div className="mx-auto max-w-5xl px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Recently Saved</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">Latest {items.length} saved tabs</p>

        <div className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {items.map(({ c, l }) => (
            <LinkCard key={l.id} collectionId={c.id} link={l} view="grid" />
          ))}
        </div>
      </div>
    </AppShell>
  );
}
