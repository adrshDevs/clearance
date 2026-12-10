import { acknowledgementsFromIssues } from "./map";
import { isOwner } from "./score";
import { applySignOffs } from "./signoffs";
import type { Issue, Person, RoleRequirement, SignOff, WaiverRequest } from "./types";

export type QueueRelease = {
  projectKey: string;
  projectName: string;
  versionId: string;
  versionName: string;
  releaseDate: string | null;
};

export type QueueInput = {
  release: QueueRelease;
  requests: WaiverRequest[];
  signOffs: SignOff[];
  roles: RoleRequirement[];
  /** Work items in this version that carry a sign-off label. */
  issues: Issue[];
};

export type QueueItem =
  | { kind: "waiver"; key: string; release: QueueRelease; request: WaiverRequest }
  | { kind: "signoff"; key: string; release: QueueRelease; role: string; issueKeys: string[] };

export type AskedItem = { key: string; release: QueueRelease; request: WaiverRequest };

export type Queue = { waiting: QueueItem[]; asked: AskedItem[] };

/** What is waiting on this person across releases, and the requests they made, computed with the same rules as the desk. */
export function buildQueue(me: Person, inputs: QueueInput[]): Queue {
  const actor = { actorName: me.name, actorAccountId: me.accountId };
  const waiting: QueueItem[] = [];
  const asked: AskedItem[] = [];
  for (const input of inputs) {
    const prefix = `${input.release.projectKey}:${input.release.versionId}`;
    for (const request of input.requests) {
      if (request.status === "pending" && isOwner(actor, request.owner)) {
        waiting.push({ kind: "waiver", key: `${prefix}:${request.id}`, release: input.release, request });
      } else if (isOwner(actor, request.requestedBy)) {
        asked.push({ key: `${prefix}:${request.id}`, release: input.release, request });
      }
    }
    const acknowledgements = applySignOffs(acknowledgementsFromIssues(input.issues), input.roles, input.signOffs);
    for (const acknowledgement of acknowledgements) {
      if (acknowledgement.status !== "asked" || !acknowledgement.person || !isOwner(actor, acknowledgement.person)) continue;
      waiting.push({
        kind: "signoff",
        key: `${prefix}:signoff:${acknowledgement.role.toLowerCase()}`,
        release: input.release,
        role: acknowledgement.role,
        issueKeys: acknowledgement.issueKeys,
      });
    }
  }
  waiting.sort((a, b) => shipsFirst(a.release, b.release) || startedAt(a).localeCompare(startedAt(b)));
  asked.sort((a, b) => lastMoved(b.request).localeCompare(lastMoved(a.request)));
  return { waiting, asked };
}

function shipsFirst(a: QueueRelease, b: QueueRelease): number {
  return (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999");
}

function startedAt(item: QueueItem): string {
  return item.kind === "waiver" ? item.request.at : "";
}

function lastMoved(request: WaiverRequest): string {
  return request.decidedAt ?? request.at;
}
