import type { DecisionKind } from "./types";

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function iso(year: number, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function ordered(start: string | null, end: string | null): { start: string; end: string } | null {
  if (!start || !end) return null;
  return start <= end ? { start, end } : { start: end, end: start };
}

export function parseWindow(
  text: string,
  referenceYear: number,
): { start: string; end: string } | null {
  const normalized = text.replace(/[–—]/g, "-");

  const isoRange = normalized.match(
    /(\d{4}-\d{2}-\d{2})\s*(?:to|through|-)\s*(\d{4}-\d{2}-\d{2})/i,
  );
  if (isoRange) return ordered(isoRange[1], isoRange[2]);

  const dayRange = normalized.match(
    /(?<!\d)(\d{1,2})\s*-\s*(\d{1,2})\s+([A-Za-z]+)(?:\s+(\d{4}))?/,
  );
  if (dayRange) {
    const month = MONTHS[dayRange[3].toLowerCase()];
    if (month) {
      const year = dayRange[4] ? Number(dayRange[4]) : referenceYear;
      const window = ordered(
        iso(year, month, Number(dayRange[1])),
        iso(year, month, Number(dayRange[2])),
      );
      if (window) return window;
    }
  }

  const monthFirst = normalized.match(
    /\b([A-Za-z]+)\s+(\d{1,2})\s*-\s*(\d{1,2}),?\s*(\d{4})?/,
  );
  if (monthFirst) {
    const month = MONTHS[monthFirst[1].toLowerCase()];
    if (month) {
      const year = monthFirst[4] ? Number(monthFirst[4]) : referenceYear;
      const window = ordered(
        iso(year, month, Number(monthFirst[2])),
        iso(year, month, Number(monthFirst[3])),
      );
      if (window) return window;
    }
  }

  const span = normalized.match(
    /(\d{1,2})\s+([A-Za-z]+)\s*(\d{4})?\s*-\s*(\d{1,2})\s+([A-Za-z]+)\s*(\d{4})?/,
  );
  if (span) {
    const startMonth = MONTHS[span[2].toLowerCase()];
    const endMonth = MONTHS[span[5].toLowerCase()];
    if (startMonth && endMonth) {
      const endYear = span[6] ? Number(span[6]) : span[3] ? Number(span[3]) : referenceYear;
      const startYear = span[3] ? Number(span[3]) : endYear;
      return ordered(
        iso(startYear, startMonth, Number(span[1])),
        iso(endYear, endMonth, Number(span[4])),
      );
    }
  }

  return null;
}

export function inferDecisionKind(text: string): DecisionKind {
  const normalized = text.toLowerCase();
  if (
    /(freeze|do not (ship|deploy|release)|change freeze|release freeze|no deploys)/.test(
      normalized,
    )
  ) {
    return "freeze";
  }
  if (/(approved|approval|hotfix path|cleared to)/.test(normalized)) return "approval";
  if (/(constraint|must not|not allowed)/.test(normalized)) return "constraint";
  return "note";
}

const OWNER_CUE =
  /\b(?:(?:decision |page )?owner\s*(?::|is)|owned by|decided by|approved by|accepted by|signed off by|approver\s*:|waivers?(?: in writing)?(?: only)? from)\s*/giu;
const FULL_NAME = /^@?(\p{Lu}[\p{Ll}'’-]+(?:[ \t]+\p{Lu}[\p{Ll}'’-]+){1,2})/u;

export function namedOwner(text: string): string | null {
  for (const cue of text.matchAll(OWNER_CUE)) {
    const name = text.slice((cue.index ?? 0) + cue[0].length).match(FULL_NAME);
    if (name) return name[1];
  }
  return null;
}

export function normalizePhrase(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** A query string can carry a space as "+", and people type names in any case. Those count only when nothing matches exactly and one version fits. */
export function findVersion<T extends { id: string; name: string }>(versions: T[], wanted: { versionId?: string; versionName?: string }): T | undefined {
  const exact = versions.find((item) => item.id === wanted.versionId || item.name === wanted.versionName);
  if (exact || !wanted.versionName) return exact;
  const loose = (name: string) => name.replace(/\+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const target = loose(wanted.versionName);
  const matches = versions.filter((item) => loose(item.name) === target);
  return matches.length === 1 ? matches[0] : undefined;
}

export function mentionsVersion(text: string, versionName: string): boolean {
  const parts = versionName.trim().split(/\s+/);
  const token = parts[0] ?? "";
  if (parts.length > 1 && ` ${normalizePhrase(text)} `.includes(` ${normalizePhrase(versionName)} `)) return true;
  if (!/\d/.test(token)) return parts.length === 1 && normalizePhrase(text).includes(normalizePhrase(token));
  const escaped = token.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w.])${escaped}(?![\\w]|\\.\\d)`).test(text.toLowerCase());
}

export function inferComponents(text: string, known: string[]): string[] {
  const haystack = normalizePhrase(text);
  return known.filter((name) => {
    const needle = normalizePhrase(name);
    return needle.length >= 3 && haystack.includes(needle);
  });
}

export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function referenceYear(isoTimestamp: string): number {
  const year = Number(isoTimestamp.slice(0, 4));
  return Number.isFinite(year) ? year : new Date().getUTCFullYear();
}

export function daysUntilRelease(generatedAt: string, releaseDate: string | null): number | null {
  if (!releaseDate) return null;
  const from = Date.parse(`${generatedAt.slice(0, 10)}T12:00:00Z`);
  const to = Date.parse(`${releaseDate.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  return Math.round((to - from) / 86_400_000);
}

export function hoursSince(generatedAt: string, earlier: string): number | null {
  const end = Date.parse(generatedAt);
  const start = Date.parse(earlier);
  if (Number.isNaN(end) || Number.isNaN(start)) return null;
  return (end - start) / 3_600_000;
}

export function samePerson(a: string, b: string): boolean {
  return a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");
}
