import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { auditBody, auditRange, auditTitle, gateVerdict, type AuditRelease } from "./audit";
import type { HistoryEvent } from "./types";

const event = (patch: Partial<HistoryEvent>): HistoryEvent => ({ kind: "gate", title: "", actorName: "CI, as Priya Shah", at: "2026-11-10T09:00:00.000Z", ...patch });

const releases: AuditRelease[] = [
  {
    projectKey: "CART",
    versionId: "10039",
    versionName: "3.9.2 Search hotfix",
    shipped: {
      versionName: "3.9.2 Search hotfix",
      projectName: "Cartwheel Commerce",
      verdict: "hold",
      score: 72,
      headline: "Shipped on hold",
      open: ["Search is frozen"],
      waived: 1,
      actorName: "Lena Ortiz",
      at: "2026-11-12T15:00:00.000Z",
      components: ["search"],
      after: [{ key: "OPS-7", summary: "Stale search results", severity: "sev-2", openedAt: "2026-11-14T09:00:00.000Z", components: ["search"], days: 1 }],
    },
    history: [
      event({ title: "Deploy gate answered No-go (31/100) for build 7712" }),
      event({ title: "Deploy gate answered Clear (100/100)", at: "2026-11-11T09:00:00.000Z" }),
      event({ kind: "waived", title: "Search is frozen", actorName: "Lena Ortiz", note: "Hotfix lane agreed with the search team <on call>", at: "2026-11-11T10:00:00.000Z" }),
      event({ kind: "filed", title: "Hold (72/100)", actorName: "Lena Ortiz", note: "Shipping the hotfix with the freeze waived", at: "2026-11-12T14:00:00.000Z" }),
      event({ kind: "released", title: "Released at Hold (72/100)", actorName: "Lena Ortiz", at: "2026-11-12T15:00:00.000Z" }),
      event({ kind: "waived", title: "Too early", at: "2026-10-01T10:00:00.000Z" }),
    ],
  },
  {
    projectKey: "PAY",
    versionId: "10024",
    versionName: "2.4 Filing week",
    shipped: null,
    history: [event({ kind: "approved", title: "Ledger checksum", actorName: "Priya Shah", note: "Checked by hand (asked by Rohan Iyer)", at: "2026-11-20T10:00:00.000Z" })],
  },
];

describe("the Confluence audit page", () => {
  it("takes a range of up to a year, start before end", () => {
    assert.deepEqual(auditRange("2026-11-01", "2026-11-30"), { from: "2026-11-01", to: "2026-11-30" });
    assert.match((auditRange("2026-11-30", "2026-11-01") as { error: string }).error, /start before it ends/);
    assert.match((auditRange("2025-01-01", "2026-11-30") as { error: string }).error, /a year at most/);
    assert.match((auditRange("", "2026-11-30") as { error: string }).error, /Pick a start/);
    assert.equal(auditTitle({ from: "2026-11-01", to: "2026-11-30" }, "2026-12-01T08:30:12.000Z"), "Clearance audit: 1 Nov 2026 to 30 Nov 2026 (written 2026-12-01 08:30 UTC)");
  });

  it("sums up what shipped, waivers, filings, gate checks, and incidents after release in the range", () => {
    const body = auditBody({ from: "2026-11-01", to: "2026-11-30" }, releases, { at: "2026-12-01T08:30:00.000Z", by: "Priya Shah" });
    assert.match(body, /1 release shipped, 1 of them against the verdict\./);
    assert.match(body, /2 waivers recorded, and 0 waivers withdrawn\./);
    assert.match(body, /1 verdict filed\./);
    assert.match(body, /2 deploy gate checks, 1 of which stopped a build\./);
    assert.match(body, /1 incident opened in a release's first week/);
    assert.match(body, /OPS-7 \(sev-2, day 1\)/);
    assert.match(body, /Hotfix lane agreed with the search team &lt;on call&gt;/);
    assert.doesNotMatch(body, /Too early/);
    assert.ok(body.indexOf("Deploy gate: Deploy gate answered No-go") < body.indexOf("Released: Released at Hold"));
  });

  it("says so when nothing happened", () => {
    const body = auditBody({ from: "2025-01-01", to: "2025-01-31" }, releases, { at: "2026-12-01T08:30:00.000Z", by: "Priya Shah" });
    assert.match(body, /Nothing shipped in this range\./);
    assert.match(body, /No waivers in this range\./);
    assert.match(body, /Nothing was recorded in this range\./);
  });

  it("reads the gate's answer from its event", () => {
    assert.equal(gateVerdict("Deploy gate answered No-go (31/100) for build 7712"), "nogo");
    assert.equal(gateVerdict("Deploy gate answered Hold (79/100)"), "hold");
    assert.equal(gateVerdict("Deploy gate answered Clear (100/100)"), "clear");
    assert.equal(gateVerdict("Something else"), undefined);
  });
});
