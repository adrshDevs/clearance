import { formatCivil, plural, verdictLabel } from "./format";
import { decisionFromText, freezeBlocksFromStorage } from "./map";
import { stripHtml } from "./parse";
import type { Brief, Snapshot, Verdict } from "./types";

/** Jira project property, one per version, that Confluence reads for the desk's verdict. Confluence cannot see the app's Jira storage. */
export const RELEASE_PROPERTY = "clearance-release-";

/** Confluence content property on pages labelled freeze. The page banner shows only where it exists. */
export const FREEZE_PROPERTY = "clearance-freeze";

/** How a Confluence page sits on a release's brief: holding it, noted without holding it, or waived on the desk. */
export type PageState = "blocking" | "noted" | "waived";

export type PublishedRelease = {
  v: 1;
  versionId: string;
  versionName: string;
  releaseDate: string | null;
  verdict: Verdict;
  score: number;
  headline: string;
  shipped: boolean;
  pages: Record<string, PageState>;
  at: string;
};

export function publishedRelease(brief: Brief, snapshot: Snapshot, at: string, shipped: boolean): PublishedRelease {
  return {
    v: 1,
    versionId: snapshot.release.id,
    versionName: snapshot.release.name,
    releaseDate: snapshot.release.releaseDate,
    verdict: brief.verdict,
    score: brief.score,
    headline: brief.headline,
    shipped,
    pages: pageStates(brief),
    at,
  };
}

/** Everything but the time, so republishing happens only when something a reader sees has changed. */
export function publishPrint(release: PublishedRelease): string {
  return JSON.stringify({ ...release, at: undefined });
}

/** Each Confluence page behind a signal on the brief. A page that holds the release in one block and is waived in another counts as holding it. */
export function pageStates(brief: Brief): Record<string, PageState> {
  const states: Record<string, PageState> = {};
  const rank: Record<PageState, number> = { blocking: 0, waived: 1, noted: 2 };
  const note = (signalId: string, state: PageState) => {
    const page = pageOfSignal(signalId);
    if (page && (!states[page] || rank[state] < rank[states[page]])) states[page] = state;
  };
  for (const signal of brief.signals) note(signal.id, signal.effect === "nogo" || signal.effect === "hold" ? "blocking" : "noted");
  for (const signal of brief.waived) note(signal.id, "waived");
  return states;
}

/** `freeze:123`, `freeze:123-2`, `approval:123` and `decision:123` all come from page 123. */
export function pageOfSignal(signalId: string): string | undefined {
  return /^(?:freeze|approval|decision):(\d+)(?:-\d+)?$/.exec(signalId)?.[1];
}

export type FreezeWindow = { start: string; end: string; versions: string[] };

/** The windows a freeze page declares: each Clearance freeze block, or else dates written in its text. */
export function freezeWindows(page: { id: string; title: string; storage: string }, referenceYear: number): FreezeWindow[] {
  const blocks = freezeBlocksFromStorage(page.storage).filter((block) => block.kind === "freeze");
  if (blocks.length > 0) {
    return blocks.flatMap((block) => (block.start ? [{ start: block.start, end: block.end ?? block.start, versions: block.versions }] : []));
  }
  const decision = decisionFromText({
    id: page.id,
    title: page.title,
    text: stripHtml(page.storage),
    owner: { name: "" },
    knownComponents: [],
    referenceYear,
  });
  if (decision.kind !== "freeze" || !decision.window || decision.status === "superseded") return [];
  return [{ start: decision.window.start, end: decision.window.end, versions: [] }];
}

export type ImpactRow = {
  projectKey: string;
  versionId?: string;
  versionName: string;
  releaseDate: string | null;
  verdict?: Verdict;
  score?: number;
  /** True when this page is on the release's brief at all. */
  affected: boolean;
  state?: PageState;
  url?: string;
};

export type BannerCopy = { appearance: "error" | "warning" | "information"; text: string; window?: string; url?: string };

/** A release in two of the page's windows keeps its strongest state. */
const ROW_RANK: Record<PageState | "none", number> = { blocking: 0, waived: 1, noted: 2, none: 3 };

export function bannerCopy(windows: FreezeWindow[], rows: ImpactRow[]): BannerCopy {
  if (windows.length === 0) {
    return {
      appearance: "warning",
      text: "This page is labelled freeze, but Clearance found no dates on it, so it cannot tell which releases the freeze covers. Add a Clearance freeze block, or write the window as “Freeze: 1 Dec to 7 Dec”.",
    };
  }
  const window = windows.length === 1 ? windowText(windows[0]) : `${windows.length} freeze windows`;
  const strongest = new Map<string, ImpactRow>();
  for (const row of rows) {
    const key = `${row.projectKey}:${row.versionId ?? row.versionName}`;
    const seen = strongest.get(key);
    if (!seen || ROW_RANK[row.state ?? "none"] < ROW_RANK[seen.state ?? "none"]) strongest.set(key, row);
  }
  const unique = [...strongest.values()];
  const blocking = unique.filter((row) => row.state === "blocking");
  const waived = unique.filter((row) => row.state === "waived");
  if (blocking.length > 0) {
    return {
      appearance: blocking.some((row) => row.verdict === "nogo") ? "error" : "warning",
      text: [
        `This freeze is blocking ${names(blocking)}.`,
        unique.length > 1 ? `${plural(unique.length, "release")} ship inside its window.` : "",
        waived.length > 0 ? `It is waived for ${names(waived)}.` : "",
      ].filter(Boolean).join(" "),
      window,
      url: blocking[0].url,
    };
  }
  if (unique.length === 0) {
    return { appearance: "information", text: "No unreleased fix version ships inside this freeze's window.", window };
  }
  if (unique.length === 1) {
    return {
      appearance: "information",
      text: waived.length > 0
        ? `${names(unique)} ships inside this freeze's window, and the freeze is waived for it.`
        : `${names(unique)} ships inside this freeze's window, but the freeze does not hold it.`,
      window,
      url: unique[0].url,
    };
  }
  const free = unique.length - waived.length;
  return {
    appearance: "information",
    text: [
      `${unique.length} releases ship inside this freeze's window: ${names(unique)}.`,
      waived.length > 0 ? `The freeze is waived for ${names(waived)}.` : "",
      free === unique.length ? "It holds none of them." : free > 0 ? `It does not hold the ${free === 1 ? "other" : "others"}.` : "",
    ].filter(Boolean).join(" "),
    window,
    url: (waived[0] ?? unique[0]).url,
  };
}

function names(rows: ImpactRow[]): string {
  const shown = rows.slice(0, 3).map((row) => `${row.projectKey} ${row.versionName}${row.verdict ? ` (${verdictLabel(row.verdict)})` : ""}`);
  if (rows.length > 3) return `${shown.join(", ")}, and ${rows.length - 3} more`;
  return shown.length <= 1 ? (shown[0] ?? "") : `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

function windowText(window: FreezeWindow): string {
  return window.end && window.end !== window.start ? `${formatCivil(window.start)} to ${formatCivil(window.end)}` : formatCivil(window.start);
}
