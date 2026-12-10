import { effectLabel, plural, verdictLabel } from "./format";
import { pathToClear } from "./plan";
import type { Brief, Effect, Snapshot, Verdict } from "./types";

export type BuildRef = {
  pipeline?: string;
  build?: string;
  sha?: string;
  /** The CI run, so the build Clearance shows in Jira links back to it. */
  url?: string;
  repository?: string;
};

export type GateBlock = {
  effect: Extract<Effect, "nogo" | "hold">;
  title: string;
  owner?: string;
  next: string;
};

/** Who Clearance told on Jira about a blocked build, and where. */
export type GateTold = {
  people: string[];
  on?: string;
  note: string;
};

/** What CI prints when it asks whether this build may ship. It is the company brief, not a reading of the diff. */
export type GateReport = {
  verdict: Verdict;
  ship: boolean;
  score: number;
  project: string;
  version: string;
  headline: string;
  ci: string;
  build?: string;
  pipeline?: string;
  sha?: string;
  blocking: GateBlock[];
  more: number;
  path: string;
  told?: GateTold;
  message: string;
};

const BLOCKING_LIMIT = 8;

export function gateStatus(verdict: Verdict): number {
  if (verdict === "clear") return 200;
  if (verdict === "hold") return 409;
  return 423;
}

/** With the snapshot, a blocker nobody is named on is credited to the assignee of its work item, as the path to Clear does. */
export function gateReport(brief: Brief, build: BuildRef = {}, context: { snapshot?: Snapshot; told?: GateTold } = {}): GateReport {
  const path = pathToClear(brief, context.snapshot);
  const blocking = path.steps.filter((step) => step.effect === "nogo" || step.effect === "hold");
  const shown = blocking.slice(0, BLOCKING_LIMIT);
  const people = path.people.filter((group) => group.person).length;
  const ship = brief.verdict === "clear";
  const report: GateReport = {
    verdict: brief.verdict,
    ship,
    score: brief.score,
    project: brief.project.key,
    version: brief.release.name,
    headline: brief.headline,
    ci: brief.ci.status,
    blocking: shown.map((step) => ({
      effect: step.effect as GateBlock["effect"],
      title: step.title,
      ...(step.owner ? { owner: step.owner.name } : {}),
      next: step.action,
    })),
    more: blocking.length - shown.length,
    path:
      path.steps.length === 0
        ? "Nothing stands between this build and Clear."
        : `${plural(path.steps.length, "thing")}, ${plural(people, "person", "people")}. Done, it projects to ${verdictLabel(path.projected.verdict)} at ${path.projected.score}.`,
    message: ship
      ? "Clearance: clear to ship."
      : `Clearance: ${brief.verdict === "nogo" ? "no-go" : "hold"}. Do not ship this build.`,
  };
  if (build.pipeline) report.pipeline = build.pipeline;
  if (build.build) report.build = build.build;
  if (build.sha) report.sha = build.sha.slice(0, 12);
  if (context.told) report.told = context.told;
  return report;
}

/** The same answer as plain text, for CI logs that print the body as it is. */
export function gateText(report: GateReport): string {
  const lines = [report.message, `${report.project} ${report.version} is ${verdictLabel(report.verdict)} at ${report.score}/100. ${report.headline}`];
  if (report.blocking.length > 0) {
    lines.push("", "Blocking:");
    for (const item of report.blocking) {
      lines.push(`  ${effectLabel(item.effect).padEnd(6)} ${item.title}`);
      lines.push(`         Owner: ${item.owner ?? "nobody named"}`);
      lines.push(`         Next: ${item.next}`);
    }
    if (report.more > 0) lines.push(`  And ${report.more} more on the release desk.`);
  }
  lines.push("", `Path to Clear: ${report.path}`);
  if (report.told) lines.push(`Told: ${report.told.note}`);
  return `${lines.join("\n")}\n`;
}
