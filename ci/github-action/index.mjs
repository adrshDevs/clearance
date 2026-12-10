import { appendFileSync, readFileSync } from "node:fs";

const VERDICT = { clear: "Clear", hold: "Hold", nogo: "No-go" };
const FAIL_ON = ["hold", "nogo", "never"];
const ON_ERROR = ["fail", "pass"];
const TIMEOUT_MS = 60_000;
const SUMMARY_LIMIT = 60_000;

export function readInputs(env) {
  const input = (name, fallback = "") => (env[`INPUT_${name.toUpperCase()}`] ?? "").trim() || fallback;
  const inputs = {
    url: input("url"),
    token: input("token"),
    project: input("project"),
    version: input("version"),
    failOn: input("fail-on", "hold").toLowerCase(),
    onError: input("on-error", "fail").toLowerCase(),
    check: input("check", "false").toLowerCase() === "true",
    githubToken: input("github-token"),
    build: input("build", env.GITHUB_RUN_NUMBER ?? "").slice(0, 40),
    pipeline: input("pipeline", env.GITHUB_WORKFLOW ?? "").slice(0, 80),
  };
  const missing = ["url", "token", "project", "version"].filter((name) => !inputs[name]);
  if (missing.length > 0) throw new Error(`Set ${missing.join(", ")} on the Clearance step.`);
  if (!FAIL_ON.includes(inputs.failOn)) throw new Error("fail-on must be hold, nogo, or never.");
  if (!ON_ERROR.includes(inputs.onError)) throw new Error("on-error must be fail or pass.");
  let url;
  try {
    url = new URL(inputs.url);
  } catch {
    throw new Error("url is not a URL. Copy the deploy gate URL from Jira, under Settings, Apps, Clearance.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error("url must start with https://.");
  return inputs;
}

/** The pull request's head commit, so a check lands on the commit the reviewer sees rather than the merge commit. */
export function headSha(env) {
  try {
    const event = env.GITHUB_EVENT_PATH ? JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8")) : undefined;
    return event?.pull_request?.head?.sha ?? env.GITHUB_SHA ?? "";
  } catch {
    return env.GITHUB_SHA ?? "";
  }
}

/** The workflow run and its repository, so the build Clearance shows in Jira links back here. Empty outside a run. */
export function runLinks(env) {
  const server = (env.GITHUB_SERVER_URL || "https://github.com").replace(/\/$/, "");
  if (!env.GITHUB_REPOSITORY) return {};
  const repository = `${server}/${env.GITHUB_REPOSITORY}`;
  return env.GITHUB_RUN_ID ? { url: `${repository}/actions/runs/${env.GITHUB_RUN_ID}`, repository } : { repository };
}

export function fails(verdict, failOn) {
  if (failOn === "never") return false;
  if (failOn === "nogo") return verdict === "nogo";
  return verdict !== "clear";
}

/** The same lines the gate sends with format=text. */
export function logText(report) {
  const lines = [report.message, `${report.project} ${report.version} is ${VERDICT[report.verdict]} at ${report.score}/100. ${report.headline}`];
  if (report.blocking.length > 0) {
    lines.push("", "Blocking:");
    for (const item of report.blocking) {
      lines.push(`  ${VERDICT[item.effect].padEnd(6)} ${item.title}`);
      lines.push(`         Owner: ${item.owner ?? "nobody named"}`);
      lines.push(`         Next: ${item.next}`);
    }
    if (report.more > 0) lines.push(`  And ${report.more} more on the release desk.`);
  }
  lines.push("", `Path to Clear: ${report.path}`);
  if (report.told) lines.push(`Told: ${report.told.note}`);
  return `${lines.join("\n")}\n`;
}

export function summary(report) {
  const lines = [
    `### Clearance: ${VERDICT[report.verdict]} for ${md(report.project)} ${md(report.version)}`,
    "",
    `**${report.score}/100.** ${md(report.headline)}`,
  ];
  if (report.blocking.length > 0) {
    lines.push("", "| | Blocking | Owner | Next step |", "| --- | --- | --- | --- |");
    for (const item of report.blocking) {
      lines.push(`| ${VERDICT[item.effect]} | ${md(item.title)} | ${item.owner ? md(item.owner) : "Nobody named"} | ${md(item.next)} |`);
    }
    if (report.more > 0) lines.push("", `And ${report.more} more on the release desk.`);
  }
  lines.push("", `**Path to Clear:** ${md(report.path)}`);
  if (report.told) lines.push("", md(report.told.note));
  const build = [report.build && `Build ${md(report.build)}`, report.pipeline && md(report.pipeline), report.sha && `commit ${md(report.sha)}`].filter(Boolean);
  lines.push(
    "",
    `<sub>${build.length > 0 ? `${build.join(", ")}. ` : ""}Clearance judged the release from its Jira work, Confluence decisions, incidents, and sign-offs. It does not read the diff.</sub>`,
  );
  return `${lines.join("\n").slice(0, SUMMARY_LIMIT)}\n`;
}

/** Workflow commands for the run page. Errors when the step fails, warnings when it only reports. */
export function annotations(report, failing) {
  if (report.ship) return [command("notice", "Clearance: Clear", `${report.project} ${report.version} is Clear at ${report.score}/100.`)];
  const level = failing ? "error" : "warning";
  return [
    command(level, `Clearance: ${VERDICT[report.verdict]}`, `${report.project} ${report.version} is ${VERDICT[report.verdict]} at ${report.score}/100. ${report.headline}`),
    ...report.blocking.map((item) => command(level, `${VERDICT[item.effect]}: ${item.title}`, `${item.owner ? `${item.owner}: ` : ""}${item.next}`)),
  ];
}

export function checkRun(report, failing, sha) {
  return {
    name: "Clearance",
    head_sha: sha,
    status: "completed",
    conclusion: report.ship ? "success" : failing ? "failure" : "neutral",
    output: { title: `${VERDICT[report.verdict]} at ${report.score}/100`, summary: summary(report) },
  };
}

export function command(level, title, message) {
  return `::${level} title=${escapeProperty(title)}::${escapeData(message)}`;
}

export function escapeData(text) {
  return String(text).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}

export function escapeProperty(text) {
  return escapeData(text).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

function md(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
}

/** One retry when the gate cannot be reached or fails on its side. A wrong token or version is an answer, not an outage. */
export async function ask(inputs, body, { retryMs = 3000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    const last = attempt === 2;
    let response;
    try {
      response = await fetch(inputs.url, {
        method: "POST",
        headers: { Authorization: `Bearer ${inputs.token}`, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (!last) {
        await sleep(retryMs);
        continue;
      }
      return { unreachable: `Clearance did not answer: ${reason(error)}.` };
    }
    const text = await response.text();
    const parsed = parse(text);
    if (parsed && typeof parsed.verdict === "string" && Object.hasOwn(VERDICT, parsed.verdict)) return { report: parsed, status: response.status };
    if (response.status >= 500) {
      if (!last) {
        await sleep(retryMs);
        continue;
      }
      return { unreachable: parsed?.error ?? `Clearance answered ${response.status}.`, status: response.status };
    }
    return { refused: parsed?.error ?? `Clearance answered ${response.status} without a verdict.`, status: response.status };
  }
}

export async function run(env = process.env, { out = console.log, retryMs } = {}) {
  let inputs;
  try {
    inputs = readInputs(env);
  } catch (error) {
    out(command("error", "Clearance", error.message));
    return 1;
  }
  const sha = headSha(env);
  const body = { project: inputs.project, version: inputs.version, build: inputs.build, pipeline: inputs.pipeline, sha, ...runLinks(env) };
  const answer = await ask(inputs, body, { retryMs });
  if (!answer.report) {
    setOutputs(env, { verdict: "", score: "", ship: "false", status: String(answer.status ?? "") });
    if (answer.unreachable && inputs.onError === "pass") {
      out(command("warning", "Clearance", `${answer.unreachable} Passing, because on-error is pass.`));
      return 0;
    }
    out(command("error", "Clearance", answer.unreachable ?? answer.refused));
    return 1;
  }
  const { report, status } = answer;
  const failing = fails(report.verdict, inputs.failOn);
  setOutputs(env, { verdict: report.verdict, score: String(report.score), ship: String(report.ship), status: String(status) });
  out(logText(report));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary(report));
  for (const line of annotations(report, failing)) out(line);
  if (inputs.check) await postCheck(env, inputs.githubToken, checkRun(report, failing, sha), out);
  return failing ? 1 : 0;
}

async function postCheck(env, token, body, out) {
  const repository = env.GITHUB_REPOSITORY;
  if (!repository || !body.head_sha || !token) {
    out(command("warning", "Clearance", "Skipped the check: the run has no repository, commit, or token."));
    return;
  }
  try {
    const response = await fetch(`${env.GITHUB_API_URL ?? "https://api.github.com"}/repos/${repository}/check-runs`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      out(command("warning", "Clearance", `GitHub refused the check (${response.status}). Give the job permissions: checks: write.`));
    }
  } catch (error) {
    out(command("warning", "Clearance", `Could not post the check: ${reason(error)}.`));
  }
}

function setOutputs(env, values) {
  if (!env.GITHUB_OUTPUT) return;
  appendFileSync(env.GITHUB_OUTPUT, Object.entries(values).map(([name, value]) => `${name}=${value}\n`).join(""));
}

function parse(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" ? value : undefined;
  } catch {
    return undefined;
  }
}

function reason(error) {
  if (error?.name === "TimeoutError") return `no answer in ${TIMEOUT_MS / 1000} seconds`;
  return error?.cause?.code ?? error?.message ?? String(error);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
