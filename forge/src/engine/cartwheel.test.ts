import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CART_SAMPLED_AT, cartwheelSnapshots, companyOf } from "./fixtures";
import { pathToClear } from "./plan";
import { assess } from "./score";

const [blackFriday, hotfix, giftCards] = cartwheelSnapshots;

describe("Cartwheel sample", () => {
  it("stamps 4.0 Black Friday no-go with a green pipeline", () => {
    const brief = assess(blackFriday);
    assert.equal(blackFriday.ci.status, "green");
    assert.equal(brief.verdict, "nogo");
    const nogo = brief.signals.filter((signal) => signal.effect === "nogo").map((signal) => signal.rule).sort();
    assert.deepEqual(nogo, ["blocker", "freeze", "incident"]);
    assert.ok(brief.signals.some((signal) => signal.id === "blocked:CART-143:CART-141"));
    assert.ok(brief.signals.some((signal) => signal.rule === "acknowledgement" && signal.owner?.name === "Jo Park"));
    assert.ok(brief.signals.some((signal) => signal.rule === "approval" && signal.owner?.name === "Ana Costa"));
  });

  it("names Lena, Sam, and Jo on the path to Clear for 4.0", () => {
    const path = pathToClear(assess(blackFriday), blackFriday);
    const named = path.people.flatMap((group) => (group.person ? [group.person.name] : []));
    for (const name of ["Lena Ortiz", "Sam Whitfield", "Jo Park"]) assert.ok(named.includes(name), name);
    assert.equal(path.projected.verdict, "clear");
  });

  it("holds the search hotfix only on its own incident, until the commander waives it", () => {
    const before = assess(hotfix);
    assert.equal(before.verdict, "nogo");
    assert.deepEqual(
      before.signals.filter((signal) => signal.effect !== "support").map((signal) => signal.id),
      ["incident:CART-150"],
    );
    const after = assess(hotfix, [
      {
        signalId: "incident:CART-150",
        reason: "This hotfix is the fix for CART-150. Shipping it ends the outage.",
        actorName: "Sam Whitfield",
        at: CART_SAMPLED_AT,
        effect: "nogo",
        points: 22,
      },
    ]);
    assert.equal(after.verdict, "clear");
    assert.equal(after.score, 100);
    assert.ok(!after.signals.some((signal) => signal.rule === "waiver-owner"));
  });

  it("keeps a dissent when someone other than the commander waives the hotfix incident", () => {
    const brief = assess(hotfix, [
      { signalId: "incident:CART-150", reason: "Shipping the fix is safer than waiting for peak week.", actorName: "Tomás Reyes", at: CART_SAMPLED_AT, effect: "nogo", points: 22 },
    ]);
    assert.ok(brief.signals.some((signal) => signal.rule === "waiver-owner"));
  });

  it("holds 4.1 on Marcus Bell's payments constraint, outside the freeze window", () => {
    const brief = assess(giftCards);
    assert.equal(brief.verdict, "hold");
    const constraint = brief.signals.find((signal) => signal.rule === "constraint");
    assert.equal(constraint?.owner?.name, "Marcus Bell");
    assert.deepEqual(constraint?.issueKeys, ["CART-161"]);
    assert.ok(!brief.signals.some((signal) => signal.rule === "freeze"));
  });

  it("maps a release id to its company", () => {
    assert.equal(companyOf("rel-40").id, "cartwheel");
    assert.equal(companyOf("rel-24").id, "northwind");
  });
});
