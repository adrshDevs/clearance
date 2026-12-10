export type StatusCategory = "todo" | "indeterminate" | "done";

export type Priority = "Blocker" | "Critical" | "High" | "Medium" | "Low";

export type Person = {
  name: string;
  accountId?: string;
  role?: string;
};

export type Project = {
  key: string;
  name: string;
  lead?: Person;
};

export type Release = {
  id: string;
  name: string;
  releaseDate: string | null;
  released: boolean;
  description?: string;
};

export type CiStatus = "green" | "red" | "unknown";

export type CiState = {
  status: CiStatus;
  pipeline?: string;
  detail?: string;
};

export type BlockerLink = {
  key: string;
  summary: string;
  done: boolean;
};

export type Issue = {
  id?: string;
  key: string;
  summary: string;
  type: string;
  statusCategory: StatusCategory;
  statusName: string;
  priority: Priority;
  assignee: Person | null;
  components: string[];
  labels: string[];
  created: string;
  goalIds: string[];
  blockedBy: BlockerLink[];
  url?: string;
};

export type DecisionKind = "freeze" | "constraint" | "approval" | "note";

export type DecisionStatus = "accepted" | "proposed" | "superseded";

export type Decision = {
  id: string;
  title: string;
  url?: string;
  owner: Person;
  status: DecisionStatus;
  summary: string;
  kind: DecisionKind;
  window?: { start: string; end: string };
  appliesToComponents: string[];
  source: "confluence" | "graph";
};

export type IncidentSeverity = "sev-1" | "sev-2" | "sev-3";

export type Incident = {
  /** Jira's numeric id, when the incident came from Jira. */
  id?: string;
  key: string;
  summary: string;
  severity: IncidentSeverity;
  status: "open" | "mitigating" | "resolved";
  components: string[];
  openedAt: string;
  commander?: Person;
  inRelease?: boolean;
  url?: string;
};

export type GoalStatus = "on-track" | "at-risk" | "dropped" | "done";

export type Goal = {
  id: string;
  title: string;
  status: GoalStatus;
  owner?: Person;
  url?: string;
};

export type PullRequestStatus =
  | "open"
  | "merged"
  | "changes-requested"
  | "draft"
  | "declined";

export type PullRequest = {
  id: string;
  title: string;
  issueKey: string;
  status: PullRequestStatus;
  author: Person;
  reviewers: Person[];
  url?: string;
};

export type Acknowledgement = {
  role: string;
  person?: Person;
  status: "acknowledged" | "asked" | "missing" | "declined";
  issueKeys: string[];
  note?: string;
  at?: string;
};

export type SignOff = {
  role: string;
  status: "acknowledged" | "declined";
  actorName: string;
  actorAccountId?: string;
  note?: string;
  at: string;
};

export type RoleRequirement = {
  role: string;
  person?: Person;
};

/**
 * `open` lets anyone waive, and a waiver from someone else stays as a dissent. `owners` lets only the named person waive.
 * `permission` is `open` for people granted the "Waive Clearance signals" project permission; the named person can always waive.
 */
export type WaiverPolicy = "open" | "owners" | "permission";

/** `permission` lets only people granted the "File Clearance verdicts" project permission file a verdict. */
export type FilePolicy = "open" | "permission";

export type PastMiss = {
  id: string;
  title: string;
  when: string;
  components: string[];
  summary: string;
  url?: string;
};

export type Snapshot = {
  generatedAt: string;
  project: Project;
  release: Release;
  issues: Issue[];
  decisions: Decision[];
  incidents: Incident[];
  goals: Goal[];
  pullRequests: PullRequest[];
  acknowledgements: Acknowledgement[];
  history: PastMiss[];
  ci: CiState;
};

export type Effect = "nogo" | "hold" | "watch" | "support";

export type Verdict = "nogo" | "hold" | "clear";

export type Signal = {
  id: string;
  effect: Effect;
  points: number;
  rule: string;
  title: string;
  detail: string;
  action: string;
  sourceLabel: string;
  url?: string;
  issueKeys: string[];
  owner?: Person;
};

export type Waiver = {
  signalId: string;
  reason: string;
  actorName: string;
  actorAccountId?: string;
  at: string;
  effect?: Effect;
  points?: number;
};

export type WaiverRequest = {
  id: string;
  signalId: string;
  title: string;
  reason: string;
  requestedBy: Person;
  owner: Person;
  at: string;
  status: "pending" | "approved" | "declined";
  decidedAt?: string;
  note?: string;
};

export type HistoryKind =
  | "waived"
  | "withdrawn"
  | "requested"
  | "approved"
  | "declined"
  | "filed"
  | "acknowledged"
  | "signoff-declined"
  | "gate"
  | "alerted"
  | "released"
  | "unreleased"
  | "incident";

export type HistoryEvent = {
  kind: HistoryKind;
  title: string;
  actorName: string;
  actorAccountId?: string;
  signalId?: string;
  note?: string;
  at: string;
};

export type ReleaseDecision = {
  verdict: Verdict;
  score: number;
  note: string;
  actorName: string;
  actorAccountId?: string;
  at: string;
  headline: string;
  recordUrl?: string;
};

/** The verdict a version had at the moment someone released it in Jira. */
export type ShippedRecord = {
  versionName: string;
  projectName: string;
  verdict: Verdict;
  score: number;
  headline: string;
  open: string[];
  waived: number;
  actorName: string;
  actorAccountId?: string;
  at: string;
  /** Components of the version's work when it shipped, which later incidents are matched against. */
  components?: string[];
  after?: AfterIncident[];
};

/** An incident opened in the week after a release, on a component the release touched. */
export type AfterIncident = {
  key: string;
  summary: string;
  severity: IncidentSeverity;
  openedAt: string;
  components: string[];
  url?: string;
  /** Whole days between the release and the incident. */
  days: number;
};

export const MIN_WAIVER_REASON = 20;

export type WaivedSignal = Signal & { waiver: Waiver };

export type LapsedSignal = Signal & { waiver: Waiver; lapse: string };

export type ClearStep = {
  signalId: string;
  title: string;
  action: string;
  effect: Effect;
  points: number;
  owner?: Person;
  issueKeys: string[];
};

export type ClearPath = {
  steps: ClearStep[];
  people: { person?: Person; steps: number }[];
  projected: { verdict: Verdict; score: number };
};

export type BriefDigest = {
  at: string;
  verdict: Verdict;
  score: number;
  signals: { id: string; title: string; effect: Effect; points: number }[];
};

export type BriefChange = {
  kind: "added" | "removed" | "changed";
  id: string;
  title: string;
  effect: Effect;
  before?: Effect;
  delta: number;
};

export type Brief = {
  project: Project;
  release: Release;
  ci: CiState;
  generatedAt: string;
  verdict: Verdict;
  score: number;
  headline: string;
  signals: Signal[];
  waived: WaivedSignal[];
  lapsed: LapsedSignal[];
  counts: { nogo: number; hold: number; watch: number; support: number };
  contestedIssueKeys: string[];
  issueCount: number;
  quietIssueCount: number;
  actions: string[];
};
