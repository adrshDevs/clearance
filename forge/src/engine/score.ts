import { effectLabel, formatCivil, listKeys, verdictLabel } from "./format";
import { daysUntilRelease, hoursSince, samePerson } from "./parse";
import type {
  Acknowledgement,
  Brief,
  Decision,
  Effect,
  FilePolicy,
  Incident,
  Issue,
  LapsedSignal,
  Person,
  Signal,
  Snapshot,
  Verdict,
  Waiver,
  WaiverPolicy,
  WaivedSignal,
} from "./types";
import { MIN_WAIVER_REASON } from "./types";

const EFFECT_ORDER: Record<Effect, number> = {
  nogo: 0,
  hold: 1,
  watch: 2,
  support: 3,
};

const ACK_LABELS = ["security-review", "ack-security", "ack-oncall", "ack-support"];
const DEFAULT_LATE_SCOPE_HOURS = 48;

export type AssessOptions = {
  /** Unfinished work added inside this window is a hold. 0 turns the rule off. Defaults to 48. */
  lateScopeHours?: number;
  /** When set, the read was partial and the release cannot come back Clear. */
  incomplete?: string;
};

export function assess(snapshot: Snapshot, waivers: Waiver[] = [], options: AssessOptions = {}): Brief {
  const raw = collect(snapshot, options);
  const waiverById = new Map<string, Waiver>();
  for (const waiver of waivers) {
    if (waiverApplies(waiver)) waiverById.set(waiver.signalId, waiver);
  }

  const active: Signal[] = [];
  const waived: WaivedSignal[] = [];
  const lapsed: LapsedSignal[] = [];
  for (const signal of raw) {
    const waiver = waiverById.get(signal.id);
    if (!waiver) {
      active.push(signal);
    } else if (worsened(signal, waiver)) {
      active.push(signal);
      lapsed.push({ ...signal, waiver, lapse: lapseCopy(signal, waiver) });
    } else {
      waived.push({ ...signal, waiver });
    }
  }

  for (const item of waived) {
    if (item.owner && !isOwner(item.waiver, item.owner)) {
      active.push(outsideOwnerSignal(item));
    }
  }

  active.sort(compareSignals);

  const { score, verdict } = verdictFor(active);
  const contestedIssueKeys = [
    ...new Set(
      active
        .filter((signal) => signal.effect === "nogo" || signal.effect === "hold")
        .flatMap((signal) => signal.issueKeys),
    ),
  ];
  const quietIssueCount = snapshot.issues.filter(
    (issue) => !contestedIssueKeys.includes(issue.key),
  ).length;

  return {
    project: snapshot.project,
    release: snapshot.release,
    ci: snapshot.ci,
    generatedAt: snapshot.generatedAt,
    verdict,
    score,
    headline: headline(verdict, snapshot, active),
    signals: active,
    waived,
    lapsed,
    counts: {
      nogo: active.filter((signal) => signal.effect === "nogo").length,
      hold: active.filter((signal) => signal.effect === "hold").length,
      watch: active.filter((signal) => signal.effect === "watch").length,
      support: active.filter((signal) => signal.effect === "support").length,
    },
    contestedIssueKeys,
    issueCount: snapshot.issues.length,
    quietIssueCount,
    actions: [
      ...new Set(
        active
          .filter((signal) => signal.effect === "nogo" || signal.effect === "hold")
          .map((signal) => signal.action)
          .filter(Boolean),
      ),
    ],
  };
}

export function waiverApplies(waiver: Waiver): boolean {
  return waiver.reason.trim().length >= MIN_WAIVER_REASON && waiver.actorName.trim().length >= 2;
}

export function verdictFor(signals: Signal[]): { score: number; verdict: Verdict } {
  const deducted = signals.reduce((sum, signal) => sum + signal.points, 0);
  const hasNogo = signals.some((signal) => signal.effect === "nogo");
  const hasHold = signals.some((signal) => signal.effect === "hold");
  let score = 100 - deducted;
  if (hasNogo) score = Math.min(score, 49);
  else if (hasHold) score = Math.min(score, 79);
  if (hasNogo) score = Math.max(score, 8);
  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, verdict: hasNogo ? "nogo" : hasHold || score < 70 ? "hold" : "clear" };
}

