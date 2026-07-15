import { createFileRoute, notFound } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Check, ExternalLink, Layers, Pin } from "lucide-react";
import type { OpenTab, SavedSession, ShareSettings } from "@/lib/tabnest-types";
import { DEFAULT_SHARE_SETTINGS } from "@/lib/tabnest-types";

type PublicSession = {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  description?: string;
  note?: string;
  tabs: Array<Pick<OpenTab, "title" | "url" | "favicon" | "pinned" | "groupId">>;
  groups: SavedSession["groups"];
  checklistItems: SavedSession["checklistItems"];
  shareSettings: ShareSettings;
  createdAt: number;
};

const paramsSchema = z.object({ shareId: z.string().min(4).max(64) });

const getSharedSession = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => paramsSchema.parse(input))
  .handler(async ({ data }): Promise<PublicSession | null> => {
    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env.SUPABASE_URL!;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY!;
    const supabasePublic = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const h = new Headers(init?.headers);
          if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
          h.set("apikey", key);
          return fetch(input, { ...init, headers: h });
        },
      },
    });

    const { data: rows, error } = await supabasePublic
      .from("tab_sessions")
      .select("id, name, note, tabs, share_settings, created_at")
      .eq("share_id", data.shareId)
      .is("deleted_at", null)
      .limit(1);
    if (error) throw new Error(error.message);
    const row = rows?.[0];
    if (!row) return null;

    const raw = row.tabs as { tabs?: OpenTab[]; groups?: SavedSession["groups"]; meta?: Partial<SavedSession> } | OpenTab[];
    const tabs = Array.isArray(raw) ? raw : raw?.tabs ?? [];
    const groups = Array.isArray(raw) ? [] : raw?.groups ?? [];
    const meta = Array.isArray(raw) ? {} : raw?.meta ?? {};
    const settings: ShareSettings = { ...DEFAULT_SHARE_SETTINGS, ...((row.share_settings as ShareSettings) ?? {}) };

    return {
      id: row.id as string,
      name: row.name as string,
      icon: meta.icon,
      color: meta.color,
      description: settings.showNotes ? meta.description : undefined,
      note: settings.showNotes ? (row.note as string | null) ?? undefined : undefined,
      tabs: (tabs ?? []).map((t) => ({
        title: t.title,
        url: t.url,
        favicon: t.favicon,
        pinned: !!t.pinned,
        groupId: t.groupId ?? null,
      })),
      groups,
      checklistItems: settings.showChecklist ? meta.checklistItems ?? [] : [],
      shareSettings: settings,
      createdAt: new Date(row.created_at as string).getTime(),
    };
  });

export const Route = createFileRoute("/s/$shareId")({
  loader: async ({ params }) => {
    const session = await getSharedSession({ data: { shareId: params.shareId } });
    if (!session) throw notFound();
    return { session };
  },
  head: ({ loaderData }) => {
    const s = loaderData?.session;
    return {
      meta: [
        { title: s ? `${s.name} — Shared session` : "Shared session — TabNest" },
        { name: "description", content: s ? `A shared TabNest session with ${s.tabs.length} tab${s.tabs.length === 1 ? "" : "s"}.` : "Shared TabNest session" },
        { property: "og:title", content: s?.name ?? "Shared session — TabNest" },
        { property: "og:description", content: s ? `Open ${s.tabs.length} tab${s.tabs.length === 1 ? "" : "s"} from this shared TabNest session.` : "Shared TabNest session" },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  },
  errorComponent: () => (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <h1 className="text-lg font-semibold">Something went wrong</h1>
        <p className="mt-1 text-sm text-muted-foreground">This shared session could not be loaded.</p>
      </div>
    </div>
  ),
  notFoundComponent: () => (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <h1 className="text-lg font-semibold">Session not found</h1>
        <p className="mt-1 text-sm text-muted-foreground">This share link has been revoked or does not exist.</p>
      </div>
    </div>
  ),
  component: SharePage,
});

function SharePage() {
  const { session } = Route.useLoaderData() as { session: PublicSession };
  const pinned = session.tabs.filter((t) => t.pinned);
  const grouped = new Map<number, typeof session.tabs>();
  const other: typeof session.tabs = [];
  for (const t of session.tabs) {
    if (t.pinned) continue;
    if (typeof t.groupId === "number") {
      const list = grouped.get(t.groupId) ?? [];
      list.push(t);
      grouped.set(t.groupId, list);
    } else {
      other.push(t);
    }
  }

  const openAll = () => {
    for (const t of session.tabs) window.open(t.url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto max-w-3xl px-6 py-6">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Shared TabNest session</div>
          <div className="mt-1 flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-md text-[20px]" style={{ background: session.color ? `${session.color}22` : "var(--surface-hover)" }}>
              {session.icon ?? "📑"}
            </div>
            <h1 className="text-xl font-semibold">{session.name}</h1>
          </div>
          {session.description && <p className="mt-2 text-sm text-muted-foreground">{session.description}</p>}
          <div className="mt-4 flex items-center gap-2">
            <button onClick={openAll} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-[13px] font-medium text-primary-foreground hover:opacity-90">
              <ExternalLink className="h-3.5 w-3.5" /> Open all {session.tabs.length} tabs
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-6 py-6">
        {session.shareSettings.showChecklist && (session.checklistItems?.length ?? 0) > 0 && (
          <section>
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Checklist</div>
            <ul className="space-y-1">
              {session.checklistItems!.map((item) => (
                <li key={item.id} className="flex items-center gap-2 rounded-md px-1.5 py-1">
                  <span className={`grid h-4 w-4 place-items-center rounded border ${item.done ? "border-primary bg-primary text-primary-foreground" : "border-border"}`}>
                    {item.done && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                  </span>
                  <span className={`text-[13px] ${item.done ? "text-muted-foreground line-through" : ""}`}>{item.text}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {pinned.length > 0 && (
          <TabSection title={<><Pin className="h-3 w-3" /> Pinned</>} tabs={pinned} />
        )}
        {session.groups?.map((g) => {
          const list = grouped.get(g.id) ?? [];
          if (list.length === 0) return null;
          return (
            <TabSection
              key={g.id}
              title={
                <>
                  <span className="h-2 w-2 rounded-full" style={{ background: g.color || "#64748b" }} />
                  <Layers className="h-3 w-3" /> {g.title || "Group"}
                </>
              }
              tabs={list}
            />
          );
        })}
        {other.length > 0 && (
          <TabSection title={<>Other tabs</>} tabs={other} />
        )}
      </main>

      <footer className="border-t border-border py-6 text-center text-[11px] text-muted-foreground">
        Powered by TabNest
      </footer>
    </div>
  );
}

function TabSection({ title, tabs }: { title: React.ReactNode; tabs: Array<Pick<OpenTab, "title" | "url" | "favicon">> }) {
  return (
    <section>
      <div className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </div>
      <ul className="space-y-1">
        {tabs.map((t, i) => (
          <li key={i}>
            <a
              href={t.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-2 rounded-md border border-border bg-surface/40 px-2 py-1.5 hover:bg-surface"
            >
              {t.favicon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t.favicon} alt="" className="h-4 w-4 shrink-0 rounded-sm" />
              ) : (
                <span className="h-4 w-4 shrink-0 rounded-sm bg-surface-hover" />
              )}
              <span className="min-w-0 flex-1 truncate text-[13px]">{t.title || t.url}</span>
              <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
