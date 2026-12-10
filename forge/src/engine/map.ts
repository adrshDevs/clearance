import { inferComponents, inferDecisionKind, namedOwner, parseWindow } from "./parse";
import type {
  Acknowledgement,
  CiState,
  Decision,
  DecisionKind,
  DecisionStatus,
  IncidentSeverity,
  Issue,
  Person,
  Priority,
  StatusCategory,
} from "./types";

export type JiraIssueRaw = {
  id?: string;
  key: string;
  fields?: {
    summary?: string;
    created?: string;
    labels?: string[];
    status?: { name?: string; statusCategory?: { key?: string } };
    issuetype?: { name?: string };
    priority?: { name?: string };
    assignee?: { displayName?: string; accountId?: string } | null;
    components?: { name?: string }[];
    issuelinks?: Array<{
      type?: { inward?: string; outward?: string };
      inwardIssue?: LinkedIssueRaw;
      outwardIssue?: LinkedIssueRaw;
    }>;
  };
};

type LinkedIssueRaw = {
  key?: string;
  fields?: { summary?: string; status?: { statusCategory?: { key?: string } } };
};

export function mapPriority(name?: string): Priority {
  const normalized = (name ?? "").toLowerCase();
  if (normalized === "blocker" || normalized === "highest") return "Blocker";
  if (normalized === "critical") return "Critical";
  if (normalized === "high" || normalized === "major") return "High";
  if (normalized === "low" || normalized === "lowest" || normalized === "minor" || normalized === "trivial") {
    return "Low";
  }
  return "Medium";
}

export function mapStatusCategory(key?: string): StatusCategory {
  if (key === "done") return "done";
  if (key === "indeterminate") return "indeterminate";
  return "todo";
}

export function mapIssue(raw: JiraIssueRaw): Issue {
  const fields = raw.fields ?? {};
  const assignee = fields.assignee?.displayName
    ? { name: fields.assignee.displayName, accountId: fields.assignee.accountId }
    : null;
  return {
    id: raw.id,
    key: raw.key,
    summary: fields.summary ?? raw.key,
    type: fields.issuetype?.name ?? "Task",
    statusCategory: mapStatusCategory(fields.status?.statusCategory?.key),
    statusName: fields.status?.name ?? "To Do",
    priority: mapPriority(fields.priority?.name),
    assignee,
    components: (fields.components ?? []).map((component) => component.name).filter((name): name is string => Boolean(name)),
    labels: fields.labels ?? [],
    created: fields.created ?? new Date(0).toISOString(),
    goalIds: [],
    blockedBy: (fields.issuelinks ?? []).flatMap((link) => {
      const other = link.inwardIssue;
      if (!other?.key || !/blocked by/i.test(link.type?.inward ?? "")) return [];
      return [
        {
          key: other.key,
          summary: other.fields?.summary ?? other.key,
          done: other.fields?.status?.statusCategory?.key === "done",
        },
      ];
    }),
  };
}

export function severityFromLabels(priority: Priority, labels: string[]): IncidentSeverity {
  if (labels.some((label) => /sev-?1|severity-1/i.test(label))) return "sev-1";
  if (labels.some((label) => /sev-?2|severity-2/i.test(label))) return "sev-2";
  if (labels.some((label) => /sev-?3|severity-3/i.test(label))) return "sev-3";
  if (priority === "Blocker") return "sev-1";
  if (priority === "Critical" || priority === "High") return "sev-2";
  return "sev-3";
}

const ACK_SPECS = [
  { role: "Security", labels: ["ack-security", "security-review"] },
  { role: "On-call", labels: ["ack-oncall"] },
  { role: "Support", labels: ["ack-support"] },
];

export const SIGN_OFF_LABELS = ACK_SPECS.flatMap((spec) => spec.labels);

export function acknowledgementsFromIssues(issues: Issue[]): Acknowledgement[] {
  return ACK_SPECS.flatMap((spec) => {
    const matched = issues.filter((issue) =>
      issue.labels.some((label) => spec.labels.includes(label)),
    );
    if (matched.length === 0) return [];
    const open = matched.filter((issue) => issue.statusCategory !== "done");
    const assignee = open.find((issue) => issue.assignee)?.assignee ?? matched.find((issue) => issue.assignee)?.assignee;
    const status = open.length === 0 ? "acknowledged" : assignee ? "asked" : "missing";
    return [
      {
        role: spec.role,
        person: status === "missing" ? undefined : assignee ?? undefined,
        status,
        issueKeys: matched.map((issue) => issue.key),
      },
    ];
  });
}

export function decisionFromText(input: {
  id: string;
  title: string;
  text: string;
  url?: string;
  owner: Person;
  knownComponents: string[];
  referenceYear: number;
}): Decision {
  const blob = `${input.title}\n${input.text}`;
  const kind = inferDecisionKind(blob);
  const window = parseWindow(blob, input.referenceYear) ?? undefined;
  const named = namedOwner(blob);
  const status = /superseded/i.test(blob)
    ? "superseded"
    : /\b(proposed|draft|rfc)\b/i.test(blob)
      ? "proposed"
      : "accepted";
  return {
    id: input.id,
    title: input.title,
    url: input.url,
    owner: named ? { name: named } : input.owner,
    status,
    summary: clip(input.text.trim() || input.title, 300),
    kind,
    window,
    appliesToComponents: inferComponents(blob, input.knownComponents),
    source: "confluence",
  };
}

