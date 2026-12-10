import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cartwheelSnapshots, sampleSnapshots } from "./fixtures";
import { blockingArguments, blockingIds, blockingJql, blockingSet, sameBlocking, type BlockingRow } from "./jql";
import { assess } from "./score";
import type { Snapshot } from "./types";

/** The fixtures have no Jira ids, so give each work item and incident one. */
function withIds(snapshot: Snapshot): Snapshot {
  return {
    ...snapshot,
    issues: snapshot.issues.map((issue, index) => ({ ...issue, id: String(10000 + index) })),
    incidents: snapshot.incidents.map((incident, index) => ({ ...incident, id: String(20000 + index) })),
  };
}

const AT = "2026-11-24T10:00:00.000Z";

const rows: BlockingRow[] = [
  { projectKey: "PAY", versionId: "10024", blocking: { at: AT, versionName: "2.4 Filing week", verdict: "nogo", ids: ["10214", "10230"] } },
  { projectKey: "PAY", versionId: "10025", blocking: { at: AT, versionName: "2.5 Checkout refresh", verdict: "hold", ids: ["10310", "10230"] } },
  { projectKey: "CART", versionId: "10040", blocking: { at: AT, versionName: "4.0 Black Friday", verdict: "nogo", ids: ["20141"] } },
  { projectKey: "CART", versionId: "10039", blocking: { at: AT, versionName: "3.9 Search", verdict: "nogo", ids: ["20100"] }, shipped: { at: AT } },
  { projectKey: "CART", versionId: "10041" },
];

describe("clearanceBlocking() in JQL", () => {
  it("keeps the ids of work named on open no-gos and holds, and nothing once the release has shipped", () => {
    const snapshot = withIds(cartwheelSnapshots[0]);
    const brief = assess(snapshot);
    const set = blockingSet(brief, snapshot, AT);
    const idOf = new Map([...snapshot.issues, ...snapshot.incidents].map((item) => [item.key, item.id]));
    const named = new Set(
      brief.signals.filter((signal) => signal.effect === "nogo" || signal.effect === "hold").flatMap((signal) => signal.issueKeys),
    );
    assert.equal(set.verdict, "nogo");
    assert.equal(set.versionName, "4.0 Black Friday");
    assert.ok(set.ids.length > 0);
    assert.deepEqual(new Set(set.ids), new Set([...named].map((key) => idOf.get(key)).filter(Boolean)));
    assert.deepEqual(blockingSet(brief, snapshot, AT, true).ids, []);

    const ledger = withIds(sampleSnapshots[1]);
    assert.deepEqual(blockingSet(assess(ledger), ledger, AT).ids, []);
    assert.equal(sameBlocking(set, { ...set, at: "later" }), true);
    assert.equal(sameBlocking(set, { ...set, ids: set.ids.slice(1) }), false);
    assert.equal(sameBlocking(undefined, set), false);
  });

  it("finds the work items holding back unreleased versions, across projects, once each", () => {
    assert.deepEqual(blockingIds(rows, {}), ["10214", "10230", "10310", "20141"]);
    assert.equal(blockingJql(blockingIds(rows, {}), false), "id in (10214, 10230, 10310, 20141)");
    assert.equal(blockingJql(blockingIds(rows, {}), true), "id not in (10214, 10230, 10310, 20141)");
  });

  it("narrows to a project, then to a version by name or id, and leaves out what has shipped", () => {
    assert.deepEqual(blockingIds(rows, { project: "PAY" }), ["10214", "10230", "10310"]);
    assert.deepEqual(blockingIds(rows, { project: "PAY", version: "2.4+filing+WEEK" }), ["10214", "10230"]);
    assert.deepEqual(blockingIds(rows, { project: "PAY", version: "10025" }), ["10230", "10310"]);
    assert.deepEqual(blockingIds(rows, { project: "CART", version: "3.9 Search" }), []);
  });

  it("matches nothing for `in` and everything for `not in` when nothing blocks", () => {
    assert.equal(blockingJql([], false), "id = -1");
    assert.equal(blockingJql([], true), "id != -1");
  });

  it("reads the project and version arguments, and refuses a first argument that is not a project key", () => {
    assert.deepEqual(blockingArguments([]), { project: undefined, version: undefined });
    assert.deepEqual(blockingArguments(["pay", " 2.4 Filing week "]), { project: "PAY", version: "2.4 Filing week" });
    assert.match((blockingArguments(["2.4 Filing week"]) as { error: string }).error, /takes a project key first/);
  });

  it("keeps to Jira's limit of 1,000 values and drops anything that is not an issue id", () => {
    const many = Array.from({ length: 1200 }, (_, index) => String(30000 + index));
    const big: BlockingRow[] = [{ projectKey: "OPS", versionId: "1", blocking: { at: AT, versionName: "1.0", verdict: "hold", ids: [...many, "1) OR (project = X"] } }];
    const ids = blockingIds(big, {});
    assert.equal(ids.length, 1000);
    assert.ok(ids.every((id) => /^\d+$/.test(id)));
  });
});
