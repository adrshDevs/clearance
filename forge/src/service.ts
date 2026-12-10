import { webTrigger } from "@forge/api";
import { presentDesk, versionUrl } from "./desk-view";
import { afterText, incidentsAfter, mergeAfter, missesAfter, stillWatching, withMisses } from "./engine/after";
import { auditBody, auditRange, auditTitle } from "./engine/audit";
import { gateBuild } from "./engine/builds";
import { digest, rollDigests } from "./engine/changes";
import { formatWeekday, listNames, plural, verdictLabel } from "./engine/format";
import {
  bannerCopy,
  FREEZE_PROPERTY,
  freezeWindows,
  pageStates,
  publishedRelease,
  publishPrint,
  RELEASE_PROPERTY,
  type BannerCopy,
  type ImpactRow,
  type PublishedRelease,
} from "./engine/freeze";
import type { BuildRef, GateTold } from "./engine/gate";
import { blockingArguments, blockingIds, blockingJql, blockingSet, sameBlocking } from "./engine/jql";
import {
  blockComment,
  blockOwners,
  dueSoon,
  freshWatch,
  mentioned,
  noticeTarget,
  watchState,
  whatGotWorse,
  worseComment,
  worseSubject,
  type OwnerSteps,
  type Watched,
  type Worse,
} from "./engine/notify";
import { normalizePhrase } from "./engine/parse";
import { pathToClear } from "./engine/plan";
import { buildQueue, type Queue, type QueueInput } from "./engine/queue";
import { recordBody, recordTitle } from "./engine/record";
import { assess, isOwner, whyAskIsBlocked, whyFileIsBlocked, whyWaiveIsBlocked } from "./engine/score";
import { applySignOffs } from "./engine/signoffs";
import { DEFAULT_TOKEN, TOKEN_LIMIT, tokenName, tokenProjects, type TokenRecord } from "./engine/tokens";
import {
  MIN_WAIVER_REASON,
  type Acknowledgement,
  type Brief,
  type ClearStep,
  type Incident,
  type Person,
  type ReleaseDecision,
  type ShippedRecord,
  type Signal,
  type Snapshot,
  type Waiver,
  type WaiverRequest,
} from "./engine/types";
import {
  buildSnapshot,
  type ReadCoverage,
  actingAccountId,
  commentOnIssue,
  countLabelledPages,
  createRecordPage,
  ensurePageLabel,
  extensionKey,
  freezePageIds,
  hasPermission,
  issueTypeExists,
  listPrecomputations,
  loadIncidentsSince,
  loadPage,
  loadProject,
  loadProjects,
  loadSignOffWork,
  loadSpaces,
  loadUser,
  loadVersions,
  markFreezePage,
  projectPermissions,
  readProjectProperty,
  setProjectProperty,
  siteBase,
  submitBuilds,
  updatePrecomputations,
  type Caller,
  type VersionSummary,
} from "./live";
import type { DeskView, GateView, HealthCheck, ReleaseRow, RowVerdict, SettingsView, ShippedRow, Sources, WatchRun } from "./shared";
import {
  claimToday,
  cleanSettings,
  listProjectSettings,
  listProjectSummaries,
  listReleaseRecords,
  listSummaries,
  logEvent,
  createToken,
  listTokens,
  readGate,
  readRelease,
  readSettings,
  readTokenUses,
  readWatch,
  readWatchRun,
  releaseClaims,
  revokeToken,
  updateRelease,
  writeRelease,
  writeSettings,
  writeWatch,
  writeWatchRun,
  type ProjectSettings,
  type ReleaseSummary,
  type StoredRelease,
} from "./store";

export class UserError extends Error {}

/** Module keys in the manifest. Jira knows the permissions and the JQL function by keys built from these. */
const WAIVE_PERMISSION = "waive-signals";
const FILE_PERMISSION = "file-verdicts";
const BLOCKING_FUNCTION = "clearance-blocking";

/** Republish a verdict this often even when nothing changed, so Confluence can tell a fresh verdict from a stale one. */
const REPUBLISH_MS = 12 * 3_600_000;
/** Confluence trusts a published verdict for this long, then works the release out itself. */
const PUBLISHED_FRESH_MS = 48 * 3_600_000;

export type ReleaseRef = { projectKey: string; versionId?: string; versionName?: string; cloudId?: string };

type Loaded = {
  snapshot: Snapshot;
  base: Acknowledgement[];
  notes: string[];
  sources: Sources;
  stored: StoredRelease;
  settings: ProjectSettings;
  brief: Brief;
  coverage: ReadCoverage;
};

export async function load(ref: ReleaseRef, caller?: Caller): Promise<Loaded> {
  const settings = await readSettings(ref.projectKey);
  const { snapshot, notes, sources, coverage, incidentsSeen } = await buildSnapshot({ ...ref, settings, caller });
  const shippedHere = await listProjectSummaries(snapshot.project.key).catch(() => []);
  const followed = await noteIncidentsAfter(snapshot.project.key, shippedHere, incidentsSeen);
  snapshot.history = withMisses(snapshot.history, missesAfter(followed, incidentsSeen));
  const stored = await readRelease(ref.projectKey, snapshot.release.id);
  const loaded: Loaded = {
    snapshot,
    base: snapshot.acknowledgements,
    notes,
    sources,
    stored,
    settings,
    brief: assess(snapshot),
    coverage,
  };
  refresh(loaded);
  return loaded;
}

export async function view(ref: ReleaseRef, me: Person | null): Promise<DeskView> {
  return finish(await load(ref), me, undefined, false);
}

export async function waive(ref: ReleaseRef, me: Person, input: { signalId: string; reason: string }): Promise<DeskView> {
  const reason = requireReason(input.reason, "A waiver");
  const loaded = await load(ref);
  const signal = openSignal(loaded, input.signalId);
  const blocked = whyWaiveIsBlocked(loaded.settings.waiverPolicy, signal.owner, actor(me), (await granted(loaded, me)).waive);
  if (blocked) throw new UserError(blocked);
  const owner = Boolean(signal.owner && isOwner(actor(me), signal.owner));
  const waiver: Waiver = {
    signalId: signal.id,
    reason,
    actorName: me.name,
    actorAccountId: me.accountId,
    at: now(),
    effect: signal.effect,
    points: signal.points,
  };
  const stored = loaded.stored;
  stored.waivers = [...stored.waivers.filter((item) => item.signalId !== signal.id), waiver];
  if (owner) {
    stored.requests = stored.requests.map((request) =>
      request.signalId === signal.id && request.status === "pending"
        ? { ...request, status: "approved", decidedAt: waiver.at, note: "Waived directly by the owner." }
        : request,
    );
  }
  logEvent(stored, {
    kind: "waived",
    title: signal.title,
    actorName: me.name,
    actorAccountId: me.accountId,
    signalId: signal.id,
    note: signal.owner && !owner ? `${reason} (not the named owner, ${signal.owner.name})` : reason,
    at: waiver.at,
  });
  return finish(
    loaded,
    me,
    signal.owner && !owner
      ? `Waiver recorded. ${signal.owner.name} is named on it, so it stays on the brief as a dissent until they waive it.`
      : "Waiver recorded.",
  );
}

