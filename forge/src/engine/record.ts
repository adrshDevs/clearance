import { effectLabel, formatCivil, formatTimestamp, verdictLabel } from "./format";
import type { Acknowledgement, Brief, ReleaseDecision, Snapshot, Verdict } from "./types";

const STATUS_COLOUR: Record<Verdict, string> = { nogo: "Red", hold: "Yellow", clear: "Green" };

export function recordTitle(snapshot: Snapshot, decision: ReleaseDecision): string {
  const stamp = decision.at.slice(0, 16).replace("T", " ");
  return `Release decision: ${snapshot.project.key} ${snapshot.release.name}, ${verdictLabel(decision.verdict)} (${stamp} UTC)`;
}

export function recordBody(
  snapshot: Snapshot,
  brief: Brief,
  decision: ReleaseDecision,
  acknowledgements: Acknowledgement[],
  versionUrl?: string,
): string {
  const open = brief.signals.filter((signal) => signal.effect !== "support");
  const parts = [
    `<p>${status(decision.verdict)} <strong>${decision.score}/100</strong>. ${esc(decision.headline)}</p>`,
    `<p>Filed by <strong>${esc(decision.actorName)}</strong> on ${esc(formatTimestamp(decision.at))}.</p>`,
    `<blockquote><p>${esc(decision.note)}</p></blockquote>`,
    "<h2>Release</h2>",
    table(
      ["Project", "Version", "Release date", "Work items"],
      [[
        esc(`${snapshot.project.name} (${snapshot.project.key})`),
        versionUrl ? `<a href="${esc(versionUrl)}">${esc(snapshot.release.name)}</a>` : esc(snapshot.release.name),
        snapshot.release.releaseDate ? esc(formatCivil(snapshot.release.releaseDate)) : "Not set",
        String(snapshot.issues.length),
      ]],
    ),
    `<h2>Open signals (${open.length})</h2>`,
    open.length === 0
      ? "<p>Nothing was open when this was filed.</p>"
      : table(
          ["Effect", "Signal", "Named", "Source"],
          open.map((signal) => [
            esc(`${effectLabel(signal.effect)}${signal.points ? ` (−${signal.points})` : ""}`),
            `<strong>${esc(signal.title)}</strong><br/>${esc(signal.detail)}`,
            esc(signal.owner?.name ?? ""),
            signal.url ? `<a href="${esc(signal.url)}">${esc(signal.sourceLabel)}</a>` : esc(signal.sourceLabel),
          ]),
        ),
    `<h2>Waived (${brief.waived.length})</h2>`,
    brief.waived.length === 0
      ? "<p>No signal was waived.</p>"
      : table(
          ["Signal", "Waived by", "Reason", "When"],
          brief.waived.map((signal) => [
            esc(signal.title),
            esc(signal.waiver.actorName),
            esc(signal.waiver.reason),
            esc(formatTimestamp(signal.waiver.at)),
          ]),
        ),
  ];
  if (acknowledgements.length > 0) {
    parts.push(
      "<h2>Sign-offs</h2>",
      table(
        ["Role", "Person", "Status", "Note"],
        acknowledgements.map((acknowledgement) => [
          esc(acknowledgement.role),
          esc(acknowledgement.person?.name ?? "Nobody named"),
          esc(signOffLabel(acknowledgement.status)),
          esc(acknowledgement.note ?? ""),
        ]),
      ),
    );
  }
  parts.push("<p><em>Written by Clearance when the verdict was filed. Later edits to this page do not change the record in Jira.</em></p>");
  return parts.join("\n");
}

export function signOffLabel(status: Acknowledgement["status"]): string {
  if (status === "acknowledged") return "Signed";
  if (status === "declined") return "Declined";
  if (status === "asked") return "Waiting";
  return "Nobody named";
}

export function status(verdict: Verdict): string {
  return [
    '<ac:structured-macro ac:name="status">',
    `<ac:parameter ac:name="colour">${STATUS_COLOUR[verdict]}</ac:parameter>`,
    `<ac:parameter ac:name="title">${esc(verdictLabel(verdict).toUpperCase())}</ac:parameter>`,
    "</ac:structured-macro>",
  ].join("");
}

export function table(head: string[], rows: string[][]): string {
  const header = `<tr>${head.map((cell) => `<th>${esc(cell)}</th>`).join("")}</tr>`;
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("");
  return `<table><tbody>${header}${body}</tbody></table>`;
}

export function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
