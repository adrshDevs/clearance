import { verdictLabel } from "./format";
import type { BuildRef } from "./gate";
import { pathToClear } from "./plan";
import type { Brief, Snapshot } from "./types";

const ISSUE_LIMIT = 100;
const TEXT_LIMIT = 255;
const URL_LIMIT = 2000;

/** The fields of Jira's build data that Clearance fills in. */
export type JiraBuild = {
  schemaVersion: "1.0";
  pipelineId: string;
  buildNumber: number;
  updateSequenceNumber: number;
  displayName: string;
  description: string;
  label: string;
  url: string;
  state: "successful" | "failed";
  lastUpdated: string;
  issueKeys: string[];
  references?: Array<{ commit: { id: string; repositoryUri: string } }>;
};

/**
 * One gate check as a Jira build on the version's work items, blockers first, failed unless the verdict is Clear.
 * Jira keeps one build per pipeline and build number, so a rerun of the same CI build replaces its check.
 * Null when the version has no work items to show it on, or there is no link to give it.
 */
export function gateBuild(input: { brief: Brief; snapshot: Snapshot; build: BuildRef; fallbackUrl?: string; now: Date }): JiraBuild | null {
  const { brief, snapshot, build, now } = input;
  const issueKeys = buildIssueKeys(brief, snapshot);
  const url = webUrl(build.url) ?? webUrl(input.fallbackUrl);
  if (issueKeys.length === 0 || !url) return null;
  const project = snapshot.project.key;
  const pipeline = build.pipeline?.trim();
  const result: JiraBuild = {
    schemaVersion: "1.0",
    pipelineId: clip(`clearance-${project}-${snapshot.release.id}${pipeline ? `-${slug(pipeline)}` : ""}`),
    buildNumber: buildNumber(build.build, now),
    updateSequenceNumber: now.getTime(),
    displayName: clip(`Clearance gate · ${project} ${snapshot.release.name}${pipeline ? ` · ${pipeline}` : ""}`),
    description: clip(`${verdictLabel(brief.verdict)} at ${brief.score}/100. ${brief.headline}`),
    label: clip(`${verdictLabel(brief.verdict)} ${brief.score}/100`),
    url,
    state: brief.verdict === "clear" ? "successful" : "failed",
    lastUpdated: now.toISOString(),
    issueKeys,
  };
  const repository = webUrl(build.repository);
  if (build.sha && /^[0-9a-f]{7,40}$/i.test(build.sha) && repository) {
    result.references = [{ commit: { id: build.sha, repositoryUri: repository } }];
  }
  return result;
}

/** CI build numbers become Jira's; anything that is not a plain number gets the time of the check, so each check is its own build. */
export function buildNumber(build: string | undefined, now: Date): number {
  const text = (build ?? "").trim();
  if (/^\d{1,15}$/.test(text)) return Number(text);
  return Math.floor(now.getTime() / 1000);
}

/** The version's work items, starting with the ones named on a no-go or hold. */
export function buildIssueKeys(brief: Brief, snapshot: Snapshot): string[] {
  const inVersion = new Set(snapshot.issues.map((issue) => issue.key));
  const blocking = pathToClear(brief, snapshot)
    .steps.filter((step) => step.effect === "nogo" || step.effect === "hold")
    .flatMap((step) => step.issueKeys);
  const keys = new Set<string>();
  for (const key of [...blocking, ...snapshot.issues.map((issue) => issue.key)]) {
    if (inVersion.has(key)) keys.add(key);
    if (keys.size === ISSUE_LIMIT) break;
  }
  return [...keys];
}

function webUrl(value: string | undefined): string | undefined {
  const text = (value ?? "").trim();
  if (!text || text.length > URL_LIMIT) return undefined;
  try {
    const url = new URL(text);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function clip(value: string): string {
  return value.length <= TEXT_LIMIT ? value : `${value.slice(0, TEXT_LIMIT - 1)}…`;
}
