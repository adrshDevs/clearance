import { isConfigured } from "@/lib/server/atlassian";
import { currentSession, json, problem, toPublic } from "@/lib/server/auth";
import { writeSession } from "@/lib/server/session";

/* Who is signed in and which Atlassian sites they can reach. Never the tokens. */
export async function GET() {
  try {
    const session = await currentSession();
    if (!session) return json({ signedIn: false, available: isConfigured() });
    return json(toPublic(session));
  } catch (error) {
    return problem(error);
  }
}

/* Choose the site to work in: { cloudId } */
export async function PATCH(request: Request) {
  try {
    const session = await currentSession();
    if (!session) return json({ error: "Sign in with Atlassian first." }, 401);
    const body = (await request.json().catch(() => ({}))) as { cloudId?: unknown };
    const site = session.sites.find((item) => item.id === body.cloudId);
    if (!site) return json({ error: "That site is not one your account can reach." }, 400);
    const next = { ...session, cloudId: site.id };
    await writeSession(next);
    return json(toPublic(next));
  } catch (error) {
    return problem(error);
  }
}
