import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sampleSnapshots } from "./fixtures";
import { decisionFromFreezeBlock, freezeBlockFrom, freezeBlocksFromStorage } from "./map";
import { mentionsVersion } from "./parse";
import { recordBody, recordTitle } from "./record";
import { assess } from "./score";

const ADF_STORAGE = `
<p>Peak season.</p>
<ac:adf-extension><ac:adf-node type="extension">
<ac:adf-attribute key="extension-key">app/env/static/clearance-freeze</ac:adf-attribute>
<ac:adf-attribute key="parameters">
<ac:adf-parameter key="local-id">abc</ac:adf-parameter>
<ac:adf-parameter key="extension-title">Clearance freeze</ac:adf-parameter>
<ac:adf-parameter key="guest-params">
<ac:adf-parameter key="kind">freeze</ac:adf-parameter>
<ac:adf-parameter key="start">2026-11-23</ac:adf-parameter>
<ac:adf-parameter key="end">2026-11-30</ac:adf-parameter>
<ac:adf-parameter key="components">search, checkout</ac:adf-parameter>
<ac:adf-parameter key="owner">acc-lena</ac:adf-parameter>
<ac:adf-parameter key="note">No search or checkout changes during Black Friday &amp; Cyber Monday.</ac:adf-parameter>
</ac:adf-parameter>
<ac:adf-parameter key="forge-environment">DEVELOPMENT</ac:adf-parameter>
</ac:adf-attribute>
</ac:adf-node><ac:adf-fallback><p>Clearance freeze</p></ac:adf-fallback></ac:adf-extension>`;

describe("freeze blocks", () => {
  it("reads the configured fields from a page", () => {
    const [block] = freezeBlocksFromStorage(ADF_STORAGE);
    assert.ok(block);
    assert.equal(block.kind, "freeze");
    assert.equal(block.start, "2026-11-23");
    assert.equal(block.end, "2026-11-30");
    assert.deepEqual(block.components, ["search", "checkout"]);
    assert.equal(block.owner?.accountId, "acc-lena");
    assert.match(block.note, /Black Friday & Cyber Monday/);
  });

  it("reads structured macro parameters too", () => {
    const storage = `<ac:structured-macro ac:name="clearance-freeze"><ac:parameter ac:name="start">2026-12-20</ac:parameter><ac:parameter ac:name="status">proposed</ac:parameter></ac:structured-macro>`;
    const [block] = freezeBlocksFromStorage(storage);
    assert.equal(block.start, "2026-12-20");
    assert.equal(block.end, "2026-12-20");
    assert.equal(block.status, "proposed");
  });

  it("ignores pages without the block", () => {
    assert.deepEqual(freezeBlocksFromStorage("<p>Gateway freeze</p>"), []);
  });

  it("only applies to components that are in the version", () => {
    const block = freezeBlockFrom({ start: "2026-11-23", end: "2026-11-30", components: "search" });
    const owner = { name: "Page owner" };
    assert.equal(
      decisionFromFreezeBlock({ id: "p1", title: "Freeze", block, fallbackOwner: owner, knownComponents: ["payments"] }),
      null,
    );
    const decision = decisionFromFreezeBlock({ id: "p1", title: "Freeze", block, fallbackOwner: owner, knownComponents: ["Search", "cart"] });
    assert.deepEqual(decision?.appliesToComponents, ["search"]);
    assert.deepEqual(decision?.window, { start: "2026-11-23", end: "2026-11-30" });
    assert.equal(decision?.owner.name, "Page owner");
  });
});

describe("version mentions", () => {
  it("matches the full name and a bare number at the end of a sentence", () => {
    assert.equal(mentionsVersion("This covers 2.4 Filing week.", "2.4 Filing week"), true);
    assert.equal(mentionsVersion("Ship it with 4.0.", "4.0 Black Friday"), true);
  });

  it("does not confuse a patch release with its parent", () => {
    assert.equal(mentionsVersion("Only 2.4.1 is affected.", "2.4 Filing week"), false);
    assert.equal(mentionsVersion("We dropped 12.4 last year.", "2.4 Filing week"), false);
  });
});

describe("decision record", () => {
  it("writes the verdict, the waivers, and escapes page text", () => {
    const snapshot = sampleSnapshots[0];
    const freeze = assess(snapshot).signals.find((signal) => signal.rule === "freeze");
    assert.ok(freeze);
    const brief = assess(snapshot, [
      { signalId: freeze.id, reason: "Filing <week> traffic is fine & tested", actorName: "Priya Shah", at: snapshot.generatedAt },
    ]);
    const decision = {
      verdict: brief.verdict,
      score: brief.score,
      note: "Shipping after the freeze lifts",
      actorName: "Priya Shah",
      at: "2026-11-11T10:50:00.000Z",
      headline: brief.headline,
    };
    const body = recordBody(snapshot, brief, decision, snapshot.acknowledgements);
    assert.match(body, /ac:name="status"/);
    assert.match(body, /HOLD/);
    assert.match(body, /Filing &lt;week&gt; traffic is fine &amp; tested/);
    assert.equal(body.includes("<week>"), false);
    assert.match(recordTitle(snapshot, decision), /^Release decision: PAY 2\.4 Filing week, Hold \(2026-11-11 10:50 UTC\)$/);
  });
});
