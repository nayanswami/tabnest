import type { OpenTab, Rule, SavedSession } from "./tabnest-types";

function domainOf(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}

export function ruleMatchesTab(rule: Rule, tab: Pick<OpenTab, "url" | "title">): boolean {
  const pattern = rule.pattern.trim().toLowerCase();
  if (!pattern) return false;
  if (rule.matchType === "domain") {
    const d = domainOf(tab.url).toLowerCase();
    return d === pattern || d.endsWith(`.${pattern}`);
  }
  if (rule.matchType === "urlContains") {
    return tab.url.toLowerCase().includes(pattern);
  }
  if (rule.matchType === "titleContains") {
    return (tab.title || "").toLowerCase().includes(pattern);
  }
  return false;
}

export function ruleMatchesSession(rule: Rule, session: SavedSession): boolean {
  return (session.tabs ?? []).some((t) => ruleMatchesTab(rule, t));
}

/** Merge a rule's actions into a session patch. */
export function applyRuleToSession(rule: Rule, session: SavedSession): Partial<SavedSession> {
  const patch: Partial<SavedSession> = {};
  const { actions } = rule;
  if (actions.addTags && actions.addTags.length > 0) {
    const existing = new Set([...(session.userTags ?? session.tags ?? [])]);
    for (const t of actions.addTags) existing.add(t);
    patch.userTags = [...existing];
    patch.tags = [...existing];
  }
  if (actions.moveToSpace && actions.moveToSpace !== session.space) {
    patch.space = actions.moveToSpace;
  }
  if (actions.setType) patch.type = actions.setType;
  if (actions.pin) patch.starred = true;
  return patch;
}

export function applyRulesToSession(rules: Rule[], session: SavedSession): { patch: Partial<SavedSession>; matched: Rule[] } {
  const patch: Partial<SavedSession> = {};
  const matched: Rule[] = [];
  for (const rule of rules) {
    if (!rule.enabled) continue;
    if (!ruleMatchesSession(rule, session)) continue;
    matched.push(rule);
    Object.assign(patch, applyRuleToSession(rule, { ...session, ...patch }));
  }
  return { patch, matched };
}

export function previewRuleAgainstSessions(rule: Rule, sessions: SavedSession[]): SavedSession[] {
  return sessions.filter((s) => ruleMatchesSession(rule, s));
}
