import { AsyncLocalStorage } from "node:async_hooks";
import api, { getAppContext, route } from "@forge/api";
import type { JiraBuild } from "./engine/builds";
import { enrichIssues } from "./graph";
import {
  acknowledgementsFromIssues,
  ciFromDeployments,
  decisionFromFreezeBlock,
  decisionFromText,
  freezeBlocksFromStorage,
  mapIssue,
  severityFromLabels,
  SIGN_OFF_LABELS,
  type JiraIssueRaw,
} from "./engine/map";
import type { Line } from "./engine/notify";
import { findVersion, mentionsVersion, normalizePhrase, referenceYear, stripHtml } from "./engine/parse";
import type { Decision, Incident, Issue, PastMiss, Person, PullRequest, Snapshot } from "./engine/types";
import type { SourcePage, Sources } from "./shared";
import { DEFAULT_SETTINGS, type ProjectSettings } from "./store";

const FIELDS = ["summary", "status", "issuetype", "priority", "assignee", "components", "labels", "created", "issuelinks"];

/** Whose permissions a read uses: the person in context, a named account, or the app itself when nobody is present. */
export type Caller = { accountId?: string; app?: boolean };

export type VersionSummary = {
  id: string;
  name: string;
  releaseDate: string | null;
  released: boolean;
  archived: boolean;
  description?: string;
};

export class NotFound extends Error {}

/* The person a web API call acts for. A resolver runs with the person in Forge's context; a call from the
   Clearance website comes through a web trigger with nobody in context, so it names the verified account here and
   every read and write in that call runs as them, through Forge user impersonation. */
const acting = new AsyncLocalStorage<string>();

export function actingAs<T>(accountId: string, run: () => Promise<T>): Promise<T> {
  return acting.run(accountId, run);
}

export function actingAccountId(): string | undefined {
  return acting.getStore();
}

function client(caller?: Caller) {
  return caller?.app ? api.asApp() : api.asUser(caller?.accountId ?? acting.getStore());
}

export async function loadProject(projectKey: string, caller?: Caller): Promise<{ key: string; name: string; lead?: Person }> {
  const project = await jira(route`/rest/api/3/project/${projectKey}`, caller);
  const lead = project.lead?.displayName
    ? { name: String(project.lead.displayName), accountId: project.lead.accountId }
    : undefined;
  return { key: project.key ?? projectKey, name: project.name ?? projectKey, lead };
}

export async function loadProjects(caller?: Caller): Promise<Array<{ key: string; name: string; avatarUrl?: string }>> {
  const page = await jira(route`/rest/api/3/project/search?maxResults=50&orderBy=name`, caller);
  return ((page.values ?? []) as Array<Record<string, any>>).map((project) => ({
    key: String(project.key),
    name: String(project.name ?? project.key),
    avatarUrl: project.avatarUrls?.["48x48"],
  }));
}

export async function loadVersions(projectKey: string, caller?: Caller): Promise<VersionSummary[]> {
  const versions = (await jira(route`/rest/api/3/project/${projectKey}/versions`, caller)) as unknown as Array<Record<string, unknown>>;
  return versions.map((version) => ({
    id: String(version.id),
    name: String(version.name ?? version.id),
    releaseDate: typeof version.releaseDate === "string" ? version.releaseDate : null,
    released: version.released === true,
    archived: version.archived === true,
    description: typeof version.description === "string" ? version.description : undefined,
  }));
}

export async function loadMyself(caller?: Caller): Promise<Person | undefined> {
  try {
    const me = await jira(route`/rest/api/3/myself`, caller);
    return me.displayName ? { name: String(me.displayName), accountId: me.accountId } : undefined;
  } catch {
    return undefined;
  }
}

export async function loadUser(accountId: string, caller?: Caller): Promise<Person | undefined> {
  try {
    const user = await jira(route`/rest/api/3/user?accountId=${accountId}`, caller);
    return user.displayName ? { name: String(user.displayName), accountId } : undefined;
  } catch {
    return undefined;
  }
}

export async function findUser(name: string, caller?: Caller): Promise<Person | undefined> {
  try {
    const users = (await jira(route`/rest/api/3/user/search?query=${name}&maxResults=10`, caller)) as unknown as Array<Record<string, any>>;
    const wanted = normalizePhrase(name);
    const exact = users.filter(
      (user) => user.accountType === "atlassian" && user.active !== false && normalizePhrase(String(user.displayName ?? "")) === wanted,
    );
    return exact.length === 1 ? { name: String(exact[0].displayName), accountId: String(exact[0].accountId) } : undefined;
  } catch {
    return undefined;
  }
}