export function isOwner(actor: { actorName: string; actorAccountId?: string }, owner: Person): boolean {
  if (owner.accountId && actor.actorAccountId) return owner.accountId === actor.actorAccountId;
  return samePerson(actor.actorName, owner.name);
}

/**
 * A sentence when this person may not waive the signal, or null when they may. The person named on a signal can always waive it.
 * `granted` is whether they hold the "Waive Clearance signals" project permission, which only the `permission` policy asks for.
 */
export function whyWaiveIsBlocked(
  policy: WaiverPolicy,
  owner: Person | undefined,
  actor: { actorName: string; actorAccountId?: string },
  granted = false,
): string | null {
  if (owner && isOwner(actor, owner)) return null;
  if (policy === "owners" && owner) return `Only ${owner.name} can waive this. Ask them instead.`;
  if (policy === "permission" && !granted) {
    return owner
      ? `Only ${owner.name}, or someone with the Waive Clearance signals permission in this project, can waive this. Ask ${owner.name} instead.`
      : "Waiving needs the Waive Clearance signals permission in this project. A project admin can grant it in the project's permission scheme.";
  }
  return null;
}

/** A sentence when this person may not file the verdict, or null when they may. */
export function whyFileIsBlocked(policy: FilePolicy, granted: boolean): string | null {
  if (policy !== "permission" || granted) return null;
  return "Filing a verdict needs the File Clearance verdicts permission in this project. A project admin can grant it in the project's permission scheme.";
}

/** A sentence when Clearance cannot notify this person, or null when a Jira mention will reach them. */
export function whyAskIsBlocked(owner: Person): string | null {
  if (owner.accountId) return null;
  return `${owner.name} has no Jira account on this site, so Clearance cannot notify them. Name a Jira user on the freeze or the sign-off, or waive it yourself.`;
}

function clampLateScope(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_LATE_SCOPE_HOURS;
  return Math.max(0, Math.min(24 * 14, Math.round(value)));
}

function lateScopeTitle(key: string, hours: number): string {
  if (hours === 48) return `${key} landed in the last two days`;
  if (hours % 24 === 0) {
    const days = hours / 24;
    return `${key} landed in the last ${days === 1 ? "day" : `${days} days`}`;
  }
  return `${key} landed in the last ${hours === 1 ? "hour" : `${hours} hours`}`;
}

function worsened(signal: Signal, waiver: Waiver): boolean {
  if (!waiver.effect) return false;
  const now = EFFECT_ORDER[signal.effect];
  const then = EFFECT_ORDER[waiver.effect];
  if (now !== then) return now < then;
  return typeof waiver.points === "number" && signal.points > waiver.points;
}

function lapseCopy(signal: Signal, waiver: Waiver): string {
  const then = waiver.effect ? effectLabel(waiver.effect) : "a smaller risk";
  return `${waiver.actorName} waived this as ${then} on ${formatCivil(waiver.at)}. It is now ${effectLabel(signal.effect)}, so that waiver no longer applies.`;
}

