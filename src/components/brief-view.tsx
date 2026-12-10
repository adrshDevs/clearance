"use client";

import { useState, type ReactNode } from "react";
import { ChevronDownIcon } from "lucide-react";
import { effectLabel, formatTimestamp, formatWeekday, plural, verdictLabel } from "../../forge/src/engine/format";
import { pathToClear } from "../../forge/src/engine/plan";
import { verdictFor } from "../../forge/src/engine/score";
import type { Brief, CiStatus, ReleaseDecision, Signal, Snapshot } from "../../forge/src/engine/types";
import { Avatar, Chip, KeyText, toneInk, toneText } from "@/components/desk-ui";

const ciText: Record<CiStatus, string> = {
  green: "text-stamp-clear",
  red: "text-stamp-nogo",
  unknown: "text-mute",
};

const GROUPS: ReadonlyArray<Signal["effect"]> = ["nogo", "hold", "watch", "support"];

/* The open brief, as the landing page draws it (site.css .brief): the desk's bar, the verdict and score,
   the facts, the path to Clear as a checklist, then every signal. */
export function BriefView({
  snapshot,
  brief,
  lens,
  decision,
  onLens,
  onWaive,
  onFile,
  onAsk,
  chatShown = false,
}: {
  snapshot: Snapshot;
  brief: Brief;
  lens: string;
  decision?: ReleaseDecision;
  onLens: (lens: string) => void;
  onWaive: (signal: Signal) => void;
  onFile: () => void;
  onAsk?: () => void;
  /** the chat column is open beside the brief (wide screens), so its button is not needed there */
  chatShown?: boolean;
}) {
  const visible =
    lens === "version" ? brief.signals : brief.signals.filter((signal) => signal.issueKeys.includes(lens));
  const waived =
    lens === "version" ? brief.waived : brief.waived.filter((signal) => signal.issueKeys.includes(lens));
  const issue = snapshot.issues.find((item) => item.key === lens);
  const due = snapshot.release.releaseDate ? formatWeekday(snapshot.release.releaseDate) : "No date";

  /* one column for the bar's contents and the brief under it, so the breadcrumb and the buttons sit on the
     same left and right lines as the verdict and the panels, whether the chat is open or closed */
  const column = `mx-auto w-full px-4 sm:px-6 ${chatShown ? "max-w-[760px]" : "max-w-[760px] xl:max-w-[min(1100px,88%)]"}`;

  return (
    <article>
      <div className="sticky top-0 z-10 border-b border-line bg-fill text-mute">
        <div className={`${column} flex h-11 items-center gap-2`}>
        <p className="min-w-0 truncate leading-4">
          {snapshot.project.key}
          <i aria-hidden="true" className="mx-1 text-soft not-italic select-none">
            /
          </i>
          <b className="font-medium text-ink">{snapshot.release.name}</b>
          <i aria-hidden="true" className="mx-1 text-soft not-italic select-none">
            ·
          </i>
          {due}
        </p>
        <span className="flex-1" />
        {onAsk ? (
          <button type="button" className={`k-btn k-btn--ghost ${chatShown ? "xl:hidden" : ""}`} onClick={onAsk}>
            Ask Clearance
          </button>
        ) : null}
        <button type="button" className="k-btn k-btn--accent" onClick={onFile}>
          {decision ? "File again" : "File this verdict"}
        </button>
        </div>
      </div>

      {/* With the chat closed the column widens to most of the pane (88%, at most 1100px), at the same type
          size, so the brief fills the space the chat left and still keeps a margin at both sides. */}
      <div
        className={`${column} pt-6 pb-10`}
      >
        <div aria-live="polite">
          <div className="flex items-end justify-between gap-6">
            <span className={`verdict text-xl sm:text-2xl ${toneText[brief.verdict]}`}>{verdictLabel(brief.verdict)}</span>
            <p className="text-[32px] leading-none font-medium tracking-[-0.02em] text-ink tabular-nums sm:text-4xl">
              {brief.score}
              <small className="ml-0.5 text-[15px] tracking-normal text-mute">/100</small>
            </p>
          </div>
          <p className="mt-4 max-w-[56ch] text-[15px] leading-[22px] text-pretty text-text-2">{brief.headline}</p>
        </div>

        <dl className="mt-4 grid gap-3 border-y border-line py-2.5 leading-5 sm:grid-cols-3">
          <Fact label="Pipeline" note={snapshot.ci.detail}>
            {snapshot.ci.pipeline ?? "Unlinked"} · <span className={ciText[snapshot.ci.status]}>{snapshot.ci.status}</span>
          </Fact>
          <Fact label="Work items">
            {brief.quietIssueCount} quiet of {brief.issueCount}
          </Fact>
          <Fact label="Signals">
            {brief.counts.nogo} no-go · {brief.counts.hold} hold · {brief.counts.watch} watch
          </Fact>
        </dl>


        <PathToClear key={snapshot.release.id} snapshot={snapshot} brief={brief} />

        <div className="mt-6 flex items-start gap-3">
          <p className="flex h-6 shrink-0 items-center text-soft select-none">Lens</p>
          <div className="-my-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-1 scroll-quiet sm:flex-wrap sm:overflow-visible">
            <LensChip active={lens === "version"} onClick={() => onLens("version")}>
              Whole version
            </LensChip>
            {snapshot.issues.map((item) => (
              <LensChip key={item.key} active={lens === item.key} onClick={() => onLens(item.key)}>
                {item.key}
              </LensChip>
            ))}
          </div>
        </div>

        {issue ? (
          <p className="mt-3 text-mute">
            <span className="font-medium text-ink">
              <KeyText>{issue.key}</KeyText>
            </span>{" "}
            is {issue.statusName.toLowerCase()}: <KeyText>{issue.summary}</KeyText>. The version verdict stays{" "}
            {verdictLabel(brief.verdict).toLowerCase()}.
          </p>
        ) : null}

        {visible.length === 0 ? (
          <p className="mt-6 rounded-md border border-dashed border-line-2 px-4 py-10 text-center text-mute">
            {lens === "version"
              ? "This brief has no signals. That is a clear release only when the score says so."
              : `${lens} is in this version and is not named on a signal.`}
          </p>
        ) : (
          GROUPS.map((effect) => (
            <SignalGroup
              key={effect}
              effect={effect}
              signals={visible.filter((signal) => signal.effect === effect)}
              onWaive={onWaive}
            />
          ))
        )}

        {waived.length > 0 ? (
          <details className="group k-panel mt-6 overflow-hidden">
            <summary className="flex h-12 cursor-pointer list-none items-center gap-2 px-4 select-none hover:bg-fill [&::-webkit-details-marker]:hidden">
              <span className="font-medium text-ink">Waived</span>
              <span className="text-mute">{waived.length}</span>
              <span className="flex-1" />
              <ChevronDownIcon aria-hidden="true" strokeWidth={1.5} className="size-4 text-mute transition-transform group-open:rotate-180" />
            </summary>
            <ul>
              {waived.map((signal) => (
                <li key={signal.id} className="border-t border-line px-4 py-3">
                  <p className="font-medium text-ink">
                    <KeyText>{signal.title}</KeyText>
                  </p>
                  <p className="mt-0.5 flex items-start gap-2 text-text-2">
                    <Avatar name={signal.waiver.actorName} size={20} className="mt-px" />
                    <span>
                      <span className="text-ink">{signal.waiver.actorName}:</span> <KeyText>{signal.waiver.reason}</KeyText>
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <section aria-label="Filed verdict" className="k-panel mt-6 overflow-hidden">
          <div className="flex h-12 items-center gap-2 border-b border-line px-4">
            <p className="font-medium text-ink">Filed slip</p>
            <span className="flex-1" />
            {decision ? <Chip tone={decision.verdict}>{verdictLabel(decision.verdict)}</Chip> : <Chip>Not filed</Chip>}
          </div>
          {decision ? (
            <div className="px-4 py-3">
              <p className="flex items-center gap-2 text-mute">
                <Avatar name={decision.actorName} size={20} />
                <span>
                  <span className="text-ink">{decision.actorName}</span> · {decision.score}/100 · {formatTimestamp(decision.at)}
                </span>
              </p>
              <p className="mt-2 max-w-[62ch] text-sm text-text-2">
                <KeyText>{decision.note}</KeyText>
              </p>
            </div>
          ) : (
            <p className="px-4 py-3 text-mute">Nothing is filed. Filing records the current verdict. It does not let you pick a softer one.</p>
          )}
        </section>
      </div>
    </article>
  );
}

function Fact({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-mute select-none">{label}</dt>
      <dd className="mt-0.5 text-ink">{children}</dd>
      {note ? <dd className="mt-0.5 text-soft">{note}</dd> : null}
    </div>
  );
}

/* The path to Clear as the kit's checklist (ui-checks): tick what will get done and the same scoring rules
   project the verdict from the signals left. */
function PathToClear({ snapshot, brief }: { snapshot: Snapshot; brief: Brief }) {
  const path = pathToClear(brief, snapshot);
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  if (path.steps.length === 0) return null;

  const projected = done.size === 0 ? null : verdictFor(brief.signals.filter((signal) => !done.has(signal.id)));
  const toggle = (id: string) =>
    setDone((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section aria-label="Path to Clear" className="k-panel mt-6 pb-2">
      <div className="flex h-12 items-center gap-2 px-4">
        <p className="font-medium text-ink">Path to Clear</p>
        <span className="flex-1" />
        <p className="text-mute" aria-live="polite">
          {done.size} of {path.steps.length}
          {projected ? (
            <>
              {" · projects "}
              <span style={{ color: toneInk(projected.verdict) }}>
                {verdictLabel(projected.verdict)} at {projected.score}
              </span>
            </>
          ) : null}
        </p>
      </div>
      <div className="mx-4 h-1 overflow-hidden rounded-sm bg-line">
        <div
          className="h-full origin-left rounded-sm bg-harbor transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `scaleX(${done.size / path.steps.length})` }}
        />
      </div>
      <ul className="mt-1">
        {path.steps.map((step) => {
          const checked = done.has(step.signalId);
          return (
            <li key={step.signalId}>
              <label className="flex min-h-10 cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-fill">
                <input type="checkbox" className="peer sr-only" checked={checked} onChange={() => toggle(step.signalId)} />
                <span
                  aria-hidden="true"
                  className={`mt-px grid size-[18px] shrink-0 place-items-center rounded-full transition-colors peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 ${
                    checked ? "bg-harbor text-[#0a0d14]" : "shadow-[inset_0_0_0_1.5px_var(--color-line-2)]"
                  }`}
                >
                  {checked ? (
                    <svg viewBox="0 0 16 16" className="size-3 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:2]">
                      <path d="m4.5 8.2 2.3 2.3 4.7-5" />
                    </svg>
                  ) : null}
                </span>
                <span className={`min-w-0 ${checked ? "text-mute line-through decoration-line-2" : ""}`}>
                  <b className={`font-medium ${checked ? "text-mute" : "text-ink"}`}>
                    <KeyText>{step.title}</KeyText>
                  </b>
                  <span className="text-mute"> · {step.owner ? step.owner.name : "No one named"}</span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="mx-4 mt-1 border-t border-line pt-2.5 text-soft">
        {plural(path.steps.length, "step")} for {plural(path.people.filter((group) => group.person).length, "person", "people")}. All done, it
        projects to {verdictLabel(path.projected.verdict)} at {path.projected.score}.
      </p>
    </section>
  );
}

function SignalGroup({
  effect,
  signals,
  onWaive,
}: {
  effect: Signal["effect"];
  signals: Signal[];
  onWaive: (signal: Signal) => void;
}) {
  if (signals.length === 0) return null;
  return (
    <section aria-label={effectLabel(effect)} className="k-panel mt-6 overflow-hidden">
      <div className="flex h-12 items-center gap-2 px-4">
        <Chip tone={effect}>{effectLabel(effect)}</Chip>
        <span className="text-mute">{plural(signals.length, "signal")}</span>
      </div>
      <ul>
        {signals.map((signal) => (
          <SignalRow key={signal.id} signal={signal} onWaive={onWaive} />
        ))}
      </ul>
    </section>
  );
}

/* One signal, on the kit's row grid: the title and its points on one line, the detail and next step under
   it, and a footer of one height with the owner, the source and Waive. */
function SignalRow({ signal, onWaive }: { signal: Signal; onWaive: (signal: Signal) => void }) {
  return (
    <li className="border-t border-line px-4 py-3">
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 text-sm font-medium text-pretty text-ink">
          <KeyText>{signal.title}</KeyText>
        </h3>
        {signal.points > 0 ? (
          <span
            className="shrink-0 font-mono text-xs leading-5 tabular-nums select-none"
            style={{ color: toneInk(signal.effect) }}
            title={`${signal.points} ${signal.points === 1 ? "point" : "points"} off the score`}
          >
            <span aria-hidden="true">&minus;{signal.points}</span>
            <span className="sr-only">
              {signal.points} {signal.points === 1 ? "point" : "points"} off the score
            </span>
          </span>
        ) : null}
      </div>
      <p className="mt-1 max-w-[68ch] text-sm text-pretty text-text-2">
        <KeyText>{signal.detail}</KeyText>
      </p>
      {signal.action ? (
        <p className="mt-2 grid max-w-[68ch] grid-cols-[auto_minmax(0,1fr)] gap-x-3 text-sm">
          <span className="text-mute select-none">Next</span>
          <span className="text-pretty text-ink">
            <KeyText>{signal.action}</KeyText>
          </span>
        </p>
      ) : null}
      <div className="mt-3 flex min-h-6 items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-mute">
          {signal.owner ? <Avatar name={signal.owner.name} size={20} /> : null}
          <span className="min-w-0 truncate">
            {signal.owner ? <span className="text-ink">{signal.owner.name}</span> : null}
            {signal.owner ? " · " : ""}
            <KeyText>{signal.sourceLabel}</KeyText>
          </span>
        </p>
        {signal.effect === "support" ? null : (
          <button type="button" className="k-btn k-btn--ghost" onClick={() => onWaive(signal)}>
            Waive
          </button>
        )}
      </div>
    </li>
  );
}

function LensChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-6 shrink-0 rounded-md px-2 text-[13px] leading-4 font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
        active
          ? "bg-harbor/12 text-[color-mix(in_oklab,#5ab9fc_82%,#e9edf3)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,#5ab9fc_34%,transparent)]"
          : "text-mute shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-fill hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}