export type FreezeBlock = {
  kind: DecisionKind;
  status: DecisionStatus;
  start?: string;
  end?: string;
  components: string[];
  versions: string[];
  owner?: Person;
  note: string;
};

const SYSTEM_PARAMS = new Set([
  "local-id",
  "localId",
  "extension-id",
  "extensionId",
  "extension-key",
  "extension-type",
  "extension-title",
  "extensionTitle",
  "forge-environment",
  "forgeEnvironment",
  "render",
  "layout",
  "text",
]);

export function freezeBlocksFromStorage(storage: string): FreezeBlock[] {
  if (!storage.includes("clearance-freeze")) return [];
  const pattern = /<ac:adf-extension>[\s\S]*?<\/ac:adf-extension>|<ac:structured-macro[\s\S]*?<\/ac:structured-macro>/g;
  return (storage.match(pattern) ?? [])
    .filter((chunk) => chunk.includes("clearance-freeze"))
    .map((chunk) => freezeBlockFrom(macroParams(chunk)));
}

export function freezeBlockFrom(params: Record<string, string | undefined>): FreezeBlock {
  const start = isoDay(params.start);
  const end = isoDay(params.end) ?? start;
  return {
    kind: params.kind === "constraint" ? "constraint" : params.kind === "approval" ? "approval" : "freeze",
    status: params.status === "proposed" ? "proposed" : "accepted",
    start,
    end,
    components: splitList(params.components),
    versions: splitList(params.versions),
    owner: params.owner ? { name: params.ownerName?.trim() || "Freeze owner", accountId: params.owner.trim() } : undefined,
    note: (params.note ?? "").trim(),
  };
}

export function decisionFromFreezeBlock(input: {
  id: string;
  title: string;
  url?: string;
  block: FreezeBlock;
  fallbackOwner: Person;
  knownComponents: string[];
}): Decision | null {
  const known = new Set(input.knownComponents.map((name) => name.toLowerCase()));
  const block = input.block;
  const touched = block.components.filter((name) => known.has(name.toLowerCase()));
  if (block.components.length > 0 && touched.length === 0) return null;
  return {
    id: input.id,
    title: input.title,
    url: input.url,
    owner: block.owner ?? input.fallbackOwner,
    status: block.status,
    summary: clip(block.note || input.title, 300),
    kind: block.kind,
    window: block.start ? { start: block.start, end: block.end ?? block.start } : undefined,
    appliesToComponents: touched,
    source: "confluence",
  };
}

function macroParams(chunk: string): Record<string, string> {
  const params: Record<string, string> = {};
  const leaf = /<ac:(?:adf-)?parameter (?:key|ac:name)="([^"]+)">([^<]*)<\/ac:(?:adf-)?parameter>/g;
  for (const [, key, value] of chunk.matchAll(leaf)) {
    if (!SYSTEM_PARAMS.has(key)) params[key] = decodeEntities(value).trim();
  }
  const multi = /<ac:adf-parameter key="([^"]+)">((?:\s*<ac:adf-parameter-value>[^<]*<\/ac:adf-parameter-value>\s*)+)<\/ac:adf-parameter>/g;
  for (const [, key, inner] of chunk.matchAll(multi)) {
    params[key] = [...inner.matchAll(/<ac:adf-parameter-value>([^<]*)<\/ac:adf-parameter-value>/g)]
      .map((match) => decodeEntities(match[1]).trim())
      .join(",");
  }
  return params;
}

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

function isoDay(value?: string): string | undefined {
  const match = (value ?? "").match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : undefined;
}

function splitList(value?: string): string[] {
  return (value ?? "")
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function clip(text: string, limit: number): string {
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"));
  return `${(stop > limit * 0.5 ? cut.slice(0, stop + 1) : cut).trim()}…`;
}

export function ciFromDeployments(
  deployments: { state?: string; pipeline?: string }[],
  fallbackPipeline?: string,
): CiState {
  const failed = deployments.find((item) => /FAILED|ROLLED_BACK/.test((item.state ?? "").toUpperCase()));
  if (failed) {
    return {
      status: "red",
      pipeline: failed.pipeline ?? fallbackPipeline,
      detail: "A linked deployment failed or was rolled back.",
    };
  }
  const succeeded = deployments.find((item) => (item.state ?? "").toUpperCase() === "SUCCESSFUL");
  if (succeeded) {
    return {
      status: "green",
      pipeline: succeeded.pipeline ?? fallbackPipeline,
      detail: "A linked deployment succeeded.",
    };
  }
  return {
    status: "unknown",
    pipeline: fallbackPipeline,
    detail: "No successful or failed deployment is linked to this version.",
  };
}
