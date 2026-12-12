"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { answerQuestion } from "../../forge/src/engine/agent";
import Link from "next/link";
import { cn } from "cn";
import { allSampleSnapshots, companyOf, sampleCompanies, sampleSnapshots } from "../../forge/src/engine/fixtures";
import { effectLabel, formatTimestamp, verdictLabel } from "../../forge/src/engine/format";
import { peopleIn } from "../../forge/src/engine/people";
import { assess } from "../../forge/src/engine/score";
import type { Brief, ReleaseDecision, Signal, Snapshot, Verdict, Waiver } from "../../forge/src/engine/types";
import { MIN_WAIVER_REASON } from "../../forge/src/engine/types";
import { AccountControl, useSession } from "@/components/account";
import { AgentPanel } from "@/components/agent-panel";
import { LiveDesk } from "@/components/live-desk";
import { BriefView } from "@/components/brief-view";
import { Avatar, Chip, KeyText, Mark, NavIcon, selectWholeKey, toneFill } from "@/components/desk-ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import {
  getDeskServerSnapshot,
  getDeskSnapshot,
  storeAppendMessages,
  storeResetDesk,
  storeSaveDecision,
  storeSaveWaiver,
  storeSelectRelease,
  storeSetLens,
  subscribeDesk,
} from "@/lib/desk-store";
import type { DeskMessage } from "@/lib/persist";

const FIELD_LABEL = "text-[13px] font-medium text-ink";

/* How far a reason is from the minimum, under its field; it turns green once the reason is long enough. */
export function ReasonCount({ id, length }: { id: string; length: number }) {
  const met = length >= MIN_WAIVER_REASON;
  return (
    <p id={id} aria-live="polite" className="mt-1.5 flex items-center justify-between text-xs text-mute select-none">
      <span>{met ? "Long enough to record" : `At least ${MIN_WAIVER_REASON} characters`}</span>
      <span className={`font-mono tabular-nums ${met ? "text-stamp-clear" : ""}`}>
        {length}/{MIN_WAIVER_REASON}
      </span>
    </p>
  );
}

type Filter = "all" | Verdict;

const FILTERS: ReadonlyArray<[Filter, string]> = [
  ["all", "Versions"],
  ["nogo", "No-go"],
  ["hold", "Hold"],
  ["clear", "Clear"],
];

const tally = ({ nogo, hold }: { nogo: number; hold: number }) =>
  [nogo ? `${nogo} no-go` : "", hold ? `${hold} hold` : ""].filter(Boolean).join(", ") || "nothing open";

/* One version as the landing page's list row (ui-win__row): the project lead's avatar, the version and its
   score line, the verdict chip and the date, on the same columns in every row. */
function VersionRow({
  snapshot,
  brief,
  selected,
  onSelect,
  className,
}: {
  snapshot: Snapshot;
  brief: Brief;
  selected: boolean;
  onSelect: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={cn(
        "relative grid h-14 w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 px-4 text-left transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
        selected ? "bg-fill" : "hover:bg-fill/60",
        className,
      )}
    >
      {selected ? <span aria-hidden="true" className="absolute inset-y-0 left-0 w-0.5 bg-harbor" /> : null}
      <Avatar name={snapshot.project.lead?.name ?? snapshot.project.name} />
      <span className="min-w-0">
        <span className="block truncate leading-5 font-medium text-ink">
          {snapshot.project.key} {snapshot.release.name}
        </span>
        <span className="block truncate leading-4 text-mute">
          <span className="tabular-nums">{brief.score}/100</span> · {tally(brief.counts)}
        </span>
      </span>
      <span className="grid justify-items-end gap-1">
        <Chip tone={brief.verdict}>{verdictLabel(brief.verdict)}</Chip>
      </span>
    </button>
  );
}

