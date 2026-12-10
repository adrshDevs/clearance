import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  acknowledgementsFromIssues,
  ciFromDeployments,
  decisionFromText,
  mapIssue,
  mapPriority,
} from "./map";
import { inferComponents, namedOwner, parseWindow } from "./parse";

describe("parseWindow", () => {
  it("reads the filing-week forms", () => {
    assert.deepEqual(parseWindow("Gateway freeze, 9–15 Nov 2026", 2026), {
      start: "2026-11-09",
      end: "2026-11-15",
    });
    assert.deepEqual(parseWindow("9-15 November 2026", 2026), {
      start: "2026-11-09",
      end: "2026-11-15",
    });
    assert.deepEqual(parseWindow("Nov 9-15, 2026", 2026), {
      start: "2026-11-09",
      end: "2026-11-15",
    });
    assert.deepEqual(parseWindow("2026-11-09 to 2026-11-15", 2026), {
      start: "2026-11-09",
      end: "2026-11-15",
    });
    assert.deepEqual(parseWindow("9 Nov – 15 Nov 2026", 2026), {
      start: "2026-11-09",
      end: "2026-11-15",
    });
  });

  it("does not treat a year as a day", () => {
    assert.equal(parseWindow("build 2026 - 15 Nov review", 2026), null);
  });
});

describe("jira mapping", () => {
  it("maps highest priority and a blocked-by link", () => {
    assert.equal(mapPriority("Highest"), "Blocker");
    const issue = mapIssue({
      key: "PAY-214",
      fields: {
        summary: "Retry",
        status: { name: "In Review", statusCategory: { key: "indeterminate" } },
        priority: { name: "Critical" },
        assignee: { displayName: "Arun Mehta" },
        components: [{ name: "payment-gateway" }],
        issuelinks: [
          {
            type: { inward: "is blocked by", outward: "blocks" },
            inwardIssue: {
              key: "PAY-9",
              fields: { summary: "Legal sign-off", status: { statusCategory: { key: "new" } } },
            },
          },
          {
            type: { inward: "is blocked by", outward: "blocks" },
            outwardIssue: {
              key: "PAY-300",
              fields: { summary: "Waits on this one", status: { statusCategory: { key: "new" } } },
            },
          },
        ],
      },
    });
    assert.equal(issue.priority, "Critical");
    assert.equal(issue.blockedBy.length, 1);
    assert.equal(issue.blockedBy[0]?.key, "PAY-9");
    assert.equal(issue.blockedBy[0]?.done, false);
  });

  it("builds a freeze decision from a page title", () => {
    const decision = decisionFromText({
      id: "page-1",
      title: "Gateway freeze, 9–15 Nov 2026",
      text: "Do not ship payment-gateway changes during filing week.",
      owner: { name: "Priya Shah" },
      knownComponents: ["payment-gateway", "checkout"],
      referenceYear: 2026,
    });
    assert.equal(decision.kind, "freeze");
    assert.equal(decision.status, "accepted");
    assert.deepEqual(decision.appliesToComponents, ["payment-gateway"]);
    assert.equal(decision.window?.start, "2026-11-09");
  });

  it("names the owner the page text names", () => {
    const decision = decisionFromText({
      id: "page-2",
      title: "Gateway freeze, 9–15 Nov 2026",
      text: "Do not ship payment-gateway changes. Waivers in writing from Priya Shah only.",
      owner: { name: "Page owner" },
      knownComponents: ["payment-gateway"],
      referenceYear: 2026,
    });
    assert.equal(decision.owner.name, "Priya Shah");
  });

  it("reads an owner line and keeps the fallback without a full name", () => {
    assert.equal(namedOwner("Owner: Rohan Iyer, Engineering manager"), "Rohan Iyer");
    assert.equal(namedOwner("Approved by Finance."), null);
    assert.equal(namedOwner("Approved by the release board on Monday."), null);
  });

  it("derives a missing security acknowledgement from a label", () => {
    const acks = acknowledgementsFromIssues([
      {
        key: "PAY-230",
        summary: "Security review",
        type: "Story",
        statusCategory: "indeterminate",
        statusName: "In Progress",
        priority: "High",
        assignee: null,
        components: ["payment-gateway"],
        labels: ["security-review"],
        created: "2026-11-03T11:00:00+05:30",
        goalIds: [],
        blockedBy: [],
      },
    ]);
    assert.equal(acks[0]?.role, "Security");
    assert.equal(acks[0]?.status, "missing");
  });

  it("lets a failed deployment beat a green one", () => {
    const ci = ciFromDeployments(
      [
        { state: "SUCCESSFUL", pipeline: "payments-release" },
        { state: "FAILED", pipeline: "payments-release" },
      ],
      "payments-release",
    );
    assert.equal(ci.status, "red");
  });
});

describe("components", () => {
  it("matches hyphenated names inside prose", () => {
    assert.deepEqual(
      inferComponents("Do not ship the payment gateway this week.", ["payment-gateway", "ui"]),
      ["payment-gateway"],
    );
  });
});
