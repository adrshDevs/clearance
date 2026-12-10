import { plural } from "./format";
import type { AfterIncident, Incident, PastMiss, ShippedRecord } from "./types";

/** An incident opened this many days after a release, on a component it touched, goes on the release's record. */
export const AFTER_DAYS = 7;
const AFTER_LIMIT = 10;
const DAY_MS = 86_400_000;

/** Incidents opened within a week of the release, on a component it touched, oldest first. */
export function incidentsAfter(shipped: Pick<ShippedRecord, "at" | "components">, incidents: Incident[]): AfterIncident[] {
  const components = new Set((shipped.components ?? []).map((name) => name.toLowerCase()));
  const start = Date.parse(shipped.at);
  if (components.size === 0 || !Number.isFinite(start)) return [];
  return incidents
    .flatMap((incident) => {
      const opened = Date.parse(incident.openedAt);
      if (!Number.isFinite(opened) || opened < start || opened > start + AFTER_DAYS * DAY_MS) return [];
      const touched = incident.components.filter((name) => components.has(name.toLowerCase()));
      if (touched.length === 0) return [];
      return [
        {
          key: incident.key,
          summary: incident.summary,
          severity: incident.severity,
          openedAt: incident.openedAt,
          components: touched,
          url: incident.url,
          days: Math.floor((opened - start) / DAY_MS),
        },
      ];
    })
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}

/** Adds what is new to the record, once per incident. */
export function mergeAfter(existing: AfterIncident[], found: AfterIncident[]): { after: AfterIncident[]; added: AfterIncident[] } {
  const known = new Set(existing.map((item) => item.key));
  const added = found.filter((item) => !known.has(item.key)).slice(0, Math.max(0, AFTER_LIMIT - existing.length));
  return { after: [...existing, ...added], added };
}

/** A release stays open to new incidents for its first week, and a day more for Jira search to catch up. */
export function stillWatching(shipped: Pick<ShippedRecord, "at">, now: Date): boolean {
  const at = Date.parse(shipped.at);
  return Number.isFinite(at) && now.getTime() - at <= (AFTER_DAYS + 1) * DAY_MS;
}

export function afterText(days: number, versionName: string): string {
  return days === 0 ? `the day ${versionName} shipped` : `${plural(days, "day")} after ${versionName} shipped`;
}

/**
 * Resolved incidents that followed a release, as past misses. Only incidents in `seen`, which the reader's own search returned,
 * so a release record never shows someone an incident from a project they cannot open.
 */
export function missesAfter(rows: Array<{ shipped: ShippedRecord | null }>, seen: Incident[]): PastMiss[] {
  const visible = new Map(seen.map((incident) => [incident.key, incident]));
  const misses: PastMiss[] = [];
  for (const { shipped } of rows) {
    for (const item of shipped?.after ?? []) {
      const incident = visible.get(item.key);
      if (!incident || incident.status !== "resolved") continue;
      misses.push({
        id: item.key,
        title: incident.summary,
        when: incident.openedAt,
        components: item.components,
        summary: `${item.key} opened ${afterText(item.days, shipped?.versionName ?? "the release")}.`,
        url: incident.url,
      });
    }
  }
  return misses;
}

/** The incident history with misses that followed a release in place of the plain entries for the same incident. */
export function withMisses(history: PastMiss[], misses: PastMiss[], limit = 6): PastMiss[] {
  const byId = new Map(history.map((miss) => [miss.id, miss]));
  for (const miss of misses) byId.set(miss.id, miss);
  return [...byId.values()].sort((a, b) => b.when.localeCompare(a.when)).slice(0, limit);
}
