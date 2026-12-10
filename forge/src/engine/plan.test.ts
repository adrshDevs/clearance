import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diffDigests, digest, rollDigests, sameDigest } from "./changes";
import { sampleSnapshots, SAMPLED_AT } from "./fixtures";
import { pathToClear, project } from "./plan";
import { assess } from "./score";
import { applySignOffs } from "./signoffs";
import type { Incident, Issue, Signal, Snapshot, Waiver } from "./types";

const filing = sampleSnapshots[0];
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

function incident(severity: Incident["severity"]): Incident {
  return {
    key: "INC-1",
    summary: "Capture retries are stacking",
    severity,
    status: "open",
    components: ["payment-gateway"],
    openedAt: SAMPLED_AT,
    commander: { name: "Dev Patel" },
  };
}

function signed(signal: Signal, actorName: string, patch: Partial<Waiver> = {}): Waiver {
  return {
    signalId: signal.id,
    reason: "Commander accepts the risk for this release",
    actorName,
    at: SAMPLED_AT,
    effect: signal.effect,
    points: signal.points,
    ...patch,
  };
}

describe("waivers that lapse", () => {
  const withIncident = (severity: Incident["severity"]) =>
    bare({ issues: [work({ key: "PAY-1" })], incidents: [incident(severity)] });
  const first = assess(withIncident("sev-2"));
  const signal = first.signals.find((item) => item.id === "incident:INC-1");

  it("applies while the facts are unchanged", () => {
    assert.ok(signal);
    assert.equal(signal.effect, "hold");
    const next = assess(withIncident("sev-2"), [signed(signal, "Dev Patel")]);
    assert.equal(next.waived.length, 1);
    assert.equal(next.lapsed.length, 0);
    assert.equal(next.verdict, "clear");
  });

  it("lapses when the incident is raised to sev-1", () => {
    assert.ok(signal);
    const next = assess(withIncident("sev-1"), [signed(signal, "Dev Patel")]);
    assert.equal(next.verdict, "nogo");
    assert.equal(next.waived.length, 0);
    assert.equal(next.lapsed.length, 1);
    assert.match(next.lapsed[0].lapse, /no longer applies/);
    assert.ok(next.signals.some((item) => item.id === "incident:INC-1"));
  });

  it("still applies when the incident is downgraded", () => {
    assert.ok(signal);
    const next = assess(withIncident("sev-3"), [signed(signal, "Dev Patel")]);
    assert.equal(next.waived.length, 1);
    assert.equal(next.lapsed.length, 0);
  });

  it("keeps waivers recorded before lapse tracking", () => {
    assert.ok(signal);
    const legacy = signed(signal, "Dev Patel", { effect: undefined, points: undefined });
    const next = assess(withIncident("sev-1"), [legacy]);
    assert.equal(next.waived.length, 1);
  });
});

describe("signed waivers", () => {
  const owned = {
    ...filing,
    decisions: filing.decisions.map((decision) => ({
      ...decision,
      owner: { name: decision.owner.name, accountId: `acc-${decision.owner.name.split(" ")[0].toLowerCase()}` },
    })),
  };
  const freeze = assess(owned).signals.find((item) => item.rule === "freeze");

  it("treats a matching name from another account as a dissent", () => {
    assert.ok(freeze);
    const next = assess(owned, [signed(freeze, "Priya Shah", { actorAccountId: "acc-someone" })]);
    assert.ok(next.signals.some((item) => item.rule === "waiver-owner"));
  });

  it("accepts the owner's account under any display name", () => {
    assert.ok(freeze);
    const next = assess(owned, [signed(freeze, "P. Shah", { actorAccountId: "acc-priya" })]);
    assert.equal(next.signals.some((item) => item.rule === "waiver-owner"), false);
    assert.equal(next.score, 51);
  });
});

