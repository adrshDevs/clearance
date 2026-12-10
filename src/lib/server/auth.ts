import "server-only";
import { AtlassianError, refreshed } from "./atlassian";
import { clearSession, readSession, writeSession, type Session } from "./session";

/** What the browser may know about the session: who, and which sites. Never the tokens. */
export type PublicSession = {
  signedIn: true;
  accountId: string;
  name: string;
  picture?: string;
  sites: { id: string; name: string; url: string; avatarUrl?: string }[];
  cloudId?: string;
};

export function toPublic(session: Session): PublicSession {
  return {
    signedIn: true,
    accountId: session.accountId,
    name: session.name,
    picture: session.picture,
    sites: session.sites.map(({ id, name, url, avatarUrl }) => ({ id, name, url, avatarUrl })),
    cloudId: session.cloudId,
  };
}

/**
 * The current session with a usable access token, refreshing and re-sealing it when it is about to expire.
 * Only in a Route Handler, where the refreshed cookies can be written. A refresh Atlassian refuses signs the person out.
 */
export async function currentSession(): Promise<Session | null> {
  const session = await readSession();
  if (!session) return null;
  try {
    const next = await refreshed(session);
    if (!next) return session;
    await writeSession(next);
    return next;
  } catch (error) {
    if (error instanceof AtlassianError && error.status === 401) {
      await clearSession();
      return null;
    }
    throw error;
  }
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export function problem(error: unknown): Response {
  if (error instanceof AtlassianError) return json({ error: error.message }, error.status >= 400 ? error.status : 502);
  console.error(error);
  return json({ error: "Something went wrong on the Clearance server." }, 500);
}
