import type { MouseEvent, ReactNode } from "react";
import { Badge } from "@medusajs/ui";
import { cn } from "cn";
import type { Effect, Verdict } from "../../forge/src/engine/types";

/* The desk's parts, measured off the landing page's product screens (public/assets/ui/base.css and
   window/checklist/chat fragments): 13px text, 6px corners, 22px chips, 24px avatars. */

/** A verdict or a signal's effect: the colours the desk speaks in. */
export type Tone = Effect | Verdict;

const TONE_COLOR: Record<Tone, string> = {
  nogo: "#f07167",
  hold: "#e9b44c",
  watch: "#5ab9fc",
  support: "#4cc38a",
  clear: "#4cc38a",
};

export const toneText: Record<Tone, string> = {
  nogo: "text-stamp-nogo",
  hold: "text-stamp-hold",
  watch: "text-harbor",
  support: "text-stamp-clear",
  clear: "text-stamp-clear",
};

export const toneFill: Record<Tone, string> = {
  nogo: "bg-stamp-nogo",
  hold: "bg-stamp-hold",
  watch: "bg-harbor",
  support: "bg-stamp-clear",
  clear: "bg-stamp-clear",
};

/** The colour mixed with the ink for text on a tint, as the kit's chips do (82% colour, 18% ink). */
export function toneInk(tone: Tone): string {
  return `color-mix(in oklab, ${TONE_COLOR[tone]} 82%, #e9edf3)`;
}

/* the Medusa UI tag colour for each verdict and effect */
const BADGE_COLOR: Record<Tone, "red" | "orange" | "green" | "blue"> = {
  nogo: "red",
  hold: "orange",
  watch: "blue",
  support: "green",
  clear: "green",
};

/** A status as Medusa UI's Badge: the word on its tag colour, with no border and no dot. Grey without a tone. */
export function Chip({ tone, children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <Badge
      size="xsmall"
      color={tone ? BADGE_COLOR[tone] : "grey"}
      className={cn("shrink-0 border-0 whitespace-nowrap select-none", className)}
    >
      {children}
    </Badge>
  );
}

/* The kit's five avatar tones: the same lightness, five hues */
const AVATAR_HUES = [30, 95, 150, 235, 300];

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? (words[words.length - 1][0] ?? "") : "")).toUpperCase();
}

function hueOf(name: string): number {
  let sum = 0;
  for (const char of name) sum = (sum + char.charCodeAt(0)) % 997;
  return AVATAR_HUES[sum % AVATAR_HUES.length];
}

/** A person's initials (ui-avatar): a 24px disc, its tone kept for the same name. */
export function Avatar({ name, size = 24, className }: { name: string; size?: 20 | 24; className?: string }) {
  const hue = hueOf(name);
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        fontSize: size === 24 ? 10 : 9,
        color: `oklch(0.72 0.08 ${hue})`,
        background: `oklch(0.34 0.035 ${hue})`,
        boxShadow: `inset 0 0 0 1px oklch(0.6 0.08 ${hue} / 0.22)`,
      }}
      className={cn("inline-grid shrink-0 place-items-center rounded-full leading-none font-semibold tracking-wide select-none", className)}
    >
      {initialsOf(name)}
    </span>
  );
}

/** The agent's mark in the kit's chat (ui-agent): a light disc with a four-point star. */
export function AgentDisc({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-grid size-5 shrink-0 place-items-center rounded-full bg-ink text-[#0a0d14] shadow-[0_1px_2px_rgb(0_0_0/0.4)]", className)}
    >
      <span className="text-[11px] leading-none">✦</span>
    </span>
  );
}

const KEY_PATTERN = /(\b[A-Z][A-Z0-9]{1,9}-\d+\b)/;

/** Text that may name work items: each key (PAY-214, INC-88) becomes one unbreakable word. */
export function KeyText({ children }: { children: string }) {
  const parts = children.split(KEY_PATTERN);
  if (parts.length === 1) return children;
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <span data-key="" key={index}>
        {part}
      </span>
    ) : (
      part
    ),
  );
}

/** A double-click on a key selects the whole key. Browsers stop at the hyphen and take "PAY" or "214". */
export function selectWholeKey(event: MouseEvent<HTMLElement>) {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const key = target.closest("[data-key]");
  if (key) window.getSelection()?.selectAllChildren(key);
}

/** The Clearance arc. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={cn("fill-harbor", className)}>
      <path d="M2.5 21.5V12a9.5 9.5 0 0 1 19 0v9.5h-6V12a3.5 3.5 0 0 0-7 0v9.5z" />
    </svg>
  );
}

/** The kit's 16px line icons for the version filters (page.tsx NAV_ICONS). */
export function NavIcon({ kind }: { kind: "all" | Verdict }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.5]">
      {kind === "all" ? (
        <>
          <path d="M2.5 9h3l1 1.5h3l1-1.5h3" />
          <path d="M2.5 9 4 3.5h8L13.5 9v3.5h-11z" />
        </>
      ) : kind === "nogo" ? (
        <>
          <circle cx="8" cy="8" r="5.5" />
          <path d="m6 6 4 4M10 6l-4 4" />
        </>
      ) : kind === "hold" ? (
        <>
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 5v3l2 1.5" />
        </>
      ) : (
        <path d="m3.5 8.4 2.8 2.8 6.2-6.4" />
      )}
    </svg>
  );
}
