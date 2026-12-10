import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";

/* The signed-in person's Atlassian tokens, sealed with AES-256-GCM into http-only cookies. The browser holds
   the cookie but cannot read it, and nothing is stored on the server, so there is no database to secure.
   An Atlassian access token is a long JWT, so the sealed value is split across cookies of at most 3,800 bytes. */

export type Site = { id: string; name: string; url: string; avatarUrl?: string; scopes: string[] };

export type Session = {
  accessToken: string;
  refreshToken: string;
  /** epoch milliseconds when the access token expires */
  expiresAt: number;
  accountId: string;
  name: string;
  picture?: string;
  sites: Site[];
  /** the site the person is working in */
  cloudId?: string;
};

const NAME = "clr_s";
const CHUNK = 3800;
const MAX_CHUNKS = 4;
/** how long a sign-in lasts: Atlassian's rotating refresh tokens expire after 90 days of not being used */
const MAX_AGE = 60 * 60 * 24 * 30;

function key(): Buffer {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("Set SESSION_SECRET to at least 32 random characters.");
  return createHash("sha256").update(secret).digest();
}

export function seal(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function unseal<T>(sealed: string): T | null {
  try {
    const raw = Buffer.from(sealed, "base64url");
    if (raw.length < 29) return null;
    const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

export async function readSession(): Promise<Session | null> {
  const jar = await cookies();
  let sealed = "";
  for (let index = 0; index < MAX_CHUNKS; index++) {
    const part = jar.get(`${NAME}.${index}`)?.value;
    if (!part) break;
    sealed += part;
  }
  if (!sealed) return null;
  const session = unseal<Session>(sealed);
  return session && typeof session.accessToken === "string" && typeof session.accountId === "string" ? session : null;
}

/** Only in a Route Handler or Server Function, where response cookies can be set. */
export async function writeSession(session: Session): Promise<void> {
  const jar = await cookies();
  const sealed = seal(session);
  const parts = Math.ceil(sealed.length / CHUNK);
  if (parts > MAX_CHUNKS) throw new Error("The session is too large for its cookies.");
  for (let index = 0; index < MAX_CHUNKS; index++) {
    const name = `${NAME}.${index}`;
    if (index < parts) jar.set(name, sealed.slice(index * CHUNK, (index + 1) * CHUNK), { ...cookieOptions, maxAge: MAX_AGE });
    else if (jar.has(name)) jar.delete(name);
  }
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  for (let index = 0; index < MAX_CHUNKS; index++) {
    const name = `${NAME}.${index}`;
    if (jar.has(name)) jar.delete(name);
  }
}

/** A short-lived sealed cookie for the OAuth state, so the callback can tell the sign-in started here. */
export async function writeOAuthState(state: { state: string; returnTo: string }): Promise<void> {
  (await cookies()).set("clr_oauth", seal(state), { ...cookieOptions, maxAge: 600 });
}

export async function takeOAuthState(): Promise<{ state: string; returnTo: string } | null> {
  const jar = await cookies();
  const raw = jar.get("clr_oauth")?.value;
  if (raw) jar.delete("clr_oauth");
  return raw ? unseal(raw) : null;
}
