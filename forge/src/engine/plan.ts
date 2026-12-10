import { verdictFor } from "./score";
import type { Brief, ClearPath, ClearStep, Person, Signal, Snapshot, Verdict } from "./types";

export function project(signals: Signal[], resolved: Iterable<string>): { verdict: Verdict; score: number } {
  const gone = new Set(resolved);
  return verdictFor(signals.filter((signal) => !gone.has(signal.id)));
}

export function pathToClear(brief: Brief, snapshot?: Snapshot): ClearPath {
  const chosen = brief.signals.filter((signal) => signal.effect === "nogo" || signal.effect === "hold");
  const ids = new Set(chosen.map((signal) => signal.id));
  const watches = brief.signals
    .filter((signal) => signal.effect === "watch")
    .sort((a, b) => b.points - a.points);
  for (const signal of watches) {
    if (project(brief.signals, ids).verdict === "clear") break;
    chosen.push(signal);
    ids.add(signal.id);
  }
  const steps: ClearStep[] = chosen.map((signal) => ({
    signalId: signal.id,
    title: signal.title,
    action: signal.action,
    effect: signal.effect,
    points: signal.points,
    owner: signal.owner ?? assigneeOf(signal, snapshot),
    issueKeys: signal.issueKeys,
  }));
  return { steps, people: byPerson(steps), projected: project(brief.signals, ids) };
}

function assigneeOf(signal: Signal, snapshot?: Snapshot): Person | undefined {
  const key = signal.issueKeys[0];
  if (!key || !snapshot) return undefined;
  return snapshot.issues.find((issue) => issue.key === key)?.assignee ?? undefined;
}

function byPerson(steps: ClearStep[]): ClearPath["people"] {
  const groups = new Map<string, { person?: Person; steps: number }>();
  for (const step of steps) {
    const key = step.owner ? step.owner.accountId ?? step.owner.name.trim().toLowerCase() : "";
    const group = groups.get(key) ?? { person: step.owner, steps: 0 };
    group.steps += 1;
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => Number(!a.person) - Number(!b.person) || b.steps - a.steps);
}