export function Desk() {
  const store = useSyncExternalStore(subscribeDesk, getDeskSnapshot, getDeskServerSnapshot);
  const storageError = store.status === "error";
  const desk =
    store.status === "ready"
      ? store.desk
      : {
          releaseId: sampleSnapshots[0].release.id,
          lens: "version",
          waiversByRelease: {},
          decisions: {},
          messages: [] as DeskMessage[],
        };
  const account = useSession();
  const [sampleWanted, setSampleWanted] = useState(false);
  const [signInNote, setSignInNote] = useState<string | null>(null);

  /* /desk?sample=1 opens the sample even when signed in; /desk?signin=… is the sign-in coming back with a problem */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const notes: Record<string, string> = {
      declined: "Sign-in was cancelled. Nothing was shared.",
      expired: "That sign-in took too long or was started elsewhere. Try again.",
      refused: "Atlassian did not accept the sign-in. Try again, or check the website's OAuth settings.",
      failed: "Sign-in failed on the Clearance server. Try again.",
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading the address once on mount
    if (params.get("sample") === "1") setSampleWanted(true);
    const reason = params.get("signin");
    if (reason && notes[reason]) setSignInNote(notes[reason]);
    if (params.has("signin") || params.has("sample")) window.history.replaceState(null, "", "/desk");
  }, []);
  const [askOpen, setAskOpen] = useState(false);
  const [waiveSignal, setWaiveSignal] = useState<Signal | null>(null);
  const [fileOpen, setFileOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  /* the chat column beside the brief on a wide screen; closed, the brief takes its width */
  const [chatOpen, setChatOpen] = useState(true);

  /* wide enough for the chat column (xl, 1280px): open it there; narrower, it slides over as a sheet */
  function openChat() {
    if (window.matchMedia("(min-width: 80rem)").matches) setChatOpen(true);
    else setAskOpen(true);
  }

  const snapshot = allSampleSnapshots.find((item) => item.release.id === desk.releaseId) ?? sampleSnapshots[0];
  const company = companyOf(snapshot.release.id);
  const brief = assess(snapshot, desk.waiversByRelease[snapshot.release.id] ?? []);
  const people = peopleIn(snapshot);

  function selectRelease(id: string) {
    storeSelectRelease(id, desk.lens);
  }

  function ask(question: string) {
    const reply = answerQuestion(question, company.snapshots, snapshot.release.id, desk.waiversByRelease);
    if (reply.focusReleaseId) storeSelectRelease(reply.focusReleaseId, desk.lens);
    const at = new Date().toISOString();
    storeAppendMessages([
      { id: `${at}-you`, role: "you", text: question, at },
      { id: `${at}-clearance`, role: "clearance", text: reply.text, skill: reply.skill, at },
    ]);
  }

  function reset() {
    storeResetDesk();
    setWaiveSignal(null);
    setFileOpen(false);
  }

  const briefs = company.snapshots.map((item) => ({
    snapshot: item,
    brief: assess(item, desk.waiversByRelease[item.release.id] ?? []),
  }));
  const shown = filter === "all" ? briefs : briefs.filter((row) => row.brief.verdict === filter);
  const waiting = company.snapshots.flatMap((item) => {
    const version = `${item.project.key} ${item.release.name.split(" ")[0]}`;
    return [
      ...item.acknowledgements
        .filter((ack) => ack.status === "asked")
        .map((ack) => ({ name: ack.person?.name ?? ack.role, item: `${ack.role} sign-off · ${version}`, state: "Asked", id: item.release.id })),
      ...item.decisions
        .filter((decision) => decision.status === "proposed")
        .map((decision) => ({ name: decision.owner.name, item: `Decision · ${version}`, state: "Proposed", id: item.release.id })),
    ];
  });

  /* signed in with a site chosen: the real desk, unless the person asked to look at the sample */
  if (account.state.status === "signed-in" && account.state.cloudId && !sampleWanted) {
    return (
      <LiveDesk
        state={account.state}
        onChooseSite={account.chooseSite}
        onSignOut={account.signOut}
        onShowSample={() => setSampleWanted(true)}
      />
    );
  }

  return (
    <div className={`desk min-h-dvh lg:grid lg:h-dvh lg:grid-cols-[29rem_minmax(0,1fr)] lg:grid-rows-[auto_minmax(0,1fr)] lg:overflow-hidden ${chatOpen ? "xl:grid-cols-[29rem_minmax(0,1fr)_23rem]" : ""}`}>
      <header className="border-b border-line bg-fill lg:col-span-full">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 select-none sm:px-6 lg:h-11 lg:flex-nowrap lg:py-0 lg:pl-4">
          <Link href="/" className="flex items-center gap-2 rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Mark className="size-[18px]" />
            <span className="text-[15px] leading-none font-medium tracking-normal text-ink">Clearance</span>
          </Link>
          <p className="hidden leading-4 text-mute sm:block">
            <i aria-hidden="true" className="mr-2 text-soft not-italic">
              /
            </i>
            Releases <i className="mx-1 text-soft not-italic">/</i> <b className="font-medium text-ink">Unreleased</b>
          </p>
          <span className="flex-1" />
          <Chip className="hidden sm:inline-flex">Sample data</Chip>
          <nav aria-label="Sample company" className="order-last w-full lg:order-none lg:w-auto">
            <div className="flex h-7 items-center rounded-[8px] bg-[#0a0d14] p-0.5 shadow-[inset_0_0_0_1px_var(--color-line-2)]">
              {sampleCompanies.map((item) => {
                const selected = item.id === company.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectRelease(item.snapshots[0].release.id)}
                    className={`h-6 flex-1 rounded-[6px] px-2.5 whitespace-nowrap transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:flex-none ${
                      selected ? "bg-fill-3 font-medium text-ink" : "text-mute hover:text-ink"
                    }`}
                  >
                    {item.name}
                  </button>
                );
              })}
            </div>
          </nav>
          <Link
            href="/docs"
            className="rounded-sm text-mute underline-offset-4 outline-none hover:text-ink hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            How it works
          </Link>
          {account.state.status === "signed-in" && account.state.cloudId ? (
            <button type="button" onClick={() => setSampleWanted(false)} className="k-btn k-btn--accent">
              Your releases
            </button>
          ) : null}
          <AccountControl state={account.state} onChooseSite={account.chooseSite} onSignOut={account.signOut} />
        </div>
      </header>

      <div className="border-b border-line lg:hidden">
        <div className="flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 py-3 scroll-quiet sm:scroll-px-6 sm:px-6">
          {briefs.map((row) => (
            <VersionRow
              key={row.snapshot.release.id}
              snapshot={row.snapshot}
              brief={row.brief}
              selected={row.snapshot.release.id === snapshot.release.id}
              onSelect={() => selectRelease(row.snapshot.release.id)}
              className="k-panel w-72 shrink-0 snap-start overflow-hidden"
            />
          ))}
        </div>
      </div>

      <aside className="hidden min-h-0 border-r border-line lg:grid lg:grid-cols-[8rem_minmax(0,1fr)]">
        <nav aria-label="Filter versions" className="flex min-h-0 flex-col gap-px overflow-y-auto border-r border-line p-2 select-none">
          {FILTERS.map(([key, label]) => {
            const count = key === "all" ? briefs.length : briefs.filter((row) => row.brief.verdict === key).length;
            const on = filter === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter(key)}
                className={`flex h-8 items-center gap-2 rounded-md px-2 leading-4 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
                  on ? "bg-fill-2 font-medium text-ink" : "text-mute hover:bg-fill hover:text-ink"
                }`}
              >
                <NavIcon kind={key} />
                <span className="min-w-0 flex-1 truncate text-left">{label}</span>
                <em className="font-medium not-italic">{count}</em>
              </button>
            );
          })}
          <p className="mt-4 mb-1 px-2 leading-4 text-soft">Projects</p>
          <span className="flex h-8 items-center gap-2 px-2 leading-4 text-mute">
            <span className="w-4 text-center text-soft">#</span>
            {snapshot.project.key}
          </span>
        </nav>
        <div className="flex min-h-0 flex-col">
          <ul className="min-h-0 flex-1 overflow-y-auto scroll-quiet">
            {shown.map((row) => (
              <li key={row.snapshot.release.id} className="border-b border-line">
                <VersionRow
                  snapshot={row.snapshot}
                  brief={row.brief}
                  selected={row.snapshot.release.id === snapshot.release.id}
                  onSelect={() => selectRelease(row.snapshot.release.id)}
                />
              </li>
            ))}
            {shown.length === 0 ? <li className="px-4 py-4 text-mute">No version is at that verdict.</li> : null}
            {waiting.length > 0 ? (
              <>
                <li className="flex h-9 items-end px-4 pb-1.5 leading-4 text-soft select-none">Waiting on</li>
                {waiting.map((wait) => (
                  <li key={wait.item} className="border-t border-line">
                    <button
                      type="button"
                      onClick={() => selectRelease(wait.id)}
                      className="grid h-14 w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 px-4 text-left transition-colors outline-none select-none hover:bg-fill/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
                    >
                      <Avatar name={wait.name} />
                      <span className="min-w-0">
                        <span className="block truncate leading-5 font-medium text-ink">{wait.name}</span>
                        <span className="block truncate leading-4 text-mute">{wait.item}</span>
                      </span>
                      <Chip>{wait.state}</Chip>
                    </button>
                  </li>
                ))}
              </>
            ) : null}
          </ul>
          <div className="border-t border-line px-4 py-3 leading-5 text-mute">
            <p className="font-medium text-ink">{company.name}</p>
            <p className="mt-0.5">{company.pitch}</p>
          </div>
        </div>
      </aside>

      <main onDoubleClick={selectWholeKey} className="min-h-0 overflow-y-auto pb-24 scroll-quiet lg:pb-0">
        {signInNote ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-stamp-nogo/30 bg-stamp-nogo/10 px-4 py-2.5 text-stamp-nogo sm:px-6">
            <p>{signInNote}</p>
            <button type="button" className="k-btn k-btn--ghost" onClick={() => setSignInNote(null)}>
              Dismiss
            </button>
          </div>
        ) : null}
        {account.state.status === "signed-out" && account.state.available ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-fill px-4 py-2.5 sm:px-6">
            <p className="text-text-2">
              This is <b className="font-medium text-ink">{company.name}</b>, a sample company. Sign in to see the releases on your own
              Atlassian site.
            </p>
            <a href="/api/auth/login?returnTo=/desk" className="k-btn k-btn--accent">
              Sign in with Atlassian
            </a>
          </div>
        ) : null}
        {storageError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stamp-nogo/30 bg-stamp-nogo/10 px-4 py-2.5 text-stamp-nogo sm:px-6">
            <p>The saved desk could not be read.</p>
            <button type="button" className="k-btn k-btn--ghost" onClick={reset}>
              Start again
            </button>
          </div>
        ) : null}
        <BriefView
          snapshot={snapshot}
          brief={brief}
          lens={desk.lens}
          decision={desk.decisions[snapshot.release.id]}
          onLens={storeSetLens}
          onWaive={setWaiveSignal}
          onFile={() => setFileOpen(true)}
          onAsk={openChat}
          chatShown={chatOpen}
        />
        <footer className={`mx-auto px-4 pb-8 text-xs leading-5 text-soft sm:px-6 ${chatOpen ? "max-w-[760px]" : "max-w-[760px] xl:max-w-[min(1100px,88%)]"}`}>
          <p className="max-w-[72ch] text-pretty">
            Scores are computed from the work, the decisions, and the incidents. This is the {company.name} sample
            ({snapshot.project.key}, sampled {formatTimestamp(snapshot.generatedAt)}). The Forge app reads a real Jira site with the
            same rules.
          </p>
          <button
            type="button"
            className="mt-1 rounded-sm text-harbor underline-offset-4 outline-none select-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={reset}
          >
            Reset the sample
          </button>
        </footer>
      </main>

      <aside className={`hidden min-h-0 border-l border-line ${chatOpen ? "xl:block" : ""}`}>
        <AgentPanel
          inputId="clearance-ask-desk"
          messages={desk.messages}
          onAsk={ask}
          suggestions={company.questions}
          onClose={() => setChatOpen(false)}
        />
      </aside>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-[#0a0d14]/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden">
        <button type="button" className="k-btn k-btn--accent k-btn--md w-full" onClick={() => setAskOpen(true)}>
          Ask Clearance
        </button>
      </div>

      <Sheet open={askOpen} onOpenChange={setAskOpen}>
        <SheetContent
          showCloseButton={false}
          side="bottom"
          className="desk max-w-none gap-0 overflow-hidden rounded-none bg-[#0a0d14] data-[side=bottom]:h-[85dvh] sm:max-w-none lg:w-[25rem] lg:border-l lg:border-line lg:data-[side=bottom]:inset-x-auto lg:data-[side=bottom]:inset-y-0 lg:data-[side=bottom]:right-0 lg:data-[side=bottom]:h-full lg:data-[side=bottom]:border-t-0"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>Ask Clearance</SheetTitle>
            <SheetDescription>Answers come from the brief.</SheetDescription>
          </SheetHeader>
          <AgentPanel
            inputId="clearance-ask-sheet"
            messages={desk.messages}
            onAsk={ask}
            suggestions={company.questions}
            onClose={() => setAskOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <WaiveDialog
        signal={waiveSignal}
        people={people.map((person) => person.name)}
        fallback={snapshot.project.lead?.name ?? people[0]?.name ?? ""}
        onClose={() => setWaiveSignal(null)}
        onSave={(waiver) => {
          storeSaveWaiver(snapshot.release.id, waiver);
          setWaiveSignal(null);
        }}
      />

      <FileDialog
        open={fileOpen}
        hint={company.filingHint}
        verdict={brief.verdict}
        score={brief.score}
        people={people.map((person) => person.name)}
        fallback={snapshot.project.lead?.name ?? people[0]?.name ?? ""}
        onClose={() => setFileOpen(false)}
        onSave={(note, actorName) => {
          const decision: ReleaseDecision = {
            verdict: brief.verdict,
            score: brief.score,
            note,
            actorName,
            at: new Date().toISOString(),
            headline: brief.headline,
          };
          storeSaveDecision(snapshot.release.id, decision);
          setFileOpen(false);
        }}
      />
    </div>
  );
}

