"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import { answerQuestion } from "../../forge/src/engine/agent";
import { effectLabel, formatTimestamp, formatWeekday, verdictLabel } from "../../forge/src/engine/format";
import type { Signal, Snapshot, Verdict } from "../../forge/src/engine/types";
import { MIN_WAIVER_REASON } from "../../forge/src/engine/types";
import type { DeskView } from "../../forge/src/shared";
import { AccountControl, type SessionState } from "@/components/account";
import { AgentPanel } from "@/components/agent-panel";
import { BriefView } from "@/components/brief-view";
import { ReasonCount } from "@/components/desk";
import { Chip, KeyText, Mark, selectWholeKey, toneFill } from "@/components/desk-ui";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { DeskMessage } from "@/lib/persist";

/* The desk on real data: the signed-in person's Atlassian site, through the website's server and the Clearance
   backend on that site. Every verdict, waiver and filing here is the same record the Jira screens show. */

type Answer = Record<string, unknown> & { ok: boolean; error?: string };

async function clearance<T extends Answer>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch("/api/clearance", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, payload }),
  });
  const body = (await response.json().catch(() => ({ ok: false, error: "The Clearance server did not answer." }))) as T;
  if (!response.ok && body.ok !== false) return { ok: false, error: `The Clearance server answered ${response.status}.` } as T;
  return body;
}

type Project = { key: string; name: string; avatarUrl?: string };
type Version = { id: string; name: string; releaseDate: string | null };
type Row = { verdict: Verdict; score: number; headline: string } | "loading" | "failed";
type LiveDeskView = DeskView & { snapshot?: Snapshot };

/* Per-viewer conveniences in this browser only: the last project and version opened, and the last brief read, so a
   return visit shows something at once while the live read runs. Every read and write may fail (private windows). */
function remembered(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // a convenience only
  }
}

const projectMemory = (cloudId: string) => `clearance.live.project.${cloudId}`;
const versionMemory = (cloudId: string, projectKey: string) => `clearance.live.version.${cloudId}.${projectKey}`;
const deskMemory = (cloudId: string, projectKey: string, versionId: string) => `clearance.live.desk.${cloudId}.${projectKey}.${versionId}`;

function cachedDesk(key: string): LiveDeskView | null {
  try {
    const text = window.sessionStorage.getItem(key);
    return text ? (JSON.parse(text) as LiveDeskView) : null;
  } catch {
    return null;
  }
}

function cacheDesk(key: string, desk: LiveDeskView) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(desk));
  } catch {
    // too large or blocked: the next visit reads live, as before
  }
}

const SUGGESTIONS = ["Is this release clear to ship?", "What is blocking it?", "Who needs to act?", "What would make it clear?"];

