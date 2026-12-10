import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseToken, tokenName, tokenProjects, tokenScope, whyTokenIsRefused } from "./tokens";

describe("CI tokens", () => {
  it("tells a named token from the Default one, and refuses anything else", () => {
    assert.deepEqual(parseToken("clr_0a1b2c3d.abcdefghijklmnopqrstuvwxyz012345"), { id: "0a1b2c3d", secret: "abcdefghijklmnopqrstuvwxyz012345" });
    assert.deepEqual(parseToken("clr_Zm9vYmFyYmF6cXV4cXV1eF9mb29iYXI-"), { legacy: "clr_Zm9vYmFyYmF6cXV4cXV1eF9mb29iYXI-" });
    assert.equal(parseToken("clr_0a1b2c3d.short"), null);
    assert.equal(parseToken("Bearer clr_x"), null);
    assert.equal(parseToken(""), null);
  });

  it("needs a name, and keeps project keys that look like keys", () => {
    assert.equal(tokenName("  Payments   deploy "), "Payments deploy");
    assert.match((tokenName("   ") as { error: string }).error, /Name the token/);
    assert.deepEqual(tokenProjects(["pay", "PAY", "ops", "not a key", "1AB"]), ["PAY", "OPS"]);
    assert.deepEqual(tokenProjects("cart, pay"), ["CART", "PAY"]);
    assert.deepEqual(tokenProjects(undefined), []);
  });

  it("lets a token ask only about the projects it covers", () => {
    assert.equal(whyTokenIsRefused([], "PAY"), null);
    assert.equal(whyTokenIsRefused(["PAY", "OPS"], "pay"), null);
    assert.equal(whyTokenIsRefused(["PAY", "OPS"], "CART"), "This token only covers PAY and OPS. Ask a Jira admin for a token that covers CART.");
    assert.equal(tokenScope([]), "Every project");
    assert.equal(tokenScope(["PAY", "OPS"]), "PAY, OPS");
  });
});
