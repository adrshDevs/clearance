import { formatCivil, plural } from "./format";
import { esc, status, table } from "./record";
import type { HistoryEvent, HistoryKind, ShippedRecord, Verdict } from "./types";

const DAY_MS = 86_400_000;
const LONGEST_RANGE_DAYS = 366;
const ACTIVITY_LIMIT = 300;

export type AuditRange = { from: string; to: string };

export type AuditRelease = {
  projectKey: string;
  versionId: string;
  versionName: string;
  history: HistoryEvent[];
  shipped: ShippedRecord | null;
};

const WHAT: Record<HistoryKind, string> = {
  waived: "Waived",
  withdrawn: "Waiver withdrawn",
  requested: "Asked",
  approved: "Waiver approved",
  declined: "Declined",
  filed: "Verdict filed",
  acknowledged: "Signed off",
  "signoff-declined": "Sign-off declined",
  gate: "Deploy gate",
  alerted: "Got worse",
  released: "Released",
  unreleased: "Unreleased",
  incident: "Incident after release",
};

/** Both days are inclusive, in UTC, at most a year apart. */
export function auditRange(from: string, to: string): AuditRange | { error: string } {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || !day.test(to) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(to))) {
    return { error: "Pick a start and an end day for the audit." };
  }
  if (from > to) return { error: "The audit has to start before it ends." };
  if ((Date.parse(to) - Date.parse(from)) / DAY_MS > LONGEST_RANGE_DAYS) return { error: "An audit covers a year at most. Pick a shorter range." };
  return { from, to };
}

export function auditTitle(range: AuditRange, writtenAt: string): string {
  return `Clearance audit: ${formatCivil(range.from)} to ${formatCivil(range.to)} (written ${writtenAt.slice(0, 16).replace("T", " ")} UTC)`;
}

export function auditBody(range: AuditRange, releases: AuditRelease[], written: { at: string; by: string }): string {
  const inRange = (at: string) => at.slice(0, 10) >= range.from && at.slice(0, 10) <= range.to;
  const events = releases
    .flatMap((release) => release.history.filter((event) => inRange(event.at)).map((event) => ({ release, event })))
    .sort((a, b) => a.event.at.localeCompare(b.event.at));
  const shipped = releases.filter((release) => release.shipped && inRange(release.shipped.at));
  const of = (...kinds: HistoryKind[]) => events.filter(({ event }) => kinds.includes(event.kind));
  const gates = of("gate");
  const stopped = gates.filter(({ event }) => {
    const verdict = gateVerdict(event.title);
    return verdict === "hold" || verdict === "nogo";
  });
  const against = shipped.filter((release) => release.shipped?.verdict !== "clear");
  const waivers = of("waived", "approved");
  const after = shipped.flatMap((release) => release.shipped?.after ?? []);
  const name = (release: AuditRelease) => esc(`${release.projectKey} ${release.versionName}`);

  const parts = [
    `<p>${esc(`Written by ${written.by} on ${formatCivil(written.at)} from Clearance's release records, for ${formatCivil(range.from)} to ${formatCivil(range.to)}. Days and times are UTC.`)}</p>`,
    "<h2>Summary</h2>",
    "<ul>",
    `<li>${esc(`${plural(shipped.length, "release")} shipped, ${against.length} of them against the verdict.`)}</li>`,
    `<li>${esc(`${plural(waivers.length, "waiver")} recorded, and ${plural(of("withdrawn").length, "waiver")} withdrawn.`)}</li>`,
    `<li>${esc(`${plural(of("filed").length, "verdict")} filed.`)}</li>`,
    `<li>${esc(`${plural(gates.length, "deploy gate check")}, ${stopped.length} of which stopped a build.`)}</li>`,
    `<li>${esc(`${plural(after.length, "incident")} opened in a release's first week on a component it touched.`)}</li>`,
    "</ul>",
    "<h2>Shipped</h2>",
    shipped.length === 0
      ? "<p>Nothing shipped in this range.</p>"
      : table(
          ["Release", "Released", "Verdict when released", "Waivers", "First week"],
          shipped.map((release) => {
            const record = release.shipped as ShippedRecord;
            return [
              name(release),
              esc(`${formatCivil(record.at)} by ${record.actorName}`),
              `${status(record.verdict)} ${esc(`${record.score}/100${record.verdict === "clear" ? "" : ", against the verdict"}`)}`,
              esc(String(record.waived)),
              esc((record.after ?? []).map((item) => `${item.key} (${item.severity}, day ${item.days})`).join(", ") || "None recorded"),
            ];
          }),
        ),
    "<h2>Waivers</h2>",
    waivers.length === 0
      ? "<p>No waivers in this range.</p>"
      : table(
          ["When", "Release", "Signal", "By", "Reason"],
          waivers.map(({ release, event }) => [stamp(event.at), name(release), esc(event.title), esc(event.actorName), esc(event.note ?? "")]),
        ),
    "<h2>Filed verdicts</h2>",
    of("filed").length === 0
      ? "<p>No verdicts were filed in this range.</p>"
      : table(
          ["When", "Release", "Verdict", "By", "Note"],
          of("filed").map(({ release, event }) => [stamp(event.at), name(release), esc(event.title), esc(event.actorName), esc(event.note ?? "")]),
        ),
    "<h2>Everything that happened</h2>",
    events.length === 0
      ? "<p>Nothing was recorded in this range.</p>"
      : table(
          ["When", "Release", "What", "Who", "Detail"],
          events.slice(-ACTIVITY_LIMIT).map(({ release, event }) => [
            stamp(event.at),
            name(release),
            esc(`${WHAT[event.kind]}: ${event.title}`),
            esc(event.actorName),
            esc(event.note ?? ""),
          ]),
        ),
    events.length > ACTIVITY_LIMIT ? `<p>${esc(`Showing the last ${ACTIVITY_LIMIT} of ${events.length} events. Pick a shorter range for the rest.`)}</p>` : "",
  ];
  return parts.filter(Boolean).join("");
}

/** Gate events are titled "Deploy gate answered Hold (79/100) …". */
export function gateVerdict(title: string): Verdict | undefined {
  const label = /answered (Clear|Hold|No-go)/.exec(title)?.[1];
  return label === "Clear" ? "clear" : label === "Hold" ? "hold" : label === "No-go" ? "nogo" : undefined;
}

function stamp(at: string): string {
  return esc(at.slice(0, 16).replace("T", " "));
}
