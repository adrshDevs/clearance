import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answerQuestion } from "./agent";
import { sampleSnapshots } from "./fixtures";

const filingId = sampleSnapshots[0].release.id;

describe("desk agent", () => {
  it("answers the filing-week question from the brief", () => {
    const reply = answerQuestion("Are we clear to ship 2.4?", sampleSnapshots, filingId);
    assert.equal(reply.skill, "assess-clearance");
    assert.match(reply.text, /No-go/);
    assert.match(reply.text, /freeze/i);
    assert.match(reply.text, /green/);
    assert.equal(reply.text.includes("PAY-999"), false);
  });

  it("explains the freeze and names Priya", () => {
    const reply = answerQuestion("Why is the freeze a no-go?", sampleSnapshots, filingId);
    assert.equal(reply.skill, "explain-hold");
    assert.match(reply.text, /Priya Shah/);
    assert.match(reply.text, /PAY-214/);
  });

  it("compares the filing week with the ledger patch", () => {
    const reply = answerQuestion("Compare 2.4 with the ledger patch", sampleSnapshots, filingId);
    assert.match(reply.text, /2\.4 Filing week/);
    assert.match(reply.text, /2\.3\.1 Ledger patch/);
    assert.match(reply.text, /No-go/);
    assert.match(reply.text, /Clear/);
    assert.equal(reply.focusReleaseId, undefined);
  });

  it("drafts a note that does not invent work", () => {
    const reply = answerQuestion("Draft the note for the release channel", sampleSnapshots, filingId);
    assert.match(reply.text, /No-go/);
    assert.match(reply.text, /Priya Shah/);
    assert.equal(reply.text.includes("PAY-999"), false);
  });

  it("moves to the ledger patch when asked about it", () => {
    const reply = answerQuestion("Are we clear to ship the ledger patch?", sampleSnapshots, filingId);
    assert.equal(reply.focusReleaseId, "rel-231");
    assert.match(reply.text, /Clear/);
  });

  it("refuses to invent a verdict from an unrelated question", () => {
    const reply = answerQuestion("What is the weather in Lisbon?", sampleSnapshots, filingId);
    assert.match(reply.text, /only use the brief/i);
    assert.equal(reply.text.includes("PAY-999"), false);
  });
});
