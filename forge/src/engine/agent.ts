import { assess } from "./score";
import { effectLabel, plural, verdictLabel } from "./format";
import { pathToClear } from "./plan";
import type { Brief, Signal, Snapshot, Waiver } from "./types";

export type SkillName = "assess-clearance" | "explain-hold" | "record-clearance";

export type AgentReply = {
  text: string;
  skill: SkillName;
  focusReleaseId?: string;
};

export function answerQuestion(
  question: string,
  snapshots: Snapshot[],
  activeId: string,
  waiversByRelease: Record<string, Waiver[]> = {},
): AgentReply {
  const q = question.trim();
  const active = snapshots.find((snapshot) => snapshot.release.id === activeId) ?? snapshots[0];
  if (!active) {
    return {
      skill: "assess-clearance",
      text: "There is no release on the desk.",
    };
  }
  if (!q) return help(active, waiversByRelease);

  const mentioned = mentions(q, snapshots);
  const target = mentioned[0] ?? active;
  const briefFor = (snapshot: Snapshot) => assess(snapshot, waiversByRelease[snapshot.release.id] ?? []);

  if (/\b(compare|versus|vs\.?|difference)\b/i.test(q)) {
    const pair = mentioned.length >= 2 ? mentioned.slice(0, 2) : [active, snapshots.find((item) => item !== active) ?? active];
    return { skill: "assess-clearance", text: compare(pair[0], pair[1], briefFor) };
  }

  if (/\b(file|record|log)\b/i.test(q) && /\b(verdict|decision|slip|it)\b/i.test(q)) {
    const brief = briefFor(target);
    return {
      skill: "record-clearance",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: [
        `Filing is a person's action. ${target.release.name} is ${verdictLabel(brief.verdict)} at ${brief.score}/100.`,
        "Use “File this verdict” to record it. Clearance will not file a softer verdict than the brief.",
      ].join("\n\n"),
    };
  }

  if (/\bwaive\b/i.test(q)) {
    const brief = briefFor(target);
    const signal = matchSignal(q, brief) ?? brief.signals.find((item) => item.effect === "nogo");
    const owner = signal?.owner?.name;
    return {
      skill: "explain-hold",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: [
        "Waiving is recorded on the signal, with a name and a reason.",
        owner
          ? `${owner} is the person named on “${signal?.title}”. A waiver from anyone else stays visible as a dissent.`
          : "Write who is waiving it and why.",
        "I will not waive it from this chat.",
      ].join("\n\n"),
    };
  }

  if (/\b(draft|release channel|slack|write the note|note to the)\b/i.test(q)) {
    return {
      skill: "assess-clearance",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: draft(target, briefFor(target)),
    };
  }

  if (/\b(what would|how do we|unblock|make it clear|what do we need|what.next|path to clear|what does it take|get (it )?to clear)\b/i.test(q)) {
    const brief = briefFor(target);
    return {
      skill: "explain-hold",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: unblock(target, brief),
    };
  }

  if (/\bwho\b/i.test(q)) {
    const brief = briefFor(target);
    return {
      skill: "explain-hold",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: who(target, brief),
    };
  }

  const brief = briefFor(target);
  const signal = matchSignal(q, brief);
  const askingWhy = /\b(why|explain|how come|what about)\b/i.test(q);
  if (signal && (askingWhy || specific(q))) {
    return {
      skill: "explain-hold",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: explain(target, brief, signal),
    };
  }
  if (askingWhy) {
    const top = brief.signals.find((item) => item.effect === "nogo" || item.effect === "hold");
    return {
      skill: "explain-hold",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: top
        ? explain(target, brief, top)
        : `${target.release.name} is ${verdictLabel(brief.verdict)}. ${brief.headline}`,
    };
  }

  if (isStatus(q) || mentioned.length === 1) {
    return {
      skill: "assess-clearance",
      focusReleaseId: target.release.id === active.release.id ? undefined : target.release.id,
      text: status(target, brief),
    };
  }

  return help(active, waiversByRelease);
}

function help(snapshot: Snapshot, waiversByRelease: Record<string, Waiver[]>): AgentReply {
  const brief = assess(snapshot, waiversByRelease[snapshot.release.id] ?? []);
  return {
    skill: "assess-clearance",
    text: [
      "Ask whether a version is clear to ship, why a signal is there, what would change the verdict, or for the release-channel note. I only use the brief.",
      `${snapshot.release.name} is ${verdictLabel(brief.verdict)} (${brief.score}/100). ${brief.headline}`,
    ].join("\n\n"),
  };
}

function status(snapshot: Snapshot, brief: Brief): string {
  const lines = [
    `${snapshot.release.name} is ${verdictLabel(brief.verdict)} (${brief.score}/100).`,
    brief.headline,
    "",
    ...brief.signals
      .filter((signal) => signal.effect !== "support")
      .slice(0, 5)
      .map((signal) => `${effectLabel(signal.effect)}: ${signal.title}. ${signal.action}`.trim()),
  ];
  const support = brief.signals.filter((signal) => signal.effect === "support");
  if (support.length > 0) {
    lines.push("", `In your favor: ${support.map((signal) => signal.title).join("; ")}.`);
  }
  return lines.join("\n");
}

