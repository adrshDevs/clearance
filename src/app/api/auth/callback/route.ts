import { timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { AtlassianError, signIn } from "@/lib/server/atlassian";
import { takeOAuthState, writeSession } from "@/lib/server/session";

function sameState(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/* Atlassian sends the person back here with a code. Check the state, trade the code for tokens, seal the session. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const saved = await takeOAuthState();
  const back = (reason: string) => Response.redirect(new URL(`/desk?signin=${reason}`, request.nextUrl.origin), 302);

  if (params.get("error")) return back("declined");
  const code = params.get("code");
  const state = params.get("state");
  if (!saved || !code || !state || !sameState(state, saved.state)) return back("expired");

  try {
    const session = await signIn(code, request.nextUrl.origin);
    await writeSession(session);
  } catch (error) {
    console.error(error);
    return back(error instanceof AtlassianError ? "refused" : "failed");
  }
  return Response.redirect(new URL(saved.returnTo, request.nextUrl.origin), 302);
}
