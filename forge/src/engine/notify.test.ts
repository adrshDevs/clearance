import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cartwheelSnapshots, sampleSnapshots } from "./fixtures";
import {
  blockComment,
  blockOwners,
  buildLabel,
  dueSoon,
  freshWatch,
  mentioned,
  noticeTarget,
  watchState,
  whatGotWorse,
  worseComment,
  worseSubject,
  type Line,
} from "./notify";
import { assess } from "./score";
import type { Person, Snapshot, Waiver } from "./types";

/** The fixtures name people without Jira accounts; give each one an account so they can be mentioned. */
function withAccounts(snapshot: Snapshot): Snapshot {
  const copy = structuredClone(snapshot);
  const account = (person?: Person | null) => {
    if (person) person.accountId = `acc-${person.name.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  };
  copy.issues.forEach((issue) => account(issue.assignee));
  copy.decisions.forEach((decision) => account(decision.owner));
  copy.incidents.forEach((incident) => account(incident.commander));
  copy.acknowledgements.forEach((acknowledgement) => account(acknowledgement.person));
  copy.goals.forEach((goal) => account(goal.owner));
  return copy;
}

function text(line: Line): string {
  return line.map((part) => (typeof part === "string" ? part : `@${part.name}`)).join("");
}

const blackFriday = withAccounts(cartwheelSnapshots[0]);

describe("telling the owners of a blocked build", () => {
  it("groups each no-go and hold under the person who can clear it, assignees included", () => {
    const owners = blockOwners(assess(blackFriday), blackFriday);
    assert.deepEqual(
      owners.map((group) => group.person.name),
      ["Sam Whitfield", "Lena Ortiz", "Tomás Reyes", "Nadia Haddad", "Jo Park"],
    );
    assert.deepEqual(
      owners[0].steps.map((step) => step.signalId),
      ["blocker:CART-141", "incident:CART-150", "pr:pr-141"],
    );
    assert.ok(owners.every((group) => group.steps.every((step) => step.effect === "nogo" || step.effect === "hold")));
    assert.ok(!owners.some((group) => group.steps.some((step) => step.signalId === "unowned:CART-146")));
  });

  it("leaves out anyone without a Jira account, since a name cannot be mentioned", () => {
    assert.deepEqual(blockOwners(assess(cartwheelSnapshots[0]), cartwheelSnapshots[0]), []);
  });

  it("writes one comment that names the build and mentions each owner once, on their worst blocker", () => {
    const brief = assess(blackFriday);
    const lines = blockComment({ snapshot: blackFriday, brief, build: { build: "7712", pipeline: "storefront-release" }, owners: blockOwners(brief, blackFriday) });
    assert.equal(text(lines[0]), "Clearance stopped build 7712 of storefront-release for 4.0 Black Friday. It is No-go at 8/100.");
    assert.equal(
      text(lines[1]),
      "@Sam Whitfield: CART-141 is an open blocker. Finish CART-141, or take it out of 4.0 Black Friday. Also: CART-150 is still open (sev-1); CART-141 has an open pull request.",
    );
    assert.equal(lines.length, 7);
    assert.match(text(lines[6]), /once a day at most/);
    assert.deepEqual(
      mentioned(lines).map((person) => person.name),
      ["Sam Whitfield", "Lena Ortiz", "Tomás Reyes", "Nadia Haddad", "Jo Park"],
    );
  });

  it("describes the build with whatever CI sent", () => {
    assert.equal(buildLabel({ build: "88" }), "build 88");
    assert.equal(buildLabel({ pipeline: "payments-release" }), "a payments-release build");
    assert.equal(buildLabel({ sha: "abc123def4567890" }), "commit abc123def456");
    assert.equal(buildLabel({}), "a build");
  });

  it("puts the notice on a work item in the version before any other key the signal names", () => {
    assert.equal(noticeTarget(blackFriday, ["CART-150", "CART-141"]), "CART-141");
    assert.equal(noticeTarget(blackFriday, ["OPS-9"]), "OPS-9");
    assert.equal(noticeTarget(blackFriday, []), "CART-141");
  });
});

describe("noticing a release get worse", () => {
  const at = "2026-11-25T10:00:00.000Z";
  const ledger = withAccounts(sampleSnapshots[1]);
  const broken = structuredClone(ledger);
  broken.issues.push({
    ...structuredClone(ledger.issues[0]),
    key: "PAY-199",
    summary: "Ledger totals drift on retry",
    statusCategory: "indeterminate",
    statusName: "In Progress",
    priority: "Blocker",
    created: "2026-11-01T00:00:00.000Z",
  });

  it("stays quiet on the first look", () => {
    assert.equal(whatGotWorse(undefined, assess(broken), broken), null);
  });

  it("reports a drop from Clear with only the signals that are new", () => {
    const before = watchState(assess(ledger), at);
    assert.equal(before.verdict, "clear");
    const worse = whatGotWorse(before, assess(broken), broken);
    assert.ok(worse);
    assert.equal(worse.dropped, true);
    assert.deepEqual(worse.before, { verdict: "clear", score: 100 });
    assert.deepEqual(
      worse.causes.map((step) => [step.signalId, step.owner?.name]),
      [["blocker:PAY-199", "Arun Mehta"]],
    );
  });

  it("says nothing when the verdict holds or improves", () => {
    const before = watchState(assess(broken), at);
    assert.equal(whatGotWorse(before, assess(broken), broken), null);
    assert.equal(whatGotWorse(before, assess(ledger), ledger), null);
  });

  it("reports a waiver that lapsed even when the verdict was already a no-go", () => {
    const filing = withAccounts(sampleSnapshots[0]);
    const waiver: Waiver = {
      signalId: "incident:INC-88",
      reason: "The retry fix ships behind a flag that stays off.",
      actorName: "Dev Patel",
      actorAccountId: "acc-dev-patel",
      at: "2026-11-24T09:00:00.000Z",
      effect: "hold",
      points: 10,
    };
    const before = watchState(assess(filing, [waiver]), at);
    assert.ok(!before.blocking.includes("incident:INC-88"));
    const escalated = structuredClone(filing);
    escalated.incidents[0].severity = "sev-1";
    const brief = assess(escalated, [waiver]);
    const worse = whatGotWorse(before, brief, escalated);
    assert.ok(worse);
    assert.equal(worse.dropped, false);
    assert.deepEqual(worse.causes, []);
    assert.deepEqual(worse.lapsed.map((signal) => signal.id), ["incident:INC-88"]);
    const lines = worseComment({ snapshot: escalated, brief, worse, watchers: [] });
    assert.match(text(lines[0]), /^Clearance: a waiver on 2.4 Filing week no longer applies\. It is No-go/);
    assert.match(text(lines[1]), /^@Dev Patel: INC-88 is still open \(sev-1\)\. Dev Patel waived this as Hold/);
  });

  it("mentions the watchers first, once, and the owner of each new blocker", () => {
    const before = watchState(assess(ledger), at);
    const brief = assess(broken);
    const worse = whatGotWorse(before, brief, broken);
    assert.ok(worse);
    const priya: Person = { name: "Priya Shah", accountId: "acc-priya-shah" };
    const arun: Person = { name: "Arun Mehta", accountId: "acc-arun-mehta" };
    const lines = worseComment({ snapshot: broken, brief, worse, watchers: [priya, arun] });
    assert.equal(text(lines[0]), "@Priya Shah Clearance: 2.3.1 Ledger patch dropped from Clear to No-go, 49/100.");
    assert.equal(text(lines[1]), "@Arun Mehta: PAY-199 is an open blocker. Finish PAY-199, or take it out of 2.3.1 Ledger patch.");
    assert.deepEqual(mentioned(lines).map((person) => person.name), ["Priya Shah", "Arun Mehta"]);
  });

  it("gives each owner one line when several new blockers are theirs", () => {
    const before = { ...watchState(assess(blackFriday), at), verdict: "clear" as const, score: 96, blocking: [] };
    const brief = assess(blackFriday);
    const worse = whatGotWorse(before, brief, blackFriday);
    assert.ok(worse);
    assert.equal(worse.causes.length, 5);
    assert.equal(worse.more, 3);
    const lines = worseComment({ snapshot: blackFriday, brief, worse, watchers: [] }).map(text);
    assert.equal(lines.filter((line) => line.startsWith("@Sam Whitfield")).length, 1);
    assert.ok(lines.includes("CART-146 has no assignee. Name an owner for CART-146 before this release date."));
    assert.ok(lines.includes("3 more blockers on the release desk."));
  });

  it("names the same change the same way, so it is told once a day", () => {
    const before = watchState(assess(ledger), at);
    const worse = whatGotWorse(before, assess(broken), broken);
    assert.ok(worse);
    const reversed = { ...worse, causes: [...worse.causes].reverse() };
    assert.equal(worseSubject(assess(broken), worse), worseSubject(assess(broken), reversed));
    assert.equal(worseSubject(assess(broken), worse), "alert:nogo:blocker:PAY-199");
  });

  it("treats a look older than two days as no baseline", () => {
    const watched = watchState(assess(ledger), at);
    assert.equal(freshWatch(watched, new Date("2026-11-26T09:00:00.000Z")), watched);
    assert.equal(freshWatch(watched, new Date("2026-11-27T11:00:00.000Z")), undefined);
  });

  it("watches versions due in the next two weeks or up to a week late", () => {
    const now = new Date("2026-11-25T18:00:00.000Z");
    assert.equal(dueSoon("2026-12-09", now), true);
    assert.equal(dueSoon("2026-12-10", now), false);
    assert.equal(dueSoon("2026-11-18", now), true);
    assert.equal(dueSoon("2026-11-17", now), false);
    assert.equal(dueSoon(null, now), false);
  });
});