function collect(snapshot: Snapshot, options: AssessOptions): Signal[] {
  const signals: Signal[] = [];
  const days = daysUntilRelease(snapshot.generatedAt, snapshot.release.releaseDate);
  const openIssues = snapshot.issues.filter((issue) => issue.statusCategory !== "done");

  if (snapshot.issues.length === 0) {
    signals.push({
      id: "empty-scope",
      effect: "hold",
      points: 8,
      rule: "empty-scope",
      title: "Nothing is in this version",
      detail: `${snapshot.release.name} has no work items. Tagging it would publish an empty release.`,
      action: "Add the work that is actually shipping, or archive the version.",
      sourceLabel: "Jira · versions",
      issueKeys: [],
    });
  }

  if (snapshot.ci.status === "red") {
    signals.push({
      id: "ci-red",
      effect: "nogo",
      points: 25,
      rule: "ci",
      title: `${snapshot.ci.pipeline ?? "The pipeline"} is red`,
      detail:
        snapshot.ci.detail ??
        "A deployment linked to this version failed or was rolled back.",
      action: "Fix the pipeline before treating the rest of this brief as the blocker.",
      sourceLabel: `Pipeline · ${snapshot.ci.pipeline ?? "unlinked"}`,
      issueKeys: [],
    });
  } else if (snapshot.ci.status === "unknown") {
    signals.push({
      id: "ci-unknown",
      effect: "watch",
      points: 2,
      rule: "ci",
      title: "No deployment is linked",
      detail:
        snapshot.ci.detail ??
        "Clearance could not see a successful or failed deployment for this version.",
      action: "Connect the pipeline, or confirm the build by hand.",
      sourceLabel: "Pipeline",
      issueKeys: [],
    });
  }

  for (const issue of openIssues) {
    if (issue.priority === "Blocker") {
      signals.push({
        id: `blocker:${issue.key}`,
        effect: "nogo",
        points: 22,
        rule: "blocker",
        title: `${issue.key} is an open blocker`,
        detail: `${issue.key} is ${issue.statusName}: ${issue.summary}`,
        action: `Finish ${issue.key}, or take it out of ${snapshot.release.name}.`,
        sourceLabel: `Jira · ${issue.key}`,
        url: issue.url,
        issueKeys: [issue.key],
        owner: issue.assignee ?? undefined,
      });
    } else if (issue.priority === "Critical") {
      signals.push({
        id: `critical:${issue.key}`,
        effect: "hold",
        points: 8,
        rule: "critical",
        title: `${issue.key} is still Critical`,
        detail: `${issue.key} is ${issue.statusName}: ${issue.summary}`,
        action: `Finish ${issue.key}, or pull it from ${snapshot.release.name}.`,
        sourceLabel: `Jira · ${issue.key}`,
        url: issue.url,
        issueKeys: [issue.key],
      });
    }
  }

  for (const issue of openIssues) {
    for (const blocker of issue.blockedBy) {
      if (blocker.done) continue;
      signals.push({
        id: `blocked:${issue.key}:${blocker.key}`,
        effect: "hold",
        points: 6,
        rule: "blocked",
        title: `${issue.key} is blocked by ${blocker.key}`,
        detail: `${blocker.key} is still open${blocker.summary ? `: ${blocker.summary}` : ""}.`,
        action: `Clear ${blocker.key} before ${issue.key} can ship in this version.`,
        sourceLabel: `Jira · ${issue.key}`,
        issueKeys: [issue.key, blocker.key],
      });
    }
  }

  for (const decision of snapshot.decisions) {
    const signal = decisionSignal(snapshot, decision, openIssues, days);
    if (signal) signals.push(signal);
  }

  for (const incident of snapshot.incidents) {
    const signal = incidentSignal(snapshot, incident);
    if (signal) signals.push(signal);
  }

  for (const acknowledgement of snapshot.acknowledgements) {
    const signal = acknowledgementSignal(snapshot, acknowledgement, days);
    if (signal) signals.push(signal);
  }

  for (const issue of openIssues) {
    if (issue.assignee) continue;
    if (issue.labels.some((label) => ACK_LABELS.includes(label))) continue;
    if (days !== null && days > 45) continue;
    const soon = days !== null && days <= 14;
    signals.push({
      id: `unowned:${issue.key}`,
      effect: soon ? "hold" : "watch",
      points: soon ? 6 : 4,
      rule: "unowned",
      title: `${issue.key} has no assignee`,
      detail: `${issue.key} is ${issue.statusName}: ${issue.summary}`,
      action: soon
        ? `Name an owner for ${issue.key} before this release date.`
        : `Name an owner for ${issue.key} while the release is still a few weeks out.`,
      sourceLabel: `Jira · ${issue.key}`,
      url: issue.url,
      issueKeys: [issue.key],
    });
  }

  const lateScopeHours = clampLateScope(options.lateScopeHours);
  if (lateScopeHours > 0) {
    for (const issue of openIssues) {
      const age = hoursSince(snapshot.generatedAt, issue.created);
      if (age === null || age < 0 || age > lateScopeHours) continue;
      const rounded = Math.max(1, Math.round(age));
      signals.push({
        id: `late:${issue.key}`,
        effect: "hold",
        points: 6,
        rule: "late-scope",
        title: lateScopeTitle(issue.key, lateScopeHours),
        detail: `${issue.key} was added ${rounded} ${rounded === 1 ? "hour" : "hours"} ago and is still ${issue.statusName}: ${issue.summary}`,
        action: `Move ${issue.key} to a later version, or finish it before you tag this one.`,
        sourceLabel: `Jira · ${issue.key}`,
        url: issue.url,
        issueKeys: [issue.key],
      });
    }
  }

  if (options.incomplete) {
    signals.push({
      id: "incomplete",
      effect: "hold",
      points: 8,
      rule: "incomplete",
      title: "Clearance did not read the whole release",
      detail: options.incomplete,
      action: "Shrink the version or the set of labelled pages until the read is complete. Waive this only if you have checked what was left out.",
      sourceLabel: "Clearance",
      issueKeys: [],
    });
  }

  const prBudget = { left: 10 };
  for (const pullRequest of snapshot.pullRequests) {
    const signal = pullRequestSignal(snapshot, pullRequest, days, prBudget);
    if (signal) signals.push(signal);
  }

  const goalsLinked = snapshot.issues.some((issue) => issue.goalIds.length > 0);
  if (goalsLinked) {
    for (const issue of openIssues) {
      if (issue.goalIds.length > 0) continue;
      const titled = snapshot.goals
        .filter((goal) => snapshot.issues.some((item) => item.goalIds.includes(goal.id)))
        .map((goal) => `“${goal.title}”`);
      signals.push({
        id: `goal-drift:${issue.key}`,
        effect: "watch",
        points: 4,
        rule: "goal-drift",
        title: `${issue.key} is not linked to a goal`,
        detail:
          titled.length > 0
            ? `${issue.key} (${issue.summary}) sits in a version whose other work serves ${titled.join(", ")}.`
            : `${issue.key} has no goal, while other work in ${snapshot.release.name} does.`,
        action: `Link ${issue.key} to the goal this version serves, or take it out.`,
        sourceLabel: `Jira · ${issue.key}`,
        url: issue.url,
        issueKeys: [issue.key],
      });
    }
  }

  for (const goal of snapshot.goals) {
    if (goal.status !== "dropped") continue;
    for (const issue of openIssues.filter((item) => item.goalIds.includes(goal.id))) {
      signals.push({
        id: `goal-dropped:${issue.key}:${goal.id}`,
        effect: "hold",
        points: 10,
        rule: "goal-dropped",
        title: `${issue.key} still serves a dropped goal`,
        detail: `“${goal.title}” is dropped, and ${issue.key} is still ${issue.statusName}.`,
        action: `Stop ${issue.key}, or point it at a goal the team still means.`,
        sourceLabel: `Goal · ${goal.title}`,
        url: goal.url,
        issueKeys: [issue.key],
        owner: goal.owner,
      });
    }
  }

  for (const goal of snapshot.goals.filter((item) => item.status === "on-track")) {
    const keys = snapshot.issues.filter((issue) => issue.goalIds.includes(goal.id)).map((issue) => issue.key);
    if (keys.length === 0) continue;
    signals.push({
      id: `goal-support:${goal.id}`,
      effect: "support",
      points: 0,
      rule: "goal-support",
      title: `This version still serves “${goal.title}”`,
      detail: `${listKeys(keys)} ${keys.length === 1 ? "is" : "are"} linked to that goal${goal.owner ? `, owned by ${goal.owner.name}` : ""}.`,
      action: "",
      sourceLabel: `Goal · ${goal.title}`,
      url: goal.url,
      issueKeys: keys,
      owner: goal.owner,
    });
  }

  for (const miss of snapshot.history) {
    const ageHours = hoursSince(snapshot.generatedAt, miss.when);
    if (ageHours !== null && ageHours / 24 > 30 * 18) continue;
    const overlap = touching(openIssues, miss.components);
    if (overlap.length === 0) continue;
    signals.push({
      id: `past:${miss.id}`,
      effect: "watch",
      points: 3,
      rule: "past-miss",
      title: `This rhymes with “${miss.title}”`,
      detail: `${miss.summary} That was ${formatCivil(miss.when)}, on ${miss.components.join(", ")}. ${listKeys(overlap.map((issue) => issue.key))} ${overlap.length === 1 ? "is" : "are"} not done.`,
      action: "Read that miss before shipping another change on the same component.",
      sourceLabel: `History · ${miss.title}`,
      url: miss.url,
      issueKeys: overlap.map((issue) => issue.key),
    });
  }

  return signals;
}

