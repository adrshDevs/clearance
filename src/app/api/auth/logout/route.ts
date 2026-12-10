import { clearSession } from "@/lib/server/session";

/* Signs out of the website. The Atlassian account itself stays signed in on Atlassian. */
export async function POST() {
  await clearSession();
  return new Response(null, { status: 204 });
}
