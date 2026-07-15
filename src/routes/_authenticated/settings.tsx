import { useCallback, useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Bug, Copy, Download, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/tabnest/AppShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { actions, useTabNest } from "@/lib/tabnest-store";
import { sendExtensionMessage, TABNEST_EXTENSION_VERSION } from "@/lib/tabnest-extension";
import type { OpenWindow, Rule, RuleMatchType } from "@/lib/tabnest-types";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Settings — TabNest" },
      { name: "description", content: "Manage your TabNest data, pairing tokens, and browser extension." },
    ],
  }),
  component: SettingsPage,
});

function randomToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function SettingsPage() {
  const state = useTabNest();
  const settings = state.settings;
  const spaces = state.spaces;
  const [search, setSearch] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [extensionVersion, setExtensionVersion] = useState<string | null>(null);
  const [debugJson, setDebugJson] = useState<string>("");

  const loadToken = useCallback(async () => {
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return;
    const { data } = await supabase
      .from("extension_tokens")
      .select("token")
      .eq("user_id", user.user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    setToken(data?.token ?? null);
  }, []);

  useEffect(() => {
    loadToken();
  }, [loadToken]);

  useEffect(() => {
    sendExtensionMessage<{ ok?: boolean; version?: string }>({ type: "getVersion" }, 1200)
      .then((res) => setExtensionVersion(res.version ?? null))
      .catch(() => setExtensionVersion(null));
  }, []);

  const testCapture = async () => {
    try {
      const res = await sendExtensionMessage<{ ok?: boolean; version?: string; windows?: OpenWindow[]; log?: unknown[]; error?: string }>(
        { type: "debugSnapshot" },
        2500,
      );
      if (!res.ok) throw new Error(res.error || "Extension capture failed");
      const summary = (res.windows ?? []).map((w) => ({
        id: w.id,
        name: w.name,
        tabs: w.tabs.length,
        pinned: w.tabs.filter((t) => t.pinned).length,
        groups: (w.tabGroups ?? w.groups ?? []).map((g) => ({
          id: g.id,
          title: g.title,
          color: g.color,
          collapsed: g.collapsed,
          tabMembers: w.tabs.filter((t) => t.groupId === g.id).map((t) => ({ title: t.title, index: t.index })),
        })),
      }));
      setExtensionVersion(res.version ?? null);
      setDebugJson(JSON.stringify({ version: res.version, summary, raw: res.windows }, null, 2));
      toast.success("Captured browser structure");
    } catch (err) {
      setDebugJson(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2));
      toast.error("Extension did not respond");
    }
  };

  const loadDebugLog = async () => {
    try {
      const res = await sendExtensionMessage<{ ok?: boolean; version?: string; log?: unknown[]; error?: string }>(
        { type: "getDebugLog" },
        1800,
      );
      setExtensionVersion(res.version ?? null);
      setDebugJson(JSON.stringify(res, null, 2));
    } catch (err) {
      setDebugJson(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }, null, 2));
    }
  };

  const generate = async () => {
    setLoading(true);
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return;
    const newToken = randomToken();
    const { error } = await supabase
      .from("extension_tokens")
      .insert({ token: newToken, user_id: user.user.id, label: "Browser extension" });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setToken(newToken);
    toast.success("Pairing token generated");
  };

  const doExport = () => {
    const data = actions.exportData();
    const blob = new Blob([data], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tabnest-export.json";
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported data");
  };

  const doImport = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const text = await f.text();
      actions.importData(text);
      toast.success("Imported data");
    };
    input.click();
  };

  const downloadExtension = () => {
    fetch("/tabnest-extension.zip")
      .then((r) => {
        if (!r.ok) throw new Error(`Download failed: ${r.status}`);
        return r.blob();
      })
      .then((blob) => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "tabnest-extension.zip";
        a.click();
        URL.revokeObjectURL(a.href);
      })
      .catch((err) => toast.error(err.message));
  };

  return (
    <AppShell search={search} onSearch={setSearch} showRightPanel={false}>
      <div className="mx-auto max-w-2xl px-6 py-8">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Manage your account data and the browser extension.
        </p>

        <div className="mt-6 flex flex-col gap-4">
          <Card className="bg-surface/50">
            <CardHeader>
              <CardTitle className="text-sm">Browser extension</CardTitle>
              <CardDescription className="text-xs">
                Install the extension so your open browser tabs stream into TabNest in real time,
                and every new tab opens the TabNest dashboard.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={downloadExtension} className="gap-1.5">
                  <Download className="h-3.5 w-3.5" /> Download extension (.zip)
                </Button>
              </div>

              <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
                <li>Unzip the downloaded file.</li>
                <li>Open <code>chrome://extensions</code> in Chrome, Edge, Brave, or Arc.</li>
                <li>Enable <strong>Developer mode</strong> (top-right toggle).</li>
                <li>Click <strong>Load unpacked</strong> and pick the unzipped folder.</li>
                <li>Open the TabNest extension popup and paste your pairing token below.</li>
              </ol>

              <div className="grid gap-2">
                <Label className="text-xs">Pairing token</Label>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={token ?? "No token yet"}
                    className="font-mono text-[11px]"
                  />
                  {token && (
                    <Button
                      variant="outline"
                      size="icon"
                      onClick={() => {
                        navigator.clipboard?.writeText(token);
                        toast.success("Copied");
                      }}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={generate}
                    disabled={loading}
                    title="Generate new token"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  This token lets your extension send tabs to your account only. Regenerate it to
                  revoke access from an old install.
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-surface/50">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-sm">
                <Bug className="h-4 w-4 text-primary" /> Extension debug
              </CardTitle>
              <CardDescription className="text-xs">
                Test whether Chrome is sending pinned tabs and tab groups to TabNest.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>Required version: v{TABNEST_EXTENSION_VERSION}</span>
                <span>Installed: {extensionVersion ? `v${extensionVersion}` : "not detected"}</span>
                {extensionVersion && extensionVersion !== TABNEST_EXTENSION_VERSION && (
                  <span className="text-primary">Download and reload the extension.</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={testCapture}>Test capture</Button>
                <Button variant="outline" size="sm" onClick={loadDebugLog}>View debug log</Button>
                <Button variant="outline" size="sm" onClick={downloadExtension}>Download latest extension</Button>
              </div>
              {debugJson && (
                <pre className="max-h-80 overflow-auto border border-border bg-background/60 p-3 text-[11px] text-muted-foreground">
                  {debugJson}
                </pre>
              )}
            </CardContent>
          </Card>

          <Card className="bg-surface/50">
            <CardHeader>
              <CardTitle className="text-sm">Data</CardTitle>
              <CardDescription className="text-xs">
                Export or import your local TabNest collections.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={doExport}>Export data</Button>
              <Button variant="outline" size="sm" onClick={doImport}>Import data</Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  if (confirm("Delete all TabNest data on this device?")) {
                    actions.clearAll();
                    toast("All data cleared");
                  }
                }}
              >
                Clear all data
              </Button>
            </CardContent>
          </Card>

          <Card className="bg-surface/50">
            <CardHeader>
              <CardTitle className="text-sm">Automation</CardTitle>
              <CardDescription className="text-xs">
                Auto-tag sessions from tab content and apply your own domain rules when saving.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <ToggleRow
                label="Auto-tag on save"
                hint="Add topical tags like ‘docs’, ‘design’ or ‘research’ based on tabs."
                checked={settings.autoTagging}
                onChange={(v) => actions.setSetting("autoTagging", v)}
              />
              <ToggleRow
                label="Apply my rules on save"
                hint="Run your domain rules automatically when saving a session."
                checked={settings.autoRulesOnSave}
                onChange={(v) => actions.setSetting("autoRulesOnSave", v)}
              />
              <ToggleRow
                label="Allow sharing"
                hint="Enable public share links for individual sessions."
                checked={settings.sharingEnabled}
                onChange={(v) => actions.setSetting("sharingEnabled", v)}
              />
            </CardContent>
          </Card>

          <Card className="bg-surface/50">
            <CardHeader>
              <CardTitle className="text-sm">Domain rules</CardTitle>
              <CardDescription className="text-xs">
                Automatically tag, pin or route sessions when they contain matching tabs.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {(settings.rules ?? []).length === 0 && (
                <p className="text-[12px] text-muted-foreground">No rules yet.</p>
              )}
              {(settings.rules ?? []).map((rule) => (
                <RuleEditor
                  key={rule.id}
                  rule={rule}
                  spaces={spaces.map((s) => s.name)}
                  onChange={(patch) => actions.updateRule(rule.id, patch)}
                  onDelete={() => actions.deleteRule(rule.id)}
                />
              ))}
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 self-start"
                onClick={() =>
                  actions.addRule({
                    name: "New rule",
                    matchType: "domain",
                    pattern: "example.com",
                    actions: { addTags: [] },
                    enabled: true,
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" /> Add rule
              </Button>
            </CardContent>
          </Card>

          <Card className="bg-surface/50">
            <CardHeader>
              <CardTitle className="text-sm">Experimental</CardTitle>
              <CardDescription className="text-xs">
                Off by default — enable to try new productivity signals.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <ToggleRow
                label="RAM consumption estimate"
                hint="Show approximate memory usage for open windows."
                checked={settings.enableRam}
                onChange={(v) => actions.setSetting("enableRam", v)}
              />
              <ToggleRow
                label="Health indicators"
                hint="Show link health badges on sessions."
                checked={settings.enableHealth}
                onChange={(v) => actions.setSetting("enableHealth", v)}
              />
              <ToggleRow
                label="Timeline view"
                hint="Show a chronological view of when sessions were saved."
                checked={settings.enableTimeline}
                onChange={(v) => actions.setSetting("enableTimeline", v)}
              />
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-md border border-border bg-surface/30 px-3 py-2">
      <div>
        <div className="text-[12px] font-medium">{label}</div>
        <div className="text-[11px] text-muted-foreground">{hint}</div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function RuleEditor({
  rule,
  spaces,
  onChange,
  onDelete,
}: {
  rule: Rule;
  spaces: string[];
  onChange: (patch: Partial<Rule>) => void;
  onDelete: () => void;
}) {
  return (
    <div className="grid gap-2 rounded-md border border-border bg-surface/30 p-3">
      <div className="flex items-center gap-2">
        <Input
          value={rule.name}
          onChange={(e) => onChange({ name: e.target.value })}
          className="h-8 flex-1 text-[12px]"
          placeholder="Rule name"
        />
        <Switch checked={rule.enabled} onCheckedChange={(v) => onChange({ enabled: v })} />
        <Button variant="ghost" size="icon" onClick={onDelete} title="Delete rule">
          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
        </Button>
      </div>
      <div className="grid grid-cols-[130px_1fr] gap-2">
        <Select value={rule.matchType} onValueChange={(v) => onChange({ matchType: v as RuleMatchType })}>
          <SelectTrigger className="h-8 text-[12px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="domain">Domain is</SelectItem>
            <SelectItem value="urlContains">URL contains</SelectItem>
            <SelectItem value="titleContains">Title contains</SelectItem>
          </SelectContent>
        </Select>
        <Input
          value={rule.pattern}
          onChange={(e) => onChange({ pattern: e.target.value })}
          className="h-8 text-[12px]"
          placeholder={rule.matchType === "domain" ? "figma.com" : "search text"}
        />
      </div>
      <div className="grid gap-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Then</div>
        <Input
          value={(rule.actions.addTags ?? []).join(", ")}
          onChange={(e) =>
            onChange({
              actions: {
                ...rule.actions,
                addTags: e.target.value.split(",").map((t) => t.trim()).filter(Boolean),
              },
            })
          }
          className="h-8 text-[12px]"
          placeholder="Add tags (comma separated)"
        />
        <Select
          value={rule.actions.moveToSpace ?? "__none"}
          onValueChange={(v) =>
            onChange({ actions: { ...rule.actions, moveToSpace: v === "__none" ? undefined : v } })
          }
        >
          <SelectTrigger className="h-8 text-[12px]"><SelectValue placeholder="Move to space…" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">— No space change —</SelectItem>
            {spaces.map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-[12px]">
          <Switch
            checked={!!rule.actions.pin}
            onCheckedChange={(v) => onChange({ actions: { ...rule.actions, pin: v } })}
          />
          Pin (star) matching sessions
        </label>
      </div>
    </div>
  );
}

