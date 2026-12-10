import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cartwheelSnapshots, sampleSnapshots } from "./fixtures";
import { bannerCopy, freezeWindows, pageOfSignal, pageStates, publishedRelease, publishPrint, type ImpactRow } from "./freeze";
import { assess } from "./score";
import type { Snapshot, Waiver } from "./types";

const AT = "2026-11-24T10:00:00.000Z";

/** The fixtures name pages by slug; Confluence pages have numeric ids. */
function withPageIds(snapshot: Snapshot, ids: Record<string, string>): Snapshot {
  return { ...snapshot, decisions: snapshot.decisions.map((decision) => ({ ...decision, id: ids[decision.id] ?? decision.id })) };
}

const blackFriday = withPageIds(cartwheelSnapshots[0], { "cart-freeze": "98001", "cart-ranking": "98002" });

describe("what Confluence reads about a release", () => {
  it("publishes the desk's verdict and how each page sits on the brief", () => {
    const release = publishedRelease(assess(blackFriday), blackFriday, AT, false);
    assert.equal(release.verdict, "nogo");
    assert.equal(release.versionName, "4.0 Black Friday");
    assert.equal(release.shipped, false);
    assert.deepEqual(release.pages, { "98001": "blocking", "98002": "noted" });
  });

  it("shows a freeze waived on the desk as waived, so the page stops calling it a blocker", () => {
    const freeze = assess(blackFriday).signals.find((signal) => signal.id === "freeze:98001");
    assert.ok(freeze);
    const waiver: Waiver = { signalId: freeze.id, reason: "Lena signed off the hotfix lane", actorName: "Lena Ortiz", at: AT, effect: freeze.effect, points: freeze.points };
    assert.equal(pageStates(assess(blackFriday, [waiver]))["98001"], "waived");
  });

  it("republishes only when something a reader sees changes", () => {
    const brief = assess(blackFriday);
    assert.equal(publishPrint(publishedRelease(brief, blackFriday, AT, false)), publishPrint(publishedRelease(brief, blackFriday, "2026-11-25T00:00:00.000Z", false)));
    assert.notEqual(publishPrint(publishedRelease(brief, blackFriday, AT, false)), publishPrint(publishedRelease(brief, blackFriday, AT, true)));
  });

  it("finds the page behind a signal, including a page's second freeze block", () => {
    assert.equal(pageOfSignal("freeze:98001"), "98001");
    assert.equal(pageOfSignal("freeze:98001-2"), "98001");
    assert.equal(pageOfSignal("decision:4410"), "4410");
    assert.equal(pageOfSignal("incident:CART-77"), undefined);
    assert.equal(pageOfSignal("freeze:cart-freeze"), undefined);
  });
});

describe("freeze windows on a page", () => {
  it("reads each Clearance freeze block, and dates in the text when there is none", () => {
    const storage = `<ac:structured-macro ac:name="clearance-freeze"><ac:parameter ac:name="start">2026-11-23</ac:parameter><ac:parameter ac:name="end">2026-11-30</ac:parameter><ac:parameter ac:name="versions">4.0 Black Friday</ac:parameter></ac:structured-macro>`;
    assert.deepEqual(freezeWindows({ id: "98001", title: "Black Friday freeze", storage }, 2026), [
      { start: "2026-11-23", end: "2026-11-30", versions: ["4.0 Black Friday"] },
    ]);
    assert.deepEqual(freezeWindows({ id: "98003", title: "Gateway freeze", storage: "<p>Gateway freeze, 9–15 Nov 2026. No payment changes.</p>" }, 2026), [
      { start: "2026-11-09", end: "2026-11-15", versions: [] },
    ]);
    assert.deepEqual(freezeWindows({ id: "98004", title: "Freeze notes", storage: "<p>We will pick dates later.</p>" }, 2026), []);
  });
});

describe("the freeze page banner", () => {
  const window = { start: "2026-11-23", end: "2026-11-30", versions: [] };
  const friday: ImpactRow = { projectKey: "CART", versionId: "10040", versionName: "4.0 Black Friday", releaseDate: "2026-11-27", verdict: "nogo", score: 8, affected: true, state: "blocking", url: "https://x.atlassian.net/projects/CART/versions/10040" };
  const gifts: ImpactRow = { projectKey: "CART", versionId: "10041", versionName: "4.1 Holiday gift cards", releaseDate: "2026-11-29", verdict: "hold", score: 79, affected: false };
  const filing: ImpactRow = { projectKey: "PAY", versionId: "10024", versionName: "2.4 Filing week", releaseDate: "2026-11-24", verdict: "clear", score: 92, affected: true, state: "waived" };

  it("says which releases the freeze is blocking and how many ship inside it", () => {
    const copy = bannerCopy([window], [friday, gifts]);
    assert.equal(copy.appearance, "error");
    assert.equal(copy.text, "This freeze is blocking CART 4.0 Black Friday (No-go). 2 releases ship inside its window.");
    assert.equal(copy.window, "23 Nov 2026 to 30 Nov 2026");
    assert.equal(copy.url, friday.url);
  });

  it("names waived releases, and warns rather than alarms when the blocked release is on hold", () => {
    const copy = bannerCopy([window], [{ ...gifts, affected: true, state: "blocking" }, filing, gifts]);
    assert.equal(copy.appearance, "warning");
    assert.equal(copy.text, "This freeze is blocking CART 4.1 Holiday gift cards (Hold). 2 releases ship inside its window. It is waived for PAY 2.4 Filing week (Clear).");
  });

  it("stays calm when the freeze holds nothing", () => {
    assert.equal(bannerCopy([window], []).text, "No unreleased fix version ships inside this freeze's window.");
    assert.equal(bannerCopy([window], [gifts]).text, "CART 4.1 Holiday gift cards (Hold) ships inside this freeze's window, but the freeze does not hold it.");
    assert.equal(bannerCopy([window], [filing]).text, "PAY 2.4 Filing week (Clear) ships inside this freeze's window, and the freeze is waived for it.");
    assert.equal(
      bannerCopy([window], [gifts, filing]).text,
      "2 releases ship inside this freeze's window: CART 4.1 Holiday gift cards (Hold) and PAY 2.4 Filing week (Clear). The freeze is waived for PAY 2.4 Filing week (Clear). It does not hold the other.",
    );
    assert.equal(bannerCopy([window], [gifts, { ...gifts, versionId: "10042", versionName: "4.2" }]).text.endsWith("It holds none of them."), true);
    assert.equal(bannerCopy([window], [friday, friday]).text, "This freeze is blocking CART 4.0 Black Friday (No-go).");
  });

  it("asks for dates when the page has none", () => {
    const copy = bannerCopy([], [friday]);
    assert.equal(copy.appearance, "warning");
    assert.match(copy.text, /found no dates on it/);
  });

  it("keeps long lists short", () => {
    const many = Array.from({ length: 5 }, (_, index) => ({ ...friday, versionId: String(index), versionName: `4.${index}` }));
    assert.equal(bannerCopy([window], many).text, "This freeze is blocking CART 4.0 (No-go), CART 4.1 (No-go), CART 4.2 (No-go), and 2 more. 5 releases ship inside its window.");
  });
});

describe("fixtures", () => {
  it("keeps the Northwind filing-week freeze blocking 2.4", () => {
    const filingWeek = withPageIds(sampleSnapshots[0], { "dec-freeze": "77001" });
    assert.equal(pageStates(assess(filingWeek))["77001"], "blocking");
  });
});