describe("path to clear", () => {
  it("lists every hold and no-go on the filing week, with five people", () => {
    const brief = assess(filing);
    const path = pathToClear(brief, filing);
    assert.equal(path.steps.length, 7);
    assert.equal(path.steps[0].effect, "nogo");
    assert.deepEqual(path.projected, { verdict: "clear", score: 93 });
    assert.equal(path.people.length, 5);
    assert.equal(path.people[0].steps, 2);
    const critical = path.steps.find((step) => step.signalId.startsWith("critical:"));
    assert.equal(critical?.owner?.name, "Arun Mehta");
  });

  it("needs one step for the checkout refresh", () => {
    const path = pathToClear(assess(checkout), checkout);
    assert.equal(path.steps.length, 1);
    assert.equal(path.steps[0].owner?.name, "Maya Chen");
    assert.equal(path.projected.verdict, "clear");
  });

  it("adds watches when they alone keep the score under 70", () => {
    const issues = Array.from({ length: 8 }, (_, index) => work({ key: `PAY-${index + 1}`, assignee: null }));
    const brief = assess(bare({ release: { id: "rel-x", name: "0.1 Test", releaseDate: "2026-12-10", released: false }, issues }));
    assert.equal(brief.verdict, "hold");
    assert.equal(brief.score, 68);
    const path = pathToClear(brief);
    assert.equal(path.steps.length, 1);
    assert.deepEqual(path.projected, { verdict: "clear", score: 72 });
  });

  it("is empty when the release is already clear", () => {
    const path = pathToClear(assess(sampleSnapshots[1]));
    assert.equal(path.steps.length, 0);
    assert.equal(path.projected.verdict, "clear");
  });

  it("projects a what-if without the freeze", () => {
    const brief = assess(filing);
    const freeze = brief.signals.find((item) => item.rule === "freeze");
    assert.ok(freeze);
    assert.deepEqual(project(brief.signals, [freeze.id]), { verdict: "hold", score: 51 });
  });
});

describe("changes since the last look", () => {
  const before = digest(assess(filing));
  const freeze = assess(filing).signals.find((item) => item.rule === "freeze");
  assert.ok(freeze);
  const after = digest(assess(filing, [signed(freeze, "Rohan Iyer")]));

  it("lists the waived freeze and the dissent", () => {
    const changes = diffDigests(before, after);
    assert.equal(changes.length, 2);
    assert.ok(changes.some((change) => change.kind === "removed" && change.id === freeze.id && change.delta === 20));
    assert.ok(changes.some((change) => change.kind === "added" && change.delta === -3));
  });

  it("only rolls when something changed", () => {
    assert.equal(sameDigest(before, { ...before, at: "later" }), true);
    const first = rollDigests(undefined, before);
    assert.equal(first.previous, undefined);
    assert.equal(rollDigests(first, { ...before, at: "later" }), first);
    const second = rollDigests(first, after);
    assert.equal(second.previous, before);
    assert.equal(second.last, after);
  });
});

describe("sign-offs", () => {
  const needed = [{ role: "On-call", person: { name: "Dev Patel" } }];
  const snapshot = (acknowledgements: Snapshot["acknowledgements"]) =>
    bare({ issues: [work({ key: "PAY-1" })], acknowledgements });

  it("asks the named person for a required role", () => {
    const acks = applySignOffs([], needed, []);
    assert.equal(acks[0].status, "asked");
    const brief = assess(snapshot(acks));
    assert.ok(brief.signals.some((item) => item.rule === "acknowledgement" && item.owner?.name === "Dev Patel"));
  });

  it("clears the hold once the role is signed", () => {
    const acks = applySignOffs([], needed, [
      { role: "On-call", status: "acknowledged", actorName: "Dev Patel", at: SAMPLED_AT },
    ]);
    assert.equal(acks[0].status, "acknowledged");
    assert.equal(assess(snapshot(acks)).verdict, "clear");
  });

  it("turns a decline into its own hold with the note", () => {
    const acks = applySignOffs([], needed, [
      { role: "On-call", status: "acknowledged", actorName: "Dev Patel", at: "2026-11-11T09:00:00+05:30" },
      { role: "On-call", status: "declined", actorName: "Dev Patel", note: "Pager rota is empty on Friday", at: SAMPLED_AT },
    ]);
    const brief = assess(snapshot(acks));
    const declined = brief.signals.find((item) => item.id === "ack-declined:on-call");
    assert.ok(declined);
    assert.equal(declined.effect, "hold");
    assert.match(declined.detail, /Pager rota/);
  });

  it("names a person on a role that labels left missing", () => {
    const acks = applySignOffs(
      [{ role: "Security review", status: "missing", issueKeys: ["PAY-6"] }],
      [{ role: "security review", person: { name: "Anika Rao" } }],
      [],
    );
    assert.equal(acks.length, 1);
    assert.equal(acks[0].status, "asked");
    assert.equal(acks[0].person?.name, "Anika Rao");
  });
});
