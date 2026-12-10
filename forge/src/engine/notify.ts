import { plural, verdictLabel } from "./format";
import type { BuildRef } from "./gate";
import { pathToClear } from "./plan";
import type { Brief, ClearStep, LapsedSignal, Person, Snapshot, Verdict } from "./types";

/** One comment paragraph. A person with a Jira account becomes a mention; anyone else is written by name. */
export type Line = Array<string | Person>;

export type Mentionable = Person & { accountId: string };

export type OwnerSteps = { person: Mentionable; steps: ClearStep[] };

/** What the hourly check saw, so the next check can tell whether the release got worse. */
export type Watched = { at: string; verdict: Verdict; score: number; blocking: string[]; lapsed: string[] };

export type Worse = {
  before: { verdict: Verdict; score: number };
  dropped: boolean;
  /** Up to five no-go and hold steps that were not blocking last time, or the top ones when the drop came from the score alone. */
  causes: ClearStep[];
  /** Causes past the first five. */
  more: number;
  lapsed: LapsedSignal[];
};

const RANK: Record<Verdict, number> = { clear: 0, hold: 1, nogo: 2 };
const OWNERS_SHOWN = 8;
const CAUSES_SHOWN = 5;
const LAPSED_SHOWN = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_MS = 2 * DAY_MS;

/** Who can clear each no-go and hold, up to eight people in the order the brief ranks their blockers. Steps with nobody to mention are left out. */
export function blockOwners(brief: Brief, snapshot: Snapshot): OwnerSteps[] {
  const groups = new Map<string, OwnerSteps>();
  for (const step of blockingSteps(brief, snapshot)) {
    const accountId = step.owner?.accountId;
    if (!step.owner || !accountId) continue;
    const group = groups.get(accountId) ?? { person: { ...step.owner, accountId }, steps: [] };
    group.steps.push(step);
    groups.set(accountId, group);
  }
  return [...groups.values()].slice(0, OWNERS_SHOWN);
}

/** One line per person, so everyone told is mentioned once, with their worst blocker in full and the rest by title. */
export function blockComment(input: { snapshot: Snapshot; brief: Brief; build: BuildRef; owners: OwnerSteps[] }): Line[] {
  const { snapshot, brief } = input;
  const lines: Line[] = [
    [`Clearance stopped ${buildLabel(input.build)} for ${snapshot.release.name}. It is ${verdictLabel(brief.verdict)} at ${brief.score}/100.`],
  ];
  for (const { person, steps } of input.owners) {
    const [first, ...rest] = steps;
    if (!first) continue;
    const also = rest.length > 0 ? ` Also: ${rest.map((step) => step.title).join("; ")}.` : "";
    lines.push([person, `: ${first.title}. ${first.action}${also}`]);
  }
  lines.push(["Fix them, or waive them with a reason on the Clearance release desk. Clearance tells each owner about a blocker once a day at most."]);
  return lines;
}

export function buildLabel(build: BuildRef): string {
  if (build.build && build.pipeline) return `build ${build.build} of ${build.pipeline}`;
  if (build.build) return `build ${build.build}`;
  if (build.pipeline) return `a ${build.pipeline} build`;
  if (build.sha) return `commit ${build.sha.slice(0, 12)}`;
  return "a build";
}

export function watchState(brief: Brief, at: string): Watched {
  return {
    at,
    verdict: brief.verdict,
    score: brief.score,
    blocking: brief.signals.filter((signal) => signal.effect === "nogo" || signal.effect === "hold").map((signal) => signal.id),
    lapsed: brief.lapsed.map((signal) => signal.id),
  };
}

/** A look older than two days is no baseline: the check starts over rather than report everything that changed while it was away. */
export function freshWatch(watched: Watched | undefined, now: Date): Watched | undefined {
  if (!watched) return undefined;
  const at = Date.parse(watched.at);
  return Number.isFinite(at) && now.getTime() - at < STALE_MS ? watched : undefined;
}

/** Null on the first look, and whenever the verdict held or improved and no new waiver lapsed. */
export function whatGotWorse(before: Watched | undefined, brief: Brief, snapshot: Snapshot): Worse | null {
  if (!before) return null;
  const dropped = RANK[brief.verdict] > RANK[before.verdict];
  const lapsed = brief.lapsed.filter((signal) => !before.lapsed.includes(signal.id));
  if (!dropped && lapsed.length === 0) return null;
  const steps = pathToClear(brief, snapshot).steps;
  const blocking = steps.filter((step) => step.effect === "nogo" || step.effect === "hold");
  const fresh = blocking.filter((step) => !before.blocking.includes(step.signalId));
  const causes = !dropped ? [] : fresh.length > 0 ? fresh : blocking.length > 0 ? blocking : steps;
  return {
    before: { verdict: before.verdict, score: before.score },
    dropped,
    causes: causes.slice(0, CAUSES_SHOWN),
    more: Math.max(0, causes.length - CAUSES_SHOWN),
    lapsed: lapsed.slice(0, LAPSED_SHOWN),
  };
}

