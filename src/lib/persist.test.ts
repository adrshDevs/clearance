import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parsePersisted } from "./persist";

describe("saved desk", () => {
  it("returns null when nothing is saved", () => {
    assert.equal(parsePersisted(null), null);
  });

  it("rejects a corrupt record", () => {
    assert.equal(parsePersisted("{"), null);
    assert.equal(parsePersisted("{\"lens\":\"version\"}"), null);
  });

  it("keeps a valid record", () => {
    const parsed = parsePersisted(
      JSON.stringify({
        releaseId: "rel-24",
        lens: "PAY-214",
        waiversByRelease: {},
        decisions: {},
        messages: [],
      }),
    );
    assert.equal(parsed?.releaseId, "rel-24");
    assert.equal(parsed?.lens, "PAY-214");
  });
});