import { presentDesk } from "../desk-view";
import { digest, rollDigests } from "../engine/changes";
import { sampleSnapshots } from "../engine/fixtures";
import { verdictLabel } from "../engine/format";
import { assess, isOwner } from "../engine/score";
import { applySignOffs } from "../engine/signoffs";
import { MIN_WAIVER_REASON, type HistoryEvent, type Person, type Snapshot } from "../engine/types";
import type { DeskView, Failure, Sources, StoredRelease } from "../shared";
import type { DeskSource } from "./desk";

export const SAMPLE_PEOPLE: Person[] = [
  { name: "Priya Shah", role: "Payments lead" },
  { name: "Rohan Iyer", role: "Release manager" },
  { name: "Dev Patel", role: "On-call" },
  { name: "Anika Rao", role: "Security" },
];

const stores = new Map<string, StoredRelease>();

export function sampleVersions() {
  return sampleSnapshots.map((snapshot) => ({
    id: snapshot.release.id,
    name: snapshot.release.name,
    releaseDate: snapshot.release.releaseDate,
  }));
}

export function sampleSource(releaseId: string, me: Person): DeskSource {
  const snapshot = sampleSnapshots.find((item) => item.release.id === releaseId) ?? sampleSnapshots[0];
  const run = (change: (stored: StoredRelease, current: DeskView) => string | void) => {
    try {
      const current = build(snapshot, me);
      const comment = change(storeFor(snapshot.release.id), current);
      return Promise.resolve(build(snapshot, me, comment || undefined));
    } catch (error) {
      return Promise.resolve<Failure>({ ok: false, error: error instanceof Error ? error.message : "Sample action failed." });
    }
  };
  const log = (stored: StoredRelease, event: Omit<HistoryEvent, "actorName" | "at">) => {
    stored.history = [...stored.history, { ...event, actorName: me.name, at: new Date().toISOString() }];
  };
  return {
    load: () => Promise.resolve(build(snapshot, me)),
    waive: (signalId, reason) =>
      run((stored, current) => {
        const signal = current.brief.signals.find((item) => item.id === signalId);
        if (!signal) throw new Error("That signal is not open.");
        need(reason, "A waiver");
        stored.waivers = [
          ...stored.waivers.filter((item) => item.signalId !== signalId),
          { signalId, reason: reason.trim(), actorName: me.name, at: new Date().toISOString(), effect: signal.effect, points: signal.points },
        ];
        stored.requests = stored.requests.map((request) =>
          request.signalId === signalId && signal.owner && isOwner({ actorName: me.name }, signal.owner)
            ? { ...request, status: "approved" }
            : request,
        );
        log(stored, { kind: "waived", title: signal.title, signalId, note: reason.trim() });
        const owner = signal.owner && !isOwner({ actorName: me.name }, signal.owner) ? signal.owner.name : null;
        return owner ? `Waiver recorded. ${owner} is named on it, so it stays as a dissent until they waive it.` : "Waiver recorded.";
      }),
    withdraw: (signalId) =>
      run((stored, current) => {
        const waived = current.brief.waived.find((item) => item.id === signalId);
        stored.waivers = stored.waivers.filter((item) => item.signalId !== signalId);
        log(stored, { kind: "withdrawn", title: waived?.title ?? signalId, signalId, note: waived ? `Waiver by ${waived.waiver.actorName}` : undefined });
        return "Waiver withdrawn. The signal counts again.";
      }),
    request: (signalId, reason) =>
      run((stored, current) => {
        const signal = current.brief.signals.find((item) => item.id === signalId);
        if (!signal?.owner) throw new Error("Nobody is named on that signal.");
        need(reason, "A request");
        stored.requests = [
          ...stored.requests,
          {
            id: `req-${Date.now().toString(36)}`,
            signalId,
            title: signal.title,
            reason: reason.trim(),
            requestedBy: me,
            owner: signal.owner,
            at: new Date().toISOString(),
            status: "pending",
          },
        ];
        log(stored, { kind: "requested", title: signal.title, signalId, note: `Asked ${signal.owner.name}: ${reason.trim()}` });
        return `Asked ${signal.owner.name}. Switch “Viewing as” to ${signal.owner.name} to answer it.`;
      }),
    decide: (requestId, approve, note) =>
      run((stored, current) => {
        const request = stored.requests.find((item) => item.id === requestId);
        if (!request || request.status !== "pending") throw new Error("That request is no longer waiting.");
        if (!isOwner({ actorName: me.name }, request.owner)) throw new Error(`Only ${request.owner.name} can answer it.`);
        if (!approve) need(note, "A decline");
        request.status = approve ? "approved" : "declined";
        request.note = note.trim() || undefined;
        if (approve) {
          const signal = current.brief.signals.find((item) => item.id === request.signalId);
          if (signal) {
            stored.waivers = [
              ...stored.waivers.filter((item) => item.signalId !== signal.id),
              {
                signalId: signal.id,
                reason: note.trim().length >= MIN_WAIVER_REASON ? note.trim() : request.reason,
                actorName: me.name,
                at: new Date().toISOString(),
                effect: signal.effect,
                points: signal.points,
              },
            ];
          }
        }
        log(stored, { kind: approve ? "approved" : "declined", title: request.title, signalId: request.signalId, note: note.trim() || request.reason });
        return approve ? "Approved and waived in your name." : "Declined.";
      }),
    signOff: (role, decision, note) =>
      run((stored) => {
        if (decision === "declined") need(note, "A decline");
        stored.signOffs = [...stored.signOffs, { role, status: decision, actorName: me.name, note: note.trim() || undefined, at: new Date().toISOString() }];
        log(stored, { kind: decision === "acknowledged" ? "acknowledged" : "signoff-declined", title: role, note: note.trim() || undefined });
        return decision === "acknowledged" ? `${role} signed.` : `${role} declined.`;
      }),
    ask: (role) => run(() => `In a live site this mentions the person on a work item so Jira notifies them about ${role}.`),
    file: (note) =>
      run((stored, current) => {
        need(note, "The note");
        stored.decision = {
          verdict: current.brief.verdict,
          score: current.brief.score,
          note: note.trim(),
          actorName: me.name,
          at: new Date().toISOString(),
          headline: current.brief.headline,
        };
        log(stored, { kind: "filed", title: `${verdictLabel(current.brief.verdict)} (${current.brief.score}/100)`, note: note.trim() });
        return "Filed. In a live site this also comments on Jira and can write a Confluence decision record.";
      }),
  };
}