/** The same change on the same day reads the same, so a repeat check or a flapping signal cannot alert twice. */
export function worseSubject(brief: Brief, worse: Worse): string {
  const ids = [...worse.causes.map((step) => step.signalId), ...worse.lapsed.map((signal) => signal.id)].sort();
  return `alert:${brief.verdict}:${ids.join(",")}`;
}

export function worseComment(input: { snapshot: Snapshot; brief: Brief; worse: Worse; watchers: Person[] }): Line[] {
  const { snapshot, brief, worse } = input;
  const release = snapshot.release.name;
  const count = worse.lapsed.length;
  const head = worse.dropped
    ? `Clearance: ${release} dropped from ${verdictLabel(worse.before.verdict)} to ${verdictLabel(brief.verdict)}, ${brief.score}/100.`
    : `Clearance: ${count === 1 ? "a waiver" : `${count} waivers`} on ${release} no longer ${count === 1 ? "applies" : "apply"}. It is ${verdictLabel(brief.verdict)} at ${brief.score}/100.`;
  const named = new Set([...worse.causes.map((step) => step.owner?.accountId), ...worse.lapsed.map((signal) => signal.waiver.actorAccountId)]);
  const watchers = input.watchers.filter((person) => !person.accountId || !named.has(person.accountId));
  const lines: Line[] = [[...watchers.flatMap((person) => [person, " "]), head]];
  const byOwner = new Map<string, { owner?: Person; steps: ClearStep[] }>();
  for (const step of worse.causes) {
    const key = step.owner ? (step.owner.accountId ?? `name:${step.owner.name}`) : `step:${step.signalId}`;
    const group = byOwner.get(key) ?? { owner: step.owner, steps: [] };
    group.steps.push(step);
    byOwner.set(key, group);
  }
  for (const { owner, steps } of byOwner.values()) {
    const [first, ...rest] = steps;
    const also = rest.length > 0 ? ` Also: ${rest.map((step) => step.title).join("; ")}.` : "";
    const said = `${first.title}. ${first.action}${also}`;
    lines.push(owner ? [owner, `: ${said}`] : [said]);
  }
  if (worse.more > 0) lines.push([`${plural(worse.more, "more blocker")} on the release desk.`]);
  for (const signal of worse.lapsed) {
    lines.push([{ name: signal.waiver.actorName, accountId: signal.waiver.actorAccountId }, `: ${signal.title}. ${signal.lapse}`]);
  }
  lines.push([`The Clearance release desk for ${release} has the path to Clear.`]);
  return lines;
}

/** Everyone a comment mentions, once each. */
export function mentioned(lines: Line[]): Mentionable[] {
  const seen = new Map<string, Mentionable>();
  for (const part of lines.flat()) {
    if (typeof part !== "string" && part.accountId && !seen.has(part.accountId)) seen.set(part.accountId, { ...part, accountId: part.accountId });
  }
  return [...seen.values()];
}

/** The work item a notice goes on: the first one the signal names that is in the version, then any it names, then the version's first. */
export function noticeTarget(snapshot: Snapshot, issueKeys: string[] = []): string | undefined {
  return issueKeys.find((key) => snapshot.issues.some((issue) => issue.key === key)) ?? issueKeys[0] ?? snapshot.issues[0]?.key;
}

/** Unreleased versions worth an hourly look: due in the next two weeks, or up to a week late. */
export function dueSoon(releaseDate: string | null, now: Date, ahead = 14, late = 7): boolean {
  if (!releaseDate || !/^\d{4}-\d{2}-\d{2}/.test(releaseDate)) return false;
  const day = Date.UTC(Number(releaseDate.slice(0, 4)), Number(releaseDate.slice(5, 7)) - 1, Number(releaseDate.slice(8, 10)));
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Math.round((day - today) / DAY_MS);
  return days <= ahead && days >= -late;
}

function blockingSteps(brief: Brief, snapshot: Snapshot): ClearStep[] {
  return pathToClear(brief, snapshot).steps.filter((step) => step.effect === "nogo" || step.effect === "hold");
}
