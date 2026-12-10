import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import yaml from "js-yaml";
import { ACTION_FILES, ciSnippets } from "../forge/src/engine/ci.ts";

const snippets = Object.fromEntries(ciSnippets().map((snippet) => [snippet.key, snippet]));
const actionDir = fileURLToPath(new URL("./github-action/", import.meta.url));
const action = yaml.load(readFileSync(join(actionDir, "action.yml"), "utf8"));

const CI_ENV = {
  gitlab: {
    CI_PIPELINE_IID: "41",
    CI_PROJECT_PATH: "acme/payments",
    CI_COMMIT_SHA: "c0ffee",
    CI_PIPELINE_URL: "https://gitlab.com/acme/payments/-/pipelines/9001",
    CI_PROJECT_URL: "https://gitlab.com/acme/payments",
  },
  bitbucket: { BITBUCKET_BUILD_NUMBER: "42", BITBUCKET_REPO_SLUG: "payments", BITBUCKET_COMMIT: "c0ffee", BITBUCKET_REPO_FULL_NAME: "acme/payments" },
  jenkins: {
    BUILD_NUMBER: "43",
    JOB_NAME: "payments/main",
    GIT_COMMIT: "c0ffee",
    BUILD_URL: "https://ci.acme.dev/job/payments/43/",
    GIT_URL: "https://github.com/acme/payments.git",
  },
  curl: { BUILD_NUMBER: "44" },
};

/** Where each CI's run and repository live, as the snippet should send them. */
const LINKS = {
  gitlab: ["https://gitlab.com/acme/payments/-/pipelines/9001", "https://gitlab.com/acme/payments"],
  bitbucket: ["https://bitbucket.org/acme/payments/pipelines/results/42", "https://bitbucket.org/acme/payments"],
  jenkins: ["https://ci.acme.dev/job/payments/43/", "https://github.com/acme/payments.git"],
  curl: [null, null],
};

/** The commands each CI hands to the shell: YAML script items run in one shell, and Groovy joins a line that ends in a backslash. */
function script(key) {
  const { text } = snippets[key];
  if (key === "gitlab") return yaml.load(text).clearance.script.join("\n");
  if (key === "bitbucket") return yaml.load(text)[0].step.script.join("\n");
  if (key === "jenkins") return text.split("sh '''\n")[1].split("'''")[0].replace(/\\\n/g, "");
  return text;
}

describe("CI snippets", () => {
  for (const key of Object.keys(CI_ENV)) {
    it(`${snippets[key].label} asks the gate and fails the build unless it is Clear`, async () => {
      for (const [status, expected] of [
        [423, false],
        [409, false],
        [200, true],
      ]) {
        const gate = await fakeGate(status, `Clearance answered ${status}.\n`);
        const result = await sh(script(key), { CLEARANCE_URL: `${gate.url}/gate`, CLEARANCE_TOKEN: "secret", ...CI_ENV[key] });
        await gate.close();
        assert.equal(result.code === 0, expected, `${key} at ${status}: ${result.out}`);
        assert.ok(result.out.includes(`Clearance answered ${status}.`));
        const [request] = gate.requests;
        assert.equal(request.method, "POST");
        assert.equal(request.path, "/gate");
        assert.equal(request.authorization, "Bearer secret");
        assert.equal(request.query.get("project"), "PAY");
        assert.equal(request.query.get("version"), "2.4 Filing week");
        assert.equal(request.query.get("format"), "text");
        assert.equal(request.query.get("build"), Object.values(CI_ENV[key])[0]);
        if (key !== "curl") assert.equal(request.query.get("sha"), "c0ffee");
        assert.deepEqual([request.query.get("url"), request.query.get("repository")], LINKS[key]);
      }
    });
  }

  it("puts the gate URL in the shell example when there is one, and keeps it a secret everywhere else", () => {
    const withUrl = ciSnippets({ url: "https://gate.example/public/abc" });
    assert.ok(withUrl.find((snippet) => snippet.key === "curl").text.includes('-X POST -G "https://gate.example/public/abc"'));
    for (const snippet of withUrl.filter((item) => item.key !== "curl")) assert.ok(!snippet.text.includes("gate.example"));
    for (const snippet of withUrl) assert.ok(!/Bearer [^$]/.test(snippet.text.replace("Bearer <", "")));
  });

  it("uses the GitHub Action with the inputs it declares", () => {
    const [step] = yaml.load(snippets.github.text);
    assert.equal(step.uses, "./.github/actions/clearance");
    for (const name of Object.keys(step.with)) assert.ok(action.inputs[name], `${name} is an input`);
    for (const [name, input] of Object.entries(action.inputs)) if (input.required) assert.ok(step.with[name], `${name} is set`);
    for (const name of ["fail-on", "check"]) {
      assert.ok(action.inputs[name]);
      assert.ok(snippets.github.text.includes(`# ${name}:`));
    }
  });

  it("names the action files that exist, with the entry point among them", () => {
    for (const file of ACTION_FILES) {
      assert.ok(existsSync(join(actionDir, file)), file);
      assert.ok(snippets.github.note.includes(file), `the note names ${file}`);
    }
    assert.ok(ACTION_FILES.includes(action.runs.main));
  });
});

async function fakeGate(status, body) {
  const requests = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://localhost");
    requests.push({ method: request.method, path: url.pathname, query: url.searchParams, authorization: request.headers.authorization });
    response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" }).end(body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, requests, close: () => new Promise((resolve) => server.close(resolve)) };
}

function sh(text, env) {
  return new Promise((resolve) => {
    const child = spawn("sh", ["-c", text], { cwd: mkdtempSync(join(tmpdir(), "clearance-ci-")), env: { PATH: process.env.PATH, ...env } });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.on("close", (code) => resolve({ code, out }));
  });
}
