import { randomBytes } from "node:crypto";
import type { NextRequest } from "next/server";
import { authorizeUrl, isConfigured } from "@/lib/server/atlassian";
import { writeOAuthState } from "@/lib/server/session";

/* Starts "Sign in with Atlassian": a random state in a sealed cookie, then off to Atlassian's consent screen. */
export async function GET(request: NextRequest) {
  if (!isConfigured()) return new Response("Sign-in is not set up on this server yet.", { status: 503 });
  const wanted = request.nextUrl.searchParams.get("returnTo") ?? "/desk";
  // only a path on this site, so the callback cannot be used to send someone elsewhere
  const returnTo = wanted.startsWith("/") && !wanted.startsWith("//") ? wanted : "/desk";
  const state = randomBytes(24).toString("base64url");
  await writeOAuthState({ state, returnTo });
  return Response.redirect(authorizeUrl(request.nextUrl.origin, state), 302);
}
