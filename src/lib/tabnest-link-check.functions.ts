import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type CheckResult = {
  url: string;
  status: "ok" | "redirect" | "broken" | "unknown";
  statusCode?: number;
  finalUrl?: string;
  error?: string;
};

async function checkOne(url: string): Promise<CheckResult> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let res: Response;
    try {
      res = await fetch(url, { method: "HEAD", redirect: "follow", signal: controller.signal });
      // Some servers reject HEAD; retry with GET if 405/403.
      if (res.status === 405 || res.status === 403) {
        res = await fetch(url, { method: "GET", redirect: "follow", signal: controller.signal });
      }
    } finally {
      clearTimeout(timeout);
    }
    const finalUrl = res.url && res.url !== url ? res.url : undefined;
    if (res.status >= 200 && res.status < 300) return { url, status: finalUrl ? "redirect" : "ok", statusCode: res.status, finalUrl };
    if (res.status >= 300 && res.status < 400) return { url, status: "redirect", statusCode: res.status, finalUrl };
    if (res.status >= 400) return { url, status: "broken", statusCode: res.status, finalUrl };
    return { url, status: "unknown", statusCode: res.status };
  } catch (err) {
    return { url, status: "broken", error: err instanceof Error ? err.message : String(err) };
  }
}

export const checkLinks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const input = raw as { urls?: unknown };
    const urls = Array.isArray(input.urls) ? input.urls.filter((u): u is string => typeof u === "string") : [];
    if (urls.length === 0) throw new Error("No URLs provided");
    if (urls.length > 60) throw new Error("Too many URLs (max 60)");
    return { urls };
  })
  .handler(async ({ data }) => {
    // Cap concurrency at 8 to avoid melting the worker.
    const results: CheckResult[] = new Array(data.urls.length);
    let cursor = 0;
    async function worker() {
      while (cursor < data.urls.length) {
        const idx = cursor++;
        results[idx] = await checkOne(data.urls[idx]);
      }
    }
    await Promise.all(Array.from({ length: Math.min(8, data.urls.length) }, worker));
    return { results };
  });
