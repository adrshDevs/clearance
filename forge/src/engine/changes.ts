import type { Brief, BriefChange, BriefDigest } from "./types";

export type DigestPair = { last?: BriefDigest; previous?: BriefDigest };

export function digest(brief: Brief, at: string = brief.generatedAt): BriefDigest {
  return {
    at,
    verdict: brief.verdict,
    score: brief.score,
    signals: brief.signals.map(({ id, title, effect, points }) => ({ id, title, effect, points })),
  };
}

export function sameDigest(a: BriefDigest, b: BriefDigest): boolean {
  if (a.verdict !== b.verdict || a.score !== b.score || a.signals.length !== b.signals.length) return false;
  const before = new Map(a.signals.map((signal) => [signal.id, signal]));
  return b.signals.every((signal) => {
    const old = before.get(signal.id);
    return Boolean(old && old.effect === signal.effect && old.points === signal.points);
  });
}

export function rollDigests(saved: DigestPair | undefined, current: BriefDigest): DigestPair {
  if (!saved?.last) return { last: current };
  if (sameDigest(saved.last, current)) return saved;
  return { last: current, previous: saved.last };
}

export function diffDigests(before: BriefDigest, after: BriefDigest): BriefChange[] {
  const old = new Map(before.signals.map((signal) => [signal.id, signal]));
  const now = new Map(after.signals.map((signal) => [signal.id, signal]));
  const changes: BriefChange[] = [];
  for (const signal of after.signals) {
    const prev = old.get(signal.id);
    if (!prev) {
      changes.push({ kind: "added", id: signal.id, title: signal.title, effect: signal.effect, delta: -signal.points });
    } else if (prev.effect !== signal.effect || prev.points !== signal.points) {
      changes.push({
        kind: "changed",
        id: signal.id,
        title: signal.title,
        effect: signal.effect,
        before: prev.effect,
        delta: prev.points - signal.points,
      });
    }
  }
  for (const signal of before.signals) {
    if (!now.has(signal.id)) {
      changes.push({ kind: "removed", id: signal.id, title: signal.title, effect: signal.effect, delta: signal.points });
    }
  }
  return changes;
}
