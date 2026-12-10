import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { kvs, WhereConditions } from "@forge/kvs";
import type { BlockingSet } from "./engine/jql";
import { DEFAULT_TOKEN, parseToken, TOKEN_LIMIT, type TokenRecord, type TokenUse } from "./engine/tokens";
import type { Watched } from "./engine/notify";
import type { FilePolicy, HistoryEvent, Person, RoleRequirement, ShippedRecord, SignOff, WaiverPolicy, WaiverRequest } from "./engine/types";
import type { NoticeSettings, StoredRelease, WatchRun } from "./shared";

export type { NoticeSettings, StoredRelease };

/** The small slice of a release record that cross-release views read, kept under its own key so they never load activity logs. */
export type ReleaseSummary = {
  projectKey: string;
  versionId: string;
  requests: WaiverRequest[];
  signOffs: SignOff[];
  shipped: ShippedRecord | null;
  blocking?: BlockingSet;
};

export type ProjectSettings = {
  roles: RoleRequirement[];
  labels: string[];
  spaces: string[];
  incidentType: string;
  /** Other projects whose incidents count, for example a Jira Service Management project. */
  incidentProjects: string[];
  recordSpace: string;
  /** Hours after which new, unfinished work stops counting as late scope. 0 turns the rule off. */
  lateScopeHours: number;
  waiverPolicy: WaiverPolicy;
  filePolicy: FilePolicy;
  notices: NoticeSettings;
  /** Send each deploy gate check to Jira's Builds, on the version's work items. */
  builds: boolean;
};

export type GateCredential = {
  token: string;
  accountId: string;
  name: string;
  createdAt: string;
};

export const DEFAULT_SETTINGS: ProjectSettings = {
  roles: [],
  labels: ["decision", "freeze"],
  spaces: [],
  incidentType: "Incident",
  incidentProjects: [],
  recordSpace: "",
  lateScopeHours: 48,
  waiverPolicy: "open",
  filePolicy: "open",
  notices: { gate: true, watch: false, watchers: [] },
  builds: true,
};

const HISTORY_LIMIT = 200;
const WATCHERS_LIMIT = 5;
const INCIDENT_PROJECTS_LIMIT = 5;
const GATE_KEY = "clearance-gate";
const RELEASE_PREFIX = "clearance:";
const SETTINGS_PREFIX = "clearance-settings:";
const SUMMARY_PREFIX = "clearance-summary:";
const SUMMARIES_READY = "clearance-summaries-ready";
const WATCH_PREFIX = "clearance-watch:";
const WATCH_RUN_PREFIX = "clearance-watch-run:";
const TOLD_PREFIX = "clearance-told:";
const ANSWERED_FOR_MS = 14 * 24 * 60 * 60 * 1000;
const SCAN_PAGES = 20;

function releaseKey(projectKey: string, versionId: string): string {
  return `${RELEASE_PREFIX}${projectKey}:${versionId}`;
}

function summaryKey(projectKey: string, versionId: string): string {
  return `${SUMMARY_PREFIX}${projectKey}:${versionId}`;
}

function settingsKey(projectKey: string): string {
  return `${SETTINGS_PREFIX}${projectKey}`;
}

export async function readRelease(projectKey: string, versionId: string): Promise<StoredRelease> {
  return cleanRelease((await kvs.get<Partial<StoredRelease>>(releaseKey(projectKey, versionId))) ?? {});
}

export async function writeRelease(projectKey: string, versionId: string, value: StoredRelease): Promise<void> {
  await Promise.all([
    kvs.set(releaseKey(projectKey, versionId), { ...value, history: value.history.slice(-HISTORY_LIMIT) }),
    kvs.set(summaryKey(projectKey, versionId), summarize(projectKey, versionId, value)),
  ]);
}

/** Pending requests, requests answered in the last two weeks, sign-offs, and the shipped verdict. */
export function summarize(projectKey: string, versionId: string, value: StoredRelease, now = Date.now()): ReleaseSummary {
  return {
    projectKey,
    versionId,
    requests: value.requests.filter(
      (request) => request.status === "pending" || (request.decidedAt !== undefined && now - Date.parse(request.decidedAt) < ANSWERED_FOR_MS),
    ),
    signOffs: value.signOffs,
    shipped: value.shipped,
    ...(value.blocking ? { blocking: value.blocking } : {}),
  };
}