function decisionSignal(
  snapshot: Snapshot,
  decision: Decision,
  openIssues: Issue[],
  days: number | null,
): Signal | null {
  if (decision.status === "superseded") return null;
  const matched = touching(snapshot.issues, decision.appliesToComponents);
  const openMatched = touching(openIssues, decision.appliesToComponents);
  const keys = preferOpen(matched, openMatched).map((issue) => issue.key);

  if (decision.kind === "freeze" && decision.status === "accepted") {
    const where = windowState(snapshot.release.releaseDate, decision.window);
    if (where === "outside" || where === "none") return null;
    if (decision.appliesToComponents.length > 0 && matched.length === 0) return null;
    const named = keys.length > 0 ? keys : snapshot.issues.map((issue) => issue.key);
    const undated = where === "undated";
    return {
      id: `freeze:${decision.id}`,
      effect: undated ? "hold" : "nogo",
      points: undated ? 8 : 20,
      rule: "freeze",
      title: undated
        ? `Accepted freeze may cover ${snapshot.release.name}`
        : "Accepted freeze covers this release",
      detail: undated
        ? `${decision.owner.name} accepted “${decision.title}”. ${snapshot.release.name} has no release date, so Clearance cannot tell whether it sits inside ${windowCopy(decision)}.`
        : `${decision.owner.name} accepted “${decision.title}” (${windowCopy(decision)}). ${listKeys(named)} touch ${componentCopy(decision)}, and ${formatCivil(snapshot.release.releaseDate ?? "")} sits inside the window.`,
      action: `Move ${listKeys(named)} out of ${snapshot.release.name}, or ask ${decision.owner.name} to waive this freeze in writing.`,
      sourceLabel: `Confluence · ${decision.title}`,
      url: decision.url,
      issueKeys: named,
      owner: decision.owner,
    };
  }

  if (
    (decision.kind === "approval" || decision.kind === "note") &&
    decision.status === "accepted"
  ) {
    if (decision.kind === "note" && decision.appliesToComponents.length === 0) return null;
    if (decision.appliesToComponents.length > 0 && matched.length === 0) return null;
    return {
      id: `approval:${decision.id}`,
      effect: "support",
      points: 0,
      rule: "approval",
      title: `${decision.owner.name} accepted “${decision.title}”`,
      detail: decision.summary,
      action: "",
      sourceLabel: `Confluence · ${decision.title}`,
      url: decision.url,
      issueKeys: matched.map((issue) => issue.key),
      owner: decision.owner,
    };
  }

  if (openMatched.length === 0 && decision.appliesToComponents.length > 0) return null;

  const proposed = decision.status === "proposed";
  const constraint = decision.kind === "constraint" && decision.status === "accepted";
  if (!proposed && !constraint && decision.kind !== "freeze") return null;
  if (decision.kind === "freeze" && decision.status === "proposed") {
    return {
      id: `freeze:${decision.id}`,
      effect: "hold",
      points: 8,
      rule: "freeze-proposed",
      title: `Freeze is only proposed: ${decision.title}`,
      detail: `${decision.owner.name} has not accepted it yet. ${decision.summary}`,
      action: `Get a yes or a no from ${decision.owner.name} before you tag ${snapshot.release.name}.`,
      sourceLabel: `Confluence · ${decision.title}`,
      url: decision.url,
      issueKeys: keys,
      owner: decision.owner,
    };
  }

  const effect: Effect =
    constraint ? "hold" : days === null || days <= 30 ? "hold" : "watch";
  return {
    id: `decision:${decision.id}`,
    effect,
    points: effect === "hold" ? 8 : 3,
    rule: constraint ? "constraint" : "decision-proposed",
    title: constraint
      ? `Accepted constraint covers open work`
      : `Decision still proposed: ${decision.title}`,
    detail: `${decision.owner.name} ${constraint ? "accepted" : "has not accepted"} “${decision.title}”. ${listKeys(openMatched.map((issue) => issue.key))} ${openMatched.length === 1 ? "is" : "are"} still open${decision.appliesToComponents.length ? ` in ${decision.appliesToComponents.join(", ")}` : ""}. ${decision.summary}`,
    action: constraint
      ? `Change the work so it fits “${decision.title}”, or ask ${decision.owner.name} to waive it.`
      : `Get ${decision.owner.name} to accept it, or take the work out of ${snapshot.release.name}.`,
    sourceLabel: `Confluence · ${decision.title}`,
    url: decision.url,
    issueKeys: openMatched.map((issue) => issue.key),
    owner: decision.owner,
  };
}