export async function hasPermission(permission: string, projectKey?: string, caller?: Caller): Promise<boolean> {
  try {
    const result = projectKey
      ? await jira(route`/rest/api/3/mypermissions?permissions=${permission}&projectKey=${projectKey}`, caller)
      : await jira(route`/rest/api/3/mypermissions?permissions=${permission}`, caller);
    return result.permissions?.[permission]?.havePermission === true;
  } catch {
    return false;
  }
}

/** Jira names an app's own permissions and JQL functions by this key, which differs per environment. */
export function extensionKey(moduleKey: string): string | undefined {
  try {
    const { appAri, environmentAri } = getAppContext();
    return `ari:cloud:ecosystem::extension/${appAri.appId}/${environmentAri.environmentId}/static/${moduleKey}`;
  } catch {
    return undefined;
  }
}

/** Which of these project permissions the caller holds. Anything Jira does not confirm counts as not held. */
export async function projectPermissions(projectKey: string, keys: string[], caller?: Caller): Promise<Record<string, boolean>> {
  const held: Record<string, boolean> = Object.fromEntries(keys.map((key) => [key, false]));
  if (keys.length === 0) return held;
  try {
    const result = await jira(route`/rest/api/3/mypermissions?projectKey=${projectKey}&permissions=${keys.join(",")}`, caller);
    for (const key of keys) held[key] = result.permissions?.[key]?.havePermission === true;
  } catch (error) {
    console.error("permission check failed", message(error));
  }
  return held;
}

export type Precomputation = { id: string; arguments: string[]; operator: string; value?: string };

/** Every stored result of one of the app's JQL functions, so they can be brought up to date. */
export async function listPrecomputations(functionKey: string): Promise<Precomputation[]> {
  const found: Precomputation[] = [];
  for (let startAt = 0; startAt < 1000; startAt += 100) {
    const page = await jira(route`/rest/api/3/jql/function/computation?functionKey=${functionKey}&startAt=${startAt}&maxResults=100`, { app: true });
    const values = (page.values ?? []) as Array<Record<string, unknown>>;
    for (const value of values) {
      found.push({
        id: String(value.id),
        arguments: Array.isArray(value.arguments) ? value.arguments.map(String) : [],
        operator: String(value.operator ?? "in"),
        value: typeof value.value === "string" ? value.value : undefined,
      });
    }
    if (page.isLast !== false || values.length === 0) break;
  }
  return found;
}

export async function updatePrecomputations(values: Array<{ id: string; value: string }>): Promise<void> {
  if (values.length === 0) return;
  const response = await api.asApp().requestJira(route`/rest/api/3/jql/function/computation?skipNotFoundPrecomputations=true`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ values }),
  });
  if (!response.ok) throw new Error(`Jira kept the old JQL results (${response.status}): ${(await response.text()).slice(0, 160)}`);
}

export type ReadCoverage = {
  issues: boolean;
  incidents: boolean;
  pages: boolean;
  graph: boolean;
};

