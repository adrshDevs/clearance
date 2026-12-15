"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/* The hero's CI run, played: Checkout, Install and Test pass one after another, Ask Clearance runs and stops the
   build, Deploy is skipped, and the failed step's log prints line by line. Re-run plays it again. The kit's own
   pipeline window (public/assets/ui/pipeline-board) in its step states (is-run, is-done, and site.css is-stop).
   Layout after the "AI Automation Agency Hero with Interactive Agent Pipeline" on 21st.dev (themeocean). Under
   reduced motion it shows the stopped run at once. */

export type RunStep = { name: string; tool: string; cmd: string; time: string };

const TICK = "m4.5 8.2 2.3 2.3 4.7-5";
const CROSS = "M5.5 5.5l5 5M10.5 5.5l-5 5";

/* how long each step runs, in ms: the three that pass, then Ask Clearance */
const RUN_MS = [500, 700, 900, 1100];
const LINE_MS = 260;

export function HeroRun({
  repo,
  branch,
  build,
  release,
  sha,
  lead,
  steps,
  stop,
  skipped,
  log,
  summary,
}: {
  repo: string;
  branch: string;
  build: string;
  release: string;
  sha: string;
  lead: string;
  /** the steps that pass */
  steps: RunStep[];
  /** the step that stops the build */
  stop: RunStep;
  /** the step that never runs */
  skipped: RunStep;
  log: string[];
  /** the whole run in one sentence, for screen readers */
  summary: string;
}) {
  const all = [...steps, stop];
  /* phase: which step is running (0..all.length - 1), then all.length when the build has stopped */
  const [phase, setPhase] = useState(all.length);
  const [lines, setLines] = useState(log.length);
  const timers = useRef<number[]>([]);

  const clear = () => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  };

  const play = useCallback(() => {
    clear();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase(all.length);
      setLines(log.length);
      return;
    }
    setPhase(0);
    setLines(0);
    let at = 0;
    RUN_MS.slice(0, all.length).forEach((ms, index) => {
      at += ms;
      timers.current.push(window.setTimeout(() => setPhase(index + 1), at));
    });
    log.forEach((_, index) => {
      timers.current.push(window.setTimeout(() => setLines(index + 1), at + 200 + index * LINE_MS));
    });
  }, [all.length, log]);

  /* play once when the page opens */
  useEffect(() => {
    const id = window.setTimeout(play, 500);
    return () => {
      window.clearTimeout(id);
      clear();
    };
  }, [play]);

  const stopped = phase >= all.length;
  const stateOf = (index: number) => (index < phase ? (index === all.length - 1 ? "stop" : "done") : index === phase ? "run" : undefined);

  return (
    <figure className="hero-run">
      <figcaption className="sr-only">{summary}</figcaption>
      <div className="ui ui-panel ui-pipe">
        <div className="ui-pipe__head" aria-hidden="true">
          <svg className="ui-icon ui-pipe__branch" viewBox="0 0 16 16">
            <circle cx="4.5" cy="3.5" r="1.5" />
            <circle cx="4.5" cy="12.5" r="1.5" />
            <circle cx="11.5" cy="5" r="1.5" />
            <path d="M4.5 5v6M11.5 6.5c0 2.6-2.2 3.6-5.6 4.6" />
          </svg>
          <span className="ui-pipe__repo">{repo}</span>
          <i className="ui-pipe__slash">/</i>
          <code className="ui-pipe__ref">{branch}</code>
          <span className="ui-pipe__run">#{build}</span>
          <span className="ui-spacer" />
          <span className="ui-pipe__total">
            <svg className="ui-icon" viewBox="0 0 16 16">
              <circle cx="8" cy="8.5" r="5.5" />
              <path d="M8 5.5v3l2 1.25M6.5 1.75h3" />
            </svg>
            <span>{stopped ? "2m 37s" : "Running"}</span>
          </span>
          <span className="ui-chip ui-chip--ink ui-pipe__chip" data-v={stopped ? "nogo" : undefined}>
            {stopped ? "Stopped" : "In progress"}
          </span>
        </div>
        <div className="ui-pipe__commit">
          <span className="ui-avatar" data-tone="1" aria-hidden="true">
            {lead}
          </span>
          <span className="ui-pipe__msg" aria-hidden="true">Release {release}</span>
          <code className="ui-pipe__sha" aria-hidden="true">{sha}</code>
          <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm ui-pipe__btn hero-run__replay" onClick={play} disabled={!stopped} aria-label="Replay the run">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2.75 8a5.25 5.25 0 1 0 1.6-3.77M2.75 2.5v2.75H5.5" />
            </svg>
            Re-run
          </button>
        </div>
        <ol className="ui-pipe__steps" aria-hidden="true">
          {all.map((step, index) => {
            const state = stateOf(index);
            const time = state === "done" ? step.time : state === "stop" ? "No-go" : "";
            return <Step key={step.name} step={step} state={state} time={time} />;
          })}
          <Step step={skipped} time={stopped ? "Skipped" : ""} />
        </ol>
        <div className="ui-pipe__log" data-empty={lines === 0} aria-hidden="true">
          {log.slice(0, lines).map((line, index) => (
            <span className="ui-pipe__line" data-v={index === 0 ? "nogo" : undefined} key={line}>
              {line}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}

function Step({ step, state, time }: { step: RunStep; state?: "done" | "run" | "stop"; time: string }) {
  return (
    <li className={state ? `ui-pipe__step is-${state}` : "ui-pipe__step"}>
      <span className="ui-pipe__ico">
        <svg viewBox="0 0 16 16">
          <path d={state === "stop" ? CROSS : TICK} />
        </svg>
      </span>
      <span className="ui-pipe__name">
        <span className="ui-pipe__tool">
          {/* eslint-disable-next-line @next/next/no-img-element -- a 12px tool mark from /public, as the page's other screens draw it */}
          <img src={step.tool} alt="" />
        </span>
        <span className="ui-pipe__nm">{step.name}</span>
      </span>
      <code className="ui-pipe__cmd">{step.cmd}</code>
      <span className="ui-pipe__time">{time}</span>
      <span className="ui-pipe__bar">
        <i />
      </span>
    </li>
  );
}
