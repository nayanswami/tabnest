import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/tabnest/AppShell";
import { LinkCard } from "@/components/tabnest/LinkCard";
import { useTabNest } from "@/lib/tabnest-store";

export const Route = createFileRoute("/_authenticated/starred")({
  head: () => ({ meta: [{ title: "Starred — TabNest" }, { name: "description", content: "Your starred saved tabs across all collections." }] }),
  component: Starred,
});

function Starred() {
  const state = useTabNest();
  const [search, setSearch] = useState("");
  const items = state.collections.flatMap((c) =>
    c.links.filter((l) => l.starred).map((l) => ({ c, l })),
  );

  return (
    <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
      <div className="mx-auto max-w-5xl px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Starred</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">{items.length} starred link{items.length === 1 ? "" : "s"}</p>

        {items.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface/30 p-12 text-center text-sm text-muted-foreground">
            Nothing starred yet. Click the star on any saved link to keep it here.
          </div>
        ) : (
          <div className="mt-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(({ c, l }) => (
              <LinkCard key={l.id} collectionId={c.id} link={l} view="grid" />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