export async function buildSnapshot(input: {
  projectKey: string;
  versionId?: string;
  versionName?: string;
  cloudId?: string;
  settings?: ProjectSettings;
  caller?: Caller;
}): Promise<{ snapshot: Snapshot; notes: string[]; sources: Sources; coverage: ReadCoverage; incidentsSeen: Incident[] }> {
  const caller = input.caller;
  const settings = input.settings ?? DEFAULT_SETTINGS;
  const notes: string[] = [];
  const issuesIn = (projectKey: string, versionId: string) =>
    searchIssues(`project = ${projectKey} AND fixVersion = ${versionId} ORDER BY rank`, caller);
  /* the reads that do not depend on each other go out together; with a version id, so does the work item search */
  const early =
    input.versionId && /^\d+$/.test(input.versionId) && /^[A-Z][A-Z0-9_]*$/i.test(input.projectKey) ? issuesIn(input.projectKey, input.versionId) : undefined;
  early?.catch(() => undefined);
  const [project, versions, baseUrl] = await Promise.all([loadProject(input.projectKey, caller), loadVersions(input.projectKey, caller), siteBase(caller)]);
  const version = findVersion(versions, input);
  if (!version) throw new NotFound(`No version named ${input.versionName ?? input.versionId} in ${input.projectKey}.`);

  const foundIssues = await (early && version.id === input.versionId ? early : issuesIn(project.key, version.id));
  const mapped = foundIssues.issues.map((issue) => mapIssue(issue as JiraIssueRaw));
  for (const issue of mapped) {
    if (baseUrl) issue.url = `${baseUrl}/browse/${issue.key}`;
  }
  const versionKeys = new Set(mapped.map((issue) => issue.key));
  const incidentType = settings.incidentType.toLowerCase();
  const issues = mapped.filter((issue) => issue.type.toLowerCase() !== incidentType && !/incident/i.test(issue.type));
  const knownComponents = [...new Set(issues.flatMap((issue) => issue.components))];

  const generatedAt = new Date().toISOString();
  /* Confluence, the incident search and the Teamwork Graph only need the work items, so they run side by side */
  const decisionNotes: string[] = [];
  const incidentNotes: string[] = [];
  const [{ decisions, pages, lookup, pagesTruncated }, { incidents, history, seen, truncated: incidentsTruncated }, graph] = await Promise.all([
    loadDecisions({ project, version, versions, knownComponents, generatedAt, settings }, decisionNotes, caller),
    loadIncidents(
      { projectKey: project.key, also: settings.incidentProjects, versionKeys, incidentType: settings.incidentType, baseUrl },
      incidentNotes,
      caller,
    ),
    enrichIssues(openFirst(issues), input.cloudId, caller?.accountId ?? acting.getStore()),
  ]);
  notes.push(...decisionNotes, ...incidentNotes, ...graph.notes);
  for (const issue of issues) {
    issue.goalIds = graph.goalIdsByIssueKey[issue.key] ?? [];
  }

  const snapshot: Snapshot = {
    generatedAt,
    project,
    release: {
      id: version.id,
      name: version.name,
      releaseDate: version.releaseDate,
      released: version.released,
      description: version.description,
    },
    issues,
    decisions,
    incidents,
    goals: graph.goals.map((goal) => ({
      id: goal.id,
      title: goal.name,
      status: goal.archived ? "dropped" : "on-track",
      url: goal.url,
    })),
    pullRequests: graph.pullRequests.map(toPullRequest),
    acknowledgements: acknowledgementsFromIssues(issues),
    history,
    ci: ciFromDeployments(graph.deployments, undefined),
  };
  await resolveOwners(snapshot, caller);
  notes.unshift(`Jira returned ${issues.length} work item${issues.length === 1 ? "" : "s"} in ${version.name}.`);
  return {
    snapshot,
    notes,
    sources: {
      issues: issues.length,
      pages,
      pageLookup: lookup,
      incidents: incidents.length,
      graph: graph.notes,
      decisionSpace: (pages.find((page) => page.spaceKey === project.key) ?? pages.find((page) => page.spaceKey))?.spaceKey,
    },
    coverage: {
      issues: foundIssues.truncated,
      incidents: incidentsTruncated,
      pages: pagesTruncated,
      graph: graph.incomplete,
    },
    incidentsSeen: seen,
  };
}

/** Work items with a sign-off label in any unreleased version, with the versions each one is in. */
export async function loadSignOffWork(caller?: Caller): Promise<Array<Issue & { versionIds: string[] }>> {
  const labels = SIGN_OFF_LABELS.map((label) => `"${label}"`).join(", ");
  const found = await searchIssues(`fixVersion in unreleasedVersions() AND labels in (${labels}) ORDER BY created DESC`, caller, [
    ...FIELDS,
    "fixVersions",
  ]);
  return found.issues
    .map((raw) => ({
      ...mapIssue(raw as JiraIssueRaw),
      versionIds: ((raw.fields?.fixVersions ?? []) as Array<{ id?: string | number }>).map((version) => String(version.id)),
    }))
    .filter((issue) => !/incident/i.test(issue.type));
}

export async function loadIssuePointer(issueKey: string, caller?: Caller): Promise<{
  projectKey: string;
  summary: string;
  versions: VersionSummary[];
}> {
  const issue = await jira(route`/rest/api/3/issue/${issueKey}?fields=summary,project,fixVersions`, caller);
  const versions = ((issue.fields?.fixVersions ?? []) as Array<Record<string, unknown>>).map((version) => ({
    id: String(version.id),
    name: String(version.name ?? version.id),
    releaseDate: typeof version.releaseDate === "string" ? version.releaseDate : null,
    released: version.released === true,
    archived: version.archived === true,
  }));
  return {
    projectKey: String(issue.fields?.project?.key ?? ""),
    summary: String(issue.fields?.summary ?? issueKey),
    versions,
  };
}

