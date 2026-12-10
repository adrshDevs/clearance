"use client";

import { allSampleSnapshots, sampleSnapshots } from "../../forge/src/engine/fixtures";
import type { ReleaseDecision, Waiver } from "../../forge/src/engine/types";
import { DESK_STORAGE_KEY, clearDesk, parsePersisted, type DeskMessage, type PersistedDesk } from "./persist";

export type DeskStore = { status: "ready"; desk: PersistedDesk } | { status: "error" };

const EMPTY: PersistedDesk = {
  releaseId: sampleSnapshots[0].release.id,
  lens: "version",
  waiversByRelease: {},
  decisions: {},
  messages: [],
};

const EMPTY_STORE: DeskStore = { status: "ready", desk: EMPTY };
const ERROR_STORE: DeskStore = { status: "error" };

let cachedRaw = "";
let cached: DeskStore = EMPTY_STORE;
const listeners = new Set<() => void>();

function snapshotFor(id: string) {
  return allSampleSnapshots.find((item) => item.release.id === id);
}

function usable(desk: PersistedDesk): PersistedDesk | null {
  const snapshot = snapshotFor(desk.releaseId);
  if (!snapshot) return null;
  const waiversByRelease: Record<string, Waiver[]> = {};
  for (const [key, list] of Object.entries(desk.waiversByRelease ?? {})) {
    if (!Array.isArray(list)) continue;
    waiversByRelease[key] = list.filter(
      (item) =>
        item &&
        typeof item.signalId === "string" &&
        typeof item.reason === "string" &&
        typeof item.actorName === "string" &&
        typeof item.at === "string",
    );
  }
  const lens =
    desk.lens === "version" || snapshot.issues.some((issue) => issue.key === desk.lens) ? desk.lens : "version";
  return {
    releaseId: desk.releaseId,
    lens,
    waiversByRelease,
    decisions: desk.decisions && typeof desk.decisions === "object" ? desk.decisions : {},
    messages: Array.isArray(desk.messages) ? desk.messages.slice(-30) : [],
  };
}

function read(): DeskStore {
  if (typeof window === "undefined") return EMPTY_STORE;
  let raw: string;
  try {
    raw = window.localStorage.getItem(DESK_STORAGE_KEY) ?? "";
  } catch {
    return ERROR_STORE;
  }
  if (raw === cachedRaw) return cached;
  cachedRaw = raw;
  if (!raw) {
    cached = EMPTY_STORE;
    return cached;
  }
  const parsed = parsePersisted(raw);
  if (!parsed) {
    cached = ERROR_STORE;
    return cached;
  }
  const desk = usable(parsed);
  cached = desk ? { status: "ready", desk } : EMPTY_STORE;
  return cached;
}

function emit() {
  for (const listener of listeners) listener();
}

function commit(desk: PersistedDesk) {
  const next = usable(desk) ?? EMPTY;
  const raw = JSON.stringify(next);
  try {
    window.localStorage.setItem(DESK_STORAGE_KEY, raw);
  } catch {
    cached = ERROR_STORE;
    cachedRaw = "\u0000";
    emit();
    return;
  }
  cachedRaw = raw;
  cached = { status: "ready", desk: next };
  emit();
}

function current(): PersistedDesk {
  const snap = read();
  return snap.status === "ready" ? snap.desk : EMPTY;
}

export function subscribeDesk(listener: () => void) {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== DESK_STORAGE_KEY) return;
    cachedRaw = "\u0000";
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function getDeskSnapshot(): DeskStore {
  return read();
}

export function getDeskServerSnapshot(): DeskStore {
  return EMPTY_STORE;
}

export function storeSelectRelease(id: string, lens: string) {
  const next = snapshotFor(id);
  if (!next) return;
  const nextLens = lens === "version" || next.issues.some((issue) => issue.key === lens) ? lens : "version";
  commit({ ...current(), releaseId: id, lens: nextLens });
}

export function storeSetLens(lens: string) {
  commit({ ...current(), lens });
}

export function storeSaveWaiver(releaseId: string, waiver: Waiver) {
  const desk = current();
  const existing = desk.waiversByRelease[releaseId] ?? [];
  commit({
    ...desk,
    waiversByRelease: {
      ...desk.waiversByRelease,
      [releaseId]: [...existing.filter((item) => item.signalId !== waiver.signalId), waiver],
    },
  });
}

export function storeSaveDecision(releaseId: string, decision: ReleaseDecision) {
  const desk = current();
  commit({ ...desk, decisions: { ...desk.decisions, [releaseId]: decision } });
}

export function storeAppendMessages(messages: DeskMessage[]) {
  const desk = current();
  commit({ ...desk, messages: [...desk.messages, ...messages].slice(-30) });
}

export function storeResetDesk() {
  try {
    clearDesk();
  } catch {
    cached = ERROR_STORE;
    cachedRaw = "\u0000";
    emit();
    return;
  }
  cachedRaw = "";
  cached = EMPTY_STORE;
  emit();
}
