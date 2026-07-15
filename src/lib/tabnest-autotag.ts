import type { OpenTab, SavedSession } from "./tabnest-types";

/**
 * Deterministic keyword-based auto-tagger. Given a set of tabs, returns a list
 * of short tags describing the session content. No AI required.
 */

type TagRule = {
  tag: string;
  domains?: RegExp;
  urlContains?: RegExp;
  titleContains?: RegExp;
};

const RULES: TagRule[] = [
  { tag: "video", domains: /^(www\.)?(youtube\.com|youtu\.be|vimeo\.com|twitch\.tv)$/ },
  { tag: "design", domains: /^(www\.)?(figma\.com|dribbble\.com|behance\.net|framer\.com)$/ },
  { tag: "docs", domains: /^(docs\.google\.com|notion\.so|www\.notion\.so|coda\.io)$/ },
  { tag: "code", domains: /^(github\.com|gitlab\.com|bitbucket\.org|stackoverflow\.com|codesandbox\.io|codepen\.io)$/ },
  { tag: "ai", domains: /^(chat\.openai\.com|chatgpt\.com|claude\.ai|gemini\.google\.com|perplexity\.ai)$/ },
  { tag: "learning", domains: /^(www\.)?(coursera\.org|udemy\.com|khanacademy\.org|edx\.org|mdn\.mozilla\.org|developer\.mozilla\.org)$/ },
  { tag: "research", domains: /^(scholar\.google\.com|arxiv\.org|www\.wikipedia\.org|en\.wikipedia\.org|semanticscholar\.org)$/ },
  { tag: "shopping", domains: /^(www\.)?(amazon\.[a-z.]+|ebay\.[a-z.]+|etsy\.com|shopify\.com)$/ },
  { tag: "news", domains: /^(news\.ycombinator\.com|www\.nytimes\.com|bbc\.co\.uk|www\.theguardian\.com|reddit\.com|www\.reddit\.com)$/ },
  { tag: "social", domains: /^(twitter\.com|x\.com|www\.linkedin\.com|linkedin\.com|instagram\.com|www\.instagram\.com|threads\.net)$/ },
  { tag: "email", domains: /^(mail\.google\.com|outlook\.live\.com|outlook\.office\.com)$/ },
  { tag: "productivity", domains: /^(linear\.app|www\.linear\.app|trello\.com|asana\.com|jira\.atlassian\.com|monday\.com)$/ },
  { tag: "meeting", domains: /^(meet\.google\.com|zoom\.us|teams\.microsoft\.com)$/ },
  { tag: "reading", urlContains: /\/(article|blog|post|read)\// },
];

function domainOf(url: string) {
  try { return new URL(url).hostname; } catch { return ""; }
}

export function autoTagsFor(tabs: Pick<OpenTab, "url" | "title">[]): string[] {
  const counts = new Map<string, number>();
  for (const tab of tabs) {
    const d = domainOf(tab.url);
    for (const rule of RULES) {
      if (rule.domains?.test(d)) counts.set(rule.tag, (counts.get(rule.tag) ?? 0) + 1);
      else if (rule.urlContains?.test(tab.url)) counts.set(rule.tag, (counts.get(rule.tag) ?? 0) + 1);
      else if (rule.titleContains && tab.title && rule.titleContains.test(tab.title)) counts.set(rule.tag, (counts.get(rule.tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([tag]) => tag);
}

export function autoTagsForSession(session: SavedSession): string[] {
  return autoTagsFor(session.tabs ?? []);
}
