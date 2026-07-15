# TabNest Productivity Features

Six features added in one pass, Notion-style, non-destructive, with previews before bulk actions.

## 1. Data model (extend `SavedSession` + settings)

New optional session fields (backwards compatible, stored JSON in existing `tab_sessions.note` metadata JSON — extend the note column to a small JSON blob wrapped `{ note, meta }` OR add a new `tab_sessions.meta jsonb` column; going with the migration):

```
checklistItems: { id, text, done, order }[]
autoTags: string[]
userTags: string[]     // existing `tags` becomes userTags; autoTags separate
linkHealth: { url, status: 'ok'|'broken'|'redirect'|'auth'|'unknown', checkedAt }[]
lastLinkCheckAt: string
shareSettings: { includeNotes, includeChecklist, includePrivate, groupIds?: string[] }
shareId: string        // slug for public view
smartRenameHistory: { at, from, to }[]
```

App settings (localStorage `tabnest:settings`):
```
rules: Rule[]
autoTaggingEnabled: boolean (default true)
autoRulesOnSave: boolean (default false)
shareEnabled: boolean (default true)
```

Rule shape:
```
{ id, name, enabled,
  condition: { type: 'domain'|'titleKeyword'|'urlKeyword'|'tabCount'|'groupName', value },
  action: { type: 'addTag'|'moveToSpace'|'setType'|'setColor'|'setIcon', value } }
```

Migration: add `meta jsonb default '{}'` and `share_id text unique` to `tab_sessions`; add RLS policy for anon SELECT scoped to `share_id is not null` for the public share page.

## 2. Features

### Session Checklist
- New `SessionChecklist.tsx` component rendered inside `SessionPreviewDialog` and on `SessionCard` (collapsed by default, shows `2/5` progress chip).
- Add/edit/toggle/delete/reorder (dnd-kit already available). Collapsible section.
- Persist via existing session sync path.

### Domain-Based Rules
- New route `/settings/rules` (section in existing Settings).
- CRUD list with enable toggle. "Run on all sessions" button → opens `RulesPreviewDialog` showing "N sessions will be updated" with diff list → Apply.
- `applyRules(session, rules)` pure function in `src/lib/tabnest-rules.ts`.
- Hook into `saveSession` when `autoRulesOnSave` is on.

### Auto-Tagging
- `src/lib/tabnest-autotag.ts` — deterministic map of domain/keyword → tag suggestions (no AI call for suggestions; keeps it fast/offline).
- In `SaveSessionDialog`: show suggested tag pills, removable; user can add manual tags.
- Old sessions: "Generate tags" action in `SessionCard` More menu → adds to `autoTags`.

### Smart Rename (AI)
- Lovable AI server function `smartRenameSession` in `src/lib/ai.functions.ts` using `openai/gpt-5.5` with structured output `{ name, reason }`.
- Input: group names, top domains, repeated title keywords, space, tags.
- UI: "Smart Rename" in SessionCard More menu → `SmartRenamePreviewDialog` (Old → New, Approve/Cancel).
- Bulk: "Smart rename selected" in `/sessions` when 2+ selected → preview table → Apply all.
- Append to `smartRenameHistory`.

### Dead Link Checker
- Server function `checkLinks({ urls })` in `src/lib/link-check.functions.ts` — fetch with HEAD then fallback GET, 5s timeout, classify: ok (2xx), redirect (3xx followed to 2xx), broken (4xx/5xx except 401/403), auth (401/403), unknown (network/timeout/CORS).
- UI: "Check links" button in SessionPreviewDialog → per-link status badge (grey dot / red / amber / grey ?).
- Grouped summary: Working / Broken / Needs login / Unknown.
- Actions: remove broken (bulk with confirm), copy broken URLs, retry, ignore.
- Persist `linkHealth` + `lastLinkCheckAt`.

### Shareable Session
- Public route `src/routes/s/$shareId.tsx` (SSR, uses public server fn with `anon` policy filter).
- `ShareSessionDialog`: toggles (notes, checklist, private tabs, group selection), Preview panel, "Create share link" → generates `shareId` (nanoid), copies URL.
- Also: Copy all URLs, Export Markdown, Export JSON buttons.
- Public page renders read-only view: title, icon, space/tags, pinned, groups, other, optional notes/checklist.

## 3. Files

New:
- `src/lib/tabnest-rules.ts`, `src/lib/tabnest-autotag.ts`, `src/lib/link-check.functions.ts`, `src/lib/ai.functions.ts` (smart rename)
- `src/components/tabnest/SessionChecklist.tsx`
- `src/components/tabnest/RulesManager.tsx`, `RulesPreviewDialog.tsx`
- `src/components/tabnest/SmartRenamePreviewDialog.tsx`
- `src/components/tabnest/LinkHealthPanel.tsx`
- `src/components/tabnest/ShareSessionDialog.tsx`
- `src/routes/s.$shareId.tsx`
- `src/routes/settings.rules.tsx` (or section on existing settings)

Edited:
- `src/lib/tabnest-store.ts` — new actions: `updateChecklist`, `setSessionTags`, `setLinkHealth`, `setShareSettings`, `applyRulesToSession(s)`, `smartRenameSession`; new settings slice.
- `src/lib/tabnest-types.ts` — extend `SavedSession` and add `AppSettings.rules`, `Rule`, `ChecklistItem`, `LinkHealth`.
- `src/components/tabnest/SessionCard.tsx` — checklist progress chip; More menu additions (Smart Rename, Generate tags, Share, Check links).
- `src/components/tabnest/SessionPreviewDialog.tsx` — checklist section, link health panel, share button.
- `src/components/tabnest/SaveSessionDialog.tsx` — auto-tag suggestion pills + auto-rule preview if enabled.
- `src/routes/settings.tsx` — Rules section entry + auto-tag/auto-rule toggles.

Migration: add `meta jsonb`, `share_id text unique`, `checklist jsonb`, `link_health jsonb`, `share_settings jsonb` columns; anon SELECT policy on rows where `share_id is not null and deleted_at is null` projecting only public columns.

## 4. Safety & UX

- Every bulk action (rules apply, smart rename bulk, dead-link removal, share creation) has a preview dialog with counts and diff, requires explicit confirm.
- Auto-rules on save is OFF by default.
- Share link is Off until user creates one; Revoke button clears `shareId`.
- No auto-deletion of anything.
- Notion-style: grey borders, single-accent, no loud icons, calm dividers.

## 5. Verification

- Playwright: create session → add checklist item → refresh → item persists.
- Create rule "domain=youtube.com → addTag youtube" → run → preview shows N; apply; verify tags saved.
- Smart rename one session → preview → approve → title updated.
- Check links on a session with a known 404 → shows broken.
- Create share link → open in incognito context → renders read-only.

Scope note: Smart Rename and Check Links are the only network-heavy pieces (AI + fetches). Everything else is local + existing Supabase sync.