import type { DigestPair } from "./engine/changes";
import type { BlockingSet } from "./engine/jql";
import type { TokenUse } from "./engine/tokens";
import type { Queue } from "./engine/queue";
import type {
  Acknowledgement,
  Brief,
  BriefChange,
  ClearPath,
  FilePolicy,
  HistoryEvent,
  Person,
  Release,
  ReleaseDecision,
  RoleRequirement,
  ShippedRecord,
  SignOff,
  Snapshot,
  Verdict,
  Waiver,
  WaiverPolicy,
  WaiverRequest,
} from "./engine/types";

export type StoredRelease = {
  waivers: Waiver[];
  decision: ReleaseDecision | null;
  requests: WaiverRequest[];
  signOffs: SignOff[];
  history: HistoryEvent[];
  digests: DigestPair;
  shipped: ShippedRecord | null;
  /** What `clearanceBlocking()` returns for this version. */
  blocking?: BlockingSet;
  /** The verdict last published to the Jira project, so Confluence sees the desk's verdict. */
  published?: { print: string; at: string };
};

export type QueueView = { ok: true; me: string } & Queue;

/** How Clearance tells people when something blocks or gets worse, set per project. */
export type NoticeSettings = {
  /** Mention the owners of what blocked a build when the deploy gate stops it. */
  gate: boolean;
  /** Check upcoming releases every hour and comment when one gets worse. */
  watch: boolean;
  /** Whose Jira access the hourly check reads with: whoever switched it on. */
  watchAs?: Person;
  /** Mentioned on every alert, for example the release manager. */
  watchers: Person[];
};

/** The last hourly check of one project. */
export type WatchRun = { at: string; checked: number; alerted: number; error?: string };

export type ShippedRow = ShippedRecord & { projectKey: string; versionId: string };

export type SourcePage = {
  id: string;
  title: string;
  url?: string;
  spaceKey?: string;
  owner?: string;
  structured: boolean;
};

export type Sources = {
  issues: number;
  pages: SourcePage[];
  pageLookup: "labels" | "search" | "none";
  incidents: number;
  graph: string[];
  decisionSpace?: string;
};

export type DeskView = {
  ok: true;
  sample?: boolean;
  projectKey: string;
  projectName: string;
  versionId: string;
  release: Release;
  brief: Brief & { decision: ReleaseDecision | null };
  path: ClearPath;
  changes: { since: string; items: BriefChange[] } | null;
  history: HistoryEvent[];
  requests: WaiverRequest[];
  signOffs: Acknowledgement[];
  me: Person | null;
  mine: string[];
  notes: string[];
  sources: Sources;
  recordSpace: string;
  waiverPolicy: WaiverPolicy;
  filePolicy: FilePolicy;
  /** Whether the viewer holds the Clearance permissions these policies ask for. Always true when a policy asks for none. */
  granted: { waive: boolean; file: boolean };
  versionUrl?: string;
  comment?: string;
  generatedAt: string;
  /** Only for the Clearance website, through the web API. */
  snapshot?: Snapshot;
};

export type ReleaseRow = {
  projectKey: string;
  projectName: string;
  versionId: string;
  versionName: string;
  releaseDate: string | null;
};

export type RowVerdict = {
  ok: true;
  projectKey: string;
  versionId: string;
  verdict: Verdict;
  score: number;
  headline: string;
  steps: number;
  people: number;
  waived: number;
  filed: ReleaseDecision | null;
};

export type SettingsView = {
  ok: true;
  projectKey: string;
  projectName: string;
  canEdit: boolean;
  settings: {
    roles: RoleRequirement[];
    labels: string[];
    spaces: string[];
    incidentType: string;
    incidentProjects: string[];
    recordSpace: string;
    lateScopeHours: number;
    waiverPolicy: WaiverPolicy;
    filePolicy: FilePolicy;
    notices: NoticeSettings;
    builds: boolean;
  };
  spaces: Array<{ key: string; name: string }>;
  projects: Array<{ key: string; name: string }>;
  watching: WatchRun | null;
};

export type GateView = {
  ok: true;
  canEdit: boolean;
  url: string | null;
  configured: boolean;
  tokens: Array<{ id: string; name: string; projects: string[]; createdBy: string; createdAt: string; hint: string; lastUsed?: TokenUse }>;
  limit: number;
  projects: Array<{ key: string; name: string }>;
  /** A token that was just created, shown this once. */
  revealed?: { id: string; token: string };
};

export type HealthCheck = { id: string; label: string; ok: boolean; detail: string };

export type Failure = { ok: false; error: string };
