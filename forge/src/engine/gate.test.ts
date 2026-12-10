import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cartwheelSnapshots, sampleSnapshots } from "./fixtures";
import { gateReport, gateStatus, gateText } from "./gate";
import { findVersion } from "./parse";
import { assess } from "./score";

describe("deploy gate report", () => {
  it("prints the company reasons for a green build that must not ship", () => {
    const snapshot = cartwheelSnapshots[0];
    const report = gateReport(assess(snapshot), { pipeline: "storefront-release", build: "7712", sha: "abc123def4567890" });
    assert.equal(snapshot.ci.status, "green");
    assert.equal(report.verdict, "nogo");
    assert.equal(report.ship, false);
    assert.equal(gateStatus(report.verdict), 423);
    assert.equal(report.ci, "green");
    assert.equal(report.build, "7712");
    assert.equal(report.sha, "abc123def456");
    const titles = report.blocking.map((item) => item.title).join(" ");
    assert.match(titles, /blocker/);
    assert.match(titles, /freeze/);
    assert.match(titles, /sev-1/);
    assert.ok(report.blocking.some((item) => item.owner === "Lena Ortiz" && item.next.length > 0));
    assert.match(report.path, /Clear at /);
    assert.match(report.message, /Do not ship this build/);
  });

  it("lets a clear build through with nothing blocking it", () => {
    const report = gateReport(assess(sampleSnapshots[1]));
    assert.equal(report.verdict, "clear");
    assert.equal(report.ship, true);
    assert.equal(gateStatus(report.verdict), 200);
    assert.deepEqual(report.blocking, []);
    assert.equal(report.build, undefined);
    assert.match(report.path, /Nothing stands between/);
  });

  it("answers 409 while a hold is still open", () => {
    const report = gateReport(assess(sampleSnapshots[2]));
    assert.equal(report.verdict, "hold");
    assert.equal(gateStatus(report.verdict), 409);
    assert.ok(report.blocking.length > 0);
    assert.equal(report.ship, false);
  });

  it("credits a blocker nobody is named on to the assignee of its work item, and says who was told", () => {
    const snapshot = cartwheelSnapshots[0];
    const told = { people: ["Sam Whitfield"], on: "CART-141", note: "Clearance mentioned Sam Whitfield on CART-141." };
    const report = gateReport(assess(snapshot), {}, { snapshot, told });
    assert.equal(report.blocking.find((item) => item.title === "CART-143 is blocked by CART-141")?.owner, "Tomás Reyes");
    assert.equal(report.blocking.find((item) => item.title === "CART-146 has no assignee")?.owner, undefined);
    assert.deepEqual(report.told, told);
    assert.equal(gateReport(assess(snapshot)).told, undefined);
  });

  it("finds the version CI names, with a + for a space or in another case, but never guesses between two", () => {
    const versions = [
      { id: "10001", name: "2.4 Filing week" },
      { id: "10002", name: "2.4+hotfix" },
      { id: "10003", name: "2.5 Beta" },
      { id: "10004", name: "2.5 beta" },
    ];
    assert.equal(findVersion(versions, { versionName: "2.4 Filing week" })?.id, "10001");
    assert.equal(findVersion(versions, { versionName: "2.4+Filing+week" })?.id, "10001");
    assert.equal(findVersion(versions, { versionName: "2.4  filing WEEK " })?.id, "10001");
    assert.equal(findVersion(versions, { versionName: "2.4+hotfix" })?.id, "10002");
    assert.equal(findVersion(versions, { versionName: "2.5 Beta" })?.id, "10003");
    assert.equal(findVersion(versions, { versionName: "2.5 BETA" }), undefined);
    assert.equal(findVersion(versions, { versionId: "10003", versionName: "10003" })?.id, "10003");
  });

  it("prints the same answer as plain text for CI logs", () => {
    const snapshot = cartwheelSnapshots[0];
    const told = { people: ["Sam Whitfield"], on: "CART-141", note: "Clearance mentioned Sam Whitfield on CART-141." };
    const text = gateText(gateReport(assess(snapshot), { build: "7712" }, { snapshot, told }));
    const lines = text.split("\n");
    assert.equal(lines[0], "Clearance: no-go. Do not ship this build.");
    assert.match(lines[1], /^CART 4\.0 Black Friday is No-go at 8\/100\. /);
    assert.ok(lines.includes("  No-go  CART-141 is an open blocker"));
    assert.ok(lines.includes("         Owner: Sam Whitfield"));
    assert.ok(lines.includes("         Owner: nobody named"));
    assert.ok(lines.includes("Told: Clearance mentioned Sam Whitfield on CART-141."));
    assert.ok(text.endsWith("\n"));
    const clear = gateText(gateReport(assess(sampleSnapshots[1])));
    assert.match(clear, /^Clearance: clear to ship\.\n/);
    assert.ok(!clear.includes("Blocking:"));
  });
});