export async function withdraw(ref: ReleaseRef, me: Person, input: { signalId: string }): Promise<DeskView> {
  const loaded = await load(ref);
  const stored = loaded.stored;
  const waiver = stored.waivers.find((item) => item.signalId === input.signalId);
  if (!waiver) throw new UserError("There is no waiver on that signal.");
  const signal = [...loaded.brief.waived, ...loaded.brief.lapsed].find((item) => item.id === input.signalId);
  const allowed =
    !waiver.actorAccountId ||
    waiver.actorAccountId === me.accountId ||
    Boolean(signal?.owner && isOwner(actor(me), signal.owner));
  if (!allowed) {
    throw new UserError(`Only ${waiver.actorName}${signal?.owner ? ` or ${signal.owner.name}` : ""} can withdraw this waiver.`);
  }
  stored.waivers = stored.waivers.filter((item) => item.signalId !== input.signalId);
  logEvent(stored, {
    kind: "withdrawn",
    title: signal?.title ?? input.signalId,
    actorName: me.name,
    actorAccountId: me.accountId,
    signalId: input.signalId,
    note: `Waiver by ${waiver.actorName}: ${waiver.reason}`,
    at: now(),
  });
  return finish(loaded, me, "Waiver withdrawn. The signal counts again.");
}

export async function requestWaiver(ref: ReleaseRef, me: Person, input: { signalId: string; reason: string }): Promise<DeskView> {
  const reason = requireReason(input.reason, "A request");
  const loaded = await load(ref);
  const signal = openSignal(loaded, input.signalId);
  const owner = signal.owner;
  if (!owner) throw new UserError("Nobody is named on that signal, so there is nobody to ask. Waive it yourself with a reason.");
  if (isOwner(actor(me), owner)) throw new UserError("You are the person named on this signal. Waive it directly.");
  const unreachable = whyAskIsBlocked(owner);
  if (unreachable) throw new UserError(unreachable);
  const stored = loaded.stored;
  if (stored.requests.some((request) => request.signalId === signal.id && request.status === "pending")) {
    throw new UserError(`A request to ${owner.name} is already waiting.`);
  }
  const request: WaiverRequest = {
    id: `req-${Date.now().toString(36)}`,
    signalId: signal.id,
    title: signal.title,
    reason,
    requestedBy: me,
    owner,
    at: now(),
    status: "pending",
  };
  stored.requests = [...stored.requests, request];
  logEvent(stored, {
    kind: "requested",
    title: signal.title,
    actorName: me.name,
    actorAccountId: me.accountId,
    signalId: signal.id,
    note: `Asked ${owner.name}: ${reason}`,
    at: request.at,
  });
  const release = loaded.snapshot.release.name;
  const target = commentTarget(loaded.snapshot, signal);
  let comment = `Request saved for ${owner.name}.`;
  if (target) {
    try {
      await commentOnIssue(
        target,
        [
          `${owner.accountId ? "" : `${owner.name}: `}${me.name} asks you to waive “${signal.title}” on ${release}.`,
          `Reason: ${reason}`,
          `Approve or decline it on the Clearance release desk for ${release}.`,
        ].join("\n"),
        { mention: owner.accountId ? owner : undefined },
      );
      comment = `Asked ${owner.name} on ${target}. They were mentioned, so Jira notifies them.`;
    } catch (error) {
      comment = `${comment} The Jira comment failed: ${message(error)}`;
    }
  }
  return finish(loaded, me, comment);
}

export async function decideRequest(
  ref: ReleaseRef,
  me: Person,
  input: { requestId: string; approve: boolean; note: string },
): Promise<DeskView> {
  const loaded = await load(ref);
  const stored = loaded.stored;
  const request = stored.requests.find((item) => item.id === input.requestId);
  if (!request || request.status !== "pending") throw new UserError("That request is no longer waiting.");
  if (!isOwner(actor(me), request.owner)) throw new UserError(`Only ${request.owner.name} can answer this request.`);
  const at = now();
  const note = input.note.trim();
  let comment: string;
  if (!input.approve) {
    requireReason(note, "A decline");
    Object.assign(request, { status: "declined", decidedAt: at, note });
    logEvent(stored, { kind: "declined", title: request.title, actorName: me.name, actorAccountId: me.accountId, signalId: request.signalId, note, at });
    comment = `Declined. ${request.requestedBy.name} can see why on the desk.`;
  } else {
    const signal = loaded.brief.signals.find((item) => item.id === request.signalId);
    if (!signal) {
      Object.assign(request, { status: "declined", decidedAt: at, note: "The signal had already cleared." });
      return finish(loaded, me, "That signal has already cleared, so there was nothing to waive.");
    }
    const reason = note.length >= MIN_WAIVER_REASON ? note : request.reason;
    stored.waivers = [
      ...stored.waivers.filter((item) => item.signalId !== signal.id),
      { signalId: signal.id, reason, actorName: me.name, actorAccountId: me.accountId, at, effect: signal.effect, points: signal.points },
    ];
    Object.assign(request, { status: "approved", decidedAt: at, note: note || undefined });
    logEvent(stored, {
      kind: "approved",
      title: request.title,
      actorName: me.name,
      actorAccountId: me.accountId,
      signalId: request.signalId,
      note: `${reason} (asked by ${request.requestedBy.name})`,
      at,
    });
    comment = "Approved and waived in your name.";
  }
  const target = commentTarget(loaded.snapshot, loaded.brief.signals.find((item) => item.id === request.signalId));
  if (target) {
    try {
      await commentOnIssue(
        target,
        `${request.requestedBy.accountId ? "" : `${request.requestedBy.name}: `}${me.name} ${input.approve ? "approved" : "declined"} the waiver on “${request.title}”.${note ? ` ${note}` : ""}`,
        { mention: request.requestedBy.accountId ? request.requestedBy : undefined },
      );
    } catch {
      // The decision is stored either way; the comment is a courtesy.
    }
  }
  return finish(loaded, me, comment);
}

export async function signOff(
  ref: ReleaseRef,
  me: Person,
  input: { role: string; decision: "acknowledged" | "declined"; note: string },
): Promise<DeskView> {
  const loaded = await load(ref);
  const acknowledgement = loaded.snapshot.acknowledgements.find((item) => item.role.toLowerCase() === input.role.toLowerCase());
  if (!acknowledgement) throw new UserError(`${input.role} is not a sign-off on this release.`);
  if (acknowledgement.person && !isOwner(actor(me), acknowledgement.person)) {
    throw new UserError(`Only ${acknowledgement.person.name} can answer ${acknowledgement.role}.`);
  }
  const note = input.decision === "declined" ? requireReason(input.note, "A decline") : input.note.trim();
  const at = now();
  loaded.stored.signOffs = [
    ...loaded.stored.signOffs,
    { role: acknowledgement.role, status: input.decision, actorName: me.name, actorAccountId: me.accountId, note: note || undefined, at },
  ];
  logEvent(loaded.stored, {
    kind: input.decision === "acknowledged" ? "acknowledged" : "signoff-declined",
    title: acknowledgement.role,
    actorName: me.name,
    actorAccountId: me.accountId,
    note: note || undefined,
    at,
  });
  return finish(loaded, me, input.decision === "acknowledged" ? `${acknowledgement.role} signed.` : `${acknowledgement.role} declined.`);
}

