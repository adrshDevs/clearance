import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sampleSnapshots, SAMPLED_AT } from "./fixtures";
import { assess, whyAskIsBlocked, whyFileIsBlocked, whyWaiveIsBlocked } from "./score";
import type { Issue, Snapshot, Waiver } from "./types";

const filing = sampleSnapshots[0];
const ledger = sampleSnapshots[1];
const checkout = sampleSnapshots[2];

function bare(patch: Partial<Snapshot> = {}): Snapshot {
  return {
    generatedAt: SAMPLED_AT,
    project: { key: "PAY", name: "Northwind Payments" },
    release: { id: "rel-x", name: "0.1 Test", releaseDate: "2026-11-13", released: false },
    issues: [],
    decisions: [],
    incidents: [],
    goals: [],
    pullRequests: [],
    acknowledgements: [],
    history: [],
    ci: { status: "green", pipeline: "payments-release" },
    ...patch,
  };
}

function work(patch: Partial<Issue> & Pick<Issue, "key">): Issue {
  return {
    summary: patch.key,
    type: "Story",
    statusCategory: "indeterminate",
    statusName: "In Progress",
    priority: "Medium",
    assignee: { name: "Arun Mehta" },
    components: ["payment-gateway"],
    labels: [],
    created: "2026-10-02T10:00:00+05:30",
    goalIds: [],
    blockedBy: [],
    ...patch,
  };
}

function waive(signalId: string, actorName: string, reason = "long enough to record"): Waiver {
  return { signalId, reason, actorName, at: SAMPLED_AT };
}

describe("filing week", () => {
  const brief = assess(filing);

  it("is a no-go while CI is green", () => {
    assert.equal(brief.verdict, "nogo");
    assert.equal(brief.score, 31);
    assert.match(brief.headline, /green/i);
    assert.match(brief.headline, /freeze/i);
  });

  it("names the freeze, the incident, and Priya Shah", () => {
    const freeze = brief.signals.find((signal) => signal.rule === "freeze");
    assert.ok(freeze);
    assert.equal(freeze.effect, "nogo");
    assert.equal(freeze.owner?.name, "Priya Shah");
    assert.ok(freeze.issueKeys.includes("PAY-214"));
    assert.ok(brief.signals.some((signal) => signal.id === "incident:INC-88"));
  });

  it("becomes a hold when Priya waives the freeze", () => {
    const freeze = brief.signals.find((signal) => signal.rule === "freeze");
    assert.ok(freeze);
    const next = assess(filing, [waive(freeze.id, "Priya Shah")]);
    assert.equal(next.verdict, "hold");
    assert.equal(next.score, 51);
    assert.equal(next.signals.some((signal) => signal.rule === "waiver-owner"), false);
  });

  it("keeps a dissent when someone else waives the freeze", () => {
    const freeze = brief.signals.find((signal) => signal.rule === "freeze");
    assert.ok(freeze);
    const next = assess(filing, [waive(freeze.id, "Rohan Iyer")]);
    assert.equal(next.verdict, "hold");
    assert.equal(next.score, 48);
    assert.ok(next.signals.some((signal) => signal.rule === "waiver-owner"));
  });

  it("ignores a reason that is too short", () => {
    const freeze = brief.signals.find((signal) => signal.rule === "freeze");
    assert.ok(freeze);
    const next = assess(filing, [waive(freeze.id, "Priya Shah", "too short to record")]);
    assert.equal(next.verdict, "nogo");
  });

  it("can reach clear once every blocker is waived by the named person", () => {
    const waivers = brief.signals
      .filter((signal) => signal.effect === "nogo" || signal.effect === "hold")
      .map((signal) => waive(signal.id, signal.owner?.name ?? "Rohan Iyer"));
    const next = assess(filing, waivers);
    assert.equal(next.verdict, "clear");
    assert.equal(next.score, 93);
    assert.ok(next.signals.some((signal) => signal.rule === "past-miss"));
  });
});

describe("the other releases", () => {
  it("clears the ledger patch", () => {
    const brief = assess(ledger);
    assert.equal(brief.verdict, "clear");
    assert.equal(brief.score, 100);
    assert.equal(brief.signals.some((signal) => signal.rule === "freeze"), false);
    assert.equal(brief.signals.some((signal) => signal.rule === "incident"), false);
    assert.ok(brief.signals.some((signal) => signal.rule === "approval"));
  });

  it("holds the checkout refresh on a proposed decision", () => {
    const brief = assess(checkout);
    assert.equal(brief.verdict, "hold");
    assert.equal(brief.score, 79);
    assert.ok(brief.signals.some((signal) => signal.rule === "decision-proposed"));
    assert.equal(brief.signals.some((signal) => signal.rule === "freeze"), false);
  });
});