export async function readShipped(projectKey: string, versionId: string): Promise<ShippedRecord | null> {
  return (await kvs.get<ReleaseSummary>(summaryKey(projectKey, versionId)))?.shipped ?? null;
}

export async function listSummaries(): Promise<ReleaseSummary[]> {
  await ensureSummaries();
  return (await scan<ReleaseSummary>(SUMMARY_PREFIX)).map((entry) => entry.value);
}

/** Every full release record, history included, for the audit page. */
export async function listReleaseRecords(): Promise<Array<{ projectKey: string; versionId: string; release: StoredRelease }>> {
  return (await scan<Partial<StoredRelease>>(RELEASE_PREFIX)).flatMap((entry) => {
    const [projectKey, versionId] = entry.key.slice(RELEASE_PREFIX.length).split(":");
    return projectKey && versionId ? [{ projectKey, versionId, release: cleanRelease(entry.value) }] : [];
  });
}

export async function listProjectSummaries(projectKey: string): Promise<ReleaseSummary[]> {
  await ensureSummaries();
  return (await scan<ReleaseSummary>(`${SUMMARY_PREFIX}${projectKey}:`)).map((entry) => entry.value);
}

/** Summaries arrived after release records did, so the first reader writes them for records that predate them. */
async function ensureSummaries(): Promise<void> {
  if (await kvs.get<string>(SUMMARIES_READY)) return;
  for (const entry of await scan<Partial<StoredRelease>>(RELEASE_PREFIX)) {
    const [projectKey, versionId] = entry.key.slice(RELEASE_PREFIX.length).split(":");
    if (projectKey && versionId) await kvs.set(summaryKey(projectKey, versionId), summarize(projectKey, versionId, cleanRelease(entry.value)));
  }
  await kvs.set(SUMMARIES_READY, new Date().toISOString());
}

export async function listProjectSettings(): Promise<Array<{ projectKey: string; settings: ProjectSettings }>> {
  return (await scan<Partial<ProjectSettings>>(SETTINGS_PREFIX)).map((entry) => ({
    projectKey: entry.key.slice(SETTINGS_PREFIX.length),
    settings: cleanSettings(entry.value),
  }));
}

/** Reads the record fresh, changes it, and writes it back at once, for writers that spent seconds on Jira after their first read. */
export async function updateRelease(projectKey: string, versionId: string, change: (release: StoredRelease) => void): Promise<StoredRelease> {
  const release = await readRelease(projectKey, versionId);
  change(release);
  await writeRelease(projectKey, versionId, release);
  return release;
}

export async function readWatch(projectKey: string, versionId: string): Promise<Watched | undefined> {
  return kvs.get<Watched>(`${WATCH_PREFIX}${projectKey}:${versionId}`);
}

/** Kept for a month after the last look, so versions that ship or slip out of range clean themselves up. */
export async function writeWatch(projectKey: string, versionId: string, value: Watched): Promise<void> {
  await kvs.set(`${WATCH_PREFIX}${projectKey}:${versionId}`, value, { ttl: { value: 30, unit: "DAYS" } });
}

export async function readWatchRun(projectKey: string): Promise<WatchRun | undefined> {
  return kvs.get<WatchRun>(`${WATCH_RUN_PREFIX}${projectKey}`);
}

export async function writeWatchRun(projectKey: string, value: WatchRun): Promise<void> {
  await kvs.set(`${WATCH_RUN_PREFIX}${projectKey}`, value);
}

/**
 * The key of a claim on telling people about this subject for this release today (UTC), or null when someone already has it.
 * The day is part of the key because an expired key can block a new claim for up to two days before KVS sweeps it.
 */
export async function claimToday(projectKey: string, versionId: string, subject: string, now = new Date()): Promise<string | null> {
  const subjectHash = createHash("sha256").update(subject).digest("hex").slice(0, 24);
  const key = `${TOLD_PREFIX}${projectKey}:${versionId}:${now.toISOString().slice(0, 10)}:${subjectHash}`;
  try {
    await kvs.set(key, now.toISOString(), { keyPolicy: "FAIL_IF_EXISTS", ttl: { value: 3, unit: "DAYS" } });
    return key;
  } catch (error) {
    const { code, responseDetails } = (error ?? {}) as { code?: string; responseDetails?: { status?: number } };
    if (code === "KEY_CONFLICT" || responseDetails?.status === 409) return null;
    throw error;
  }
}