function incidentSignal(snapshot: Snapshot, incident: Incident): Signal | null {
  if (incident.status === "resolved") return null;
  const overlap = touching(snapshot.issues, incident.components);
  const applies =
    incident.inRelease === true ||
    (incident.components.length > 0 && overlap.length > 0);
  if (!applies) return null;
  const named = (overlap.length > 0 ? overlap : snapshot.issues).map((issue) => issue.key);
  const effect: Effect =
    incident.severity === "sev-1" ? "nogo" : incident.severity === "sev-2" ? "hold" : "watch";
  const points = effect === "nogo" ? 22 : effect === "hold" ? 10 : 4;
  return {
    id: `incident:${incident.key}`,
    effect,
    points,
    rule: "incident",
    title: `${incident.key} is still ${incident.status} (${incident.severity})`,
    detail: `${incident.summary}. ${snapshot.release.name} includes ${incident.components.join(", ") || "this incident"}${named.length ? ` via ${listKeys(named)}` : ""}.`,
    action:
      effect === "watch"
        ? `Keep ${incident.key} visible. It does not block this version on its own.`
        : `Resolve ${incident.key}, or waive it only if this release does not make it worse.`,
    sourceLabel: `Incident · ${incident.key}`,
    url: incident.url,
    issueKeys: named,
    owner: incident.commander,
  };
}

