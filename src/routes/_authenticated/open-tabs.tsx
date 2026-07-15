import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/tabnest/AppShell";
import { RightPanel } from "@/components/tabnest/RightPanel";

export const Route = createFileRoute("/_authenticated/open-tabs")({
  head: () => ({ meta: [{ title: "Open Tabs — TabNest" }, { name: "description", content: "Live browser tabs across your open windows." }] }),
  component: OpenTabs,
});

function OpenTabs() {
  const [search, setSearch] = useState("");
  return (
    <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
      <div className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Open Tabs</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Windows and tabs currently open. Drag any tab into a collection to save it.
        </p>
        <div className="mt-6">
          <RightPanel className="!w-full !h-auto rounded-2xl border" />
        </div>
      </div>
    </AppShell>
  );
}
