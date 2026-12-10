import Resolver from "@forge/resolver";
import { getAppContext, webTrigger, type WebTriggerContext, type WebTriggerRequest, type WebTriggerResponse } from "@forge/api";
import { plural, verdictLabel } from "./engine/format";
import { gateReport, gateStatus, gateText, type GateReport } from "./engine/gate";
import { whyTokenIsRefused } from "./engine/tokens";
import { pathToClear } from "./engine/plan";
import type { Brief, Person } from "./engine/types";
import { actingAs, loadIssuePointer, loadMyself, loadProjects, loadSpaces, loadVersions, NotFound, setProjectProperty } from "./live";
import {
  askForSignOff,
  backfillFreezePages,
  blockingQuery,
  createGateToken,
  decideRequest,
  file,
  freezeBanner,
  freezeImpact,
  gateCheck,
  gateView,
  health,
  listReleases,
  load,
  myQueue,
  recentlyShipped,
  recordShipped,
  recordUnshipped,
  refreshBlockingQueries,
  requestWaiver,
  revokeGateToken,
  rowVerdict,
  saveSettings,
  settingsView,
  signOff,
  syncFreezeLabel,
  UserError,
  view,
  waive,
  watchReleases,
  withdraw,
  writeAudit,
  type ReleaseRef,
} from "./service";
import { checkToken, readShipped, recordTokenUse } from "./store";

type Payload = Record<string, unknown>;
type ForgeContext = { cloudId?: string; accountId?: string };
type Call = { payload: unknown; context: unknown };

const resolver = new Resolver();

type Handler = (payload: Payload, context: ForgeContext) => Promise<unknown>;

/** Every resolver by name, so the website's web API (web.ts) runs exactly the code the Jira screens run. */
export const handlers = new Map<string, Handler>();

function define(name: string, run: Handler) {
  handlers.set(name, run);
  resolver.define(name, async ({ payload, context }: Call) => {
    try {
      return await run((payload ?? {}) as Payload, (context ?? {}) as ForgeContext);
    } catch (error) {
      return fail(error);
    }
  });
}

define("listVersions", async (payload) => {
  const projectKey = requiredKey(text(payload, "projectKey"));
  return { ok: true, projectKey, versions: await openVersions(projectKey) };
});

define("listProjects", async () => ({ ok: true, projects: await loadProjects() }));

define("getBrief", async (payload, context) => {
  const release = ref(payload, context);
  // keep the website's address current on every project someone opens, including ones made after install
  void publishWebApi([release.projectKey]).catch(() => undefined);
  return view(release, await whoAmI(context));
});

define("getIssueBrief", async (payload, context) => {
  const issueKey = text(payload, "issueKey");
  if (!issueKey) return { ok: false, error: "issueKey is required." };
  const pointer = await loadIssuePointer(issueKey);
  const open = pointer.versions
    .filter((version) => !version.released && !version.archived)
    .sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999"));
  const latestShipped = pointer.versions
    .filter((version) => version.released)
    .sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""))[0];
  if (pointer.projectKey && open.length === 0 && latestShipped) {
    return {
      ok: true,
      empty: "released",
      issueKey,
      summary: pointer.summary,
      versionName: latestShipped.name,
      releaseDate: latestShipped.releaseDate,
      shipped: await readShipped(pointer.projectKey, latestShipped.id),
    };
  }
  if (!pointer.projectKey || open.length === 0) {
    return { ok: true, empty: "no-version", issueKey, summary: pointer.summary };
  }
  const desk = await view(
    { projectKey: pointer.projectKey, versionId: open[0].id, cloudId: context.cloudId },
    await whoAmI(context),
  );
  return {
    ...desk,
    issueKey,
    summary: pointer.summary,
    otherVersions: open.slice(1).map((version) => version.name),
    implicated: desk.brief.signals.filter((signal) => signal.issueKeys.includes(issueKey)),
    implicatedWaived: desk.brief.waived.filter((signal) => signal.issueKeys.includes(issueKey)),
  };
});

define("waiveSignal", async (payload, context) =>
  waive(ref(payload, context), await signer(context), { signalId: text(payload, "signalId"), reason: text(payload, "reason") }),
);

define("withdrawWaiver", async (payload, context) =>
  withdraw(ref(payload, context), await signer(context), { signalId: text(payload, "signalId") }),
);

