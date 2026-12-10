import type { Brief, Snapshot, Verdict } from "./types";

/** Jira takes at most 1,000 values on the right-hand side of a custom function's JQL. */
const VALUE_LIMIT = 1000;

/** The work items holding back one unreleased version, as of the last time Clearance judged it. */
export type BlockingSet = { at: string; versionName: string; verdict: Verdict; ids: string[] };

/** Ids of the work items and incidents named on the brief's open no-gos and holds. A shipped release blocks nothing. */
export function blockingSet(brief: Brief, snapshot: Snapshot, at: string, shipped = false): BlockingSet {
  const idOf = new Map<string, string>();
  for (const item of [...snapshot.issues, ...snapshot.incidents]) if (item.id) idOf.set(item.key, item.id);
  const ids = new Set<string>();
  if (!shipped) {
    for (const signal of brief.signals) {
      if (signal.effect !== "nogo" && signal.effect !== "hold") continue;
      for (const key of signal.issueKeys) {
        const id = idOf.get(key);
        if (id) ids.add(id);
      }
    }
  }
  return { at, versionName: snapshot.release.name, verdict: brief.verdict, ids: [...ids].sort((a, b) => Number(a) - Number(b)) };
}

export function sameBlocking(before: BlockingSet | undefined, after: BlockingSet): boolean {
  return Boolean(before) && before?.versionName === after.versionName && before.verdict === after.verdict && before.ids.join() === after.ids.join();
}

export type BlockingRow = { projectKey: string; versionId: string; blocking?: BlockingSet; shipped?: unknown };

export type BlockingArguments = { project?: string; version?: string };

/** `clearanceBlocking()`, `clearanceBlocking("PAY")`, or `clearanceBlocking("PAY", "2.4 Filing week")`. */
export function blockingArguments(values: unknown[] = []): BlockingArguments | { error: string } {
  const [project, version] = values.map((value) => String(value ?? "").trim());
  if (project && !/^[A-Za-z][A-Za-z0-9_]{1,9}$/.test(project)) {
    return { error: `clearanceBlocking() takes a project key first, like clearanceBlocking("PAY"). "${project}" is not a project key.` };
  }
  return { project: project ? project.toUpperCase() : undefined, version: version || undefined };
}

/** Ids of the work items named on a no-go or hold in matching releases that have not shipped. */
export function blockingIds(rows: BlockingRow[], wanted: BlockingArguments): string[] {
  const version = wanted.version ? loose(wanted.version) : undefined;
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.shipped || !row.blocking) continue;
    if (wanted.project && row.projectKey !== wanted.project) continue;
    if (version && loose(row.blocking.versionName) !== version && row.versionId !== wanted.version) continue;
    for (const id of row.blocking.ids) if (/^\d+$/.test(id)) ids.add(id);
  }
  return [...ids].sort((a, b) => Number(a) - Number(b)).slice(0, VALUE_LIMIT);
}

/** The JQL that stands in for the function. With nothing blocking, `in` matches no work item and `not in` matches every one. */
export function blockingJql(ids: string[], negate: boolean): string {
  if (ids.length === 0) return negate ? "id != -1" : "id = -1";
  return `id ${negate ? "not in" : "in"} (${ids.join(", ")})`;
}

function loose(name: string): string {
  return name.replace(/\+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}