export function LiveDesk({
  state,
  onChooseSite,
  onSignOut,
  onShowSample,
}: {
  state: Extract<SessionState, { status: "signed-in" }>;
  onChooseSite: (cloudId: string) => void;
  onSignOut: () => void;
  onShowSample: () => void;
}) {
  const site = state.sites.find((item) => item.id === state.cloudId);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const cloud = state.cloudId ?? "";
  /* the last project and version opened start loading at once, beside the project and version lists */
  const [projectKey, setProjectKey] = useState<string>(() => remembered(projectMemory(cloud)));
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [versionId, setVersionId] = useState<string>(() => (projectKey ? remembered(versionMemory(cloud, projectKey)) : ""));
  const versionRef = useRef(versionId);
  useEffect(() => {
    versionRef.current = versionId;
  }, [versionId]);
  const [desk, setDesk] = useState<LiveDeskView | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notInstalled, setNotInstalled] = useState(false);
  const [lens, setLens] = useState("version");
  const [waiveSignal, setWaiveSignal] = useState<Signal | null>(null);
  const [fileOpen, setFileOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(true);
  const [messages, setMessages] = useState<DeskMessage[]>([]);
  const [thinking, setThinking] = useState(false);
  /* the model behind the chat; when the server has none, the desk answers with Clearance's own rules */
  const [agentLive, setAgentLive] = useState(true);

  /* the site's projects; the last one opened comes back first */
  useEffect(() => {
    let live = true;
    void clearance<Answer & { projects?: Project[] }>("listProjects").then((answer) => {
      if (!live) return;
      if (!answer.ok) {
        if (answer.notInstalled) setNotInstalled(true);
        else setError(answer.error ?? "Clearance could not list the projects on this site.");
        setProjects([]);
        return;
      }
      const list = answer.projects ?? [];
      setProjects(list);
      setProjectKey((current) => {
        if (list.some((project) => project.key === current)) return current;
        const first = list[0]?.key ?? "";
        setVersionId(first ? remembered(versionMemory(state.cloudId ?? "", first)) : "");
        return first;
      });
    });
    return () => {
      live = false;
    };
  }, [state.cloudId]);

  /* the project's unreleased versions, each with its verdict loaded beside it */
  useEffect(() => {
    if (!projectKey) return;
    let live = true;
    remember(projectMemory(state.cloudId ?? ""), projectKey);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new project starts from an empty list
    setVersions(null);
    setRows({});
    setDesk((current) => (current?.projectKey === projectKey ? current : null));
    void clearance<Answer & { versions?: Version[] }>("listVersions", { projectKey }).then((answer) => {
      if (!live) return;
      if (!answer.ok) {
        setError(answer.error ?? "Clearance could not list the versions.");
        setVersions([]);
        return;
      }
      const list = answer.versions ?? [];
      setVersions(list);
      const chosen = list.some((version) => version.id === versionRef.current) ? versionRef.current : (list[0]?.id ?? "");
      setVersionId(chosen);
      setRows((current) => ({ ...Object.fromEntries(list.map((version) => [version.id, "loading" as Row])), ...(current[chosen] ? { [chosen]: current[chosen] } : {}) }));
      /* the chosen version's verdict comes with its brief, so only the others are read here */
      for (const version of list.filter((item) => item.id !== chosen)) {
        void clearance<Answer & { verdict?: Verdict; score?: number; headline?: string }>("rowVerdict", { projectKey, versionId: version.id }).then((row) => {
          if (!live) return;
          setRows((current) => ({
            ...current,
            [version.id]: row.ok && row.verdict ? { verdict: row.verdict, score: row.score ?? 0, headline: row.headline ?? "" } : "failed",
          }));
        });
      }
    });
    return () => {
      live = false;
    };
  }, [projectKey, state.cloudId]);

  const show = useCallback(
    (answer: Answer) => {
      if (!answer.ok) {
        setError(answer.error ?? "Clearance could not do that.");
        return false;
      }
      const next = answer as unknown as LiveDeskView;
      setDesk(next);
      cacheDesk(deskMemory(state.cloudId ?? "", next.projectKey, next.versionId), next);
      setError(null);
      setRows((current) => ({ ...current, [next.versionId]: { verdict: next.brief.verdict, score: next.brief.score, headline: next.brief.headline } }));
      return true;
    },
    [state.cloudId],
  );

  /* the brief for the chosen version: the last one read in this tab shows at once, then the live one replaces it */
  useEffect(() => {
    if (!projectKey || !versionId) return;
    let live = true;
    remember(versionMemory(state.cloudId ?? "", projectKey), versionId);
    const cached = cachedDesk(deskMemory(state.cloudId ?? "", projectKey, versionId));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show the loading state while the brief is read
    if (cached) setDesk(cached);
    setLoadingBrief(true);
    setLens("version");
    void clearance("getBrief", { projectKey, versionId }).then((answer) => {
      if (!live) return;
      show(answer);
      setLoadingBrief(false);
    });
    return () => {
      live = false;
    };
  }, [projectKey, versionId, show, state.cloudId]);

  async function act(action: string, payload: Record<string, unknown>): Promise<boolean> {
    if (!desk) return false;
    return show(await clearance(action, { projectKey: desk.projectKey, versionId: desk.versionId, ...payload }));
  }

  function openChat() {
    setChatOpen(true);
  }

  function say(message: Omit<DeskMessage, "id" | "at">) {
    const at = new Date().toISOString();
    setMessages((current) => [...current, { id: `${at}-${current.length}`, at, ...message }]);
  }

  /** Clearance's own rule-based answer, from the snapshot on the desk. */
  function answerLocally(question: string, skill?: string) {
    if (!desk?.snapshot) return;
    const waivers = { [desk.snapshot.release.id]: desk.brief.waived.map((signal) => signal.waiver) };
    const reply = answerQuestion(question, [desk.snapshot], desk.snapshot.release.id, waivers);
    say({ role: "clearance", text: reply.text, skill: skill ?? reply.skill });
  }

  async function ask(question: string) {
    if (!desk || thinking) return;
    const turns = messages.map(({ role, text }) => ({ role, text }));
    say({ role: "you", text: question });
    if (!agentLive) {
      answerLocally(question);
      return;
    }
    /* the brief plus a compact view of what the project and version contain, never the whole snapshot */
    const { snapshot, ...brief } = desk;
    const context = {
      ...brief,
      facts: snapshot
        ? {
            projectLead: snapshot.project.lead?.name,
            versionDescription: snapshot.release.description,
            ci: snapshot.ci,
            workItems: snapshot.issues.map((issue) => ({
              key: issue.key,
              summary: issue.summary,
              type: issue.type,
              status: issue.statusName,
              priority: issue.priority,
              assignee: issue.assignee?.name,
              components: issue.components,
            })),
            decisions: snapshot.decisions.map((decision) => ({
              title: decision.title,
              kind: decision.kind,
              status: decision.status,
              summary: decision.summary,
              owner: decision.owner.name,
              window: decision.window,
            })),
            pullRequests: snapshot.pullRequests.map((pull) => ({ title: pull.title, issueKey: pull.issueKey, status: pull.status, author: pull.author.name })),
            goals: snapshot.goals.map((goal) => goal.title),
          }
        : undefined,
    };
    setThinking(true);
    try {
      const response = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, turns, desk: context }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        text?: string;
        error?: string;
        proposal?: { action: string; payload: Record<string, unknown>; summary: string };
      };
      if (response.status === 503) {
        setAgentLive(false);
        answerLocally(question);
        return;
      }
      /* the model's free quota is used up for the moment: answer this one with Clearance's own rules */
      if (response.status === 429) {
        answerLocally(question, "Clearance rules · AI busy");
        return;
      }
      if (!body.ok) {
        say({ role: "clearance", text: body.error ?? "The chat could not answer. Try again." });
        return;
      }
      say({
        role: "clearance",
        text: body.text ?? "",
        /* a proposal belongs to the version it was made on, even if the desk moves on before it is confirmed */
        proposal: body.proposal
          ? { ...body.proposal, payload: { ...body.proposal.payload, projectKey: desk.projectKey, versionId: desk.versionId }, state: "pending" }
          : undefined,
      });
    } catch {
      say({ role: "clearance", text: "The chat could not be reached. Try again." });
    } finally {
      setThinking(false);
    }
  }

  function setProposalState(messageId: string, state: NonNullable<DeskMessage["proposal"]>["state"]) {
    setMessages((current) =>
      current.map((message) => (message.id === messageId && message.proposal ? { ...message, proposal: { ...message.proposal, state } } : message)),
    );
  }

  async function decideProposal(messageId: string, confirm: boolean) {
    const proposal = messages.find((message) => message.id === messageId)?.proposal;
    if (!proposal || proposal.state !== "pending") return;
    if (!confirm) {
      setProposalState(messageId, "cancelled");
      return;
    }
    setProposalState(messageId, "running");
    setProposalState(messageId, (await act(proposal.action, proposal.payload)) ? "done" : "failed");
  }

  const snapshot = desk?.snapshot;
  const column = `mx-auto px-4 sm:px-6 ${chatOpen ? "max-w-[760px]" : "max-w-[760px] xl:max-w-[min(1100px,88%)]"}`;

  return (
    <div
      className={`desk min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[22rem_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)] lg:overflow-hidden ${chatOpen ? "xl:grid-cols-[22rem_minmax(0,1fr)_23rem]" : ""}`}
    >
      <header className="border-b border-line bg-fill lg:col-span-full">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 select-none sm:px-6 lg:h-11 lg:flex-nowrap lg:py-0 lg:pl-4">
          <Link href="/" className="flex items-center gap-2 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Mark className="size-[18px]" />
            <span className="text-[15px] leading-none font-medium tracking-normal text-ink">Clearance</span>
          </Link>
          <p className="hidden min-w-0 truncate leading-4 text-mute sm:block">
            <i aria-hidden="true" className="mr-2 text-soft not-italic">
              /
            </i>
            {site?.name ?? "Your site"} <i className="mx-1 text-soft not-italic">/</i> <b className="font-medium text-ink">Unreleased</b>
          </p>
          <span className="flex-1" />
          <Chip tone="clear" className="hidden sm:inline-flex">
            Live
          </Chip>
          <button
            type="button"
            onClick={onShowSample}
            className="rounded-sm text-mute underline-offset-4 outline-none hover:text-ink hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Sample desk
          </button>
          <AccountControl state={state} onChooseSite={onChooseSite} onSignOut={onSignOut} />
        </div>
      </header>

      <aside className="min-h-0 border-b border-line lg:flex lg:flex-col lg:border-r lg:border-b-0">
        <div className="border-b border-line p-3">
          <label htmlFor="live-project" className="mb-1.5 block leading-4 text-soft select-none">
            Project
          </label>
          <select
            id="live-project"
            value={projectKey}
            disabled={!projects?.length}
            onChange={(event) => {
              const next = event.target.value;
              setVersionId(remembered(versionMemory(state.cloudId ?? "", next)));
              setProjectKey(next);
            }}
            className="h-8 w-full rounded-md bg-[#0a0d14] px-2 text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {projects === null ? <option>Loading projects…</option> : null}
            {projects?.length === 0 ? <option>No projects you can see</option> : null}
            {projects?.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name} ({project.key})
              </option>
            ))}
          </select>
        </div>
        <p className="px-4 pt-3 pb-1.5 leading-4 text-soft select-none">Unreleased versions</p>
        <ul className="flex gap-2 overflow-x-auto px-3 pb-3 scroll-quiet lg:block lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-0 lg:pb-0">
          {versions === null && projectKey ? <li className="px-4 py-3 text-mute">Loading versions…</li> : null}
          {versions?.length === 0 ? <li className="px-4 py-3 text-mute">No unreleased versions in this project.</li> : null}
          {versions?.map((version) => {
            const row = rows[version.id];
            const selected = version.id === versionId;
            return (
              <li key={version.id} className="shrink-0 lg:border-b lg:border-line">
                <button
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setVersionId(version.id)}
                  className={cn(
                    "relative grid h-14 w-64 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-md px-4 text-left transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset lg:w-full lg:rounded-none",
                    selected ? "bg-fill" : "hover:bg-fill/60",
                  )}
                >
                  {selected ? <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-harbor" /> : null}
                  <span className="min-w-0">
                    <span className="block truncate leading-5 font-medium text-ink">{version.name}</span>
                    <span className="block truncate leading-4 text-mute">
                      {version.releaseDate ? formatWeekday(version.releaseDate) : "No date"}
                      {typeof row === "object" ? (
                        <>
                          {" · "}
                          <span className="tabular-nums">{row.score}/100</span>
                        </>
                      ) : null}
                    </span>
                  </span>
                  {typeof row === "object" ? (
                    <Chip tone={row.verdict}>{verdictLabel(row.verdict)}</Chip>
                  ) : row === "failed" ? (
                    <Chip>Unread</Chip>
                  ) : (
                    <span className="h-[22px] w-14 animate-pulse rounded-md bg-fill-2" aria-hidden="true" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <main onDoubleClick={selectWholeKey} className="min-h-0 overflow-y-auto pb-10 scroll-quiet lg:pb-0">
        {error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-stamp-nogo/30 bg-stamp-nogo/10 px-4 py-2.5 text-stamp-nogo sm:px-6">
            <p>{error}</p>
            <button type="button" className="k-btn k-btn--ghost" onClick={() => setError(null)}>
              Dismiss
            </button>
          </div>
        ) : null}

        {notInstalled ? (
          <div className={`${column} py-16`}>
            <h1 className="text-[20px] leading-7 font-medium text-ink">Clearance is not on {site?.name ?? "this site"} yet</h1>
            <p className="mt-2 max-w-[60ch] text-text-2">
              The desk reads your releases through Clearance on your Atlassian site. A site admin adds it once, for Jira and Confluence.
              If it was just added, open Clearance in any Jira project once, then come back.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <a href="/docs#install" className="k-btn k-btn--accent k-btn--md">
                Add Clearance to your site
              </a>
              <button type="button" onClick={onShowSample} className="k-btn k-btn--ghost k-btn--md">
                Try a sample company
              </button>
            </div>
          </div>
        ) : snapshot && desk ? (
          <div className={loadingBrief ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <BriefView
              snapshot={snapshot}
              brief={desk.brief}
              lens={lens}
              decision={desk.brief.decision ?? undefined}
              onLens={setLens}
              onWaive={setWaiveSignal}
              onFile={() => setFileOpen(true)}
              onAsk={openChat}
              chatShown={chatOpen}
            />
            <footer className={`${column} pb-8 text-xs leading-5 text-soft`}>
              <p className="max-w-[72ch] text-pretty">
                Live from {site?.name ?? "your site"}, read as {state.name} at {formatTimestamp(desk.generatedAt)}. Waivers and filings here are
                the same records the Clearance app shows in Jira.
              </p>
              {desk.versionUrl ? (
                <a
                  href={desk.versionUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 inline-block rounded-sm text-harbor underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  Open this version in Jira
                </a>
              ) : null}
            </footer>
          </div>
        ) : (
          <div className={`${column} py-16 text-mute`}>
            {loadingBrief || (versions === null && projectKey) || projects === null ? (
              <p className="animate-pulse">Reading Jira and Confluence for this release…</p>
            ) : versions?.length === 0 ? (
              <p>Pick a project with an unreleased fix version.</p>
            ) : (
              <p>Choose a version.</p>
            )}
          </div>
        )}
      </main>

      <aside className={`hidden min-h-0 border-l border-line ${chatOpen ? "xl:block" : ""}`}>
        <AgentPanel
          inputId="clearance-ask-live"
          messages={messages}
          onAsk={(question) => void ask(question)}
          suggestions={SUGGESTIONS}
          onClose={() => setChatOpen(false)}
          badge={agentLive ? "Live · AI" : "Clearance rules"}
          thinking={thinking}
          onProposal={(messageId, confirm) => void decideProposal(messageId, confirm)}
        />
      </aside>

      <LiveWaiveDialog
        signal={waiveSignal}
        me={state.name}
        onClose={() => setWaiveSignal(null)}
        onSave={async (signal, reason, ask) => {
          const done = await act(ask ? "requestWaiver" : "waiveSignal", { signalId: signal.id, reason });
          if (done) setWaiveSignal(null);
          return done;
        }}
      />

      <LiveFileDialog
        open={fileOpen}
        verdict={desk?.brief.verdict ?? "hold"}
        score={desk?.brief.score ?? 0}
        recordSpace={desk?.recordSpace ?? ""}
        onClose={() => setFileOpen(false)}
        onSave={async (note, writeRecord) => {
          const done = await act("fileDecision", { note, writeRecord });
          if (done) setFileOpen(false);
          return done;
        }}
      />
    </div>
  );
}

function LiveWaiveDialog({
  signal,
  me,
  onClose,
  onSave,
}: {
  signal: Signal | null;
  me: string;
  onClose: () => void;
  onSave: (signal: Signal, reason: string, ask: boolean) => Promise<boolean>;
}) {
  return (
    <Dialog open={signal !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="desk rounded-lg ring-edge sm:max-w-lg">
        {signal ? <LiveWaiveForm key={signal.id} signal={signal} me={me} onClose={onClose} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LiveWaiveForm({
  signal,
  me,
  onClose,
  onSave,
}: {
  signal: Signal;
  me: string;
  onClose: () => void;
  onSave: (signal: Signal, reason: string, ask: boolean) => Promise<boolean>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const valid = reason.trim().length >= MIN_WAIVER_REASON;
  const named = signal.owner && signal.owner.name !== me ? signal.owner : null;

  async function submit(ask: boolean) {
    setBusy(true);
    await onSave(signal, reason.trim(), ask);
    setBusy(false);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Waive this signal</DialogTitle>
        <DialogDescription>
          {named
            ? `${named.name} is named on this signal. Your waiver counts, but stays on the brief as a dissent until ${named.name} waives it too. Or ask ${named.name} to waive it.`
            : `Signed as ${me}, on the same record Jira shows. It does not close the work.`}
        </DialogDescription>
      </DialogHeader>
      <div className="relative overflow-hidden rounded-md border border-line bg-[#0a0d14] py-3 pr-3 pl-4">
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-[3px] ${toneFill[signal.effect]}`} />
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 leading-5 font-medium text-ink">
            <KeyText>{signal.title}</KeyText>
          </p>
          <Chip tone={signal.effect}>{effectLabel(signal.effect)}</Chip>
        </div>
        <p className="mt-1 leading-5 text-mute">
          <KeyText>{signal.sourceLabel}</KeyText>
          {signal.points > 0 ? ` · ${signal.points} points` : ""}
        </p>
      </div>
      <div>
        <label htmlFor="live-waiver-reason" className="text-[13px] font-medium text-ink">
          Reason
        </label>
        <Textarea
          id="live-waiver-reason"
          className="mt-1.5 min-h-20"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="What changed, and why is this safe to ship anyway?"
          aria-describedby="live-waiver-reason-count"
        />
        <ReasonCount id="live-waiver-reason-count" length={reason.trim().length} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        {named?.accountId ? (
          <Button type="button" variant="outline" disabled={!valid || busy} onClick={() => submit(true)}>
            Ask {named.name.split(" ")[0]}
          </Button>
        ) : null}
        <Button type="button" disabled={!valid || busy} onClick={() => submit(false)}>
          {busy ? "Saving…" : "Waive"}
        </Button>
      </DialogFooter>
    </>
  );
}

function LiveFileDialog({
  open,
  verdict,
  score,
  recordSpace,
  onClose,
  onSave,
}: {
  open: boolean;
  verdict: Verdict;
  score: number;
  recordSpace: string;
  onClose: () => void;
  onSave: (note: string, writeRecord: boolean) => Promise<boolean>;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="desk rounded-lg ring-edge sm:max-w-lg">
        {open ? <LiveFileForm verdict={verdict} score={score} recordSpace={recordSpace} onClose={onClose} onSave={onSave} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function LiveFileForm({
  verdict,
  score,
  recordSpace,
  onClose,
  onSave,
}: {
  verdict: Verdict;
  score: number;
  recordSpace: string;
  onClose: () => void;
  onSave: (note: string, writeRecord: boolean) => Promise<boolean>;
}) {
  const [note, setNote] = useState("");
  const [writeRecord, setWriteRecord] = useState(Boolean(recordSpace));
  const [busy, setBusy] = useState(false);
  const valid = note.trim().length >= MIN_WAIVER_REASON;

  return (
    <>
      <DialogHeader>
        <DialogTitle>File {verdictLabel(verdict)}</DialogTitle>
        <DialogDescription>
          You are filing {verdictLabel(verdict)} at {score}/100. Clearance comments on a work item in this version and will not record a
          different verdict.
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-[#0a0d14] px-4 py-3">
        <Chip tone={verdict}>{verdictLabel(verdict)}</Chip>
        <span className="text-[15px] font-medium text-ink tabular-nums">
          {score}
          <span className="text-mute">/100</span>
        </span>
      </div>
      <div>
        <label htmlFor="live-file-note" className="text-[13px] font-medium text-ink">
          What are you doing about it?
        </label>
        <Textarea
          id="live-file-note"
          className="mt-1.5 min-h-20"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Holding until the blocker is fixed and the freeze ends."
          aria-describedby="live-file-note-count"
        />
        <ReasonCount id="live-file-note-count" length={note.trim().length} />
      </div>
      {recordSpace ? (
        <label className="flex items-center gap-2 text-text-2 select-none">
          <input type="checkbox" checked={writeRecord} onChange={(event) => setWriteRecord(event.target.checked)} className="size-4 accent-[#5ab9fc]" />
          Also write a decision page in Confluence ({recordSpace})
        </label>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={!valid || busy}
          onClick={async () => {
            setBusy(true);
            await onSave(note.trim(), writeRecord);
            setBusy(false);
          }}
        >
          {busy ? "Filing…" : `File ${verdictLabel(verdict)}`}
        </Button>
      </DialogFooter>
    </>
  );
}
