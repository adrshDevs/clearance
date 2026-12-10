import { listNames } from "./format";
import type { Verdict } from "./types";

export const TOKEN_LIMIT = 20;
/** The single token from before tokens had names. It keeps working, under this id, until an admin revokes it. */
export const DEFAULT_TOKEN = "default";

export type TokenRecord = {
  id: string;
  name: string;
  /** Project keys the token may ask about. Empty means every project. */
  projects: string[];
  createdBy: { name: string; accountId: string };
  createdAt: string;
};

export type TokenUse = { at: string; project: string; version: string; verdict?: Verdict };

/** Named tokens are `clr_<8 hex>.<secret>`. A token without the dot is the Default token. */
export function parseToken(token: string): { id: string; secret: string } | { legacy: string } | null {
  const named = /^clr_([0-9a-f]{8})\.([A-Za-z0-9_-]{20,})$/.exec(token);
  if (named) return { id: named[1], secret: named[2] };
  return /^clr_[A-Za-z0-9_-]{20,}$/.test(token) ? { legacy: token } : null;
}

export function tokenName(value: unknown): string | { error: string } {
  const name = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  return name ? name : { error: "Name the token after the pipeline that uses it, like “Payments deploy”." };
}

export function tokenProjects(value: unknown): string[] {
  const list = Array.isArray(value) ? value : String(value ?? "").split(",");
  const keys = list.map((item) => String(item).trim().toUpperCase()).filter((key) => /^[A-Z][A-Z0-9_]{1,9}$/.test(key));
  return [...new Set(keys)].slice(0, 20);
}

/** Why this token may not ask about the project, or null when it may. */
export function whyTokenIsRefused(projects: string[], projectKey: string): string | null {
  if (projects.length === 0 || projects.includes(projectKey.toUpperCase())) return null;
  return `This token only covers ${listNames(projects)}. Ask a Jira admin for a token that covers ${projectKey.toUpperCase()}.`;
}

export function tokenScope(projects: string[]): string {
  return projects.length === 0 ? "Every project" : projects.join(", ");
}
