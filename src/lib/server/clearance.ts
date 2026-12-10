import "server-only";
import { AtlassianError, productBase } from "./atlassian";
import type { Session } from "./session";

/* The Clearance backend for a site is the Forge app installed on it. Its web API answers only this website (the
   shared CLEARANCE_WEB_KEY) and only as the signed-in person (their OAuth token). */

/** The actions the website may ask for. The Forge side keeps its own, identical list. */
export const ACTIONS = [
  "listProjects",
  "listVersions",
  "getBrief",
  "waiveSignal",
  "withdrawWaiver",
  "requestWaiver",
  "decideRequest",
  "signOff",
  "askForSignOff",
  "fileDecision",
  "listReleases",
  "getQueue",
  "getShipped",
  "rowVerdict",
] as const;

export type Action = (typeof ACTIONS)[number];

export class NotInstalled extends Error {}

/** The project property the Forge app writes its address to: `clearance-web` in production. */
function propertyKey(): string {
  const environment = (process.env.CLEARANCE_ENVIRONMENT ?? "production").toLowerCase();
  return environment === "production" ? "clearance-web" : `clearance-web-${environment}`;
}

async function jira<T>(session: Session, path: string): Promise<{ status: number; body: T | null }> {
  if (!session.cloudId) throw new AtlassianError("Choose an Atlassian site first.", 400);
  const response = await fetch(`${productBase(session.cloudId, "jira")}${path}`, {
    headers: { Authorization: `Bearer ${session.accessToken}`, Accept: "application/json" },
    cache: "no-store",
  });
  if (response.status === 401) throw new AtlassianError("Sign in with Atlassian again.", 401);
  return { status: response.status, body: response.ok ? ((await response.json()) as T) : null };
}

/* found addresses, per site, for this server process: discovery reads up to 50 project properties, so once is enough */
const found = new Map<string, string>();

/**
 * This site's web API address. A local override (CLEARANCE_WEB_API_URL) wins; otherwise it is read from the project
 * property the Forge app writes when it is installed and whenever a desk is opened in Jira.
 */
export async function webApiUrl(session: Session): Promise<string> {
  if (process.env.CLEARANCE_WEB_API_URL) return process.env.CLEARANCE_WEB_API_URL;
  if (!session.cloudId) throw new AtlassianError("Choose an Atlassian site first.", 400);
  const cached = found.get(session.cloudId);
  if (cached) return cached;

  const page = await jira<{ values?: Array<{ key: string }> }>(session, "/rest/api/3/project/search?maxResults=50&orderBy=-lastIssueUpdatedTime");
  const key = propertyKey();
  for (const project of page.body?.values ?? []) {
    const property = await jira<{ value?: { url?: unknown } }>(session, `/rest/api/3/project/${encodeURIComponent(project.key)}/properties/${key}`);
    const url = property.body?.value?.url;
    if (typeof url === "string" && url.startsWith("https://")) {
      found.set(session.cloudId, url);
      return url;
    }
  }
  throw new NotInstalled(
    "Clearance is not installed on this site yet, or it has not been opened in Jira since it was installed. Install it, or open Clearance in any project once.",
  );
}

/** Runs one Clearance action on the site, as the signed-in person. */
export async function callClearance(session: Session, action: Action, payload: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  const key = process.env.CLEARANCE_WEB_KEY;
  if (!key) throw new AtlassianError("Set CLEARANCE_WEB_KEY on the website server.", 500);
  const url = await webApiUrl(session);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.accessToken}`,
      "x-clearance-key": key,
    },
    body: JSON.stringify({ action, payload }),
    cache: "no-store",
  });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (response.status === 401) throw new AtlassianError(String(body?.error ?? "Sign in with Atlassian again."), 401);
  if (!response.ok || !body) {
    if (session.cloudId) found.delete(session.cloudId);
    throw new AtlassianError(String(body?.error ?? `Clearance answered ${response.status}.`), 502);
  }
  return body;
}