export function resetSample(): void {
  stores.clear();
}

function build(snapshot: Snapshot, me: Person, comment?: string): DeskView {
  const stored = storeFor(snapshot.release.id);
  const current: Snapshot = { ...snapshot, acknowledgements: applySignOffs(snapshot.acknowledgements, [], stored.signOffs) };
  const brief = assess(current, stored.waivers);
  stored.digests = rollDigests(stored.digests, digest(brief, new Date().toISOString()));
  return presentDesk({
    snapshot: current,
    brief,
    stored,
    sources: sampleSources(snapshot),
    notes: ["Sample data: Northwind Payments as it stood on 11 Nov 2026, 4:20 pm IST. Nothing here reads or writes your Jira."],
    recordSpace: "",
    me,
    comment,
    sample: true,
  });
}

function storeFor(id: string): StoredRelease {
  let stored = stores.get(id);
  if (!stored) {
    stored = { waivers: [], decision: null, requests: [], signOffs: [], history: [], digests: {}, shipped: null };
    stores.set(id, stored);
  }
  return stored;
}

function sampleSources(snapshot: Snapshot): Sources {
  return {
    issues: snapshot.issues.length,
    pages: snapshot.decisions.map((decision) => ({
      id: decision.id,
      title: decision.title,
      url: decision.url,
      spaceKey: "PAY",
      owner: decision.owner.name,
      structured: false,
    })),
    pageLookup: "labels",
    incidents: snapshot.incidents.length,
    graph: [`Sample graph: ${snapshot.goals.length} goals, ${snapshot.pullRequests.length} pull requests, CI ${snapshot.ci.status}.`],
  };
}

function need(value: string, label: string): void {
  if ((value ?? "").trim().length < MIN_WAIVER_REASON) throw new Error(`${label} needs at least ${MIN_WAIVER_REASON} characters.`);
}
