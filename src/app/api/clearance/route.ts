import { ACTIONS, callClearance, NotInstalled, type Action } from "@/lib/server/clearance";
import { currentSession, json, problem } from "@/lib/server/auth";

/* POST { action, payload }: one Clearance action on the chosen site, as the signed-in person.
   The answer is what the Jira screens get from the same resolver. */
export async function POST(request: Request) {
  const started = Date.now();
  try {
    const session = await currentSession();
    if (!session) return json({ ok: false, error: "Sign in with Atlassian first.", signedOut: true }, 401);
    if (!session.cloudId) return json({ ok: false, error: "Choose an Atlassian site first." }, 400);
    const body = (await request.json().catch(() => ({}))) as { action?: unknown; payload?: unknown };
    const action = typeof body.action === "string" && (ACTIONS as readonly string[]).includes(body.action) ? (body.action as Action) : null;
    if (!action) return json({ ok: false, error: "Unknown action." }, 400);
    const payload = body.payload && typeof body.payload === "object" ? (body.payload as Record<string, unknown>) : {};
    const answer = await callClearance(session, action, payload);
    console.info(`[clearance] ${action} ${answer.ok === false ? `refused: ${String(answer.error)}` : "ok"} in ${Date.now() - started} ms`);
    return json(answer);
  } catch (error) {
    console.warn(`[clearance] failed after ${Date.now() - started} ms: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof NotInstalled) return json({ ok: false, error: error.message, notInstalled: true }, 404);
    return problem(error);
  }
}
