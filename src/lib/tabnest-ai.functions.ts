import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type TabInput = { title: string; url: string };

export const smartRenameSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((raw: unknown) => {
    const input = raw as { currentName?: unknown; tabs?: unknown };
    const currentName = typeof input.currentName === "string" ? input.currentName : "";
    const tabsRaw = Array.isArray(input.tabs) ? input.tabs : [];
    const tabs: TabInput[] = tabsRaw
      .map((t) => (t && typeof t === "object" ? t as Record<string, unknown> : null))
      .filter((t): t is Record<string, unknown> => !!t)
      .map((t) => ({
        title: typeof t.title === "string" ? t.title.slice(0, 200) : "",
        url: typeof t.url === "string" ? t.url.slice(0, 400) : "",
      }))
      .filter((t) => t.url)
      .slice(0, 40);
    if (tabs.length === 0) throw new Error("No tabs to analyze");
    return { currentName, tabs };
  })
  .handler(async ({ data }) => {
    const key = process.env.LOVABLE_API_KEY;
    if (!key) throw new Error("Missing LOVABLE_API_KEY");

    const list = data.tabs.map((t, i) => `${i + 1}. ${t.title || "(untitled)"} — ${t.url}`).join("\n");
    const system =
      "You rename browser sessions. Return a short, calm, human title (3–6 words), Title Case, no emojis, no quotes, no trailing punctuation. Optionally a one-line summary (max 90 chars).";
    const user =
      `Current name: ${data.currentName || "(none)"}\n\nTabs:\n${list}\n\nReturn strict JSON: {"name": string, "summary": string}.`;

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Lovable-API-Key": key,
      },
      body: JSON.stringify({
        model: "openai/gpt-5.5",
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
      }),
    });

    if (res.status === 402) throw new Error("Out of AI credits. Add credits to your workspace.");
    if (res.status === 429) throw new Error("AI rate limit reached. Try again in a moment.");
    if (!res.ok) throw new Error(`AI request failed (${res.status})`);
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const content = json.choices?.[0]?.message?.content ?? "{}";
    let parsed: { name?: string; summary?: string } = {};
    try { parsed = JSON.parse(content); } catch { parsed = { name: content.trim() }; }
    const name = (parsed.name || "").trim().replace(/^["']|["']$/g, "").slice(0, 80);
    const summary = (parsed.summary || "").trim().slice(0, 120);
    if (!name) throw new Error("AI returned no name");
    return { name, summary };
  });
