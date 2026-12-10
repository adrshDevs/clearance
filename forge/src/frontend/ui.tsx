import React from "react";
import { Box, Inline, Link, Lozenge, Stack, Text, User, xcss } from "@forge/react";
import { effectLabel, formatCivil, verdictLabel } from "../engine/format";
import type { Effect, Person, Verdict } from "../engine/types";

type LozengeAppearance = "removed" | "moved" | "success" | "default" | "inprogress" | "new";

const VERDICT_APPEARANCE: Record<Verdict, LozengeAppearance> = { nogo: "removed", hold: "moved", clear: "success" };
const EFFECT_APPEARANCE: Record<Effect, LozengeAppearance> = { nogo: "removed", hold: "moved", watch: "default", support: "success" };

export const styles = {
  page: xcss({ paddingBlock: "space.200", paddingInline: "space.100" }),
  card: xcss({
    padding: "space.200",
    borderRadius: "radius.medium",
    borderWidth: "border.width",
    borderStyle: "solid",
    borderColor: "color.border",
    backgroundColor: "elevation.surface.raised",
  }),
  quiet: xcss({
    padding: "space.150",
    borderRadius: "radius.medium",
    backgroundColor: "color.background.neutral.subtle.hovered",
  }),
  nogo: xcss({
    padding: "space.250",
    borderRadius: "radius.medium",
    backgroundColor: "color.background.danger",
    borderWidth: "border.width",
    borderStyle: "solid",
    borderColor: "color.border.danger",
  }),
  hold: xcss({
    padding: "space.250",
    borderRadius: "radius.medium",
    backgroundColor: "color.background.warning",
    borderWidth: "border.width",
    borderStyle: "solid",
    borderColor: "color.border.warning",
  }),
  clear: xcss({
    padding: "space.250",
    borderRadius: "radius.medium",
    backgroundColor: "color.background.success",
    borderWidth: "border.width",
    borderStyle: "solid",
    borderColor: "color.border.success",
  }),
};

export function VerdictLozenge({ verdict }: { verdict: Verdict }) {
  return (
    <Lozenge appearance={VERDICT_APPEARANCE[verdict]} isBold>
      {verdictLabel(verdict)}
    </Lozenge>
  );
}

export function EffectLozenge({ effect }: { effect: Effect }) {
  return <Lozenge appearance={EFFECT_APPEARANCE[effect]}>{effectLabel(effect)}</Lozenge>;
}

export function PersonName({ person, fallback = "Nobody named" }: { person?: Person | null; fallback?: string }) {
  if (!person) return <Text color="color.text.subtlest">{fallback}</Text>;
  if (person.accountId) return <User accountId={person.accountId} />;
  return <Text>{person.name}</Text>;
}

export function Section({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Stack space="space.100">
      <Inline spread="space-between" alignBlock="center">
        <Text weight="semibold" color="color.text.subtle">
          {title}
        </Text>
        {aside ?? null}
      </Inline>
      {children}
    </Stack>
  );
}

export function SourceLink({ label, url }: { label: string; url?: string }) {
  if (!url) return <Text color="color.text.subtle">{label}</Text>;
  return (
    <Text>
      <Link href={url} openNewTab>
        {label}
      </Link>
    </Text>
  );
}

export function Note({ children }: { children: React.ReactNode }) {
  return (
    <Box xcss={styles.quiet}>
      <Text size="small" color="color.text.subtle">
        {children}
      </Text>
    </Box>
  );
}

export function when(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function ago(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const minutes = Math.round((now - then) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `${days} d ago`;
  return when(iso);
}

export function releaseDay(date: string | null): string {
  return date ? formatCivil(date) : "No date";
}

export function daysLeft(date: string | null, from: string): string {
  if (!date) return "No release date";
  const end = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  const start = new Date(from);
  const today = Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate());
  const days = Math.round((end - today) / 86400000);
  if (days === 0) return "Ships today";
  if (days === 1) return "Ships tomorrow";
  if (days > 1) return `${days} days to go`;
  return days === -1 ? "Was due yesterday" : `${-days} days overdue`;
}
