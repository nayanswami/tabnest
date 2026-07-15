import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Search, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { actions, flushCloudSync } from "@/lib/tabnest-store";
import type { LinkHealth, LinkHealthStatus, SavedSession } from "@/lib/tabnest-types";
import { checkLinks } from "@/lib/tabnest-link-check.functions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Props = {
  session: SavedSession;
};

const STATUS_META: Record<LinkHealthStatus, { label: string; className: string; icon: typeof CheckCircle2 }> = {
  ok: { label: "OK", className: "text-emerald-400", icon: CheckCircle2 },
  redirect: { label: "Redirect", className: "text-amber-400", icon: AlertTriangle },
  broken: { label: "Broken", className: "text-red-400", icon: ShieldAlert },
  checking: { label: "Checking", className: "text-muted-foreground", icon: Loader2 },
  unknown: { label: "Unknown", className: "text-muted-foreground", icon: AlertTriangle },
};

export function LinkHealthPanel({ session }: Props) {
  const [busy, setBusy] = useState(false);
  const health = session.linkHealth ?? {};

  const counts = useMemo(() => {
    const c: Record<LinkHealthStatus, number> = { ok: 0, redirect: 0, broken: 0, checking: 0, unknown: 0 };
    for (const url of Object.keys(health)) c[health[url].status] += 1;
    return c;
  }, [health]);

  const totalChecked = Object.keys(health).length;

  const run = async () => {
    setBusy(true);
    try {
      const urls = session.tabs.map((t) => t.url).filter((u) => /^https?:\/\//i.test(u));
      const { results } = await checkLinks({ data: { urls } });
      const next: Record<string, LinkHealth> = { ...health };
      const now = Date.now();
      for (const r of results) {
        next[r.url] = {
          status: r.status,
          statusCode: r.statusCode,
          finalUrl: r.finalUrl,
          error: r.error,
          checkedAt: now,
        };
      }
      actions.setSessionLinkHealth(session.id, next);
      await flushCloudSync();
      toast.success("Link check complete");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Link check failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <span>Link health</span>
        <Button size="sm" variant="outline" onClick={run} disabled={busy} className="h-6 gap-1.5 px-2 text-[11px]">
          {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Search className="h-3 w-3" />}
          {totalChecked > 0 ? "Recheck" : "Check links"}
        </Button>
      </div>
      {totalChecked > 0 && (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {(["ok", "redirect", "broken", "unknown"] as LinkHealthStatus[]).map((s) => {
            if (counts[s] === 0) return null;
            const Meta = STATUS_META[s];
            const Icon = Meta.icon;
            return (
              <span key={s} className={cn("inline-flex items-center gap-1 rounded-md border border-border bg-surface/50 px-1.5 py-0.5", Meta.className)}>
                <Icon className="h-3 w-3" /> {counts[s]} {Meta.label}
              </span>
            );
          })}
        </div>
      )}
      {counts.broken > 0 && (
        <ul className="max-h-32 space-y-0.5 overflow-y-auto text-[11px]">
          {session.tabs.filter((t) => health[t.url]?.status === "broken").slice(0, 8).map((t) => (
            <li key={t.id} className="truncate text-red-400/80">✕ {t.title || t.url}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
