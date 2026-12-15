import { ask, type AskDesk, type Turn } from "@/lib/server/agent";
import { currentSession, json, problem } from "@/lib/server/auth";

/* POST { question, desk, turns }: the chat agent's answer about the release on the desk, and at most one proposed
   action. Signed-in people only, so the model key is not open to the internet. Nothing here changes Jira. */
export async function POST(request: Request) {
  const started = Date.now();
  try {
    const session = await currentSession();
    if (!session) return json({ ok: false, error: "Sign in with Atlassian first.", signedOut: true }, 401);
    const body = (await request.json().catch(() => ({}))) as { question?: unknown; desk?: unknown; turns?: unknown };
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question) return json({ ok: false, error: "Ask a question." }, 400);
    const desk = body.desk && typeof body.desk === "object" ? (body.desk as AskDesk) : {};
    const turns = Array.isArray(body.turns)
      ? body.turns.filter((turn): turn is Turn => Boolean(turn) && (turn.role === "you" || turn.role === "clearance") && typeof turn.text === "string")
      : [];
    const answer = await ask(desk, turns, question);
    console.info(`[ask] ${answer.model}${answer.offTopic ? " off-topic" : ""}${answer.proposal ? ` proposed ${answer.proposal.action}` : ""}, ${answer.tokens ?? "?"} tokens, in ${Date.now() - started} ms`);
    const { tokens: _tokens, ...reply } = answer;
    void _tokens;
    return json({ ok: true, ...reply });
  } catch (error) {
    console.warn(`[ask] failed after ${Date.now() - started} ms: ${error instanceof Error ? error.message : String(error)}`);
    return problem(error);
  }
}