export async function askForSignOff(ref: ReleaseRef, me: Person, input: { role: string }): Promise<DeskView> {
  const loaded = await load(ref);
  const acknowledgement = loaded.snapshot.acknowledgements.find((item) => item.role.toLowerCase() === input.role.toLowerCase());
  if (!acknowledgement?.person) throw new UserError(`Nobody is named for ${input.role}. Name someone in Clearance settings.`);
  const unreachable = whyAskIsBlocked(acknowledgement.person);
  if (unreachable) throw new UserError(unreachable);
  const target = acknowledgement.issueKeys[0] ?? loaded.snapshot.issues.find((issue) => issue.statusCategory !== "done")?.key ?? loaded.snapshot.issues[0]?.key;
  if (!target) throw new UserError("There is no work item in this version to comment on.");
  const release = loaded.snapshot.release;
  await commentOnIssue(
    target,
    `${acknowledgement.person.accountId ? "" : `${acknowledgement.person.name}: `}${me.name} needs your ${acknowledgement.role} sign-off for ${release.name}${release.releaseDate ? `, due ${formatWeekday(release.releaseDate)}` : ""}. Answer it on the Clearance release desk.`,
    { mention: acknowledgement.person.accountId ? acknowledgement.person : undefined },
  );
  logEvent(loaded.stored, {
    kind: "requested",
    title: `${acknowledgement.role} sign-off`,
    actorName: me.name,
    actorAccountId: me.accountId,
    note: `Asked ${acknowledgement.person.name} on ${target}.`,
    at: now(),
  });
  return finish(loaded, me, `Asked ${acknowledgement.person.name} on ${target}.`);
}

export async function file(ref: ReleaseRef, me: Person, input: { note: string; writeRecord: boolean }): Promise<DeskView> {
  const note = requireReason(input.note, "The note");
  const loaded = await load(ref);
  const fileBlocked = whyFileIsBlocked(loaded.settings.filePolicy, (await granted(loaded, me)).file);
  if (fileBlocked) throw new UserError(fileBlocked);
  const { snapshot, brief, stored } = loaded;
  const decision: ReleaseDecision = {
    verdict: brief.verdict,
    score: brief.score,
    note,
    actorName: me.name,
    actorAccountId: me.accountId,
    at: now(),
    headline: brief.headline,
  };
  const messages: string[] = [];
  const space = loaded.settings.recordSpace || loaded.sources.decisionSpace;
  if (input.writeRecord && space) {
    try {
      decision.recordUrl = await createRecordPage(
        space,
        recordTitle(snapshot, decision),
        recordBody(snapshot, brief, decision, snapshot.acknowledgements, versionUrl(snapshot)),
      );
      messages.push(`Decision record written to Confluence space ${space}.`);
    } catch (error) {
      messages.push(`The Confluence record failed: ${message(error)}`);
    }
  }
  stored.decision = decision;
  logEvent(stored, {
    kind: "filed",
    title: `${verdictLabel(decision.verdict)} (${decision.score}/100)`,
    actorName: me.name,
    actorAccountId: me.accountId,
    note,
    at: decision.at,
  });
  const target = brief.signals.find((signal) => signal.issueKeys[0])?.issueKeys[0] ?? snapshot.issues[0]?.key;
  if (target) {
    try {
      await commentOnIssue(
        target,
        [
          `Clearance: ${me.name} filed ${verdictLabel(brief.verdict)} for ${snapshot.release.name} (${brief.score}/100).`,
          brief.headline,
          `Note: ${note}`,
          decision.recordUrl ? `Decision record: ${decision.recordUrl}` : "",
        ].join("\n"),
      );
      messages.push(`Commented on ${target}.`);
    } catch (error) {
      messages.push(`The Jira comment failed: ${message(error)}`);
    }
  }
  return finish(loaded, me, messages.join(" ") || "Filed.");
}

export async function gateCheck(
  ref: ReleaseRef,
  token: TokenRecord,
  build: BuildRef = {},
): Promise<{ brief: Brief; snapshot: Snapshot; told?: GateTold }> {
  const credential = token.createdBy;
  const loaded = await load(ref, { accountId: credential.accountId });
  const told = loaded.brief.verdict === "clear" ? undefined : await tellOwners(loaded, build);
  const sent = await sendBuild(loaded, build);
  const checked = [build.pipeline, build.build ? `build ${build.build}` : "", build.sha ? build.sha.slice(0, 12) : ""].filter(Boolean).join(" ");
  loaded.stored = await readRelease(loaded.snapshot.project.key, loaded.snapshot.release.id);
  logEvent(loaded.stored, {
    kind: "gate",
    title: `Deploy gate answered ${verdictLabel(loaded.brief.verdict)} (${loaded.brief.score}/100)${checked ? ` for ${checked}` : ""}`,
    actorName: token.id === DEFAULT_TOKEN ? `CI, as ${credential.name}` : `CI with the “${token.name}” token, as ${credential.name}`,
    actorAccountId: credential.accountId,
    note: [loaded.brief.headline, told?.people.length ? told.note : "", sent].filter(Boolean).join(" "),
    at: now(),
  });
  await finish(loaded, null);
  return { brief: loaded.brief, snapshot: loaded.snapshot, told };
}

/** The check as a build in Jira's Builds view, on the version's work items. It never changes the verdict. */
async function sendBuild(loaded: Loaded, build: BuildRef): Promise<string> {
  if (!loaded.settings.builds) return "";
  const payload = gateBuild({ brief: loaded.brief, snapshot: loaded.snapshot, build, fallbackUrl: versionUrl(loaded.snapshot), now: new Date() });
  if (!payload) return "";
  try {
    await submitBuilds([payload]);
    return `Shown in Jira's Builds as a ${payload.state} build on ${plural(payload.issueKeys.length, "work item")}.`;
  } catch (error) {
    console.error("gate build failed", message(error));
    return `Jira's Builds did not take the check: ${message(error)}`;
  }
}

/** Mentions whoever can clear each blocker on one work item, as the app, at most once a day per blocker. */
async function tellOwners(loaded: Loaded, build: BuildRef): Promise<GateTold> {
  const { snapshot, brief, settings } = loaded;
  const projectKey = snapshot.project.key;
  if (!settings.notices.gate) return { people: [], note: `Telling owners is off in the ${projectKey} Clearance settings.` };
  const owners = blockOwners(brief, snapshot);
  if (owners.length === 0) return { people: [], note: "No blocker names someone with a Jira account, so nobody was mentioned." };
  const claims: string[] = [];
  let claimed: OwnerSteps[];
  try {
    claimed = await Promise.all(
      owners.map(async (group) => {
        const steps: ClearStep[] = [];
        for (const step of group.steps) {
          const claim = await claimToday(projectKey, snapshot.release.id, `owner:${step.signalId}`);
          if (!claim) continue;
          claims.push(claim);
          steps.push(step);
        }
        return { person: group.person, steps };
      }),
    );
  } catch (error) {
    await releaseClaims(claims);
    console.error("gate notice failed", message(error));
    return { people: [], note: `Clearance could not tell anyone: ${message(error)}` };
  }
  const due = claimed.filter((group) => group.steps.length > 0);
  if (due.length === 0) return { people: [], note: "Everyone named on these blockers was already told today." };
  const target = noticeTarget(snapshot, due[0].steps[0].issueKeys);
  if (!target) {
    await releaseClaims(claims);
    return { people: [], note: "There is no work item in this version to comment on." };
  }
  try {
    await commentOnIssue(target, blockComment({ snapshot, brief, build, owners: due }), { caller: { app: true } });
  } catch (error) {
    await releaseClaims(claims);
    console.error("gate notice failed", message(error));
    return { people: [], note: `Clearance could not comment on ${target}: ${message(error)}` };
  }
  const names = due.map((group) => group.person.name);
  return { people: names, on: target, note: `Clearance mentioned ${listNames(names)} on ${target}.` };
}