function acknowledgementSignal(
  snapshot: Snapshot,
  acknowledgement: Acknowledgement,
  days: number | null,
): Signal | null {
  if (acknowledgement.status === "acknowledged") return null;
  const security = /security/i.test(acknowledgement.role);
  if (acknowledgement.status === "declined") {
    const person = acknowledgement.person?.name ?? "Someone";
    return {
      id: `ack-declined:${acknowledgement.role.toLowerCase().replace(/\s+/g, "-")}`,
      effect: "hold",
      points: security ? 8 : 5,
      rule: "acknowledgement",
      title: `${person} declined ${acknowledgement.role}`,
      detail: acknowledgement.note
        ? `${person} declined ${acknowledgement.role} for ${snapshot.release.name}: ${acknowledgement.note}`
        : `${person} declined ${acknowledgement.role} for ${snapshot.release.name}.`,
      action: `Resolve what ${person} raised, then ask for ${acknowledgement.role} again.`,
      sourceLabel: `Sign-off · ${acknowledgement.role}`,
      issueKeys: acknowledgement.issueKeys,
      owner: acknowledgement.person,
    };
  }
  const soon = days === null || days <= 14;
  const effect: Effect = soon ? "hold" : "watch";
  const person = acknowledgement.person?.name;
  return {
    id: `ack:${acknowledgement.role.toLowerCase().replace(/\s+/g, "-")}`,
    effect,
    points: effect === "hold" ? (security ? 8 : 5) : security ? 4 : 3,
    rule: "acknowledgement",
    title: person
      ? `${person} has not acknowledged ${acknowledgement.role}`
      : `${acknowledgement.role} has no acknowledgement`,
    detail: person
      ? `${person} was asked to acknowledge ${acknowledgement.role} for ${snapshot.release.name} and has not.`
      : `Nobody is assigned to acknowledge ${acknowledgement.role} for ${snapshot.release.name}.`,
    action: person
      ? `Get a yes or a no from ${person} before you tag the release.`
      : `Name someone for ${acknowledgement.role} and get a yes or a no.`,
    sourceLabel: `Acknowledgement · ${acknowledgement.role}`,
    issueKeys: acknowledgement.issueKeys,
    owner: acknowledgement.person,
  };
}

function pullRequestSignal(
  snapshot: Snapshot,
  pullRequest: Snapshot["pullRequests"][number],
  days: number | null,
  budget: { left: number },
): Signal | null {
  if (pullRequest.status === "merged" || pullRequest.status === "declined") return null;
  const issue = snapshot.issues.find((item) => item.key === pullRequest.issueKey);
  if (!issue || issue.statusCategory === "done") return null;
  const effect: Effect =
    pullRequest.status === "changes-requested"
      ? "hold"
      : pullRequest.status === "draft"
        ? "watch"
        : days !== null && days <= 7
          ? "hold"
          : "watch";
  const points = Math.min(effect === "hold" ? 5 : 3, budget.left);
  budget.left -= points;
  const reviewer = pullRequest.reviewers[0]?.name;
  const title =
    pullRequest.status === "changes-requested"
      ? `${pullRequest.issueKey} has changes requested`
      : pullRequest.status === "draft"
        ? `${pullRequest.issueKey} is still a draft pull request`
        : `${pullRequest.issueKey} has an open pull request`;
  const detail =
    pullRequest.status === "changes-requested"
      ? `${reviewer ? `${reviewer} requested changes` : "Changes were requested"} on “${pullRequest.title}”.`
      : `“${pullRequest.title}” is ${pullRequest.status === "open" ? "still open" : pullRequest.status}.`;
  return {
    id: `pr:${pullRequest.id}`,
    effect,
    points,
    rule: "pull-request",
    title,
    detail,
    action: `Merge it, or take ${pullRequest.issueKey} out of ${snapshot.release.name}.`,
    sourceLabel: `Pull request · ${pullRequest.issueKey}`,
    url: pullRequest.url,
    issueKeys: [pullRequest.issueKey],
  };
}

