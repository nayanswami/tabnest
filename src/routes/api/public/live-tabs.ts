import { createFileRoute } from "@tanstack/react-router";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-tabnest-token",
};

export const Route = createFileRoute("/api/public/live-tabs")({
  server: {
    handlers: {
      OPTIONS: async () => new Response(null, { status: 204, headers: CORS_HEADERS }),
      POST: async ({ request }) => {
        const token = request.headers.get("x-tabnest-token");
        if (!token) {
          return new Response(JSON.stringify({ error: "missing token" }), {
            status: 401,
            headers: { "Content-Type": "application/json", ...CORS_HEADERS },
          });
        }
        let body: { windows?: unknown } = {};
        try {
          body = await request.json();
        } catch {
          return new Response(JSON.stringify({ error: "invalid json" }), {
            status: 400,
            headers: { "Content-Type": "application/json", ...CORS_HEADERS },
          });
        }
        if (!Array.isArray(body.windows)) {
          return new Response(JSON.stringify({ error: "windows must be array" }), {
            status: 400,
            headers: { "Content-Type": "application/json", ...CORS_HEADERS },
          });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: tokenRow, error: tokenErr } = await supabaseAdmin
          .from("extension_tokens")
          .select("user_id")
          .eq("token", token)
          .maybeSingle();
        if (tokenErr || !tokenRow) {
          return new Response(JSON.stringify({ error: "unauthorized" }), {
            status: 401,
            headers: { "Content-Type": "application/json", ...CORS_HEADERS },
          });
        }

        const { error } = await supabaseAdmin
          .from("live_tabs")
          .upsert(
            { user_id: tokenRow.user_id, windows: body.windows, updated_at: new Date().toISOString() },
            { onConflict: "user_id" },
          );
        if (error) {
          return new Response(JSON.stringify({ error: error.message }), {
            status: 500,
            headers: { "Content-Type": "application/json", ...CORS_HEADERS },
          });
        }
        await supabaseAdmin
          .from("extension_tokens")
          .update({ last_used_at: new Date().toISOString() })
          .eq("token", token);

        return new Response(JSON.stringify({ ok: true }), {
          headers: { "Content-Type": "application/json", ...CORS_HEADERS },
        });
      },
    },
  },
});