define("requestWaiver", async (payload, context) =>
  requestWaiver(ref(payload, context), await signer(context), { signalId: text(payload, "signalId"), reason: text(payload, "reason") }),
);

define("decideRequest", async (payload, context) =>
  decideRequest(ref(payload, context), await signer(context), {
    requestId: text(payload, "requestId"),
    approve: payload.approve === true,
    note: text(payload, "note"),
  }),
);

define("signOff", async (payload, context) =>
  signOff(ref(payload, context), await signer(context), {
    role: text(payload, "role"),
    decision: payload.decision === "declined" ? "declined" : "acknowledged",
    note: text(payload, "note"),
  }),
);

define("askForSignOff", async (payload, context) =>
  askForSignOff(ref(payload, context), await signer(context), { role: text(payload, "role") }),
);

define("fileDecision", async (payload, context) =>
  file(ref(payload, context), await signer(context), { note: text(payload, "note"), writeRecord: payload.writeRecord === true }),
);

define("listReleases", async () => ({ ok: true, rows: await listReleases() }));

define("getQueue", async (_payload, context) => {
  const me = await signer(context);
  return { ok: true, me: me.name, ...(await myQueue(me)) };
});

define("getShipped", async () => ({ ok: true, rows: await recentlyShipped() }));

define("rowVerdict", async (payload, context) => rowVerdict(ref(payload, context)));

define("getSettings", async (payload) => settingsView(requiredKey(text(payload, "projectKey"))));

define("saveSettings", async (payload, context) =>
  saveSettings(requiredKey(text(payload, "projectKey")), (payload.settings ?? {}) as Record<string, never>, await signer(context)),
);

define("getGate", async () => gateView());

define("createGateToken", async (payload, context) =>
  createGateToken(await signer(context), { name: payload.name, projects: payload.projects }),
);

define("revokeGateToken", async (payload) => revokeGateToken(text(payload, "id")));

define("writeAudit", async (payload, context) =>
  writeAudit(await signer(context), { from: text(payload, "from"), to: text(payload, "to"), spaceKey: text(payload, "spaceKey") }),
);

define("health", async () => ({ ok: true, checks: await health() }));

define("listSpaces", async () => ({ ok: true, spaces: await loadSpaces() }));

define("freezeImpact", async (payload) => {
  const day = (key: string) => (text(payload, key).match(/^\d{4}-\d{2}-\d{2}$/) ? text(payload, key) : "");
  const start = day("start");
  if (!start) throw new UserError("Set a start date on the freeze.");
  return freezeImpact({
    pageId: /^\d+$/.test(text(payload, "pageId")) ? text(payload, "pageId") : "",
    start,
    end: day("end") || start,
    versions: text(payload, "versions").split(",").map((item) => item.trim()).filter(Boolean),
  });
});

define("freezeBanner", async (payload) => {
  const pageId = text(payload, "pageId");
  if (!/^\d+$/.test(pageId)) throw new UserError("The banner needs a saved page.");
  return freezeBanner(pageId);
});

export const handler = resolver.getDefinitions();

type JqlFunctionInput = { clause?: { arguments?: unknown[]; operator?: string } };

/** `issue in clearanceBlocking()`, `clearanceBlocking("PAY")`, `clearanceBlocking("PAY", "2.4 Filing week")`. */
export async function clearanceBlocking(input: JqlFunctionInput) {
  try {
    return await blockingQuery(input?.clause?.arguments ?? [], input?.clause?.operator);
  } catch (error) {
    console.error("clearanceBlocking failed", error instanceof Error ? error.message : error);
    return { error: "Clearance could not read its release records. Try the search again in a minute." };
  }
}

type LabelEvent = { eventType?: string; label?: { name?: string }; content?: { id?: string | number; type?: string } };

export async function onFreezeLabel(event: LabelEvent) {
  try {
    await syncFreezeLabel({
      added: event?.eventType !== "avi:confluence:removed:label",
      label: event?.label?.name,
      pageId: event?.content?.id === undefined ? undefined : String(event.content.id),
      type: event?.content?.type,
    });
  } catch (error) {
    console.error("freeze label sync failed", error instanceof Error ? error.message : error);
  }
}