/** Gives a claim back when the comment it was for did not go out. */
export async function releaseClaims(keys: string[]): Promise<void> {
  await Promise.all(keys.map((key) => kvs.delete(key).catch(() => undefined)));
}

async function scan<T>(prefix: string): Promise<Array<{ key: string; value: T }>> {
  const entries: Array<{ key: string; value: T }> = [];
  let cursor: string | undefined;
  for (let page = 0; page < SCAN_PAGES; page += 1) {
    let query = kvs.query().where("key", WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const result = await query.getMany<T>();
    entries.push(...result.results);
    if (!result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return entries;
}

function cleanRelease(value: Partial<StoredRelease>): StoredRelease {
  return {
    waivers: list(value.waivers),
    decision: value.decision ?? null,
    requests: list(value.requests),
    signOffs: list(value.signOffs),
    history: list(value.history),
    digests: value.digests ?? {},
    shipped: value.shipped ?? null,
    ...(value.blocking ? { blocking: value.blocking } : {}),
    ...(value.published && typeof value.published.print === "string" ? { published: value.published } : {}),
  };
}

export function logEvent(release: StoredRelease, event: HistoryEvent): void {
  release.history = [...release.history, event].slice(-HISTORY_LIMIT);
}

export async function readSettings(projectKey: string): Promise<ProjectSettings> {
  const value = (await kvs.get<Partial<ProjectSettings>>(settingsKey(projectKey))) ?? {};
  return cleanSettings(value);
}

export async function writeSettings(projectKey: string, value: Partial<ProjectSettings>): Promise<ProjectSettings> {
  const settings = cleanSettings(value);
  await kvs.set(settingsKey(projectKey), settings);
  return settings;
}

export function cleanSettings(value: Partial<ProjectSettings>): ProjectSettings {
  const labels = words(value.labels).map((label) => label.toLowerCase());
  return {
    roles: list<RoleRequirement>(value.roles)
      .filter((role) => typeof role?.role === "string" && role.role.trim())
      .map((role) => ({ role: role.role.trim().slice(0, 60), person: cleanPerson(role.person) })),
    labels: labels.length > 0 ? labels : DEFAULT_SETTINGS.labels,
    spaces: words(value.spaces).map((space) => space.toUpperCase()),
    incidentType: typeof value.incidentType === "string" && value.incidentType.trim()
      ? value.incidentType.trim().slice(0, 60)
      : DEFAULT_SETTINGS.incidentType,
    incidentProjects: words(value.incidentProjects)
      .map((key) => key.toUpperCase())
      .filter((key) => /^[A-Z][A-Z0-9_]{1,9}$/.test(key))
      .slice(0, INCIDENT_PROJECTS_LIMIT),
    recordSpace: typeof value.recordSpace === "string" ? value.recordSpace.trim().toUpperCase().slice(0, 40) : "",
    lateScopeHours: lateScopeHours(value.lateScopeHours),
    waiverPolicy: value.waiverPolicy === "owners" || value.waiverPolicy === "permission" ? value.waiverPolicy : "open",
    filePolicy: value.filePolicy === "permission" ? "permission" : "open",
    notices: cleanNotices(value.notices),
    builds: value.builds !== false,
  };
}

function cleanNotices(value: unknown): NoticeSettings {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const watchers = new Map<string, Person>();
  for (const person of list<unknown>(record.watchers).map(cleanPerson)) {
    if (person?.accountId && !watchers.has(person.accountId)) watchers.set(person.accountId, person);
  }
  const watchAs = cleanPerson(record.watchAs);
  return {
    gate: record.gate !== false,
    watch: record.watch === true,
    ...(watchAs?.accountId ? { watchAs } : {}),
    watchers: [...watchers.values()].slice(0, WATCHERS_LIMIT),
  };
}

function lateScopeHours(value: unknown): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : Number.NaN;
  if (!Number.isFinite(parsed)) return DEFAULT_SETTINGS.lateScopeHours;
  return Math.max(0, Math.min(24 * 14, Math.round(parsed)));
}

export async function readGate(): Promise<GateCredential | undefined> {
  return kvs.getSecret<GateCredential>(GATE_KEY);
}

async function revokeGate(): Promise<void> {
  await kvs.deleteSecret(GATE_KEY);
}

const TOKEN_PREFIX = "clearance-gate-token:";
const TOKEN_INDEX = "clearance-gate-tokens";
const TOKEN_USED_PREFIX = "clearance-gate-used:";

/** Only a hash of the secret is kept, so a token can be checked but never shown again. */
type StoredToken = TokenRecord & { hash: string };

export async function listTokens(): Promise<TokenRecord[]> {
  return (await kvs.get<{ tokens?: TokenRecord[] }>(TOKEN_INDEX))?.tokens ?? [];
}

export async function createToken(input: Omit<TokenRecord, "id" | "createdAt">): Promise<{ record: TokenRecord; token: string }> {
  const tokens = await listTokens();
  const legacy = await readGate();
  if (tokens.length + (legacy ? 1 : 0) >= TOKEN_LIMIT) throw new Error(`There are already ${TOKEN_LIMIT} CI tokens. Revoke one first.`);
  const id = randomBytes(4).toString("hex");
  const secret = randomBytes(24).toString("base64url");
  const record: TokenRecord = { id, ...input, createdAt: new Date().toISOString() };
  await kvs.setSecret(`${TOKEN_PREFIX}${id}`, { ...record, hash: hashSecret(secret) } satisfies StoredToken);
  await kvs.set(TOKEN_INDEX, { tokens: [...tokens, record] });
  return { record, token: `clr_${id}.${secret}` };
}

export async function revokeToken(id: string): Promise<void> {
  if (id === DEFAULT_TOKEN) {
    await revokeGate();
  } else {
    await kvs.deleteSecret(`${TOKEN_PREFIX}${id}`);
    await kvs.set(TOKEN_INDEX, { tokens: (await listTokens()).filter((token) => token.id !== id) });
  }
  await kvs.delete(`${TOKEN_USED_PREFIX}${id}`);
}

/** The token's record when the bearer token is genuine, compared in constant time. The Default token covers every project. */
export async function checkToken(token: string): Promise<TokenRecord | undefined> {
  const parsed = parseToken(token);
  if (!parsed) return undefined;
  if ("legacy" in parsed) {
    const legacy = await readGate();
    if (!legacy || !sameSecret(parsed.legacy, legacy.token)) return undefined;
    return { id: DEFAULT_TOKEN, name: "Default", projects: [], createdBy: { name: legacy.name, accountId: legacy.accountId }, createdAt: legacy.createdAt };
  }
  const stored = await kvs.getSecret<StoredToken>(`${TOKEN_PREFIX}${parsed.id}`);
  if (!stored || !sameSecret(hashSecret(parsed.secret), stored.hash)) return undefined;
  return { id: stored.id, name: stored.name, projects: stored.projects, createdBy: stored.createdBy, createdAt: stored.createdAt };
}

export async function recordTokenUse(id: string, use: TokenUse): Promise<void> {
  await kvs.set(`${TOKEN_USED_PREFIX}${id}`, use);
}

export async function readTokenUses(ids: string[]): Promise<Record<string, TokenUse>> {
  const uses = await Promise.all(ids.map(async (id) => [id, await kvs.get<TokenUse>(`${TOKEN_USED_PREFIX}${id}`)] as const));
  return Object.fromEntries(uses.filter((entry): entry is readonly [string, TokenUse] => Boolean(entry[1])));
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function sameSecret(given: string, expected: string): boolean {
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function cleanPerson(person: unknown): Person | undefined {
  if (!person || typeof person !== "object") return undefined;
  const record = person as Record<string, unknown>;
  if (typeof record.name !== "string" || !record.name.trim()) return undefined;
  return {
    name: record.name.trim(),
    accountId: typeof record.accountId === "string" && record.accountId ? record.accountId : undefined,
  };
}

function words(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return [...new Set(raw.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean))];
}

function list<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}
