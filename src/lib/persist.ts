import type { ReleaseDecision, Waiver } from "../../forge/src/engine/types";

export type DeskMessage = {
  id: string;
  role: "you" | "clearance";
  text: string;
  skill?: string;
  at: string;
  /** An action the chat agent proposed. It runs only when the person confirms it. */
  proposal?: { action: string; payload: Record<string, unknown>; summary: string; state: "pending" | "running" | "done" | "cancelled" | "failed" };
};

export type PersistedDesk = {
  releaseId: string;
  lens: string;
  waiversByRelease: Record<string, Waiver[]>;
  decisions: Record<string, ReleaseDecision>;
  messages: DeskMessage[];
};

export const DESK_STORAGE_KEY = "clearance.desk.v1";
const KEY = DESK_STORAGE_KEY;

export function parsePersisted(raw: string | null): PersistedDesk | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PersistedDesk>;
    if (!value || typeof value !== "object" || typeof value.releaseId !== "string") return null;
    return {
      releaseId: value.releaseId,
      lens: typeof value.lens === "string" ? value.lens : "version",
      waiversByRelease:
        value.waiversByRelease && typeof value.waiversByRelease === "object"
          ? value.waiversByRelease
          : {},
      decisions: value.decisions && typeof value.decisions === "object" ? value.decisions : {},
      messages: Array.isArray(value.messages) ? value.messages.slice(-30) : [],
    };
  } catch {
    return null;
  }
}

export function loadDesk(): { ok: true; value: PersistedDesk | null } | { ok: false } {
  const raw = window.localStorage.getItem(KEY);
  if (!raw) return { ok: true, value: null };
  const value = parsePersisted(raw);
  return value ? { ok: true, value } : { ok: false };
}

export function saveDesk(value: PersistedDesk) {
  window.localStorage.setItem(KEY, JSON.stringify(value));
}

export function clearDesk() {
  window.localStorage.removeItem(KEY);
}