/** On install and upgrade, in the Confluence installation, so pages labelled freeze before now get the banner. */
export async function onLifecycle(_event?: unknown, context?: { installContext?: string }) {
  if (installedIn(context, "jira") && context?.installContext) {
    try {
      await publishWebApi((await loadProjects({ app: true })).map((project) => project.key));
    } catch (error) {
      console.error("web api address not published", error instanceof Error ? error.message : error);
    }
  }
  if (!installedIn(context, "confluence")) return;
  try {
    const { marked, failed } = await backfillFreezePages();
    if (marked > 0 || failed > 0) console.log(`freeze banner backfill marked ${marked}, failed ${failed}`);
  } catch (error) {
    console.error("freeze banner backfill skipped", error instanceof Error ? error.message : error);
  }
}

export async function listUnreleasedVersions(payload: Payload) {
  try {
    const projectKey = requiredKey(text(payload, "projectKey"));
    return { ok: true, projectKey, versions: await openVersions(projectKey) };
  } catch (error) {
    return fail(error);
  }
}

async function openVersions(projectKey: string) {
  return (await loadVersions(projectKey))
    .filter((version) => !version.released && !version.archived)
    .sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999"))
    .map((version) => ({ id: version.id, name: version.name, releaseDate: version.releaseDate }));
}

