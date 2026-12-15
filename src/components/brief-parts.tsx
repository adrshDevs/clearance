"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { formatTimestamp, plural, verdictLabel } from "../../forge/src/engine/format";
import type { Brief, Effect, ReleaseDecision } from "../../forge/src/engine/types";
import { Avatar, Chip, KeyText, toneFill, toneInk } from "@/components/desk-ui";

/* Two parts of the open brief, adapted from 21st.dev references into the desk's own kit:
   ScoreBreakdown from "Breakdown Stat Card" (@dhxwhy), ReleaseRecord from "Audit Log" (@corr). */

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

function reducedMotion(): boolean {
  return typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Part = {
  id: string;
  label: string;
  points: number;
  /** how much of the 100-wide bar it takes */
  width: number;
  fill: string;
  /** the signal group it jumps to */
  target?: Effect;
  note?: string;
};

const LOST: ReadonlyArray<{ effect: Effect; label: string }> = [
  { effect: "nogo", label: "No-go" },
  { effect: "hold", label: "Hold" },
  { effect: "watch", label: "Watch" },
];

/** The score as 100 points: what the release keeps, what each kind of signal takes, and what the cap takes. */
function scoreParts(brief: Brief): Part[] {
  const lost = LOST.map(({ effect, label }) => {
    const signals = brief.signals.filter((signal) => signal.effect === effect && signal.points > 0);
    return {
      id: effect,
      label,
      points: signals.reduce((sum, signal) => sum + signal.points, 0),
      fill: toneFill[effect],
      target: effect,
      note: plural(signals.length, "signal"),
    };
  }).filter((part) => part.points > 0);

  const deducted = lost.reduce((sum, part) => sum + part.points, 0);
  const cap = Math.max(0, 100 - deducted - brief.score);
  const capLabel = brief.counts.nogo > 0 ? "No-go cap" : "Hold cap";
  const parts = [
    ...lost,
    ...(cap > 0 ? [{ id: "cap", label: capLabel, points: cap, fill: "bg-line-2", note: `at most ${brief.counts.nogo > 0 ? 49 : 79}` }] : []),
  ];

  /* the floor (a no-go never scores under 8) can leave more points lost than the bar has room for: the lost
     parts share what is left after the score, in proportion, and the legend still names the real points */
  const room = 100 - brief.score;
  const total = parts.reduce((sum, part) => sum + part.points, 0);
  const scale = total > room && total > 0 ? room / total : 1;

  return [
    { id: "kept", label: "Kept", points: brief.score, width: brief.score, fill: "bg-ink" },
    ...parts.map((part) => ({ ...part, width: part.points * scale })),
  ];
}

/** Where the release's 100 points went, as one bar with a legend. A legend entry jumps to its signals. */
export function ScoreBreakdown({
  brief,
  releaseId,
  shown,
}: {
  brief: Brief;
  releaseId: string;
  /** the signal groups on screen under the current lens: only those can be jumped to */
  shown: ReadonlySet<Effect>;
}) {
  const parts = scoreParts(brief);
  const [hover, setHover] = useState<string | null>(null);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);

  /* the bar grows from the left when a version opens */
  useLayoutEffect(() => {
    if (reducedMotion()) return;
    bars.current.forEach((bar, index) => {
      if (!bar || typeof bar.animate !== "function") return;
      bar.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
        duration: 420,
        delay: index * 60,
        easing: EASE,
        fill: "backwards",
      });
    });
  }, [releaseId]);

  const mark = (id: string) => (hover === null ? undefined : hover === id ? "on" : "off");
  const jump = (target?: Effect) => {
    if (!target) return;
    document.getElementById(`signals-${target}`)?.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
  };

  const summary = parts
    .map((part) =>
      part.id === "kept"
        ? `${part.points} kept`
        : part.id === "cap"
          ? `${part.points} lost to the ${part.label.toLowerCase()}`
          : `${part.points} lost to ${part.label.toLowerCase()} signals`,
    )
    .join(", ");

  return (
    <div className="mt-4" onPointerLeave={() => setHover(null)}>
      <div role="img" aria-label={`${brief.score} out of 100: ${summary}`} className="flex h-2 gap-0.5">
        {parts.map((part, index) =>
          part.width > 0 ? (
            <span
              key={part.id}
              ref={(node) => {
                bars.current[index] = node;
              }}
              data-mark={mark(part.id)}
              onPointerEnter={() => setHover(part.id)}
              style={{ flexGrow: part.width, flexBasis: 0, minWidth: 3 }}
              className={`h-full origin-left rounded-full transition-[opacity,translate] duration-200 ease-out motion-reduce:transition-none data-[mark=off]:opacity-35 data-[mark=on]:-translate-y-px ${part.fill}`}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-2.5 -mx-1.5 flex flex-wrap gap-x-1 gap-y-0.5" aria-label="Where the points went">
        {parts.map((part) => {
          const body = (
            <>
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${part.fill}`} />
              <span className={part.id === "kept" ? "text-ink" : "text-text-2"}>{part.label}</span>
              <span
                className="font-mono text-xs tabular-nums"
                style={part.target ? { color: toneInk(part.target) } : undefined}
              >
                {part.id === "kept" ? part.points : <>&minus;{part.points}</>}
              </span>
              {part.note ? <span className="text-soft">· {part.note}</span> : null}
            </>
          );
          const row = `flex h-6 items-center gap-1.5 rounded-md px-1.5 whitespace-nowrap transition-opacity duration-200 motion-reduce:transition-none data-[mark=off]:opacity-45`;
          return (
            <li key={part.id}>
              {part.target && shown.has(part.target) ? (
                <button
                  type="button"
                  data-mark={mark(part.id)}
                  onPointerEnter={() => setHover(part.id)}
                  onFocus={() => setHover(part.id)}
                  onBlur={() => setHover(null)}
                  onClick={() => jump(part.target)}
                  title={`Go to the ${part.label.toLowerCase()} signals`}
                  className={`${row} cursor-pointer outline-none hover:bg-fill focus-visible:ring-3 focus-visible:ring-ring/50`}
                >
                  {body}
                </button>
              ) : (
                <span data-mark={mark(part.id)} onPointerEnter={() => setHover(part.id)} className={row}>
                  {body}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

type RecordEvent = {
  id: string;
  at: string;
  kind: "filed" | "waived" | "lapsed";
  actor: string;
  title: string;
  body: string;
  chip?: ReactNode;
};

const KIND_LABEL: Record<RecordEvent["kind"], string> = { filed: "Filed", waived: "Waived", lapsed: "Lapsed" };

function KindIcon({ kind }: { kind: RecordEvent["kind"] }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.6]">
      {kind === "filed" ? (
        <>
          <path d="M4 2.5h5.5L12 5v8.5H4z" />
          <path d="m6.2 9.2 1.4 1.4 2.6-2.8" />
        </>
      ) : kind === "waived" ? (
        <path d="M3 11.5c1.6-1.2 2.4-4.5 3.6-4.5s.8 3.4 2 3.4 1.5-2.1 2.4-2.1 1 1 2 1" />
      ) : (
        <>
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 5v3.2M8 10.6v.1" />
        </>
      )}
    </svg>
  );
}

/** Everything signed on this version, newest first: the filed verdict, each waiver, and waivers that lapsed. */
export function ReleaseRecord({ brief, decision }: { brief: Brief; decision?: ReleaseDecision }) {
  const events: RecordEvent[] = [
    ...(decision
      ? [
          {
            id: "filed",
            at: decision.at,
            kind: "filed" as const,
            actor: decision.actorName,
            title: `Filed ${verdictLabel(decision.verdict)} at ${decision.score}/100`,
            body: decision.note,
            chip: <Chip tone={decision.verdict}>{verdictLabel(decision.verdict)}</Chip>,
          },
        ]
      : []),
    ...brief.waived.map((signal) => ({
      id: `waived:${signal.id}`,
      at: signal.waiver.at,
      kind: "waived" as const,
      actor: signal.waiver.actorName,
      title: signal.title,
      body: signal.waiver.reason,
      chip: <Chip tone={signal.effect}>{signal.points > 0 ? `+${signal.points}` : "Waived"}</Chip>,
    })),
    ...brief.lapsed.map((signal) => ({
      id: `lapsed:${signal.id}`,
      at: signal.waiver.at,
      kind: "lapsed" as const,
      actor: signal.waiver.actorName,
      title: signal.title,
      body: signal.lapse,
      chip: <Chip tone="nogo">Lapsed</Chip>,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section aria-label="Release record" className="k-panel mt-6 overflow-hidden">
      <div className="flex h-12 items-center gap-2 border-b border-line px-4">
        <p className="font-medium text-ink">Record</p>
        {events.length > 0 ? <span className="text-mute">{events.length}</span> : null}
        <span className="flex-1" />
        {decision ? <Chip tone={decision.verdict}>Filed</Chip> : <Chip>Not filed</Chip>}
      </div>
      {events.length === 0 ? (
        <p className="px-4 py-3 text-mute">
          Nothing is filed or waived. Filing records the current verdict. It does not let you pick a softer one.
        </p>
      ) : (
        <ol>
          {events.map((event, index) => (
            <li key={event.id} className="relative flex gap-3 px-4 py-3">
              {index < events.length - 1 ? (
                <span aria-hidden="true" className="absolute top-9 bottom-0 left-[25.5px] w-px bg-line" />
              ) : null}
              <span
                aria-hidden="true"
                className="relative z-[1] mt-px grid size-5 shrink-0 place-items-center rounded-full bg-background text-mute shadow-[inset_0_0_0_1px_var(--color-line-2)]"
                style={event.kind === "lapsed" ? { color: toneInk("nogo") } : event.kind === "filed" ? { color: toneInk("watch") } : undefined}
              >
                <KindIcon kind={event.kind} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-medium text-pretty text-ink">
                    <span className="sr-only">{KIND_LABEL[event.kind]}: </span>
                    <KeyText>{event.title}</KeyText>
                  </p>
                  {event.chip}
                </div>
                <p className="mt-1 max-w-[68ch] text-pretty text-text-2">
                  <KeyText>{event.body}</KeyText>
                </p>
                <p className="mt-2 flex items-center gap-2 text-mute">
                  <Avatar name={event.actor} size={20} />
                  <span className="min-w-0 truncate">
                    <span className="text-ink">{event.actor}</span> · {KIND_LABEL[event.kind].toLowerCase()} {formatTimestamp(event.at)}
                  </span>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