/** Posts a comment. Text is split into paragraphs on newlines, with `mention` at the start of the first; lines can mention anyone, anywhere. */
export async function commentOnIssue(
  issueKey: string,
  text: string | Line[],
  options: { mention?: Person; caller?: Caller } = {},
): Promise<void> {
  const lines: Line[] =
    typeof text === "string"
      ? text
          .split("\n")
          .filter((line) => line.trim())
          .map((line, index) => (index === 0 && options.mention?.accountId ? [options.mention, " ", line] : [line]))
      : text;
  const content = lines.map((line) => ({
    type: "paragraph",
    content: line.flatMap((part): Array<Record<string, unknown>> => {
      if (typeof part === "string") return part ? [{ type: "text", text: part }] : [];
      if (part.accountId) return [{ type: "mention", attrs: { id: part.accountId, text: `@${part.name}` } }];
      return [{ type: "text", text: part.name }];
    }),
  }));
  const response = await client(options.caller).requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ body: { type: "doc", version: 1, content } }),
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Could not comment on ${issueKey} (${response.status}): ${body.slice(0, 160)}`);
  }
}

/** Builds go in as the app: Jira takes build data only from the app that declares the build provider. */
export async function submitBuilds(builds: JiraBuild[]): Promise<{ unknownIssueKeys: string[] }> {
  const response = await api.asApp().requestJira(route`/rest/builds/0.1/bulk`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ builds, providerMetadata: { product: "Clearance" } }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Jira did not take the build (${response.status}): ${text.slice(0, 160)}`);
  }
  const result = (await response.json()) as {
    rejectedBuilds?: Array<{ errors?: Array<{ message?: string }> }>;
    unknownIssueKeys?: string[];
  };
  const rejected = result.rejectedBuilds?.[0];
  if (rejected) {
    throw new Error(`Jira rejected the build: ${(rejected.errors ?? []).map((error) => error.message).filter(Boolean).join("; ") || "no reason given"}`);
  }
  return { unknownIssueKeys: result.unknownIssueKeys ?? [] };
}

export async function createRecordPage(spaceKey: string, title: string, body: string, caller?: Caller): Promise<string | undefined> {
  const spaces = await confluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`, caller);
  const space = (spaces.results ?? [])[0];
  if (!space?.id) throw new Error(`There is no Confluence space with the key ${spaceKey}.`);
  const response = await client(caller).requestConfluence(route`/wiki/api/v2/pages`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ spaceId: space.id, status: "current", title, body: { representation: "storage", value: body } }),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Confluence did not save the record (${response.status}): ${text.slice(0, 160)}`);
  }
  const page = (await response.json()) as { _links?: { base?: string; webui?: string } };
  if (!page._links?.webui) return undefined;
  if (page._links.base) return `${page._links.base}${page._links.webui}`;
  const base = await siteBase(caller);
  return base ? `${base}/wiki${page._links.webui}` : undefined;
}

export async function ensurePageLabel(pageId: string, label: string, caller?: Caller): Promise<boolean> {
  const current = await confluence(route`/wiki/rest/api/content/${pageId}/label?limit=100`, caller);
  if (((current.results ?? []) as Array<{ name?: string }>).some((item) => item.name === label)) return false;
  const response = await client(caller).requestConfluence(route`/wiki/rest/api/content/${pageId}/label`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify([{ prefix: "global", name: label }]),
  });
  return response.ok;
}