function WaiveDialog({
  signal,
  people,
  fallback,
  onClose,
  onSave,
}: {
  signal: Signal | null;
  people: string[];
  fallback: string;
  onClose: () => void;
  onSave: (waiver: Waiver) => void;
}) {
  return (
    <Dialog open={signal !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="desk rounded-lg ring-edge sm:max-w-lg">
        {signal ? (
          <WaiveForm key={signal.id} signal={signal} people={people} fallback={fallback} onClose={onClose} onSave={onSave} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function WaiveForm({
  signal,
  people,
  fallback,
  onClose,
  onSave,
}: {
  signal: Signal;
  people: string[];
  fallback: string;
  onClose: () => void;
  onSave: (waiver: Waiver) => void;
}) {
  const [actor, setActor] = useState(signal.owner?.name ?? fallback);
  const [reason, setReason] = useState("");
  const valid = reason.trim().length >= MIN_WAIVER_REASON && actor.trim().length >= 2;

  return (
    <>
      <DialogHeader>
        <DialogTitle>Waive this signal</DialogTitle>
        <DialogDescription>
          {signal.owner
            ? `${signal.owner.name} is named on this signal. A waiver from anyone else stays on the brief as a dissent.`
            : "A waiver records that you are shipping anyway. It does not close the work."}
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
      <PersonField people={people} value={actor} onChange={setActor} label="Who is waiving it" />
      <div>
        <label htmlFor="waiver-reason" className={FIELD_LABEL}>
          Reason
        </label>
        <Textarea
          id="waiver-reason"
          className="mt-1.5 min-h-20"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="What changed, and why is this safe to ship anyway?"
          aria-describedby="waiver-reason-count"
        />
        <ReasonCount id="waiver-reason-count" length={reason.trim().length} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={!valid}
          onClick={() =>
            onSave({
              signalId: signal.id,
              reason: reason.trim(),
              actorName: actor.trim(),
              at: new Date().toISOString(),
            })
          }
        >
          Waive
        </Button>
      </DialogFooter>
    </>
  );
}

function FileDialog({
  open,
  hint,
  verdict,
  score,
  people,
  fallback,
  onClose,
  onSave,
}: {
  open: boolean;
  hint: string;
  verdict: Verdict;
  score: number;
  people: string[];
  fallback: string;
  onClose: () => void;
  onSave: (note: string, actorName: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent className="desk rounded-lg ring-edge sm:max-w-lg">
        {open ? (
          <FileForm
            key={`${verdict}-${fallback}`}
            hint={hint}
            verdict={verdict}
            score={score}
            people={people}
            fallback={fallback}
            onClose={onClose}
            onSave={onSave}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function FileForm({
  hint,
  verdict,
  score,
  people,
  fallback,
  onClose,
  onSave,
}: {
  hint: string;
  verdict: Verdict;
  score: number;
  people: string[];
  fallback: string;
  onClose: () => void;
  onSave: (note: string, actorName: string) => void;
}) {
  const [actor, setActor] = useState(fallback);
  const [note, setNote] = useState("");
  const valid = note.trim().length >= MIN_WAIVER_REASON && actor.trim().length >= 2;

  return (
    <>
      <DialogHeader>
        <DialogTitle>File {verdictLabel(verdict)}</DialogTitle>
        <DialogDescription>
          You are filing {verdictLabel(verdict)} at {score}/100. Clearance will not record a different verdict.
        </DialogDescription>
      </DialogHeader>
      <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-[#0a0d14] px-4 py-3">
        <Chip tone={verdict}>{verdictLabel(verdict)}</Chip>
        <span className="text-[15px] font-medium text-ink tabular-nums">
          {score}
          <span className="text-mute">/100</span>
        </span>
      </div>
      <PersonField people={people} value={actor} onChange={setActor} label="Filed by" />
      <div>
        <label htmlFor="file-note" className={FIELD_LABEL}>
          What are you doing about it?
        </label>
        <Textarea
          id="file-note"
          className="mt-1.5 min-h-20"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={hint}
          aria-describedby="file-note-count"
        />
        <ReasonCount id="file-note-count" length={note.trim().length} />
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={!valid} onClick={() => onSave(note.trim(), actor.trim())}>
          File {verdictLabel(verdict)}
        </Button>
      </DialogFooter>
    </>
  );
}

function PersonField({
  people,
  value,
  onChange,
  label,
}: {
  people: string[];
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  const known = people.includes(value);
  const fieldId = label.toLowerCase().replace(/\s+/g, "-");
  return (
    <div>
      <label className={FIELD_LABEL} htmlFor={fieldId}>
        {label}
      </label>
      <Select value={known ? value : "someone-else"} onValueChange={(next) => onChange(next === "someone-else" ? "" : (next ?? ""))}>
        <SelectTrigger id={fieldId} className="mt-1.5 w-full">
          <SelectValue placeholder="Choose a person" />
        </SelectTrigger>
        <SelectContent>
          {people.map((person) => (
            <SelectItem key={person} value={person}>
              {person}
            </SelectItem>
          ))}
          <SelectItem value="someone-else">Someone else</SelectItem>
        </SelectContent>
      </Select>
      {known ? null : (
        <Input
          className="mt-2"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="Name"
          aria-label="Name"
        />
      )}
    </div>
  );
}