export async function getClearance(payload: Payload, context: ForgeContext = {}) {
  try {
    const loaded = await load(requireVersion(ref(payload, context)));
    const brief = loaded.brief;
    const path = pathToClear(brief, loaded.snapshot);
    return {
      ok: true,
      verdict: brief.verdict,
      score: brief.score,
      headline: brief.headline,
      pathToClear: {
        summary: path.steps.length === 0
          ? "Nothing stands between this version and Clear."
          : `${plural(path.steps.length, "thing")}, ${plural(path.people.filter((group) => group.person).length, "person", "people")}. With all of them done it projects to ${verdictLabel(path.projected.verdict)} at ${path.projected.score}/100.`,
        steps: path.steps.map((step) => ({ signalId: step.signalId, title: step.title, action: step.action, owner: step.owner?.name })),
      },
      signals: brief.signals.map(publicSignal),
      waived: brief.waived.map((signal) => ({ ...publicSignal(signal), waivedBy: signal.waiver.actorName, reason: signal.waiver.reason })),
      lapsed: brief.lapsed.map((signal) => ({ ...publicSignal(signal), lapse: signal.lapse })),
      filed: loaded.stored.decision,
      notes: loaded.notes,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function explainClearanceSignal(payload: Payload, context: ForgeContext = {}) {
  try {
    const { brief } = await load(requireVersion(ref(payload, context)));
    const signalId = text(payload, "signalId");
    const signal =
      brief.signals.find((item) => item.id === signalId) ??
      brief.waived.find((item) => item.id === signalId) ??
      brief.signals.find((item) => item.rule === signalId);
    if (!signal) {
      return {
        ok: false,
        error: "That signal is not on the current brief.",
        signals: brief.signals.map((item) => ({ id: item.id, title: item.title })),
      };
    }
    return { ok: true, verdict: brief.verdict, score: brief.score, signal: publicSignal(signal) };
  } catch (error) {
    return fail(error);
  }
}

export async function recordClearanceDecision(payload: Payload, context: ForgeContext = {}) {
  try {
    const release = requireVersion(ref(payload, context));
    const confirm = text(payload, "confirmVerdict").toLowerCase();
    const { brief } = await load(release);
    if (!confirm) {
      return {
        ok: false,
        error: `Ask the user to confirm filing ${verdictLabel(brief.verdict)}, then call again with confirmVerdict set to ${brief.verdict}.`,
        verdict: brief.verdict,
        score: brief.score,
        headline: brief.headline,
      };
    }
    if (confirm !== brief.verdict && confirm !== verdictLabel(brief.verdict).toLowerCase()) {
      return {
        ok: false,
        error: `Refusing to file ${confirm}. The brief says ${verdictLabel(brief.verdict)}.`,
        verdict: brief.verdict,
        score: brief.score,
      };
    }
    const me = await signer(context);
    const desk = await file(release, me, {
      note: text(payload, "note") || `Filed from Rovo as ${verdictLabel(brief.verdict)} by ${me.name}.`,
      writeRecord: false,
    });
    return { ok: true, verdict: desk.brief.verdict, score: desk.brief.score, filedBy: me.name, comment: desk.comment };
  } catch (error) {
    return fail(error);
  }
}

export async function listWaitingOnMe(_payload: Payload, context: ForgeContext = {}) {
  try {
    const me = await signer(context);
    const queue = await myQueue(me);
    const release = (item: { release: { projectKey: string; versionName: string; releaseDate: string | null } }) =>
      `${item.release.projectKey} ${item.release.versionName}${item.release.releaseDate ? `, ships ${item.release.releaseDate}` : ""}`;
    return {
      ok: true,
      person: me.name,
      waitingOnYou: queue.waiting.map((item) =>
        item.kind === "waiver"
          ? { kind: "waiver request", release: release(item), signal: item.request.title, askedBy: item.request.requestedBy.name, reason: item.request.reason, askedAt: item.request.at }
          : { kind: "sign-off", release: release(item), role: item.role, workItems: item.issueKeys },
      ),
      yourRequests: queue.asked.map((item) => ({
        release: release(item),
        signal: item.request.title,
        askedOf: item.request.owner.name,
        status: item.request.status,
        answer: item.request.note,
      })),
      answerOn: "The Clearance releases page under Apps in Jira, or the Clearance page in the project sidebar.",
    };
  } catch (error) {
    return fail(error);
  }
}

type JiraVersionEvent = {
  eventType?: string;
  atlassianId?: string;
  version?: { id?: string | number; projectId?: string | number };
};

export async function onVersionEvent(event: JiraVersionEvent, context?: { installContext?: string }) {
  const version = event?.version;
  if (version?.id === undefined || version.projectId === undefined) return;
  const input = {
    projectId: String(version.projectId),
    versionId: String(version.id),
    actorAccountId: event.atlassianId,
    cloudId: cloudIdOf(context?.installContext),
  };
  try {
    if (event.eventType === "avi:jira:released:version") await recordShipped(input);
    if (event.eventType === "avi:jira:unreleased:version") await recordUnshipped(input);
  } catch (error) {
    console.error("version event failed", error instanceof Error ? error.message : error);
  }
}

export async function deployGate(request: WebTriggerRequest, context: WebTriggerContext) {
  const input = gateInput(request);
  const answer = (statusCode: number, report: GateReport) =>
    input.format === "text" ? respondText(statusCode, gateText(report)) : respond(statusCode, report);
  const refuse = (statusCode: number, error: string) =>
    input.format === "text" ? respondText(statusCode, `Clearance: ${error}\n`) : respond(statusCode, { error });
  try {
    const token = bearer(request);
    const credential = token ? await checkToken(token) : undefined;
    if (!credential) {
      return refuse(401, "Send the Clearance token as Authorization: Bearer <token>.");
    }
    if (!input.project || !input.version) {
      return refuse(400, 'Send JSON like {"project":"PAY","version":"2.4 Filing week","build":"7712"}, or the same as query parameters.');
    }
    const refused = whyTokenIsRefused(credential.projects, input.project);
    if (refused) return refuse(403, refused);
    const build = { pipeline: input.pipeline, build: input.build, sha: input.sha, url: input.url, repository: input.repository };
    const { brief, snapshot, told } = await gateCheck(
      {
        projectKey: requiredKey(input.project),
        versionName: input.version,
        versionId: input.version,
        cloudId: cloudIdOf(context?.installContext),
      },
      credential,
      build,
    );
    await recordTokenUse(credential.id, { at: new Date().toISOString(), project: snapshot.project.key, version: snapshot.release.name, verdict: brief.verdict }).catch(
      (error: unknown) => console.error("token use not recorded", error instanceof Error ? error.message : error),
    );
    return answer(gateStatus(brief.verdict), gateReport(brief, build, { snapshot, told }));
  } catch (error) {
    if (error instanceof NotFound) return refuse(404, "No unreleased version with that project and name.");
    if (error instanceof UserError || (error instanceof Error && /projectKey/.test(error.message))) {
      return refuse(400, "Send a project key and the name of an unreleased version.");
    }
    console.error("deploy gate failed", error instanceof Error ? error.message : error);
    return refuse(500, "Clearance could not read Jira. Try again, or check the release desk.");
  }
}

/* ---------------------------------------------------------------------------------------------------------------
   The web API: how the Clearance website works with this site. The website's server calls it with two things:
   the shared key only the website holds (the Forge variable CLEARANCE_WEB_KEY), and the signed-in person's own
   Atlassian OAuth token. Atlassian confirms who the token belongs to and that it reaches this site; the call then
   runs the same resolver as the Jira screens, as that person, through Forge user impersonation. So the website
   can never see or do more than the person could in Jira, and Forge storage stays the only record. */

const WEB_ACTIONS = new Set([
  "listProjects",
  "listVersions",
  "getBrief",
  "waiveSignal",
  "withdrawWaiver",
  "requestWaiver",
  "decideRequest",
  "signOff",
  "askForSignOff",
  "fileDecision",
  "listReleases",
  "getQueue",
  "getShipped",
  "rowVerdict",
]);

type WebIdentity = { accountId: string; name: string };

async function verifiedPerson(token: string, cloudId: string | undefined): Promise<WebIdentity | null> {
  const headers = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  const [me, resources] = await Promise.all([
    fetch("https://api.atlassian.com/me", { headers }),
    fetch("https://api.atlassian.com/oauth/token/accessible-resources", { headers }),
  ]);
  if (!me.ok || !resources.ok) return null;
  const person = (await me.json()) as { account_id?: string; name?: string };
  const sites = (await resources.json()) as Array<{ id?: string }>;
  if (!person.account_id) return null;
  if (cloudId && !sites.some((site) => site.id === cloudId)) return null;
  return { accountId: person.account_id, name: person.name ?? "You" };
}

function sameSecret(given: string, expected: string): boolean {
  if (!given || !expected || given.length !== expected.length) return false;
  let diff = 0;
  for (let index = 0; index < given.length; index++) diff |= given.charCodeAt(index) ^ expected.charCodeAt(index);
  return diff === 0;
}

export async function webApi(request: WebTriggerRequest, context: WebTriggerContext) {
  try {
    const key = request.headers?.["x-clearance-key"]?.[0] ?? "";
    if (!sameSecret(key, process.env.CLEARANCE_WEB_KEY ?? "")) return respond(401, { ok: false, error: "This endpoint answers the Clearance website only." });
    const token = bearer(request);
    const cloudId = cloudIdOf(context?.installContext);
    const person = token ? await verifiedPerson(token, cloudId) : null;
    if (!person) return respond(401, { ok: false, error: "Sign in with Atlassian again." });

    let body: Record<string, unknown> = {};
    try {
      body = request.body ? (JSON.parse(request.body) as Record<string, unknown>) : {};
    } catch {
      return respond(400, { ok: false, error: "Send JSON." });
    }
    const action = typeof body.action === "string" ? body.action : "";
    const run = WEB_ACTIONS.has(action) ? handlers.get(action) : undefined;
    if (!run) return respond(400, { ok: false, error: `Unknown action ${action || "(none)"}.` });

    const payload = (body.payload && typeof body.payload === "object" ? body.payload : {}) as Payload;
    const result = await actingAs(person.accountId, async () => {
      try {
        return await run(payload, { accountId: person.accountId, cloudId });
      } catch (error) {
        return fail(error);
      }
    });
    return respond(200, result);
  } catch (error) {
    console.error("web api failed", error instanceof Error ? error.message : error);
    return respond(500, { ok: false, error: "Clearance could not answer. Try again." });
  }
}

/** Where the website finds this site's web API: a project property every project carries, readable by its members.
    Production writes `clearance-web`; another environment on the same site writes `clearance-web-<environment>`. */
export function webProperty(): string {
  let environment = "PRODUCTION";
  try {
    environment = String(getAppContext().environmentType ?? "PRODUCTION");
  } catch {
    // outside Forge (tests): production
  }
  return environment === "PRODUCTION" ? "clearance-web" : `clearance-web-${environment.toLowerCase()}`;
}

async function publishWebApi(projectKeys: string[]): Promise<void> {
  const url = await webTrigger.getUrl("web-api");
  const key = webProperty();
  for (const projectKey of projectKeys) await setProjectProperty(projectKey, key, { url, v: 1 });
}

export async function onSchedule(event?: { context?: { cloudId?: string } }, context?: { installContext?: string }) {
  try {
    const result = await watchReleases(event?.context?.cloudId ?? cloudIdOf(context?.installContext));
    if (result.checked > 0) console.log(`release watch checked ${result.checked}, alerted ${result.alerted}`);
  } catch (error) {
    console.error("release watch failed", error instanceof Error ? error.message : error);
  }
  if (!installedIn(context, "jira")) return;
  try {
    const updated = await refreshBlockingQueries();
    if (updated > 0) console.log(`clearanceBlocking refreshed ${updated} stored searches`);
  } catch (error) {
    console.error("clearanceBlocking refresh failed", error instanceof Error ? error.message : error);
  }
}

function cloudIdOf(installContext?: string): string | undefined {
  return installContext?.split("/").pop();
}

/** `installContext` looks like `ari:cloud:jira::site/<cloudId>`. Without one, assume the product the work needs. */
function installedIn(context: { installContext?: string } | undefined, product: "jira" | "confluence"): boolean {
  return !context?.installContext || context.installContext.startsWith(`ari:cloud:${product}:`);
}

function respond(statusCode: number, body: unknown): WebTriggerResponse {
  return {
    statusCode,
    headers: { "Content-Type": ["application/json"] },
    body: JSON.stringify(body),
  };
}

function respondText(statusCode: number, body: string): WebTriggerResponse {
  return {
    statusCode,
    headers: { "Content-Type": ["text/plain; charset=utf-8"] },
    body,
  };
}

type GateInput = {
  project: string;
  version: string;
  pipeline: string;
  build: string;
  sha: string;
  url: string;
  repository: string;
  format: "json" | "text";
};

function gateInput(request: WebTriggerRequest): GateInput {
  let body: Record<string, unknown> = {};
  try {
    body = request.body ? (JSON.parse(request.body) as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  const query = (key: string) => request.queryParameters?.[key]?.[0] ?? "";
  const pick = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string) : query(key)).trim().slice(0, max);
  return {
    project: pick("project", 40),
    version: pick("version", 120),
    pipeline: pick("pipeline", 80),
    build: pick("build", 40),
    sha: pick("sha", 40),
    url: pick("url", 2000),
    repository: pick("repository", 300),
    format: pick("format", 10).toLowerCase() === "text" ? "text" : "json",
  };
}

function bearer(request: WebTriggerRequest): string {
  const header = request.headers?.authorization?.[0] ?? request.headers?.Authorization?.[0] ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return (match?.[1] ?? "").trim();
}

async function whoAmI(context: ForgeContext): Promise<Person | null> {
  const me = await loadMyself();
  if (!me) return context.accountId ? { name: "You", accountId: context.accountId } : null;
  return { name: me.name, accountId: context.accountId ?? me.accountId };
}

async function signer(context: ForgeContext): Promise<Person> {
  const me = await whoAmI(context);
  if (!me?.accountId) throw new UserError("Clearance could not confirm who you are. Reload the page and try again.");
  return me;
}

function ref(payload: Payload, context: ForgeContext): ReleaseRef {
  return {
    projectKey: requiredKey(text(payload, "projectKey")),
    versionId: text(payload, "versionId") || undefined,
    versionName: text(payload, "versionName") || undefined,
    cloudId: context.cloudId,
  };
}

function requireVersion(release: ReleaseRef): ReleaseRef {
  if (!release.versionId && !release.versionName) throw new UserError("versionName or versionId is required.");
  return release;
}

function publicSignal(signal: Brief["signals"][number]) {
  return {
    id: signal.id,
    effect: signal.effect,
    title: signal.title,
    detail: signal.detail,
    action: signal.action,
    source: signal.sourceLabel,
    owner: signal.owner?.name,
    issueKeys: signal.issueKeys,
  };
}

function text(payload: unknown, key: string): string {
  if (!payload || typeof payload !== "object") return "";
  const record = payload as Record<string, unknown>;
  if (typeof record[key] === "string") return record[key] as string;
  const inputs = record.inputs ?? record.input;
  if (inputs && typeof inputs === "object" && typeof (inputs as Record<string, unknown>)[key] === "string") {
    return (inputs as Record<string, string>)[key];
  }
  return "";
}

function requiredKey(value: string): string {
  const key = value.trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,9}$/.test(key)) throw new UserError("projectKey must look like PAY.");
  return key;
}

function fail(error: unknown) {
  if (error instanceof UserError || error instanceof NotFound) return { ok: false as const, error: error.message };
  console.error("clearance failed", error instanceof Error ? error.stack ?? error.message : error);
  return { ok: false as const, error: error instanceof Error ? error.message : "Clearance failed." };
}