function explain(snapshot: Snapshot, brief: Brief, signal: Signal): string {
  return [
    `${snapshot.release.name} — ${signal.title}`,
    signal.detail,
    signal.action ? `Next: ${signal.action}` : "",
    signal.owner ? `The person named on this signal is ${signal.owner.name}.` : "",
    `The verdict stays ${verdictLabel(brief.verdict)} at ${brief.score}/100 until the no-gos and holds change.`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

function unblock(snapshot: Snapshot, brief: Brief): string {
  const path = pathToClear(brief, snapshot);
  if (path.steps.length === 0) {
    return `${snapshot.release.name} has nothing blocking it. ${brief.headline}`;
  }
  const named = path.people.filter((group) => group.person).length;
  return [
    `${snapshot.release.name} is ${verdictLabel(brief.verdict)} at ${brief.score}/100. Path to Clear: ${plural(path.steps.length, "thing")}, ${plural(named, "person", "people")}.`,
    ...path.steps.map((step) => `• ${step.title}${step.owner ? ` — ${step.owner.name}` : ""}. ${step.action}`),
    `With those done it projects to ${verdictLabel(path.projected.verdict)} at ${path.projected.score}/100.`,
  ].join("\n");
}

function who(snapshot: Snapshot, brief: Brief): string {
  const named = brief.signals.filter(
    (signal) => signal.owner && (signal.effect === "nogo" || signal.effect === "hold"),
  );
  if (named.length === 0) {
    return `${snapshot.release.name} has no single owner on a blocking signal. ${brief.headline}`;
  }
  return [
    `People named on the blocking signals for ${snapshot.release.name}:`,
    ...named.map((signal) => `• ${signal.owner?.name} — ${signal.title}`),
  ].join("\n");
}

function draft(snapshot: Snapshot, brief: Brief): string {
  const blocking = brief.signals.filter((signal) => signal.effect === "nogo" || signal.effect === "hold");
  return [
    `Release ${snapshot.release.name} — ${verdictLabel(brief.verdict)}`,
    brief.headline,
    "",
    ...blocking.map(
      (signal) => `• ${signal.title}${signal.owner ? ` — ${signal.owner.name}` : ""}. ${signal.action}`,
    ),
    "",
    brief.verdict === "clear"
      ? "We can tag this release."
      : "We are not tagging this release until those items are cleared or waived by the person named.",
  ].join("\n");
}

function compare(left: Snapshot, right: Snapshot, briefFor: (snapshot: Snapshot) => Brief): string {
  const a = briefFor(left);
  const b = briefFor(right);
  return [
    `${left.release.name} is ${verdictLabel(a.verdict)} (${a.score}/100). ${a.headline}`,
    `${right.release.name} is ${verdictLabel(b.verdict)} (${b.score}/100). ${b.headline}`,
  ].join("\n\n");
}

const NAME_FILLER = new Set(["the", "and", "for", "with", "week", "release", "version"]);

function mentions(question: string, snapshots: Snapshot[]): Snapshot[] {
  const haystack = question.toLowerCase();
  return snapshots
    .flatMap((snapshot) => {
      const at = firstMention(haystack, snapshot.release.name);
      return at === null ? [] : [{ snapshot, at }];
    })
    .sort((a, b) => a.at - b.at)
    .map((hit) => hit.snapshot);
}

function firstMention(haystack: string, name: string): number | null {
  const [token = "", ...words] = name.toLowerCase().split(/\s+/);
  const places: number[] = [];
  const exact = new RegExp(`(?:^|[^\\w.])${escapeRegExp(token)}(?:$|[^\\w.])`).exec(haystack);
  if (exact) places.push(exact.index);
  for (const word of words) {
    if (word.length < 4 || NAME_FILLER.has(word)) continue;
    const found = new RegExp(`\\b${escapeRegExp(word)}\\b`).exec(haystack);
    if (found) places.push(found.index);
  }
  return places.length > 0 ? Math.min(...places) : null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isStatus(question: string): boolean {
  return /\b(clear|ship|status|verdict|are we|can we|go\/no)\b/i.test(question);
}

function specific(question: string): boolean {
  return /\b(freeze|incident|banner|security|pull request|goal|storm|pipeline)\b/i.test(question);
}

function matchSignal(question: string, brief: Brief): Signal | undefined {
  const pool = [...brief.signals, ...brief.waived];
  const rules: Array<[RegExp, (signal: Signal) => boolean]> = [
    [/freeze|do not ship/, (signal) => signal.rule === "freeze" || signal.id.includes("freeze:")],
    [/incident|sev-2|sev 2|\binc-\d+/i, (signal) => signal.rule === "incident"],
    [/banner|festival|late scope|yesterday/, (signal) => signal.rule === "late-scope"],
    [/security|anika|acknowledg/, (signal) => signal.rule === "acknowledgement"],
    [/pull request|\bprs?\b|changes requested/, (signal) => signal.rule === "pull-request"],
    [/\bgoal\b/, (signal) => signal.rule.startsWith("goal")],
    [/last year|retry storm|2025|past miss/, (signal) => signal.rule === "past-miss"],
    [/pipeline|\bci\b|build \d+/, (signal) => signal.rule === "ci"],
  ];
  for (const [pattern, predicate] of rules) {
    if (pattern.test(question)) {
      const found = pool.find(predicate);
      if (found) return found;
    }
  }
  return undefined;
}
