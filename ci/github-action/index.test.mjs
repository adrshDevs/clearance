import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { cartwheelSnapshots, sampleSnapshots } from "../../forge/src/engine/fixtures.ts";
import { gateReport, gateStatus, gateText } from "../../forge/src/engine/gate.ts";
import { assess } from "../../forge/src/engine/score.ts";
import { annotations, checkRun, escapeData, escapeProperty, fails, logText, readInputs, run, summary } from "./index.mjs";

const blackFriday = cartwheelSnapshots[0];
const told = { people: ["Sam Whitfield"], on: "CART-141", note: "Clearance mentioned Sam Whitfield on CART-141." };
const nogo = gateReport(assess(blackFriday), { build: "88", pipeline: "release", sha: "headsha00000000" }, { snapshot: blackFriday, told });
const hold = gateReport(assess(sampleSnapshots[2]), {}, { snapshot: sampleSnapshots[2] });
const clear = gateReport(assess(sampleSnapshots[1]), {}, { snapshot: sampleSnapshots[1] });
const HEAD = "headsha0000000000000000000000000000000001";

describe("GitHub Action", () => {
  it("prints the same lines as the gate's plain text answer", () => {
    for (const report of [nogo, hold, clear]) assert.equal(logText(report), gateText(report));
  });

  it("fails on Hold and No-go by default, on No-go only with nogo, and never with never", () => {
    assert.deepEqual(["clear", "hold", "nogo"].map((verdict) => fails(verdict, "hold")), [false, true, true]);
    assert.deepEqual(["clear", "hold", "nogo"].map((verdict) => fails(verdict, "nogo")), [false, false, true]);
    assert.deepEqual(["clear", "hold", "nogo"].map((verdict) => fails(verdict, "never")), [false, false, false]);
  });

  it("writes a job summary table with an owner for each blocker", () => {
    const text = summary(nogo);
    assert.match(text, /^### Clearance: No-go for CART 4\.0 Black Friday\n\n\*\*8\/100\.\*\* /);
    assert.ok(text.includes("| No-go | CART-141 is an open blocker | Sam Whitfield | "));
    assert.ok(text.includes("| Hold | CART-146 has no assignee | Nobody named | "));
    assert.ok(text.includes("**Path to Clear:** "));
    assert.ok(text.includes("Clearance mentioned Sam Whitfield on CART-141."));
    assert.ok(text.includes("<sub>Build 88, release, commit headsha00000. "));
    const quiet = summary(clear);
    assert.ok(!quiet.includes("| Blocking |"));
    assert.ok(quiet.includes("Nothing stands between this build and Clear."));
  });

  it("keeps what Jira sends from breaking the table or adding markup", () => {
    const report = { ...hold, blocking: [{ effect: "hold", title: "a | b <img src=x>", next: "line one\nline two" }] };
    assert.ok(summary(report).includes("| Hold | a \\| b &lt;img src=x&gt; | Nobody named | line one line two |"));
  });

  it("annotates each blocker as an error when the step fails and as a warning when it only reports", () => {
    const failing = annotations(nogo, true);
    assert.equal(failing.length, nogo.blocking.length + 1);
    assert.match(failing[0], /^::error title=Clearance%3A No-go::CART 4\.0 Black Friday is No-go at 8\/100\. /);
    assert.ok(failing.includes("::error title=No-go%3A CART-141 is an open blocker::Sam Whitfield: Finish CART-141, or take it out of 4.0 Black Friday."));
    assert.ok(annotations(nogo, false).every((line) => line.startsWith("::warning ")));
    assert.deepEqual(annotations(clear, false), ["::notice title=Clearance%3A Clear::PAY 2.3.1 Ledger patch is Clear at 100/100."]);
  });

  it("escapes workflow commands", () => {
    assert.equal(escapeData("50%\r\nnext"), "50%25%0D%0Anext");
    assert.equal(escapeProperty("a: b, c"), "a%3A b%2C c");
  });

  it("concludes the check from the same rule that fails the step", () => {
    assert.equal(checkRun(clear, false, HEAD).conclusion, "success");
    assert.equal(checkRun(nogo, true, HEAD).conclusion, "failure");
    assert.equal(checkRun(hold, false, HEAD).conclusion, "neutral");
    assert.equal(checkRun(nogo, true, HEAD).output.title, "No-go at 8/100");
  });

  it("refuses missing inputs, unknown options, and a gate URL that is not https", () => {
    assert.throws(() => readInputs({ INPUT_PROJECT: "PAY", INPUT_VERSION: "2.4" }), /^Error: Set url, token on the Clearance step\.$/);
    const base = { INPUT_URL: "https://gate.example/x", INPUT_TOKEN: "t", INPUT_PROJECT: "PAY", INPUT_VERSION: "2.4" };
    assert.throws(() => readInputs({ ...base, "INPUT_FAIL-ON": "sometimes" }), /fail-on must be hold, nogo, or never/);
    assert.throws(() => readInputs({ ...base, "INPUT_ON-ERROR": "retry" }), /on-error must be fail or pass/);
    assert.throws(() => readInputs({ ...base, INPUT_URL: "http://gate.example/x" }), /must start with https/);
    const inputs = readInputs({ ...base, GITHUB_RUN_NUMBER: "88", GITHUB_WORKFLOW: "release" });
    assert.deepEqual([inputs.failOn, inputs.onError, inputs.check, inputs.build, inputs.pipeline], ["hold", "fail", false, "88", "release"]);
  });

  it("asks the gate, fails a No-go build, and leaves outputs and a job summary", async () => {
    const gate = await fakeGate(() => [gateStatus(nogo.verdict), nogo]);
    const { env, files } = workspace({ INPUT_URL: gate.url, INPUT_TOKEN: "secret-token", INPUT_PROJECT: "CART", INPUT_VERSION: "4.0 Black Friday" });
    const lines = [];
    const code = await run(env, { out: (line) => lines.push(line), retryMs: 0 });
    await gate.close();
    assert.equal(code, 1);
    assert.equal(gate.requests.length, 1);
    assert.equal(gate.requests[0].method, "POST");
    assert.equal(gate.requests[0].headers.authorization, "Bearer secret-token");
    assert.deepEqual(gate.requests[0].body, {
      project: "CART",
      version: "4.0 Black Friday",
      build: "88",
      pipeline: "release",
      sha: HEAD,
      url: "https://github.com/acme/store/actions/runs/5150",
      repository: "https://github.com/acme/store",
    });
    assert.equal(readFileSync(files.output, "utf8"), "verdict=nogo\nscore=8\nship=false\nstatus=423\n");
    assert.equal(readFileSync(files.summary, "utf8"), summary(nogo));
    assert.equal(lines[0], gateText(nogo));
    assert.ok(lines.some((line) => line.startsWith("::error title=Clearance%3A No-go::")));
    assert.ok(lines.every((line) => !line.includes("secret-token")));
  });

  it("only reports with fail-on never, and posts a neutral Clearance check on the pull request's head commit", async () => {
    const gate = await fakeGate((url) => (url.endsWith("/check-runs") ? [201, { id: 1 }] : [gateStatus(hold.verdict), hold]));
    const { env } = workspace({
      INPUT_URL: `${gate.url}/gate`,
      INPUT_TOKEN: "t",
      INPUT_PROJECT: "PAY",
      INPUT_VERSION: "2.4 Filing week",
      "INPUT_FAIL-ON": "never",
      INPUT_CHECK: "true",
      "INPUT_GITHUB-TOKEN": "gh-token",
      GITHUB_API_URL: gate.url,
      GITHUB_REPOSITORY: "acme/payments",
    });
    const lines = [];
    const code = await run(env, { out: (line) => lines.push(line), retryMs: 0 });
    await gate.close();
    assert.equal(code, 0);
    const check = gate.requests.find((request) => request.url === "/repos/acme/payments/check-runs");
    assert.ok(check);
    assert.equal(check.headers.authorization, "Bearer gh-token");
    assert.equal(check.body.head_sha, HEAD);
    assert.equal(check.body.conclusion, "neutral");
    assert.ok(lines.some((line) => line.startsWith("::warning title=Clearance%3A Hold::")));
  });

  it("fails on a wrong token at once, without a retry", async () => {
    const gate = await fakeGate(() => [401, { error: "Send the Clearance token as Authorization: Bearer <token>." }]);
    const { env, files } = workspace({ INPUT_URL: gate.url, INPUT_TOKEN: "wrong", INPUT_PROJECT: "PAY", INPUT_VERSION: "2.4", "INPUT_ON-ERROR": "pass" });
    const lines = [];
    const code = await run(env, { out: (line) => lines.push(line), retryMs: 0 });
    await gate.close();
    assert.equal(code, 1);
    assert.equal(gate.requests.length, 1);
    assert.deepEqual(lines, ["::error title=Clearance::Send the Clearance token as Authorization: Bearer <token>."]);
    assert.equal(readFileSync(files.output, "utf8"), "verdict=\nscore=\nship=false\nstatus=401\n");
  });

  it("retries once when the gate fails on its side, then follows on-error", async () => {
    const gate = await fakeGate(() => [500, { error: "Clearance could not read Jira. Try again, or check the release desk." }]);
    const { env } = workspace({ INPUT_URL: gate.url, INPUT_TOKEN: "t", INPUT_PROJECT: "PAY", INPUT_VERSION: "2.4", "INPUT_ON-ERROR": "pass" });
    const lines = [];
    const code = await run(env, { out: (line) => lines.push(line), retryMs: 0 });
    await gate.close();
    assert.equal(code, 0);
    assert.equal(gate.requests.length, 2);
    assert.deepEqual(lines, ["::warning title=Clearance::Clearance could not read Jira. Try again, or check the release desk. Passing, because on-error is pass."]);
  });

  it("fails when Clearance cannot be reached, unless on-error is pass", async () => {
    const gate = await fakeGate(() => [200, {}]);
    await gate.close();
    const base = { INPUT_URL: gate.url, INPUT_TOKEN: "t", INPUT_PROJECT: "PAY", INPUT_VERSION: "2.4" };
    const lines = [];
    assert.equal(await run(workspace(base).env, { out: (line) => lines.push(line), retryMs: 0 }), 1);
    assert.deepEqual(lines, ["::error title=Clearance::Clearance did not answer: ECONNREFUSED."]);
    assert.equal(await run(workspace({ ...base, "INPUT_ON-ERROR": "pass" }).env, { out: () => {}, retryMs: 0 }), 0);
  });

  it("runs as the action's entry point and exits non-zero on a bad setup", () => {
    const main = fileURLToPath(new URL("./main.mjs", import.meta.url));
    const result = spawnSync(process.execPath, [main], { env: { PATH: process.env.PATH }, encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "::error title=Clearance::Set url, token, project, version on the Clearance step.\n");
  });
});

async function fakeGate(route) {
  const requests = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    requests.push({ method: request.method, url: request.url, headers: request.headers, body: body ? JSON.parse(body) : undefined });
    const [status, payload] = route(request.url);
    response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(payload));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, requests, close: () => new Promise((resolve) => server.close(resolve)) };
}

function workspace(inputs) {
  const dir = mkdtempSync(join(tmpdir(), "clearance-action-"));
  const files = { summary: join(dir, "summary.md"), output: join(dir, "output.txt"), event: join(dir, "event.json") };
  writeFileSync(files.summary, "");
  writeFileSync(files.output, "");
  writeFileSync(files.event, JSON.stringify({ pull_request: { head: { sha: HEAD } } }));
  return {
    files,
    env: {
      GITHUB_STEP_SUMMARY: files.summary,
      GITHUB_OUTPUT: files.output,
      GITHUB_EVENT_PATH: files.event,
      GITHUB_SHA: "mergesha",
      GITHUB_RUN_NUMBER: "88",
      GITHUB_RUN_ID: "5150",
      GITHUB_WORKFLOW: "release",
      GITHUB_SERVER_URL: "https://github.com",
      GITHUB_REPOSITORY: "acme/store",
      ...inputs,
    },
  };
}