/** Written as the app, so publishing does not depend on the person at the desk administering the project. */
export async function setProjectProperty(projectKey: string, key: string, value: unknown): Promise<void> {
  const response = await api.asApp().requestJira(route`/rest/api/3/project/${projectKey}/properties/${key}`, {
    method: "PUT",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
  if (!response.ok) throw new Error(`Jira did not keep the project property (${response.status}): ${(await response.text()).slice(0, 160)}`);
}

export async function readProjectProperty<T>(projectKey: string, key: string, caller?: Caller): Promise<T | undefined> {
  try {
    const property = await jira(route`/rest/api/3/project/${projectKey}/properties/${key}`, caller);
    return property.value as T;
  } catch (error) {
    if (error instanceof NotFound) return undefined;
    throw error;
  }
}

export async function loadPage(pageId: string, caller?: Caller): Promise<{ id: string; title: string; storage: string }> {
  const page = await confluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`, caller);
  return { id: String(page.id ?? pageId), title: String(page.title ?? ""), storage: String(page.body?.storage?.value ?? "") };
}

/** Adds or removes the content property the page banner's display condition looks for. Returns whether anything changed. */
export async function markFreezePage(pageId: string, on: boolean, key: string): Promise<boolean> {
  const found = ((await confluence(route`/wiki/api/v2/pages/${pageId}/properties?key=${key}`, { app: true })).results ?? []) as Array<{ id?: string }>;
  const existing = found[0]?.id;
  if (on === Boolean(existing)) return false;
  const response = on
    ? await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}/properties`, {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ key, value: { v: 1, since: new Date().toISOString() } }),
      })
    : await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}/properties/${String(existing)}`, { method: "DELETE" });
  if (!response.ok) throw new Error(`Confluence did not ${on ? "mark" : "unmark"} page ${pageId} (${response.status}): ${(await response.text()).slice(0, 160)}`);
  return true;
}

/** Pages labelled freeze, as the app, for the banner backfill. */
export async function freezePageIds(limit = 100): Promise<string[]> {
  const ids: string[] = [];
  for (let start = 0; start < limit; start += 50) {
    const page = await confluence(route`/wiki/rest/api/content/search?cql=${'label = "freeze" and type = page'}&limit=50&start=${start}`, { app: true });
    const results = (page.results ?? []) as Array<{ id?: string }>;
    for (const result of results) if (result.id) ids.push(String(result.id));
    if (results.length < 50) break;
  }
  return ids.slice(0, limit);
}

export async function loadSpaces(caller?: Caller): Promise<Array<{ key: string; name: string }>> {
  try {
    const page = await confluence(route`/wiki/api/v2/spaces?limit=100&type=global&status=current`, caller);
    return ((page.results ?? []) as Array<Record<string, any>>).map((space) => ({ key: String(space.key), name: String(space.name ?? space.key) }));
  } catch {
    return [];
  }
}

export async function issueTypeExists(name: string, caller?: Caller): Promise<boolean> {
  try {
    const types = (await jira(route`/rest/api/3/issuetype`, caller)) as unknown as Array<{ name?: string }>;
    return types.some((type) => (type.name ?? "").toLowerCase() === name.toLowerCase());
  } catch {
    return false;
  }
}

export async function countLabelledPages(labels: string[], caller?: Caller): Promise<number> {
  let total = 0;
  for (const label of labels) {
    try {
      const info = await confluence(route`/wiki/rest/api/label?name=${label}&type=page&limit=50`, caller);
      total += Number(info.associatedContents?.size ?? (info.associatedContents?.results ?? []).length ?? 0);
    } catch {
      // A label that has never been used returns 404.
    }
  }
  return total;
}

type DecisionInput = {
  project: { key: string; name: string };
  version: VersionSummary;
  versions: VersionSummary[];
  knownComponents: string[];
  generatedAt: string;
  settings: ProjectSettings;
};

type PageBody = {
  id: string;
  title: string;
  url?: string;
  spaceId?: string;
  ownerId?: string;
  storage: string;
};

async function loadDecisions(
  input: DecisionInput,
  notes: string[],
  caller?: Caller,
): Promise<{ decisions: Decision[]; pages: SourcePage[]; lookup: Sources["pageLookup"]; pagesTruncated: boolean }> {
  const year = referenceYear(input.generatedAt);
  let lookup: Sources["pageLookup"] = "labels";
  let bodies: PageBody[] = [];
  let pagesTruncated = false;
  try {
    const labelled = await pagesByLabel(input.settings.labels, caller);
    bodies = labelled.bodies;
    pagesTruncated = labelled.truncated;
  } catch (error) {
    notes.push(`Label lookup failed, so Clearance used Confluence search: ${message(error)}`);
  }
  if (bodies.length === 0) {
    lookup = "search";
    pagesTruncated = false;
    bodies = await pagesBySearch(input.version.name, notes, caller);
  }

  const spaceKeys = await spaceKeysFor(bodies, caller);
  const allowed = new Set(input.settings.spaces);
  const decisions: Decision[] = [];
  const pages: SourcePage[] = [];
  const owners = new Map<string, Person | undefined>();
  for (const body of bodies) {
    const spaceKey = body.spaceId ? spaceKeys.get(body.spaceId) : undefined;
    if (allowed.size > 0 && spaceKey && !allowed.has(spaceKey)) continue;
    const text = stripHtml(body.storage);
    const blocks = freezeBlocksFromStorage(body.storage);
    const homeSpace = spaceKey === input.project.key || (spaceKey !== undefined && allowed.has(spaceKey));
    const mentioned = mentionsVersion(`${body.title}\n${text}`, input.version.name);
    const mentionsOther = input.versions.some(
      (version) => version.id !== input.version.id && mentionsVersion(`${body.title}\n${text}`, version.name),
    );
    const appliesHere = (block: (typeof blocks)[number]) =>
      block.versions.length === 0 || block.versions.some((name) => normalizePhrase(name) === normalizePhrase(input.version.name));
    const blockApplies = blocks.some(appliesHere);
    const looseFreeze = !mentioned && !mentionsOther && homeSpace && /freeze/i.test(`${body.title} ${text}`);
    if (!mentioned && !blockApplies && !looseFreeze) continue;

    const person = async (accountId: string) => {
      if (!owners.has(accountId)) owners.set(accountId, await confluenceUser(accountId, caller));
      return owners.get(accountId);
    };
    const pageOwner = (body.ownerId && (await person(body.ownerId))) || { name: "Page owner" };
    if (blocks.length > 0) {
      for (const [index, block] of blocks.entries()) {
        if (!appliesHere(block)) continue;
        if (block.owner?.accountId) block.owner = (await person(block.owner.accountId)) ?? block.owner;
        const decision = decisionFromFreezeBlock({
          id: blocks.length === 1 ? body.id : `${body.id}-${index + 1}`,
          title: body.title,
          url: body.url,
          block,
          fallbackOwner: pageOwner,
          knownComponents: input.knownComponents,
        });
        if (decision) decisions.push(decision);
      }
    } else {
      decisions.push(
        decisionFromText({
          id: body.id,
          title: body.title,
          text,
          url: body.url,
          owner: pageOwner,
          knownComponents: input.knownComponents,
          referenceYear: year,
        }),
      );
    }
    pages.push({ id: body.id, title: body.title, url: body.url, spaceKey, owner: pageOwner.name, structured: blocks.length > 0 });
  }
  if (decisions.length === 0) {
    notes.push(
      `No Confluence page labelled ${input.settings.labels.map((label) => `“${label}”`).join(" or ")} mentioned ${input.version.name}.`,
    );
  }
  return { decisions, pages, lookup: decisions.length === 0 && lookup === "search" ? "none" : lookup, pagesTruncated };
}

async function pagesByLabel(labels: string[], caller?: Caller): Promise<{ bodies: PageBody[]; truncated: boolean }> {
  const ids = new Set<string>();
  let truncated = false;
  const found = await Promise.all(
    labels.map(async (label) => {
      const response = await client(caller).requestConfluence(route`/wiki/rest/api/label?name=${label}&type=page&limit=50`);
      if (response.status === 404) return [];
      if (!response.ok) throw new Error(`Confluence ${response.status}: ${(await response.text()).slice(0, 120)}`);
      const info = (await response.json()) as { associatedContents?: { results?: Array<{ contentId?: number | string }> } };
      return info.associatedContents?.results ?? [];
    }),
  );
  for (const results of found) {
    if (results.length >= 50) truncated = true;
    for (const item of results) {
      if (item.contentId !== undefined) ids.add(String(item.contentId));
    }
  }
  if (ids.size === 0) return { bodies: [], truncated: false };
  if (ids.size > 50) truncated = true;
  const params = new URLSearchParams();
  for (const id of [...ids].slice(0, 50)) params.append("id", id);
  params.set("body-format", "storage");
  params.set("limit", "50");
  const page = await confluence(route`/wiki/api/v2/pages?${params}`, caller);
  const base = typeof page._links?.base === "string" ? page._links.base : undefined;
  return {
    bodies: ((page.results ?? []) as Array<Record<string, any>>)
      .filter((item) => item.status === "current" || item.status === undefined)
      .map((item) => ({
        id: String(item.id),
        title: String(item.title ?? "Decision"),
        url: base && item._links?.webui ? `${base}${item._links.webui}` : undefined,
        spaceId: item.spaceId ? String(item.spaceId) : undefined,
        ownerId: item.ownerId ?? item.authorId,
        storage: String(item.body?.storage?.value ?? ""),
      })),
    truncated,
  };
}

async function pagesBySearch(versionName: string, notes: string[], caller?: Caller): Promise<PageBody[]> {
  try {
    const safeName = versionName.replace(/"/g, "");
    const cql = `type = page AND (label = "decision" OR label = "freeze" OR title ~ "freeze" OR title ~ "decision") AND text ~ "${safeName}"`;
    const result = await confluence(route`/wiki/rest/api/search?cql=${cql}&limit=8&expand=content.space`, caller);
    const base = typeof result._links?.base === "string" ? result._links.base : undefined;
    return ((result.results ?? []) as Array<Record<string, any>>).map((hit, index) => ({
      id: String(hit.content?.id ?? hit.title ?? index),
      title: String(hit.title ?? "Decision"),
      url: typeof hit.url === "string" ? (base && hit.url.startsWith("/") ? `${base}${hit.url}` : hit.url) : undefined,
      spaceId: hit.content?.space?.id ? String(hit.content.space.id) : undefined,
      storage: String(hit.excerpt ?? "").replace(/@@@hl@@@|@@@endhl@@@/g, ""),
    }));
  } catch (error) {
    notes.push(`Confluence search failed: ${message(error)}`);
    return [];
  }
}

async function spaceKeysFor(bodies: PageBody[], caller?: Caller): Promise<Map<string, string>> {
  const keys = new Map<string, string>();
  const ids = [...new Set(bodies.map((body) => body.spaceId).filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return keys;
  try {
    const params = new URLSearchParams();
    for (const id of ids.slice(0, 50)) params.append("ids", id);
    const page = await confluence(route`/wiki/api/v2/spaces?${params}`, caller);
    for (const space of (page.results ?? []) as Array<Record<string, any>>) keys.set(String(space.id), String(space.key));
  } catch {
    // Space keys only narrow the search; the pages still count without them.
  }
  return keys;
}

async function confluenceUser(accountId: string, caller?: Caller): Promise<Person | undefined> {
  try {
    const user = await confluence(route`/wiki/rest/api/user?accountId=${accountId}`, caller);
    const name = user.displayName ?? user.publicName;
    return name ? { name: String(name), accountId } : undefined;
  } catch {
    return undefined;
  }
}

async function resolveOwners(snapshot: Snapshot, caller?: Caller): Promise<void> {
  const named = snapshot.decisions.filter((decision) => !decision.owner.accountId && decision.owner.name !== "Page owner");
  const names = new Map(named.map((decision) => [normalizePhrase(decision.owner.name), decision.owner.name]));
  const found = new Map(await Promise.all([...names].map(async ([key, name]) => [key, await findUser(name, caller)] as const)));
  for (const decision of named) {
    const user = found.get(normalizePhrase(decision.owner.name));
    if (user?.accountId) decision.owner = { ...decision.owner, accountId: user.accountId };
  }
}

/** Incidents opened on or after a day, for matching against releases that shipped recently. */
export async function loadIncidentsSince(
  input: { projectKey: string; also: string[]; incidentType: string; since: string; baseUrl?: string },
  caller?: Caller,
): Promise<Incident[]> {
  return (await loadIncidents({ ...input, versionKeys: new Set() }, [], caller)).seen;
}

/** Incidents in the project and in any incident projects its settings name, such as a service desk. A project the caller cannot open is skipped with a note. */
async function loadIncidents(
  input: { projectKey: string; also: string[]; versionKeys: Set<string>; incidentType: string; baseUrl?: string; since?: string },
  notes: string[],
  caller?: Caller,
): Promise<{ incidents: Incident[]; history: PastMiss[]; seen: Incident[]; truncated: boolean }> {
  const { projectKey, versionKeys, incidentType, baseUrl } = input;
  const created = input.since && /^\d{4}-\d{2}-\d{2}$/.test(input.since) ? `created >= "${input.since}"` : "created >= -540d";
  const others = [...new Set(input.also)].filter((key) => key !== projectKey);
  const readable = await Promise.all(
    others.map(async (key) => {
      try {
        await loadProject(key, caller);
        return key;
      } catch (error) {
        notes.push(
          error instanceof NotFound
            ? `Incidents in ${key} were skipped: Clearance cannot open that project with the Jira access it reads as.`
            : `Incidents in ${key} were skipped: ${message(error)}`,
        );
        return undefined;
      }
    }),
  );
  const projects = [projectKey, ...readable.filter((key): key is string => Boolean(key))];
  try {
    const type = incidentType.replace(/"/g, "");
    const raw = await searchIssues(
      `${projects.length === 1 ? `project = ${projectKey}` : `project in (${projects.join(", ")})`} AND issuetype = "${type}" AND ${created} ORDER BY created DESC`,
      caller,
    );
    const incidents: Incident[] = [];
    const history: PastMiss[] = [];
    const seen: Incident[] = [];
    for (const issue of raw.issues.map((item) => mapIssue(item as JiraIssueRaw))) {
      const url = baseUrl ? `${baseUrl}/browse/${issue.key}` : undefined;
      const record: Incident = {
        id: issue.id,
        key: issue.key,
        summary: issue.summary,
        severity: severityFromLabels(issue.priority, issue.labels),
        status: issue.statusCategory === "done" ? "resolved" : "open",
        components: issue.components,
        openedAt: issue.created,
        commander: issue.assignee ?? undefined,
        inRelease: versionKeys.has(issue.key),
        url,
      };
      seen.push(record);
      if (record.status === "resolved") {
        if (history.length < 5 && record.components.length > 0) {
          history.push({
            id: issue.key,
            title: issue.summary,
            when: issue.created,
            components: issue.components,
            summary: issue.summary,
            url,
          });
        }
      } else {
        incidents.push(record);
      }
    }
    if (projects.length > 1) notes.push(`Incidents came from ${projects.join(", ")}.`);
    return { incidents, history, seen, truncated: raw.truncated };
  } catch (error) {
    const text = message(error);
    notes.push(
      /issuetype|does not exist/i.test(text)
        ? `There is no “${incidentType}” work type in ${projects.join(" or ")}, so incidents were skipped. Pick the type in Clearance settings.`
        : `Incident search failed: ${text}`,
    );
    return { incidents: [], history: [], seen: [], truncated: false };
  }
}

async function searchIssues(
  jql: string,
  caller?: Caller,
  fields: string[] = FIELDS,
): Promise<{ issues: Array<{ id?: string; key: string; fields?: Record<string, unknown> }>; truncated: boolean }> {
  const issues = [];
  let nextPageToken: string | undefined;
  for (let page = 0; page < 4; page += 1) {
    const response = await client(caller).requestJira(route`/rest/api/3/search/jql`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ jql, maxResults: 50, fields, nextPageToken }),
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(`Jira search failed (${response.status}): ${text.slice(0, 180)}`);
    }
    const json = (await response.json()) as {
      issues?: Array<{ id?: string; key: string; fields?: Record<string, unknown> }>;
      nextPageToken?: string;
      isLast?: boolean;
    };
    issues.push(...(json.issues ?? []));
    if (json.isLast || !json.nextPageToken) return { issues, truncated: false };
    nextPageToken = json.nextPageToken;
  }
  return { issues, truncated: true };
}

function toPullRequest(pullRequest: {
  id: string;
  title: string;
  url?: string;
  status: string;
  needsWork: boolean;
  issueKey: string;
}): PullRequest {
  const status = pullRequest.status.toUpperCase();
  return {
    id: pullRequest.id,
    title: pullRequest.title,
    issueKey: pullRequest.issueKey,
    url: pullRequest.url,
    author: { name: "Author" },
    reviewers: [],
    status: pullRequest.needsWork && status !== "MERGED" && status !== "DECLINED"
      ? "changes-requested"
      : status === "MERGED"
        ? "merged"
        : status === "DRAFT"
          ? "draft"
          : status === "DECLINED"
            ? "declined"
            : "open",
  };
}

function openFirst(issues: Issue[]): Issue[] {
  return [...issues].sort((a, b) => Number(a.statusCategory === "done") - Number(b.statusCategory === "done"));
}

export async function siteBase(caller?: Caller): Promise<string | undefined> {
  try {
    const info = await jira(route`/rest/api/3/serverInfo`, caller);
    return typeof info.baseUrl === "string" ? info.baseUrl : undefined;
  } catch {
    return undefined;
  }
}

async function jira(path: ReturnType<typeof route>, caller?: Caller): Promise<Record<string, any>> {
  const response = await client(caller).requestJira(path);
  if (!response.ok) {
    const text = await response.text();
    if (response.status === 404) throw new NotFound(`Jira could not find that (${text.slice(0, 120)})`);
    throw new Error(`Jira ${response.status}: ${text.slice(0, 180)}`);
  }
  return response.json();
}

async function confluence(path: ReturnType<typeof route>, caller?: Caller): Promise<Record<string, any>> {
  const response = await client(caller).requestConfluence(path);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Confluence ${response.status}: ${text.slice(0, 180)}`);
  }
  return response.json();
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Request failed";
}