export async function listReleases(): Promise<ReleaseRow[]> {
  const projects = (await loadProjects()).slice(0, 25);
  const rows = await Promise.all(
    projects.map(async (project) => {
      try {
        const versions = await loadVersions(project.key);
        return versions
          .filter((version) => !version.released && !version.archived)
          .map((version) => ({
            projectKey: project.key,
            projectName: project.name,
            versionId: version.id,
            versionName: version.name,
            releaseDate: version.releaseDate,
          }));
      } catch {
        return [];
      }
    }),
  );
  return rows.flat().sort((a, b) => (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999"));
}

export async function rowVerdict(ref: ReleaseRef): Promise<RowVerdict> {
  const loaded = await load(ref);
  const path = pathToClear(loaded.brief, loaded.snapshot);
  return {
    ok: true,
    projectKey: loaded.snapshot.project.key,
    versionId: loaded.snapshot.release.id,
    verdict: loaded.brief.verdict,
    score: loaded.brief.score,
    headline: loaded.brief.headline,
    steps: path.steps.length,
    people: path.people.filter((group) => group.person).length,
    waived: loaded.brief.waived.length,
    filed: loaded.stored.decision,
  };
}

export async function myQueue(me: Person): Promise<Queue> {
  const actorMe = actor(me);
  const [summaries, settings, work, projects] = await Promise.all([
    listSummaries(),
    listProjectSettings(),
    loadSignOffWork().catch(() => []),
    loadProjects().catch(() => []),
  ]);
  const named = new Set(
    settings
      .filter((entry) => entry.settings.roles.some((role) => role.person && isOwner(actorMe, role.person)))
      .map((entry) => entry.projectKey),
  );
  const projectKeys = new Set(named);
  for (const summary of summaries) {
    if (summary.requests.some((request) => isOwner(actorMe, request.owner) || isOwner(actorMe, request.requestedBy))) {
      projectKeys.add(summary.projectKey);
    }
  }
  for (const issue of work) {
    if (issue.assignee && isOwner(actorMe, issue.assignee)) projectKeys.add(issue.key.split("-")[0]);
  }
  const names = new Map(projects.map((project) => [project.key, project.name]));
  const summaryOf = new Map(summaries.map((summary) => [`${summary.projectKey}:${summary.versionId}`, summary]));
  const rolesOf = new Map(settings.map((entry) => [entry.projectKey, entry.settings.roles]));
  const inputs: QueueInput[] = [];
  await Promise.all(
    [...projectKeys].slice(0, 25).map(async (projectKey) => {
      const versions = await loadVersions(projectKey).catch(() => []);
      for (const version of versions) {
        if (version.released || version.archived) continue;
        const summary = summaryOf.get(`${projectKey}:${version.id}`);
        const issues = work.filter((issue) => issue.versionIds.includes(version.id));
        if (!summary && issues.length === 0 && !named.has(projectKey)) continue;
        inputs.push({
          release: {
            projectKey,
            projectName: names.get(projectKey) ?? projectKey,
            versionId: version.id,
            versionName: version.name,
            releaseDate: version.releaseDate,
          },
          requests: summary?.requests ?? [],
          signOffs: summary?.signOffs ?? [],
          roles: rolesOf.get(projectKey) ?? [],
          issues,
        });
      }
    }),
  );
  return buildQueue(me, inputs);
}

export async function recentlyShipped(limit = 12): Promise<ShippedRow[]> {
  const [summaries, projects] = await Promise.all([listSummaries(), loadProjects().catch(() => [])]);
  const visible = new Set(projects.map((project) => project.key));
  const shown = summaries.filter((summary) => summary.shipped && visible.has(summary.projectKey));
  const checked = await checkAfterRelease(shown).catch((error) => {
    console.error("after-release check failed", message(error));
    return shown;
  });
  return checked
    .flatMap((summary) =>
      summary.shipped
        ? [
            {
              ...summary.shipped,
              after: (summary.shipped.after ?? []).filter((item) => visible.has(item.key.split("-")[0])),
              projectKey: summary.projectKey,
              versionId: summary.versionId,
            },
          ]
        : [],
    )
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

/** Looks for incidents after releases still in their first week: one search per project, as the person looking. */
async function checkAfterRelease(rows: ReleaseSummary[], at = new Date()): Promise<ReleaseSummary[]> {
  const byProject = new Map<string, ReleaseSummary[]>();
  for (const row of rows) {
    if (row.shipped && stillWatching(row.shipped, at)) byProject.set(row.projectKey, [...(byProject.get(row.projectKey) ?? []), row]);
  }
  if (byProject.size === 0) return rows;
  const base = await siteBase().catch(() => undefined);
  const updated = new Map<string, ReleaseSummary>();
  await Promise.all(
    [...byProject].slice(0, 4).map(async ([projectKey, group]) => {
      const settings = await readSettings(projectKey);
      const since = group.map((row) => row.shipped?.at.slice(0, 10) ?? "").sort()[0];
      const seen = await loadIncidentsSince({ projectKey, also: settings.incidentProjects, incidentType: settings.incidentType, since, baseUrl: base });
      for (const row of await noteIncidentsAfter(projectKey, group, seen, at)) updated.set(`${projectKey}:${row.versionId}`, row);
    }),
  );
  return rows.map((row) => updated.get(`${row.projectKey}:${row.versionId}`) ?? row);
}

/** Puts incidents that followed a recent release on its record, once each. Never fails the read it rides on. */
async function noteIncidentsAfter(projectKey: string, rows: ReleaseSummary[], seen: Incident[], at = new Date()): Promise<ReleaseSummary[]> {
  return Promise.all(
    rows.map(async (row) => {
      const shipped = row.shipped;
      if (!shipped || !stillWatching(shipped, at)) return row;
      const { added } = mergeAfter(shipped.after ?? [], incidentsAfter(shipped, seen));
      if (added.length === 0) return row;
      try {
        const stored = await updateRelease(projectKey, row.versionId, (release) => {
          if (!release.shipped) return;
          const merged = mergeAfter(release.shipped.after ?? [], added);
          release.shipped.after = merged.after;
          for (const item of merged.added) {
            logEvent(release, {
              kind: "incident",
              title: `${item.key} opened ${afterText(item.days, release.shipped.versionName)}`,
              actorName: "Clearance",
              note: `${item.severity.replace("sev-", "Sev ")} on ${listNames(item.components)}. Clearance keeps it on this release's record. Once it is resolved, it counts as a past miss for later releases on the same components.`,
              at: at.toISOString(),
            });
          }
        });
        return { ...row, shipped: stored.shipped };
      } catch (error) {
        console.error("after-release incident failed", projectKey, row.versionId, message(error));
        return row;
      }
    }),
  );
}

export type VersionEvent = { projectId: string; versionId: string; actorAccountId?: string; cloudId?: string };

/** Keeps the verdict a version had when someone clicked Release, and says so on a work item when it shipped against it. */
export async function recordShipped(event: VersionEvent): Promise<void> {
  const caller = eventCaller(event);
  const project = await loadProject(event.projectId, caller);
  const loaded = await load({ projectKey: project.key, versionId: event.versionId, cloudId: event.cloudId }, caller);
  if (loaded.stored.shipped) return;
  const { brief, snapshot } = loaded;
  const actorName = await eventActor(event, caller);
  const open = brief.signals.filter((signal) => signal.effect === "nogo" || signal.effect === "hold");
  const against = brief.verdict !== "clear";
  const shipped: ShippedRecord = {
    versionName: snapshot.release.name,
    projectName: snapshot.project.name,
    verdict: brief.verdict,
    score: brief.score,
    headline: brief.headline,
    open: open.slice(0, 6).map((signal) => signal.title),
    waived: brief.waived.length,
    actorName,
    actorAccountId: event.actorAccountId,
    at: now(),
    components: [...new Set(snapshot.issues.flatMap((issue) => issue.components))].slice(0, 40),
  };
  const openText = shipped.open.length > 0 ? `${shipped.open.join("; ")}.` : brief.headline;
  loaded.stored.shipped = shipped;
  logEvent(loaded.stored, {
    kind: "released",
    title: `Released at ${verdictLabel(brief.verdict)} (${brief.score}/100)`,
    actorName,
    actorAccountId: event.actorAccountId,
    note: against
      ? `Released against the verdict. Open when it shipped: ${openText}`
      : brief.waived.length > 0
        ? `Clear, with ${plural(brief.waived.length, "waiver")} on the record.`
        : brief.headline,
    at: shipped.at,
  });
  await finish(loaded, null);
  const target = against ? commentTarget(snapshot, open[0]) : undefined;
  if (!target) return;
  try {
    await commentOnIssue(
      target,
      [
        `Clearance: ${actorName} released ${snapshot.release.name} at ${verdictLabel(brief.verdict)} (${brief.score}/100), against the verdict.`,
        `Open when it shipped: ${openText}`,
        brief.waived.length > 0 ? `${plural(brief.waived.length, "signal")} had been waived, with reasons on the release desk.` : "",
        "Clearance keeps this on the release record.",
      ].join("\n"),
      { caller: { app: true } },
    );
  } catch (error) {
    console.error("release comment failed", message(error));
  }
}

export async function recordUnshipped(event: VersionEvent): Promise<void> {
  const caller = eventCaller(event);
  const project = await loadProject(event.projectId, caller);
  const stored = await readRelease(project.key, event.versionId);
  if (!stored.shipped) return;
  logEvent(stored, {
    kind: "unreleased",
    title: "Moved back to unreleased",
    actorName: await eventActor(event, caller),
    actorAccountId: event.actorAccountId,
    note: `It had shipped at ${verdictLabel(stored.shipped.verdict)} (${stored.shipped.score}/100) on ${formatWeekday(stored.shipped.at)}. Clearance judges it live again.`,
    at: now(),
  });
  stored.shipped = null;
  await writeRelease(project.key, event.versionId, stored);
}

function eventCaller(event: VersionEvent): Caller {
  return event.actorAccountId ? { accountId: event.actorAccountId } : { app: true };
}

async function eventActor(event: VersionEvent, caller: Caller): Promise<string> {
  if (!event.actorAccountId) return "Jira";
  return (await loadUser(event.actorAccountId, caller))?.name ?? "Someone";
}

const WATCH_PROJECTS = 20;
const WATCH_PER_RUN = 12;
const WATCH_BUDGET_MS = 240_000;

type WatchItem = { projectKey: string; settings: ProjectSettings; caller: Caller; version: VersionSummary; watched?: Watched };

/** The hourly check: re-scores releases due soon in projects that switched it on, least recently checked first, and comments when one got worse. */
export async function watchReleases(cloudId?: string, now = new Date()): Promise<{ checked: number; alerted: number }> {
  const started = Date.now();
  const projects = (await listProjectSettings())
    .filter((entry) => entry.settings.notices.watch && entry.settings.notices.watchAs?.accountId)
    .slice(0, WATCH_PROJECTS);
  if (projects.length === 0) return { checked: 0, alerted: 0 };
  const runs = new Map<string, WatchRun>();
  const items: WatchItem[] = [];
  await Promise.all(
    projects.map(async ({ projectKey, settings }) => {
      const reader = settings.notices.watchAs ?? { name: "the admin who switched it on" };
      const caller = { accountId: reader.accountId };
      const run: WatchRun = { at: now.toISOString(), checked: 0, alerted: 0 };
      runs.set(projectKey, run);
      try {
        for (const version of await loadVersions(projectKey, caller)) {
          if (version.released || version.archived || !dueSoon(version.releaseDate, now)) continue;
          items.push({ projectKey, settings, caller, version, watched: await readWatch(projectKey, version.id) });
        }
      } catch (error) {
        run.error = `Clearance could not read ${projectKey} as ${reader.name}: ${message(error)}`;
      }
    }),
  );
  items.sort((a, b) => (a.watched?.at ?? "").localeCompare(b.watched?.at ?? "") || (a.version.releaseDate ?? "").localeCompare(b.version.releaseDate ?? ""));
  let checked = 0;
  let alerted = 0;
  for (const item of items.slice(0, WATCH_PER_RUN)) {
    if (Date.now() - started > WATCH_BUDGET_MS) break;
    const run = runs.get(item.projectKey) ?? { at: now.toISOString(), checked: 0, alerted: 0 };
    try {
      const told = await watchOne(item, cloudId, now);
      run.checked += 1;
      checked += 1;
      if (told) {
        run.alerted += 1;
        alerted += 1;
      }
    } catch (error) {
      run.error = `${item.version.name}: ${message(error)}`;
      console.error("release watch failed", item.projectKey, item.version.name, message(error));
    }
  }
  await Promise.all([...runs].map(([projectKey, run]) => writeWatchRun(projectKey, run)));
  return { checked, alerted };
}

/** Throws when the comment fails, so the change is still new next hour and gets another try. */
async function watchOne(item: WatchItem, cloudId: string | undefined, now: Date): Promise<boolean> {
  const loaded = await load({ projectKey: item.projectKey, versionId: item.version.id, cloudId }, item.caller);
  const worse = whatGotWorse(freshWatch(item.watched, now), loaded.brief, loaded.snapshot);
  const told = worse ? await alert(loaded, worse, item.settings, now) : false;
  await writeWatch(item.projectKey, item.version.id, watchState(loaded.brief, now.toISOString()));
  await keepShared(loaded);
  return told;
}

/** For reads that do not go through `finish`, so a fresh verdict still reaches JQL and Confluence. */
async function keepShared(loaded: Loaded): Promise<void> {
  const shared = await share(loaded);
  if (!shared.changed) return;
  await updateRelease(loaded.snapshot.project.key, loaded.snapshot.release.id, (stored) => {
    stored.blocking = loaded.stored.blocking;
    stored.published = loaded.stored.published;
  });
  if (shared.blockingMoved) await refreshBlockingQueries().catch((error) => console.error("clearanceBlocking refresh failed", message(error)));
}

/** One comment per change, on the work item behind it: the release's watchers, and each new blocker's owner unless the gate told them today. */
async function alert(loaded: Loaded, worse: Worse, settings: ProjectSettings, now: Date): Promise<boolean> {
  const { brief, snapshot } = loaded;
  const projectKey = snapshot.project.key;
  const versionId = snapshot.release.id;
  const claim = await claimToday(projectKey, versionId, worseSubject(brief, worse), now);
  if (!claim) return false;
  const ownerClaims: string[] = [];
  let causes: ClearStep[];
  try {
    causes = await Promise.all(
      worse.causes.map(async (step) => {
        if (!step.owner?.accountId) return step;
        const owner = await claimToday(projectKey, versionId, `owner:${step.signalId}`, now);
        if (!owner) return { ...step, owner: { name: step.owner.name } };
        ownerClaims.push(owner);
        return step;
      }),
    );
  } catch (error) {
    await releaseClaims([claim, ...ownerClaims]);
    throw error;
  }
  const shown = { ...worse, causes };
  const lines = worseComment({ snapshot, brief, worse: shown, watchers: settings.notices.watchers });
  const people = mentioned(lines);
  const target = noticeTarget(snapshot, causes[0]?.issueKeys ?? worse.lapsed[0]?.issueKeys);
  const what = [...causes.map((step) => step.title), ...worse.lapsed.map((signal) => `${signal.title}, waiver lapsed`)].join("; ");
  let note = `Nobody new to tell. ${what}`;
  if (people.length > 0 && target) {
    try {
      await commentOnIssue(target, lines, { caller: { app: true } });
    } catch (error) {
      await releaseClaims([claim, ...ownerClaims]);
      throw new Error(`Could not comment on ${target}: ${message(error)}`);
    }
    note = `Mentioned ${listNames(people.map((person) => person.name))} on ${target}. ${what}`;
  } else {
    await releaseClaims(ownerClaims);
  }
  await updateRelease(projectKey, versionId, (stored) =>
    logEvent(stored, {
      kind: "alerted",
      title: worse.dropped
        ? `Dropped from ${verdictLabel(worse.before.verdict)} to ${verdictLabel(brief.verdict)} (${brief.score}/100)`
        : `${plural(worse.lapsed.length, "waiver")} lapsed (${verdictLabel(brief.verdict)}, ${brief.score}/100)`,
      actorName: "Clearance",
      note: note.trim(),
      at: now.toISOString(),
    }),
  );
  return people.length > 0 && Boolean(target);
}

/** Releases inside a freeze window and how the freeze sits on each. Runs in Confluence, which has none of the desk's storage. */
export async function freezeImpact(input: { pageId: string; start: string; end: string; versions: string[]; label?: boolean }) {
  let labelled = false;
  if (input.pageId && input.label !== false) {
    try {
      labelled = await ensurePageLabel(input.pageId, "freeze");
      if (labelled) await markFreezePage(input.pageId, true, FREEZE_PROPERTY);
    } catch (error) {
      console.error("labelling the freeze page failed", message(error));
    }
  }
  const wanted = input.versions.map(normalizePhrase);
  const [rows, base] = await Promise.all([listReleases(), siteBase().catch(() => undefined)]);
  const inside = rows.filter(
    (row) =>
      row.releaseDate !== null &&
      row.releaseDate >= input.start &&
      row.releaseDate <= input.end &&
      (wanted.length === 0 || wanted.includes(normalizePhrase(row.versionName))),
  );
  const scored = await Promise.all(inside.slice(0, 6).map((row) => impactRow(row, input.pageId, base)));
  return { ok: true as const, labelled, rows: scored };
}

/**
 * The desk's published verdict when it is fresh and already accounts for this page, waivers included.
 * Otherwise Clearance works the release out here, which sees a freeze page the desk has not read yet but not the desk's waivers.
 */
async function impactRow(row: ReleaseRow, pageId: string, base?: string): Promise<ImpactRow> {
  const shown: ImpactRow = {
    projectKey: row.projectKey,
    versionId: row.versionId,
    versionName: row.versionName,
    releaseDate: row.releaseDate,
    affected: false,
    url: base ? `${base}/projects/${row.projectKey}/versions/${row.versionId}` : undefined,
  };
  const published = await readProjectProperty<PublishedRelease>(row.projectKey, `${RELEASE_PROPERTY}${row.versionId}`).catch(() => undefined);
  const usable = published && published.v === 1 && !published.shipped && Date.now() - Date.parse(published.at) < PUBLISHED_FRESH_MS ? published : undefined;
  const fromDesk = (state = pageId ? usable?.pages[pageId] : undefined): ImpactRow =>
    usable ? { ...shown, verdict: usable.verdict, score: usable.score, state, affected: Boolean(state) } : shown;
  if (usable && (!pageId || usable.pages[pageId])) return fromDesk();
  try {
    const { brief } = await load({ projectKey: row.projectKey, versionId: row.versionId });
    const state = pageId ? pageStates(brief)[pageId] : undefined;
    if (!state && usable) return fromDesk();
    return { ...shown, verdict: brief.verdict, score: brief.score, state, affected: Boolean(state) };
  } catch {
    return fromDesk();
  }
}

/** The banner on a page labelled freeze: which releases this freeze is holding, read the same way the freeze block reads them. */
export async function freezeBanner(pageId: string): Promise<{ ok: true; banner: BannerCopy }> {
  const page = await loadPage(pageId);
  const windows = freezeWindows(page, new Date().getUTCFullYear());
  const impacts = await Promise.all(
    windows.slice(0, 3).map((window) => freezeImpact({ pageId, start: window.start, end: window.end, versions: window.versions, label: false })),
  );
  return { ok: true, banner: bannerCopy(windows, impacts.flatMap((impact) => impact.rows)) };
}

/** Follows the freeze label, so the banner shows on exactly the pages labelled freeze. */
export async function syncFreezeLabel(event: { added: boolean; label?: string; pageId?: string; type?: string }): Promise<boolean> {
  if (event.label?.toLowerCase() !== "freeze" || !event.pageId || (event.type && event.type !== "page")) return false;
  return markFreezePage(event.pageId, event.added, FREEZE_PROPERTY);
}

/** Marks pages labelled freeze before Clearance watched the label. */
export async function backfillFreezePages(): Promise<{ marked: number; failed: number }> {
  const ids = await freezePageIds(100);
  let marked = 0;
  let failed = 0;
  for (let index = 0; index < ids.length; index += 10) {
    const results = await Promise.allSettled(ids.slice(index, index + 10).map((id) => markFreezePage(id, true, FREEZE_PROPERTY)));
    for (const result of results) {
      if (result.status === "rejected") failed += 1;
      else if (result.value) marked += 1;
    }
  }
  return { marked, failed };
}

export async function settingsView(projectKey: string): Promise<SettingsView> {
  const [project, settings, canEdit, spaces, projects, watching] = await Promise.all([
    loadProject(projectKey),
    readSettings(projectKey),
    canAdministerProject(projectKey),
    loadSpaces(),
    loadProjects().catch(() => []),
    readWatchRun(projectKey),
  ]);
  return {
    ok: true,
    projectKey: project.key,
    projectName: project.name,
    canEdit,
    settings,
    spaces,
    projects: projects.filter((item) => item.key !== project.key).map(({ key, name }) => ({ key, name })),
    watching: watching ?? null,
  };
}

/** The hourly check keeps reading as whoever switched it on; the browser never chooses that account. */
export async function saveSettings(projectKey: string, input: Partial<ProjectSettings>, me: Person): Promise<SettingsView> {
  if (!(await canAdministerProject(projectKey))) {
    throw new UserError(`Only ${projectKey} project admins and Jira admins can change Clearance settings.`);
  }
  const clean = cleanSettings(input);
  const previous = await readSettings(projectKey);
  const resolve = async (person: Person) => (person.accountId ? ((await loadUser(person.accountId)) ?? person) : person);
  const roles = await Promise.all(clean.roles.map(async (role) => (role.person ? { ...role, person: await resolve(role.person) } : role)));
  const watchers = await Promise.all(clean.notices.watchers.map(resolve));
  const keep = previous.notices.watch && previous.notices.watchAs?.accountId ? previous.notices.watchAs : undefined;
  const watchAs = clean.notices.watch ? (keep ?? me) : undefined;
  await writeSettings(projectKey, { ...clean, roles, notices: { ...clean.notices, watchers, watchAs } });
  return settingsView(projectKey);
}

export async function gateView(revealed?: { id: string; token: string }): Promise<GateView> {
  const [canEdit, legacy, named, url, projects] = await Promise.all([
    hasPermission("ADMINISTER"),
    readGate(),
    listTokens(),
    webTrigger.getUrl("deploy-gate").catch(() => null),
    loadProjects().catch(() => []),
  ]);
  const uses = await readTokenUses([...(legacy ? [DEFAULT_TOKEN] : []), ...named.map((token) => token.id)]);
  const tokens: GateView["tokens"] = [
    ...(legacy
      ? [{ id: DEFAULT_TOKEN, name: "Default", projects: [], createdBy: legacy.name, createdAt: legacy.createdAt, hint: `${legacy.token.slice(0, 8)}…`, lastUsed: uses[DEFAULT_TOKEN] }]
      : []),
    ...named.map((token) => ({
      id: token.id,
      name: token.name,
      projects: token.projects,
      createdBy: token.createdBy.name,
      createdAt: token.createdAt,
      hint: `clr_${token.id}.…`,
      lastUsed: uses[token.id],
    })),
  ];
  return {
    ok: true,
    canEdit,
    url,
    configured: tokens.length > 0,
    tokens,
    limit: TOKEN_LIMIT,
    projects: projects.map((project) => ({ key: project.key, name: project.name })),
    revealed: canEdit ? revealed : undefined,
  };
}

/** A named CI token, limited to some projects or none. Checks run with the Jira access of the admin who created it. */
export async function createGateToken(me: Person, input: { name: unknown; projects: unknown }): Promise<GateView> {
  if (!(await hasPermission("ADMINISTER"))) throw new UserError("Only Jira admins can create CI tokens.");
  if (!me.accountId) throw new UserError("Clearance could not tell who you are.");
  const name = tokenName(input.name);
  if (typeof name !== "string") throw new UserError(name.error);
  try {
    const { record, token } = await createToken({ name, projects: tokenProjects(input.projects), createdBy: { name: me.name, accountId: me.accountId } });
    return gateView({ id: record.id, token });
  } catch (error) {
    throw new UserError(message(error));
  }
}

/** A Confluence page with everything Clearance recorded in a date range. Jira admins only, and only projects they can see. */
export async function writeAudit(me: Person, input: { from: string; to: string; spaceKey: string }): Promise<{ ok: true; url?: string; title: string }> {
  if (!(await hasPermission("ADMINISTER"))) throw new UserError("Only Jira admins can write the audit page.");
  const range = auditRange(input.from, input.to);
  if ("error" in range) throw new UserError(range.error);
  const spaceKey = input.spaceKey.trim();
  if (!/^[A-Za-z0-9~][A-Za-z0-9_~-]{0,254}$/.test(spaceKey)) throw new UserError("Pick the Confluence space for the audit page.");
  const [records, projects] = await Promise.all([listReleaseRecords(), loadProjects().catch(() => [])]);
  const visible = new Set(projects.map((project) => project.key));
  const mine = records.filter((record) => visible.has(record.projectKey));
  const names = new Map<string, string>();
  await Promise.all(
    [...new Set(mine.map((record) => record.projectKey))].slice(0, 30).map(async (projectKey) => {
      for (const version of await loadVersions(projectKey).catch(() => [])) names.set(`${projectKey}:${version.id}`, version.name);
    }),
  );
  const releases = mine.map((record) => ({
    projectKey: record.projectKey,
    versionId: record.versionId,
    versionName:
      record.release.shipped?.versionName ??
      names.get(`${record.projectKey}:${record.versionId}`) ??
      record.release.blocking?.versionName ??
      `version ${record.versionId}`,
    history: record.release.history,
    shipped: record.release.shipped,
  }));
  const at = now();
  const title = auditTitle(range, at);
  try {
    return { ok: true, url: await createRecordPage(spaceKey, title, auditBody(range, releases, { at, by: me.name })), title };
  } catch (error) {
    throw new UserError(message(error));
  }
}

export async function revokeGateToken(id: string): Promise<GateView> {
  if (!(await hasPermission("ADMINISTER"))) throw new UserError("Only Jira admins can revoke CI tokens.");
  if (!/^(default|[0-9a-f]{8})$/.test(id)) throw new UserError("That is not a Clearance token.");
  await revokeToken(id);
  return gateView();
}

export async function health(): Promise<HealthCheck[]> {
  const [projects, legacy, named, incidents, pages] = await Promise.all([
    loadProjects().catch(() => []),
    readGate(),
    listTokens(),
    issueTypeExists("Incident"),
    countLabelledPages(["decision", "freeze"]),
  ]);
  const tokenCount = named.length + (legacy ? 1 : 0);
  const rows = await listReleases().catch(() => []);
  return [
    {
      id: "releases",
      label: "Unreleased fix versions",
      ok: rows.length > 0,
      detail: rows.length > 0
        ? `${rows.length} across ${new Set(rows.map((row) => row.projectKey)).size} of ${projects.length} projects.`
        : "Create a fix version in a project and add work items to it.",
    },
    {
      id: "pages",
      label: "Confluence decision and freeze pages",
      ok: pages > 0,
      detail: pages > 0
        ? `${pages} page${pages === 1 ? "" : "s"} labelled decision or freeze.`
        : "Label a Confluence page decision or freeze, or add a Clearance freeze block to it.",
    },
    {
      id: "incidents",
      label: "Incident work type",
      ok: incidents,
      detail: incidents ? "Open incidents on touched components will count." : "No Incident work type. Pick another type in project settings.",
    },
    {
      id: "gate",
      label: "Deploy gate",
      ok: tokenCount > 0,
      detail: tokenCount > 0 ? `${plural(tokenCount, "CI token")} can ask the gate.` : "Create a CI token so pipelines can ask Clearance before they deploy.",
    },
  ];
}

async function canAdministerProject(projectKey: string): Promise<boolean> {
  const [project, site] = await Promise.all([hasPermission("ADMINISTER_PROJECTS", projectKey), hasPermission("ADMINISTER")]);
  return project || site;
}

function refresh(loaded: Loaded): void {
  loaded.snapshot.acknowledgements = applySignOffs(loaded.base, loaded.settings.roles, loaded.stored.signOffs);
  loaded.brief = assess(loaded.snapshot, loaded.stored.waivers, {
    lateScopeHours: loaded.settings.lateScopeHours,
    incomplete: incompleteCopy(loaded.coverage),
  });
}

function incompleteCopy(coverage: ReadCoverage): string | undefined {
  const missed: string[] = [];
  if (coverage.issues) missed.push("only the first 200 work items in this version");
  if (coverage.incidents) missed.push("only the first 200 incidents");
  if (coverage.pages) missed.push("only the first 50 labelled Confluence pages");
  if (coverage.graph) missed.push("goals, pull requests, and deployments for only some of the work");
  if (missed.length === 0) return undefined;
  return `Clearance read ${missed.join(", ")}. Anything past that limit is missing from this brief, so the release stays on hold until the read is complete.`;
}

async function finish(loaded: Loaded, me: Person | null, comment?: string, changed = true): Promise<DeskView> {
  refresh(loaded);
  const digests = rollDigests(loaded.stored.digests, digest(loaded.brief));
  const rolled = digests !== loaded.stored.digests;
  loaded.stored.digests = digests;
  const shared = await share(loaded);
  if (changed || rolled || shared.changed) await writeRelease(loaded.snapshot.project.key, loaded.snapshot.release.id, loaded.stored);
  if (shared.blockingMoved) await refreshBlockingQueries().catch((error) => console.error("clearanceBlocking refresh failed", message(error)));
  return present(loaded, me, await granted(loaded, me), comment);
}

function present(loaded: Loaded, me: Person | null, can: Granted, comment?: string): DeskView {
  const desk = presentDesk({
    snapshot: loaded.snapshot,
    brief: loaded.brief,
    stored: loaded.stored,
    sources: loaded.sources,
    notes: loaded.notes,
    recordSpace: loaded.settings.recordSpace || loaded.sources.decisionSpace || "",
    waiverPolicy: loaded.settings.waiverPolicy,
    filePolicy: loaded.settings.filePolicy,
    granted: can,
    me,
    comment,
  });
  // the website draws the brief from the snapshot too (its work items, pipeline, and dates); the Jira screens do not need it
  return actingAccountId() ? { ...desk, snapshot: loaded.snapshot } : desk;
}

type Granted = { waive: boolean; file: boolean };

/** Whether this person holds the Clearance permissions the project's policies ask for. Jira is asked only when a policy needs one. */
async function granted(loaded: Loaded, me: Person | null): Promise<Granted> {
  const wants = { waive: loaded.settings.waiverPolicy === "permission", file: loaded.settings.filePolicy === "permission" };
  if (!me || (!wants.waive && !wants.file)) return { waive: true, file: true };
  const keys = { waive: wants.waive ? extensionKey(WAIVE_PERMISSION) : undefined, file: wants.file ? extensionKey(FILE_PERMISSION) : undefined };
  const held = await projectPermissions(
    loaded.snapshot.project.key,
    [keys.waive, keys.file].filter((key): key is string => Boolean(key)),
  );
  return {
    waive: !wants.waive || Boolean(keys.waive && held[keys.waive]),
    file: !wants.file || Boolean(keys.file && held[keys.file]),
  };
}

/**
 * Keeps what other places read about this release in step with the brief: the work items `clearanceBlocking()` returns,
 * and the verdict a Confluence freeze page shows. Neither can fail the action that triggered it.
 */
async function share(loaded: Loaded): Promise<{ changed: boolean; blockingMoved: boolean }> {
  const { stored, snapshot, brief } = loaded;
  const at = now();
  const shipped = Boolean(stored.shipped);
  const blocking = blockingSet(brief, snapshot, at, shipped);
  const blockingMoved = !sameBlocking(stored.blocking, blocking);
  if (blockingMoved) stored.blocking = blocking;
  const release = publishedRelease(brief, snapshot, at, shipped);
  const print = publishPrint(release);
  const due = stored.published?.print !== print || Date.now() - Date.parse(stored.published.at) > REPUBLISH_MS;
  if (!due) return { changed: blockingMoved, blockingMoved };
  try {
    await setProjectProperty(snapshot.project.key, `${RELEASE_PROPERTY}${snapshot.release.id}`, release);
  } catch (error) {
    console.error("publishing the verdict failed", message(error));
  }
  stored.published = { print, at };
  return { changed: true, blockingMoved };
}

/** Brings Jira's stored `clearanceBlocking()` results up to date, so saved filters and boards see the change without waiting for Jira to ask again. */
export async function refreshBlockingQueries(): Promise<number> {
  const key = extensionKey(BLOCKING_FUNCTION);
  if (!key) return 0;
  const stored = await listPrecomputations(key);
  if (stored.length === 0) return 0;
  const rows = await listSummaries();
  const updates = stored.flatMap((item) => {
    const wanted = blockingArguments(item.arguments);
    if ("error" in wanted) return [];
    const value = blockingJql(blockingIds(rows, wanted), item.operator === "not in");
    return value === item.value ? [] : [{ id: item.id, value }];
  });
  await updatePrecomputations(updates);
  return updates.length;
}

/** What `issue in clearanceBlocking()` stands for right now. */
export async function blockingQuery(values: unknown[], operator?: string): Promise<{ jql: string } | { error: string }> {
  const wanted = blockingArguments(values);
  if ("error" in wanted) return wanted;
  return { jql: blockingJql(blockingIds(await listSummaries(), wanted), operator === "not in") };
}

function openSignal(loaded: Loaded, signalId: string): Signal {
  const signal = loaded.brief.signals.find((item) => item.id === signalId);
  if (!signal) throw new UserError("That signal is not open on the brief any more. Refresh and try again.");
  if (signal.effect === "support") throw new UserError("That signal is in your favor; there is nothing to waive.");
  return signal;
}

function commentTarget(snapshot: Snapshot, signal?: Signal): string | undefined {
  return noticeTarget(snapshot, signal?.issueKeys);
}

function requireReason(value: string, label: string): string {
  const text = (value ?? "").trim();
  if (text.length < MIN_WAIVER_REASON) throw new UserError(`${label} needs at least ${MIN_WAIVER_REASON} characters.`);
  return text;
}

function actor(me: Person) {
  return { actorName: me.name, actorAccountId: me.accountId };
}

function now(): string {
  return new Date().toISOString();
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : "Request failed";
}