function outsideOwnerSignal(item: WaivedSignal): Signal {
  return {
    id: `waiver-owner:${item.id}`,
    effect: "watch",
    points: 3,
    rule: "waiver-owner",
    title: `Waiver filed without ${item.owner?.name}`,
    detail: `${item.waiver.actorName} waived “${item.title}”. The person named on that signal is ${item.owner?.name}.`,
    action: `Ask ${item.owner?.name} to waive it, or leave this dissent on the brief.`,
    sourceLabel: "Clearance · waiver",
    issueKeys: item.issueKeys,
    owner: item.owner,
  };
}

function headline(verdict: Verdict, snapshot: Snapshot, signals: Signal[]): string {
  const name = snapshot.release.name;
  const pipeline = snapshot.ci.pipeline ?? "the pipeline";
  if (verdict === "nogo") {
    const freeze = signals.find((signal) => signal.rule === "freeze");
    if (snapshot.ci.status === "green" && freeze) {
      return `CI on ${pipeline} is green. An accepted freeze says not to ship ${name}.`;
    }
    if (snapshot.ci.status === "green") {
      return `CI on ${pipeline} is green. ${name} is still a no-go.`;
    }
    if (snapshot.ci.status === "red") return `${pipeline} is red. ${name} is a no-go.`;
    return `${name} is a no-go. The pipeline state is unknown.`;
  }
  if (verdict === "hold") {
    const holds = signals.filter((signal) => signal.effect === "hold").length;
    if (holds === 0) return `${name} stays on hold. The score is under 70.`;
    return `${name} stays on hold until ${holds} ${holds === 1 ? "hold is" : "holds are"} cleared or waived.`;
  }
  const watches = signals.filter((signal) => signal.effect === "watch").length;
  if (watches > 0) {
    return `${name} is clear to ship. ${watches} watch ${watches === 1 ? "item is" : "items are"} worth reading before you tag it.`;
  }
  return `${name} is clear. Nothing in the work, the decisions, or the open incidents contradicts this release.`;
}

function touching(issues: Issue[], components: string[]): Issue[] {
  if (components.length === 0) return issues;
  const wanted = new Set(components.map((component) => component.toLowerCase()));
  return issues.filter((issue) =>
    issue.components.some((component) => wanted.has(component.toLowerCase())),
  );
}

function preferOpen(all: Issue[], open: Issue[]): Issue[] {
  return open.length > 0 ? open : all;
}

function windowState(
  releaseDate: string | null,
  window: Decision["window"],
): "inside" | "outside" | "undated" | "none" {
  if (!window) return "none";
  if (!releaseDate) return "undated";
  const day = releaseDate.slice(0, 10);
  if (day >= window.start && day <= window.end) return "inside";
  return "outside";
}

function windowCopy(decision: Decision): string {
  if (!decision.window) return "an undated window";
  return `${formatCivil(decision.window.start)}–${formatCivil(decision.window.end)}`;
}

function componentCopy(decision: Decision): string {
  if (decision.appliesToComponents.length === 0) return "the release";
  return decision.appliesToComponents.join(", ");
}

function compareSignals(a: Signal, b: Signal): number {
  return EFFECT_ORDER[a.effect] - EFFECT_ORDER[b.effect] || b.points - a.points || a.title.localeCompare(b.title);
}

export function verdictWord(verdict: Verdict): string {
  return verdictLabel(verdict);
}

export function signalEffectLabel(effect: Effect): string {
  return effectLabel(effect);
}
