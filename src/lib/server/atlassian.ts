import "server-only";
import type { Session, Site } from "./session";

/* Atlassian OAuth 2.0 (3LO): the website acts as the signed-in person, with only what their own account can see.
   https://developer.atlassian.com/cloud/jira/platform/oauth-2-3lo-apps/ */

const AUTH = "https://auth.atlassian.com";
const API = "https://api.atlassian.com";

/** What Clearance asks for: read and write Jira work, read Confluence, and a refresh token. */
export const SCOPES = [
  "read:me",
  "read:account",
  "read:jira-user",
  "read:jira-work",
  "write:jira-work",
  "read:confluence-content.all",
  "read:confluence-content.summary",
  "read:confluence-space.summary",
  "search:confluence",
  "offline_access",
];

export class AtlassianError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function client() {
  const id = process.env.ATLASSIAN_CLIENT_ID;
  const secret = process.env.ATLASSIAN_CLIENT_SECRET;
  if (!id || !secret) throw new AtlassianError("Set ATLASSIAN_CLIENT_ID and ATLASSIAN_CLIENT_SECRET.", 500);
  return { id, secret };
}

export function isConfigured(): boolean {
  return Boolean(process.env.ATLASSIAN_CLIENT_ID && process.env.ATLASSIAN_CLIENT_SECRET && process.env.SESSION_SECRET);
}

/** The callback address. It must match one registered on the OAuth app exactly. */
export function redirectUri(origin: string): string {
  const base = (process.env.APP_URL ?? origin).replace(/\/$/, "");
  return `${base}/api/auth/callback`;
}

export function authorizeUrl(origin: string, state: string): string {
  const params = new URLSearchParams({
    audience: "api.atlassian.com",
    client_id: client().id,
    scope: SCOPES.join(" "),
    redirect_uri: redirectUri(origin),
    state,
    response_type: "code",
    prompt: "consent",
  });
  return `${AUTH}/authorize?${params}`;
}

type TokenReply = { access_token: string; refresh_token?: string; expires_in: number; scope: string };

async function token(body: Record<string, string>): Promise<TokenReply> {
  const { id, secret } = client();
  const response = await fetch(`${AUTH}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, client_id: id, client_secret: secret }),
    cache: "no-store",
  });
  if (!response.ok) throw new AtlassianError(`Atlassian refused the sign-in (${response.status}).`, 401);
  return (await response.json()) as TokenReply;
}

async function bearer<T>(url: string, accessToken: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new AtlassianError(`Atlassian answered ${response.status} for ${new URL(url).pathname}.`, response.status);
  return (await response.json()) as T;
}

type Me = { account_id: string; name: string; picture?: string };
type Resource = { id: string; name: string; url: string; avatarUrl?: string; scopes: string[] };

/** The Jira and Confluence sites the token reaches. One site appears once per product, so they are merged. */
async function sitesFor(accessToken: string): Promise<Site[]> {
  const resources = await bearer<Resource[]>(`${API}/oauth/token/accessible-resources`, accessToken);
  const byId = new Map<string, Site>();
  for (const resource of resources) {
    const existing = byId.get(resource.id);
    if (existing) existing.scopes = [...new Set([...existing.scopes, ...resource.scopes])];
    else byId.set(resource.id, { id: resource.id, name: resource.name, url: resource.url, avatarUrl: resource.avatarUrl, scopes: resource.scopes });
  }
  return [...byId.values()];
}

/** Turns the code from the callback into a full session: tokens, who it is, and their sites. */
export async function signIn(code: string, origin: string): Promise<Session> {
  const reply = await token({ grant_type: "authorization_code", code, redirect_uri: redirectUri(origin) });
  if (!reply.refresh_token) throw new AtlassianError("Atlassian did not return a refresh token.", 401);
  const [me, sites] = await Promise.all([bearer<Me>(`${API}/me`, reply.access_token), sitesFor(reply.access_token)]);
  return {
    accessToken: reply.access_token,
    refreshToken: reply.refresh_token,
    expiresAt: Date.now() + reply.expires_in * 1000,
    accountId: me.account_id,
    name: me.name,
    picture: me.picture,
    sites,
    cloudId: sites.length === 1 ? sites[0].id : undefined,
  };
}

/** A fresh access token when this one is within a minute of expiring. Refresh tokens rotate, so both are replaced. */
export async function refreshed(session: Session): Promise<Session | null> {
  if (session.expiresAt - Date.now() > 60_000) return null;
  const reply = await token({ grant_type: "refresh_token", refresh_token: session.refreshToken });
  return {
    ...session,
    accessToken: reply.access_token,
    refreshToken: reply.refresh_token ?? session.refreshToken,
    expiresAt: Date.now() + reply.expires_in * 1000,
  };
}

/** The base URL for a product's REST API on one site, through the API gateway. */
export function productBase(cloudId: string, product: "jira" | "confluence"): string {
  return `${API}/ex/${product}/${cloudId}`;
}
