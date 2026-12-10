"use client";

import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/desk-ui";

export type SiteSummary = { id: string; name: string; url: string; avatarUrl?: string };

export type SessionState =
  | { status: "loading" }
  | { status: "signed-out"; available: boolean }
  | { status: "signed-in"; accountId: string; name: string; picture?: string; sites: SiteSummary[]; cloudId?: string };

/** The website's sign-in, read from /api/session. The tokens stay in the sealed cookie on the server. */
export function useSession() {
  const [state, setState] = useState<SessionState>({ status: "loading" });

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/session", { cache: "no-store" });
      const body = await response.json();
      if (body.signedIn) setState({ status: "signed-in", ...body });
      else setState({ status: "signed-out", available: Boolean(body.available) });
    } catch {
      setState({ status: "signed-out", available: false });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading the session once on mount
    void load();
  }, [load]);

  const chooseSite = useCallback(async (cloudId: string) => {
    const response = await fetch("/api/session", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cloudId }),
    });
    if (response.ok) {
      const body = await response.json();
      setState({ status: "signed-in", ...body });
    }
  }, []);

  const signOut = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setState({ status: "signed-out", available: true });
  }, []);

  return { state, chooseSite, signOut, reload: load };
}

function AtlassianMark() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-3.5 fill-current">
      <path d="M7.12 11.08a.53.53 0 0 0-.9.1L2.06 19.5a.55.55 0 0 0 .49.8h5.8a.53.53 0 0 0 .49-.3c1.25-2.58.49-6.51-1.72-8.92Z" />
      <path d="M10.18 3.5a11.45 11.45 0 0 0-.67 11.3l2.8 5.6a.55.55 0 0 0 .49.3h5.8a.55.55 0 0 0 .49-.8L11.12 3.5a.5.5 0 0 0-.94 0Z" />
    </svg>
  );
}

/** The header control: Sign in with Atlassian, or the person, their site, and Sign out. */
export function AccountControl({
  state,
  onChooseSite,
  onSignOut,
}: {
  state: SessionState;
  onChooseSite: (cloudId: string) => void;
  onSignOut: () => void;
}) {
  if (state.status === "loading") return <span className="h-6 w-28 animate-pulse rounded-md bg-fill-2" aria-hidden="true" />;

  if (state.status === "signed-out") {
    if (!state.available) return null;
    return (
      <a href="/api/auth/login?returnTo=/desk" className="k-btn k-btn--accent">
        <AtlassianMark />
        Sign in with Atlassian
      </a>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {state.sites.length > 1 ? (
        <label className="flex items-center">
          <span className="sr-only">Atlassian site</span>
          <select
            value={state.cloudId ?? ""}
            onChange={(event) => onChooseSite(event.target.value)}
            className="h-6 max-w-44 rounded-md bg-[#0a0d14] px-2 text-text-2 shadow-[inset_0_0_0_1px_var(--color-line-2)] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {state.cloudId ? null : <option value="">Choose a site</option>}
            {state.sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.name}
              </option>
            ))}
          </select>
        </label>
      ) : state.sites[0] ? (
        <span className="hidden text-mute md:inline">{state.sites[0].name}</span>
      ) : null}
      <span className="flex items-center gap-1.5" title={state.name}>
        {state.picture ? (
          // eslint-disable-next-line @next/next/no-img-element -- an Atlassian avatar on Atlassian's own domain
          <img src={state.picture} alt="" className="size-6 rounded-full" referrerPolicy="no-referrer" />
        ) : (
          <Avatar name={state.name} />
        )}
        <span className="hidden text-ink lg:inline">{state.name}</span>
      </span>
      <button type="button" onClick={onSignOut} className="k-btn k-btn--ghost">
        Sign out
      </button>
    </div>
  );
}
