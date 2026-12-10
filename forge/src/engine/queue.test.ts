import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { summarize } from "../store";
import { buildQueue, type QueueInput, type QueueRelease } from "./queue";
import type { Issue, Person, WaiverRequest } from "./types";

const lena: Person = { name: "Lena Ortiz", accountId: "acc-lena" };
const sam: Person = { name: "Sam Reyes", accountId: "acc-sam" };

const blackFriday: QueueRelease = {
  projectKey: "CART",
  projectName: "Cartwheel Commerce",
  versionId: "10010",
  versionName: "4.0 Black Friday",
  releaseDate: "2026-11-27",
};
const december: QueueRelease = { ...blackFriday, versionId: "10011", versionName: "4.1 December", releaseDate: "2026-12-10" };

function request(overrides: Partial<WaiverRequest> = {}): WaiverRequest {
  return {
    id: "req-1",
    signalId: "freeze:checkout",
    title: "Change freeze on checkout",
    reason: "The hotfix only changes banner copy on the cart page.",
    requestedBy: sam,
    owner: lena,
    at: "2026-11-24T08:00:00.000Z",
    status: "pending",
    ...overrides,
  };
}

function workItem(key: string, labels: string[], assignee: Person | null, done = false): Issue {
  return {
    key,
    summary: key,
    type: "Task",
    statusCategory: done ? "done" : "todo",
    statusName: done ? "Done" : "To Do",
    priority: "Medium",
    assignee,
    components: [],
    labels,
    created: "2026-11-01T00:00:00.000Z",
    goalIds: [],
    blockedBy: [],
  };
}

function input(overrides: Partial<QueueInput> = {}): QueueInput {
  return { release: blackFriday, requests: [], signOffs: [], roles: [], issues: [], ...overrides };
}

describe("waiting on you", () => {
  it("puts a waiver request in front of its owner and shows the requester where it stands", () => {
    const inputs = [input({ requests: [request()] })];
    const forLena = buildQueue(lena, inputs);
    assert.equal(forLena.waiting.length, 1);
    assert.equal(forLena.waiting[0].kind, "waiver");
    assert.deepEqual(forLena.asked, []);
    const forSam = buildQueue(sam, inputs);
    assert.deepEqual(forSam.waiting, []);
    assert.equal(forSam.asked[0].request.status, "pending");
  });

  it("drops an answered request from the owner's queue but keeps it for the requester", () => {
    const inputs = [input({ requests: [request({ status: "declined", decidedAt: "2026-11-24T09:00:00.000Z", note: "Run the pen test first, then ask again." })] })];
    assert.deepEqual(buildQueue(lena, inputs).waiting, []);
    assert.equal(buildQueue(sam, inputs).asked[0].request.status, "declined");
  });

  it("asks the person named in settings for a sign-off until they answer it", () => {
    const roles = [{ role: "Security review", person: lena }];
    const waiting = buildQueue(lena, [input({ roles })]).waiting;
    assert.equal(waiting.length, 1);
    assert.equal(waiting[0].kind === "signoff" && waiting[0].role, "Security review");
    assert.deepEqual(buildQueue(sam, [input({ roles })]).waiting, []);
    const signed = input({
      roles,
      signOffs: [{ role: "Security review", status: "acknowledged", actorName: "Lena Ortiz", actorAccountId: "acc-lena", at: "2026-11-24T10:00:00.000Z" }],
    });
    assert.deepEqual(buildQueue(lena, [signed]).waiting, []);
  });

  it("follows a sign-off label to whoever has the open work item, as the desk does", () => {
    const open = buildQueue(lena, [input({ issues: [workItem("CART-7", ["ack-security"], lena)] })]).waiting;
    assert.equal(open.length, 1);
    assert.deepEqual(open[0].kind === "signoff" && open[0].issueKeys, ["CART-7"]);
    assert.deepEqual(buildQueue(lena, [input({ issues: [workItem("CART-7", ["ack-security"], lena, true)] })]).waiting, []);
  });

  it("lists the release that ships first at the top", () => {
    const waiting = buildQueue(lena, [
      input({ release: december, requests: [request({ id: "req-2" })] }),
      input({ requests: [request()] }),
    ]).waiting;
    assert.deepEqual(
      waiting.map((item) => item.release.versionName),
      ["4.0 Black Friday", "4.1 December"],
    );
  });
});

describe("release summaries", () => {
  it("keeps pending requests and answers from the last two weeks, and nothing older", () => {
    const now = Date.parse("2026-11-24T12:00:00.000Z");
    const summary = summarize(
      "CART",
      "10010",
      {
        waivers: [],
        decision: null,
        requests: [
          request({ id: "pending" }),
          request({ id: "recent", status: "approved", decidedAt: "2026-11-21T12:00:00.000Z" }),
          request({ id: "old", status: "declined", decidedAt: "2026-11-01T12:00:00.000Z" }),
        ],
        signOffs: [],
        history: [],
        digests: {},
        shipped: null,
      },
      now,
    );
    assert.deepEqual(
      summary.requests.map((item) => item.id),
      ["pending", "recent"],
    );
  });
});