describe("edges", () => {
  it("holds an empty version", () => {
    const brief = assess(bare());
    assert.equal(brief.verdict, "hold");
    assert.equal(brief.score, 79);
  });

  it("forces no-go when CI is red", () => {
    const brief = assess(bare({ ...ledger, ci: { status: "red", pipeline: "payments-release" }, issues: ledger.issues }));
    assert.equal(brief.verdict, "nogo");
    assert.equal(brief.score, 49);
  });

  it("forces no-go for an open blocker", () => {
    const brief = assess(bare({ issues: [work({ key: "PAY-1", priority: "Blocker" })] }));
    assert.equal(brief.verdict, "nogo");
    assert.ok(brief.signals.some((signal) => signal.id === "blocker:PAY-1"));
  });

  it("treats an undated freeze as a hold", () => {
    const brief = assess(
      bare({
        release: { id: "rel-x", name: "0.1 Test", releaseDate: null, released: false },
        issues: [work({ key: "PAY-1" })],
        decisions: [
          {
            id: "dec-freeze",
            title: "Gateway freeze",
            owner: { name: "Priya Shah" },
            status: "accepted",
            summary: "Do not ship the gateway.",
            kind: "freeze",
            window: { start: "2026-11-09", end: "2026-11-15" },
            appliesToComponents: ["payment-gateway"],
            source: "confluence",
          },
        ],
      }),
    );
    const freeze = brief.signals.find((signal) => signal.rule === "freeze");
    assert.equal(freeze?.effect, "hold");
    assert.equal(brief.verdict, "hold");
  });

  it("ignores a freeze that the release date misses", () => {
    const brief = assess(
      bare({
        release: { id: "rel-x", name: "0.1 Test", releaseDate: "2026-11-16", released: false },
        issues: [work({ key: "PAY-1" })],
        decisions: filing.decisions,
      }),
    );
    assert.equal(brief.signals.some((signal) => signal.rule === "freeze"), false);
    assert.equal(brief.verdict, "clear");
  });

  it("treats unfinished work added inside the late-scope window as a hold", () => {
    const recent = bare({
      issues: [work({ key: "PAY-9", created: "2026-11-11T10:00:00+05:30" })],
    });
    assert.equal(assess(recent).signals.some((signal) => signal.rule === "late-scope"), true);
    assert.equal(assess(recent, [], { lateScopeHours: 0 }).signals.some((signal) => signal.rule === "late-scope"), false);
    const week = assess(recent, [], { lateScopeHours: 24 * 7 });
    assert.match(week.signals.find((signal) => signal.rule === "late-scope")?.title ?? "", /last 7 days/);
  });

  it("holds a release whose read was incomplete", () => {
    const brief = assess(bare({ issues: [work({ key: "PAY-1", statusCategory: "done", statusName: "Done" })] }), [], {
      incomplete: "Clearance read only the first 200 work items in this version.",
    });
    assert.equal(brief.signals.some((signal) => signal.rule === "incomplete"), true);
    assert.equal(brief.verdict, "hold");
  });

  it("blocks a waiver or an ask that the project rules do not allow", () => {
    const priya = { name: "Priya Shah" };
    const priyaAccount = { name: "Priya Shah", accountId: "priya" };
    assert.equal(whyWaiveIsBlocked("open", priya, { actorName: "Rohan Iyer" }), null);
    assert.match(whyWaiveIsBlocked("owners", priya, { actorName: "Rohan Iyer" }) ?? "", /Only Priya Shah/);
    assert.equal(whyWaiveIsBlocked("owners", priyaAccount, { actorName: "Priya Shah", actorAccountId: "priya" }), null);
    assert.match(whyAskIsBlocked(priya) ?? "", /no Jira account/);
    assert.equal(whyAskIsBlocked(priyaAccount), null);
  });

  it("asks for the Clearance permissions only when the project's policy does, and never of the named owner", () => {
    const priya = { name: "Priya Shah", accountId: "priya" };
    const rohan = { actorName: "Rohan Iyer", actorAccountId: "rohan" };
    assert.match(whyWaiveIsBlocked("permission", priya, rohan) ?? "", /Only Priya Shah, or someone with the Waive Clearance signals permission/);
    assert.equal(whyWaiveIsBlocked("permission", priya, rohan, true), null);
    assert.equal(whyWaiveIsBlocked("permission", priya, { actorName: "Priya Shah", actorAccountId: "priya" }), null);
    assert.match(whyWaiveIsBlocked("permission", undefined, rohan) ?? "", /^Waiving needs the Waive Clearance signals permission/);
    assert.equal(whyWaiveIsBlocked("permission", undefined, rohan, true), null);
    assert.equal(whyWaiveIsBlocked("owners", undefined, rohan), null);
    assert.equal(whyWaiveIsBlocked("open", priya, rohan, false), null);
    assert.equal(whyFileIsBlocked("open", false), null);
    assert.equal(whyFileIsBlocked("permission", true), null);
    assert.match(whyFileIsBlocked("permission", false) ?? "", /File Clearance verdicts permission/);
  });

  it("still no-gos a freeze when the overlapping work is already done", () => {
    const brief = assess(
      bare({
        issues: [work({ key: "PAY-1", statusCategory: "done", statusName: "Done" })],
        decisions: filing.decisions,
      }),
    );
    assert.equal(brief.verdict, "nogo");
    assert.equal(brief.score, 49);
  });
});
