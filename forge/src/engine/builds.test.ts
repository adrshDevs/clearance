import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildNumber, gateBuild } from "./builds";
import { cartwheelSnapshots, sampleSnapshots } from "./fixtures";
import { assess } from "./score";
import type { Issue, Snapshot } from "./types";

const NOW = new Date("2026-11-24T10:00:00.000Z");

describe("gate checks as Jira builds", () => {
  it("sends a blocked check as a failed build on the version's work items, blockers first", () => {
    const snapshot = sampleSnapshots[0];
    const build = gateBuild({
      brief: assess(snapshot),
      snapshot,
      build: {
        pipeline: "Payments release",
        build: "7712",
        sha: "abc123def4567890abc123def4567890abc12345",
        url: "https://github.com/northwind/payments/actions/runs/88",
        repository: "https://github.com/northwind/payments",
      },
      now: NOW,
    });
    assert.ok(build);
    assert.equal(build.state, "failed");
    assert.equal(build.buildNumber, 7712);
    assert.equal(build.pipelineId, "clearance-PAY-rel-24-payments-release");
    assert.equal(build.displayName, "Clearance gate · PAY 2.4 Filing week · Payments release");
    assert.equal(build.label, "No-go 31/100");
    assert.match(build.description, /^No-go at 31\/100\. /);
    assert.equal(build.url, "https://github.com/northwind/payments/actions/runs/88");
    assert.equal(build.updateSequenceNumber, NOW.getTime());
    assert.equal(build.lastUpdated, NOW.toISOString());
    assert.deepEqual(build.references, [{ commit: { id: "abc123def4567890abc123def4567890abc12345", repositoryUri: "https://github.com/northwind/payments" } }]);
    assert.equal(build.issueKeys[0], "PAY-214");
    assert.deepEqual([...build.issueKeys].sort(), snapshot.issues.map((issue) => issue.key).sort());
  });

  it("marks a clear check successful and links to the version when CI sends no run", () => {
    const snapshot = sampleSnapshots[1];
    const build = gateBuild({
      brief: assess(snapshot),
      snapshot,
      build: { sha: "abc123def456" },
      fallbackUrl: "https://example.atlassian.net/projects/PAY/versions/rel-231",
      now: NOW,
    });
    assert.ok(build);
    assert.equal(build.state, "successful");
    assert.equal(build.pipelineId, "clearance-PAY-rel-231");
    assert.equal(build.buildNumber, Math.floor(NOW.getTime() / 1000));
    assert.equal(build.url, "https://example.atlassian.net/projects/PAY/versions/rel-231");
    assert.equal(build.references, undefined);
    assert.deepEqual(build.issueKeys, ["PAY-198"]);
  });

  it("stays inside Jira's limits and refuses links that are not web pages", () => {
    const base = cartwheelSnapshots[0];
    const issues: Issue[] = Array.from({ length: 150 }, (_, index) => ({ ...base.issues[1], key: `CART-${1000 + index}` }));
    const snapshot: Snapshot = { ...base, issues: [...base.issues, ...issues] };
    const build = gateBuild({
      brief: assess(snapshot),
      snapshot,
      build: { pipeline: "x".repeat(400), build: "release-7", url: "javascript:alert(1)" },
      fallbackUrl: "https://example.atlassian.net/projects/CART/versions/rel-40",
      now: NOW,
    });
    assert.ok(build);
    assert.equal(build.issueKeys.length, 100);
    assert.equal(new Set(build.issueKeys).size, 100);
    assert.equal(build.issueKeys[0], "CART-141");
    assert.ok(build.displayName.length <= 255);
    assert.ok(build.pipelineId.length <= 255);
    assert.equal(build.url, "https://example.atlassian.net/projects/CART/versions/rel-40");
    assert.equal(build.buildNumber, Math.floor(NOW.getTime() / 1000));
    assert.equal(gateBuild({ brief: assess(base), snapshot: { ...base, issues: [] }, build: {}, fallbackUrl: "https://example.com", now: NOW }), null);
    assert.equal(gateBuild({ brief: assess(base), snapshot: base, build: {}, now: NOW }), null);
  });

  it("uses a CI build number when it is a plain number", () => {
    assert.equal(buildNumber("42", NOW), 42);
    assert.equal(buildNumber(" 42 ", NOW), 42);
    assert.equal(buildNumber("42a", NOW), Math.floor(NOW.getTime() / 1000));
    assert.equal(buildNumber(undefined, NOW), Math.floor(NOW.getTime() / 1000));
  });
});
