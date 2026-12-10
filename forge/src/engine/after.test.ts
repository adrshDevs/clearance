import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { afterText, incidentsAfter, mergeAfter, missesAfter, stillWatching, withMisses } from "./after";
import { sampleSnapshots } from "./fixtures";
import { assess } from "./score";
import type { Incident, ShippedRecord } from "./types";

const shipped: ShippedRecord = {
  versionName: "3.9.2 Search hotfix",
  projectName: "Cartwheel Commerce",
  verdict: "hold",
  score: 72,
  headline: "Shipped on hold",
  open: [],
  waived: 0,
  actorName: "Lena Ortiz",
  at: "2026-11-10T15:00:00.000Z",
  components: ["Search", "checkout"],
};

function incident(patch: Partial<Incident>): Incident {
  return { key: "OPS-1", summary: "Search returns stale results", severity: "sev-2", status: "open", components: ["search"], openedAt: "2026-11-12T09:00:00.000Z", ...patch };
}

describe("incidents after a release", () => {
  it("takes incidents opened within a week of the release on a component it touched", () => {
    const found = incidentsAfter(shipped, [
      incident({ key: "OPS-2", openedAt: "2026-11-12T09:00:00.000Z" }),
      incident({ key: "OPS-1", openedAt: "2026-11-10T16:00:00.000Z", components: ["Checkout", "payments"] }),
      incident({ key: "OPS-3", openedAt: "2026-11-09T09:00:00.000Z" }),
      incident({ key: "OPS-4", openedAt: "2026-11-18T09:00:00.000Z" }),
      incident({ key: "OPS-5", components: ["billing"] }),
      incident({ key: "OPS-6", components: [] }),
    ]);
    assert.deepEqual(found.map((item) => [item.key, item.days, item.components]), [
      ["OPS-1", 0, ["Checkout"]],
      ["OPS-2", 1, ["search"]],
    ]);
  });

  it("cannot match a release that recorded no components", () => {
    assert.deepEqual(incidentsAfter({ ...shipped, components: undefined }, [incident({})]), []);
  });

  it("adds each incident to the record once", () => {
    const [first, second] = incidentsAfter(shipped, [incident({ key: "OPS-1" }), incident({ key: "OPS-2", openedAt: "2026-11-13T09:00:00.000Z" })]);
    const once = mergeAfter([], [first]);
    assert.deepEqual(once.added.map((item) => item.key), ["OPS-1"]);
    const twice = mergeAfter(once.after, [first, second]);
    assert.deepEqual(twice.added.map((item) => item.key), ["OPS-2"]);
    assert.deepEqual(twice.after.map((item) => item.key), ["OPS-1", "OPS-2"]);
  });

  it("watches for eight days after the release", () => {
    assert.equal(stillWatching(shipped, new Date("2026-11-17T15:00:00.000Z")), true);
    assert.equal(stillWatching(shipped, new Date("2026-11-18T16:00:00.000Z")), false);
    assert.equal(afterText(0, "3.9"), "the day 3.9 shipped");
    assert.equal(afterText(2, "3.9"), "2 days after 3.9 shipped");
  });

  it("feeds resolved incidents the reader can see into the past-miss rule", () => {
    const record = { ...shipped, after: incidentsAfter(shipped, [incident({ key: "OPS-1" }), incident({ key: "OPS-9", openedAt: "2026-11-11T09:00:00.000Z" })]) };
    const seen = [incident({ key: "OPS-1", status: "resolved" }), incident({ key: "OPS-9", status: "open", openedAt: "2026-11-11T09:00:00.000Z" })];
    const misses = missesAfter([{ shipped: record }, { shipped: null }], seen);
    assert.deepEqual(misses.map((miss) => miss.id), ["OPS-1"]);
    assert.equal(misses[0].summary, "OPS-1 opened 1 day after 3.9.2 Search hotfix shipped.");
    assert.deepEqual(missesAfter([{ shipped: record }], []), []);

    const plain = { id: "OPS-1", title: "Search returns stale results", when: "2026-11-12T09:00:00.000Z", components: ["search"], summary: "Search returns stale results" };
    const older = { id: "OPS-0", title: "Old", when: "2026-01-01T00:00:00.000Z", components: ["search"], summary: "Old" };
    assert.deepEqual(withMisses([older, plain], misses).map((miss) => [miss.id, miss.summary]), [
      ["OPS-1", "OPS-1 opened 1 day after 3.9.2 Search hotfix shipped."],
      ["OPS-0", "Old"],
    ]);
  });

  it("shows on the next release's brief as a past miss when it touches unfinished work", () => {
    const filing = sampleSnapshots[0];
    const component = filing.issues.find((issue) => issue.statusCategory !== "done" && issue.components.length > 0)?.components[0];
    assert.ok(component);
    const miss = { id: "OPS-1", title: "Ledger drift after 2.3", when: filing.generatedAt, components: [component], summary: "OPS-1 opened 2 days after 2.3 shipped." };
    const signal = assess({ ...filing, history: [miss] }).signals.find((item) => item.id === "past:OPS-1");
    assert.ok(signal);
    assert.match(signal.detail, /^OPS-1 opened 2 days after 2\.3 shipped\. That was/);
  });
});
