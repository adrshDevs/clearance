import React, { useEffect, useState } from "react";
import { invoke } from "@forge/bridge";
import {
  Box,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from "@forge/react";
import { plural, verdictLabel } from "../engine/format";
import type { Verdict } from "../engine/types";
import type { Failure, HealthCheck, ReleaseRow, RowVerdict } from "../shared";
import { RecentlyShipped, WaitingOnYou } from "./queue";
import { daysLeft, releaseDay, styles, VerdictLozenge } from "./ui";

const tile = xcss({
  padding: "space.200",
  borderRadius: "radius.medium",
  backgroundColor: "elevation.surface.sunken",
  minWidth: "140px",
});

export function ReleasesOverview({ compact = false }: { compact?: boolean }) {
  const [rows, setRows] = useState<ReleaseRow[] | null>(null);
  const [verdicts, setVerdicts] = useState<Record<string, RowVerdict | Failure>>({});
  const [error, setError] = useState("");
  const [checks, setChecks] = useState<HealthCheck[] | null>(null);

  useEffect(() => {
    invoke<{ ok: true; rows: ReleaseRow[] } | Failure>("listReleases")
      .then((result) => {
        if (result.ok) setRows(result.rows);
        else setError(result.error);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Clearance failed."));
  }, []);

  useEffect(() => {
    if (!rows) return;
    if (rows.length === 0 && !compact) {
      invoke<{ ok: true; checks: HealthCheck[] } | Failure>("health").then((result) => {
        if (result.ok) setChecks(result.checks);
      });
      return;
    }
    let cancelled = false;
    const queue = rows.slice(0, compact ? 6 : 40);
    (async () => {
      for (let index = 0; index < queue.length; index += 3) {
        const batch = queue.slice(index, index + 3);
        const results = await Promise.all(
          batch.map((row) =>
            invoke<RowVerdict | Failure>("rowVerdict", { projectKey: row.projectKey, versionId: row.versionId }).catch(
              (reason: unknown): Failure => ({ ok: false, error: reason instanceof Error ? reason.message : "Failed" }),
            ),
          ),
        );
        if (cancelled) return;
        setVerdicts((previous) => {
          const next = { ...previous };
          batch.forEach((row, position) => {
            next[keyOf(row)] = results[position];
          });
          return next;
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [rows, compact]);

  if (error) {
    return (
      <SectionMessage appearance="error" title="Clearance could not list releases">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!rows) return <Spinner label="Listing unreleased versions" />;

  if (compact) {
    if (rows.length === 0) return <Text color="color.text.subtle">No unreleased versions.</Text>;
    return (
      <Stack space="space.100">
        <WaitingOnYou compact />
        {rows.slice(0, 6).map((row) => {
          const verdict = verdicts[keyOf(row)];
          return (
            <Inline key={keyOf(row)} spread="space-between" alignBlock="center">
              <Stack space="space.0">
                <Text weight="semibold">{row.versionName}</Text>
                <Text size="small" color="color.text.subtle">
                  {`${row.projectKey} · ${releaseDay(row.releaseDate)}`}
                </Text>
              </Stack>
              {verdict?.ok ? (
                <Inline space="space.100" alignBlock="center">
                  <VerdictLozenge verdict={verdict.verdict} />
                  <Text>{String(verdict.score)}</Text>
                </Inline>
              ) : verdict ? (
                <Lozenge>Unavailable</Lozenge>
              ) : (
                <Spinner size="small" label="Scoring" />
              )}
            </Inline>
          );
        })}
      </Stack>
    );
  }

  if (rows.length === 0) {
    return (
      <Stack space="space.300">
        <EmptyState
          header="No unreleased versions yet"
          description="Clearance gives every unreleased fix version a verdict. Create a version in a project, add work items to it, and it shows up here."
        />
        {checks ? <HealthList checks={checks} /> : null}
        <RecentlyShipped />
      </Stack>
    );
  }

  const loaded = Object.values(verdicts).filter((item): item is RowVerdict => item.ok);
  const count = (verdict: Verdict) => loaded.filter((item) => item.verdict === verdict).length;
  const now = new Date().toISOString();

  return (
    <Stack space="space.300">
      <Stack space="space.050">
        <Heading size="large">Releases</Heading>
        <Text color="color.text.subtle">
          Every unreleased version you can see, soonest first. Each verdict is computed live from Jira, Confluence, and the Teamwork Graph.
        </Text>
      </Stack>
      <WaitingOnYou />
      <Inline space="space.150" shouldWrap>
        <Tile label="No-go" value={count("nogo")} />
        <Tile label="Hold" value={count("hold")} />
        <Tile label="Clear" value={count("clear")} />
        <Tile label="Scored" value={loaded.length} of={Math.min(rows.length, 40)} />
      </Inline>
      <DynamicTable
        head={{
          cells: [
            { key: "release", content: "Release", isSortable: true },
            { key: "project", content: "Project", isSortable: true },
            { key: "date", content: "Ships", isSortable: true },
            { key: "verdict", content: "Verdict" },
            { key: "score", content: "Score", isSortable: true },
            { key: "path", content: "Path to Clear" },
            { key: "filed", content: "Filed" },
          ],
        }}
        rows={rows.map((row) => {
          const verdict = verdicts[keyOf(row)];
          const ok = verdict?.ok ? verdict : null;
          return {
            key: keyOf(row),
            cells: [
              {
                key: row.versionName,
                content: (
                  <Stack space="space.0">
                    <Text weight="semibold">{row.versionName}</Text>
                    {ok ? (
                      <Text size="small" color="color.text.subtle" maxLines={2}>
                        {ok.headline}
                      </Text>
                    ) : null}
                  </Stack>
                ),
              },
              { key: row.projectKey, content: <Text>{`${row.projectName} (${row.projectKey})`}</Text> },
              {
                key: row.releaseDate ?? "9999",
                content: (
                  <Stack space="space.0">
                    <Text>{releaseDay(row.releaseDate)}</Text>
                    <Text size="small" color="color.text.subtle">
                      {daysLeft(row.releaseDate, now)}
                    </Text>
                  </Stack>
                ),
              },
              {
                key: "verdict",
                content: ok ? <VerdictLozenge verdict={ok.verdict} /> : verdict ? <Lozenge>Unavailable</Lozenge> : <Spinner size="small" label="Scoring" />,
              },
              { key: ok ? ok.score : -1, content: <Text>{ok ? String(ok.score) : "…"}</Text> },
              {
                key: "path",
                content: <Text size="small">{ok ? (ok.steps === 0 ? "Nothing left" : `${plural(ok.steps, "thing")}, ${plural(ok.people, "person", "people")}`) : ""}</Text>,
              },
              {
                key: "filed",
                content: ok?.filed ? (
                  <Text size="small">{`${verdictLabel(ok.filed.verdict)} by ${ok.filed.actorName}`}</Text>
                ) : (
                  <Text size="small" color="color.text.subtlest">
                    Not filed
                  </Text>
                ),
              },
            ],
          };
        })}
        rowsPerPage={20}
        defaultSortKey="date"
        defaultSortOrder="ASC"
      />
      <RecentlyShipped />
    </Stack>
  );
}

export function HealthList({ checks }: { checks: HealthCheck[] }) {
  return (
    <Box xcss={styles.card}>
      <Stack space="space.150">
        <Text weight="semibold">Setup checks</Text>
        {checks.map((check) => (
          <Inline key={check.id} space="space.150" alignBlock="start">
            <Lozenge appearance={check.ok ? "success" : "moved"}>{check.ok ? "Ready" : "To do"}</Lozenge>
            <Stack space="space.0">
              <Text weight="semibold">{check.label}</Text>
              <Text size="small" color="color.text.subtle">
                {check.detail}
              </Text>
            </Stack>
          </Inline>
        ))}
      </Stack>
    </Box>
  );
}

function Tile({ label, value, of }: { label: string; value: number; of?: number }) {
  return (
    <Box xcss={tile}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Heading size="large">{of !== undefined ? `${value}/${of}` : String(value)}</Heading>
      </Stack>
    </Box>
  );
}

function keyOf(row: ReleaseRow): string {
  return `${row.projectKey}:${row.versionId}`;
}
