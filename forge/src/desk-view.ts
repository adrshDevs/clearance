import { diffDigests } from "./engine/changes";
import { pathToClear } from "./engine/plan";
import { isOwner } from "./engine/score";
import type { Brief, FilePolicy, Person, Snapshot, WaiverPolicy } from "./engine/types";
import type { DeskView, Sources, StoredRelease } from "./shared";

export function presentDesk(input: {
  snapshot: Snapshot;
  brief: Brief;
  stored: StoredRelease;
  sources: Sources;
  notes: string[];
  recordSpace: string;
  waiverPolicy?: WaiverPolicy;
  filePolicy?: FilePolicy;
  granted?: { waive: boolean; file: boolean };
  me: Person | null;
  comment?: string;
  sample?: boolean;
}): DeskView {
  const { snapshot, brief, stored, me } = input;
  const { previous, last } = stored.digests;
  const mine = new Set<string>();
  if (me) {
    const actor = { actorName: me.name, actorAccountId: me.accountId };
    for (const signal of [...brief.signals, ...brief.waived, ...brief.lapsed]) {
      if (signal.owner && isOwner(actor, signal.owner)) mine.add(signal.id);
    }
  }
  return {
    ok: true,
    sample: input.sample,
    projectKey: snapshot.project.key,
    projectName: snapshot.project.name,
    versionId: snapshot.release.id,
    release: snapshot.release,
    brief: { ...brief, decision: stored.decision },
    path: pathToClear(brief, snapshot),
    changes: previous && last ? { since: previous.at, items: diffDigests(previous, last) } : null,
    history: [...stored.history].reverse().slice(0, 80),
    requests: stored.requests.filter((request) => request.status === "pending"),
    signOffs: snapshot.acknowledgements,
    me,
    mine: [...mine],
    notes: input.notes,
    sources: input.sources,
    recordSpace: input.recordSpace,
    waiverPolicy: input.waiverPolicy ?? "open",
    filePolicy: input.filePolicy ?? "open",
    granted: input.granted ?? { waive: true, file: true },
    versionUrl: versionUrl(snapshot),
    comment: input.comment,
    generatedAt: snapshot.generatedAt,
  };
}

export function versionUrl(snapshot: Snapshot, base?: string): string | undefined {
  const root = base ?? snapshot.issues.find((issue) => issue.url)?.url?.replace(/\/browse\/.*$/, "");
  return root ? `${root}/projects/${snapshot.project.key}/versions/${snapshot.release.id}` : undefined;
}
