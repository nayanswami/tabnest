export type SavedLink = {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  tag?: string;
  note?: string;
  starred?: boolean;
  pinned?: boolean;
  groupId?: string | null;
  groupTitle?: string;
  groupColor?: string;
  groupCollapsed?: boolean;
  tabIndex?: number;
  createdAt: number;
  updatedAt?: number;
};

export type Collection = {
  id: string;
  name: string;
  description?: string;
  tags: string[];
  space: string;
  color?: string;
  icon?: string;
  starred?: boolean;
  collapsed?: boolean;
  links: SavedLink[];
  createdAt: number;
  updatedAt?: number;
};

export type TabGroupInfo = {
  id: number;
  title?: string;
  color?: string;
  collapsed?: boolean;
  windowId?: number | string;
};

export type OpenTab = {
  id: string;
  title: string;
  url: string;
  favicon?: string;
  active?: boolean;
  pinned?: boolean;
  index?: number;
  lastAccessed?: number;
  groupId?: number | null;
};

export type OpenWindow = {
  id: string;
  name: string;
  note?: string;
  tabs: OpenTab[];
  groups?: TabGroupInfo[];
  tabGroups?: TabGroupInfo[];
  focused?: boolean;
  lastActive?: number;
  createdAt?: number;
  extensionVersion?: string;
};

export type SavedSessionWindow = {
  windowId: string;
  name?: string;
  tabs: OpenTab[];
  tabGroups: TabGroupInfo[];
};

export type SessionType =
  | "Research"
  | "Client Work"
  | "Design"
  | "Content"
  | "Learning"
  | "Personal"
  | "Temporary"
  | "Other";

export type ChecklistItem = {
  id: string;
  text: string;
  done: boolean;
  createdAt: number;
};

export type LinkHealthStatus = "ok" | "redirect" | "broken" | "checking" | "unknown";

export type LinkHealth = {
  status: LinkHealthStatus;
  statusCode?: number;
  finalUrl?: string;
  checkedAt: number;
  error?: string;
};

export type ShareSettings = {
  allowClone: boolean;
  showChecklist: boolean;
  showNotes: boolean;
  expiresAt?: number;
};

export type SmartRenameEntry = {
  from: string;
  to: string;
  at: number;
};

export const DEFAULT_SHARE_SETTINGS: ShareSettings = {
  allowClone: true,
  showChecklist: false,
  showNotes: false,
};

export type SavedSession = {
  id: string;
  name: string;
  note?: string;
  description?: string;
  icon?: string;
  color?: string;
  space?: string;
  type?: SessionType;
  tags?: string[];              // legacy / user tags (kept for backward compat)
  userTags?: string[];
  autoTags?: string[];
  starred?: boolean;
  archived?: boolean;
  lastOpenedAt?: number;
  tabs: OpenTab[];
  groups?: TabGroupInfo[];
  windows?: SavedSessionWindow[];
  checklistItems?: ChecklistItem[];
  linkHealth?: Record<string, LinkHealth>;
  lastLinkCheckAt?: number;
  shareId?: string;
  shareSettings?: ShareSettings;
  smartRenameHistory?: SmartRenameEntry[];
  createdAt: number;
  updatedAt?: number;
};

export type Space = {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  description?: string;
  order?: number;
  archived?: boolean;
};

export type RuleMatchType = "domain" | "urlContains" | "titleContains";

export type RuleActions = {
  addTags?: string[];
  moveToSpace?: string;
  setType?: SessionType;
  pin?: boolean;
};

export type Rule = {
  id: string;
  name: string;
  matchType: RuleMatchType;
  pattern: string;
  actions: RuleActions;
  enabled: boolean;
  createdAt: number;
};

export type AppSettings = {
  enableTimeline: boolean;
  enableHealth: boolean;
  enableRam: boolean;
  density: "comfortable" | "compact";
  autoTagging: boolean;
  autoRulesOnSave: boolean;
  sharingEnabled: boolean;
  rules: Rule[];
};

export type TabNestState = {
  collections: Collection[];
  windows: OpenWindow[];
  sessions: SavedSession[];
  spaces: Space[];
  settings: AppSettings;
  activeSpace: string;
  extensionConnected: boolean;
};

export const DEFAULT_SETTINGS: AppSettings = {
  enableTimeline: false,
  enableHealth: false,
  enableRam: false,
  density: "comfortable",
  autoTagging: true,
  autoRulesOnSave: true,
  sharingEnabled: true,
  rules: [],
};

export const DEFAULT_SPACES: Space[] = [
  { id: "personal", name: "Personal", icon: "🌱", color: "#38BDF8", order: 0 },
  { id: "work", name: "Work", icon: "💼", color: "#A78BFA", order: 1 },
  { id: "research", name: "Research", icon: "🔬", color: "#34D399", order: 2 },
  { id: "design", name: "Design", icon: "🎨", color: "#FBBF24", order: 3 },
];
