import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Archive } from "lucide-react";
import { AppShell } from "@/components/tabnest/AppShell";

export const Route = createFileRoute("/_authenticated/archived")({
  head: () => ({ meta: [{ title: "Archived — TabNest" }, { name: "description", content: "Archived collections and links." }] }),
  component: Archived,
});

function Archived() {
  const [search, setSearch] = useState("");
  return (
    <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
      <div className="mx-auto max-w-3xl px-6 py-16 text-center">
        <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-surface text-muted-foreground">
          <Archive className="h-5 w-5" />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Archived is empty</h1>
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          Archived collections will appear here. Nothing archived yet.
        </p>
      </div>
    </AppShell>
  );
}
