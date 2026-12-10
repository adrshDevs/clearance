import React, { useEffect, useState } from "react";
import { invoke, router } from "@forge/bridge";
import {
  Badge,
  Box,
  Button,
  ButtonGroup,
  DynamicTable,
  Heading,
  Inline,
  Link,
  Lozenge,
  ModalTransition,
  SectionMessage,
  Spinner,
  Stack,
  Text,
} from "@forge/react";
import { AFTER_DAYS } from "../engine/after";
import { listKeys, plural } from "../engine/format";
import type { AskedItem, QueueItem } from "../engine/queue";
import type { Failure, QueueView, ShippedRow } from "../shared";
import { AnswerModal, answerCopy, submitAnswer, type Answering } from "./answer";
import { ago, daysLeft, releaseDay, styles, VerdictLozenge, when } from "./ui";

export function WaitingOnYou({ compact = false }: { compact?: boolean }) {
  const [queue, setQueue] = useState<QueueView | Failure | null>(null);
  const [answering, setAnswering] = useState<Answering | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = () =>
    invoke<QueueView | Failure>("getQueue")
      .then(setQueue)
      .catch((reason: unknown) => setQueue({ ok: false, error: reason instanceof Error ? reason.message : "Clearance failed." }));

  useEffect(() => {
    load();
  }, []);

  if (!queue) return compact ? null : <Spinner size="small" label="Checking what is waiting on you" />;
  if (!queue.ok) {
    return compact ? null : (
      <SectionMessage appearance="warning" title="Clearance could not check what is waiting on you">
        <Text>{queue.error}</Text>
      </SectionMessage>
    );
  }

  if (compact) {
    if (queue.waiting.length === 0) return null;
    return (
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        <Text weight="semibold">{`${plural(queue.waiting.length, "thing")} waiting on you`}</Text>
        <Button appearance="subtle" onClick={() => router.navigate({ target: "module", moduleKey: "clearance-releases" })}>
          Answer
        </Button>
      </Inline>
    );
  }

  const answer = async (text: string) => {
    if (!answering) return;
    setBusy(true);
    const result = await submitAnswer(answering, text);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setAnswering(null);
    setError("");
    setDone(result.comment);
    load();
  };

  return (
    <Box xcss={styles.card}>
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center">
          <Heading size="small">Waiting on you</Heading>
          {queue.waiting.length > 0 ? <Badge appearance="primary">{queue.waiting.length}</Badge> : null}
        </Inline>
        {done ? (
          <SectionMessage appearance="success">
            <Text>{done}</Text>
          </SectionMessage>
        ) : null}
        {queue.waiting.length === 0 ? (
          <Text color="color.text.subtle">
            Nothing is waiting on you. When someone asks you to waive a signal or sign off a release, it lands here, for every project.
          </Text>
        ) : (
          queue.waiting.map((item) => <WaitingRow key={item.key} item={item} busy={busy} onAnswer={setAnswering} />)
        )}
        {queue.asked.length > 0 ? (
          <Stack space="space.100">
            <Text weight="semibold" color="color.text.subtle">
              Your requests
            </Text>
            {queue.asked.map((item) => (
              <AskedRow key={item.key} item={item} />
            ))}
          </Stack>
        ) : null}
      </Stack>
      <ModalTransition>
        {answering ? (
          <AnswerModal
            copy={answerCopy(answering, queue.me)}
            busy={busy}
            error={error}
            onClose={() => {
              setAnswering(null);
              setError("");
            }}
            onSubmit={answer}
          />
        ) : null}
      </ModalTransition>
    </Box>
  );
}

function WaitingRow({ item, busy, onAnswer }: { item: QueueItem; busy: boolean; onAnswer: (answering: Answering) => void }) {
  const release = `${item.release.projectKey} ${item.release.versionName}`;
  const base = { projectKey: item.release.projectKey, versionId: item.release.versionId, release };
  const buttons =
    item.kind === "waiver"
      ? [
          <Button key="approve" appearance="primary" isDisabled={busy} onClick={() => onAnswer({ kind: "decide", ...base, request: item.request, approve: true })}>
            Approve
          </Button>,
          <Button key="decline" isDisabled={busy} onClick={() => onAnswer({ kind: "decide", ...base, request: item.request, approve: false })}>
            Decline
          </Button>,
        ]
      : [
          <Button key="sign" appearance="primary" isDisabled={busy} onClick={() => onAnswer({ kind: "signoff", ...base, role: item.role, decision: "acknowledged" })}>
            Sign off
          </Button>,
          <Button key="decline" isDisabled={busy} onClick={() => onAnswer({ kind: "signoff", ...base, role: item.role, decision: "declined" })}>
            Decline
          </Button>,
        ];
  return (
    <Box xcss={styles.quiet}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={item.kind === "waiver" ? "new" : "inprogress"}>{item.kind === "waiver" ? "Waiver request" : "Sign-off"}</Lozenge>
          <Text weight="semibold">{release}</Text>
          <Text size="small" color="color.text.subtle">
            {`${releaseDay(item.release.releaseDate)} · ${daysLeft(item.release.releaseDate, new Date().toISOString())}`}
          </Text>
        </Inline>
        {item.kind === "waiver" ? (
          <Stack space="space.050">
            <Text>{`${item.request.requestedBy.name} asks you to waive “${item.request.title}”.`}</Text>
            <Text size="small" color="color.text.subtle">
              {`“${item.request.reason}” · ${ago(item.request.at)}`}
            </Text>
          </Stack>
        ) : (
          <Text>{`Your ${item.role} sign-off is needed${item.issueKeys.length > 0 ? `, tracked on ${listKeys(item.issueKeys)}` : ""}.`}</Text>
        )}
        <ButtonGroup>
          {[
            ...buttons,
            <Button
              key="desk"
              appearance="subtle"
              onClick={() => router.navigate({ target: "module", moduleKey: "clearance-project-page", projectKey: item.release.projectKey })}
            >
              Open the desk
            </Button>,
          ]}
        </ButtonGroup>
      </Stack>
    </Box>
  );
}

function AskedRow({ item }: { item: AskedItem }) {
  const { request } = item;
  const status = request.status === "approved" ? "Approved" : request.status === "declined" ? "Declined" : "Waiting";
  const appearance = request.status === "approved" ? "success" : request.status === "declined" ? "removed" : "inprogress";
  return (
    <Inline spread="space-between" alignBlock="start" shouldWrap rowSpace="space.050">
      <Stack space="space.025">
        <Text>{`You asked ${request.owner.name} to waive “${request.title}” on ${item.release.projectKey} ${item.release.versionName}.`}</Text>
        {request.status !== "pending" && request.note ? (
          <Text size="small" color="color.text.subtle">
            {`${request.owner.name}: “${request.note}”`}
          </Text>
        ) : null}
      </Stack>
      <Inline space="space.075" alignBlock="center">
        <Lozenge appearance={appearance}>{status}</Lozenge>
        <Text size="small" color="color.text.subtlest">
          {ago(request.decidedAt ?? request.at)}
        </Text>
      </Inline>
    </Inline>
  );
}

/** Incidents opened in the release's first week on a component it touched, or how long Clearance keeps looking. */
function FirstWeek({ row }: { row: ShippedRow }) {
  const after = row.after ?? [];
  if (after.length > 0) {
    return (
      <Stack space="space.050">
        {after.slice(0, 3).map((item) => (
          <Inline key={item.key} space="space.075" alignBlock="center" shouldWrap>
            <Lozenge appearance="removed">{item.severity.replace("sev-", "Sev ")}</Lozenge>
            {item.url ? (
              <Link href={item.url} openNewTab>
                {item.key}
              </Link>
            ) : (
              <Text>{item.key}</Text>
            )}
            <Text size="small" color="color.text.subtle" maxLines={1}>
              {`${item.days === 0 ? "same day" : `day ${item.days}`} · ${item.summary}`}
            </Text>
          </Inline>
        ))}
        {after.length > 3 ? (
          <Text size="small" color="color.text.subtle">
            {`and ${after.length - 3} more`}
          </Text>
        ) : null}
      </Stack>
    );
  }
  if (!row.components?.length) {
    return (
      <Text size="small" color="color.text.subtlest">
        No components recorded
      </Text>
    );
  }
  const left = AFTER_DAYS - Math.floor((Date.now() - Date.parse(row.at)) / 86_400_000);
  return (
    <Text size="small" color="color.text.subtle">
      {left > 0 ? `No incidents yet. Watching ${plural(left, "more day")}` : "No incidents in its first week"}
    </Text>
  );
}

export function RecentlyShipped() {
  const [rows, setRows] = useState<ShippedRow[] | null>(null);

  useEffect(() => {
    invoke<{ ok: true; rows: ShippedRow[] } | Failure>("getShipped")
      .then((result) => setRows(result.ok ? result.rows : []))
      .catch(() => setRows([]));
  }, []);

  if (!rows) return null;
  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Heading size="small">Recently shipped</Heading>
        <Text color="color.text.subtle">
          The verdict each version had at the moment someone clicked Release in Jira, and any incident opened in its first week on a component it touched.
        </Text>
      </Stack>
      {rows.length === 0 ? (
        <Text color="color.text.subtlest">
          Nothing has been released since Clearance was installed. When someone releases a version, Clearance records its verdict at that moment, and says so on a work item if it shipped against the verdict.
        </Text>
      ) : (
        <DynamicTable
          head={{
            cells: [
              { key: "release", content: "Release" },
              { key: "project", content: "Project" },
              { key: "verdict", content: "Verdict when released" },
              { key: "after", content: "First week" },
              { key: "by", content: "Released" },
            ],
          }}
          rows={rows.map((row) => ({
            key: `${row.projectKey}:${row.versionId}`,
            cells: [
              {
                key: "release",
                content: (
                  <Stack space="space.0">
                    <Text weight="semibold">{row.versionName}</Text>
                    <Text size="small" color="color.text.subtle" maxLines={2}>
                      {row.verdict === "clear" ? row.headline : `Open: ${row.open.join("; ") || row.headline}`}
                    </Text>
                  </Stack>
                ),
              },
              { key: "project", content: <Text>{`${row.projectName} (${row.projectKey})`}</Text> },
              {
                key: "verdict",
                content: (
                  <Inline space="space.075" alignBlock="center" shouldWrap>
                    <VerdictLozenge verdict={row.verdict} />
                    <Text>{`${row.score}/100`}</Text>
                    {row.verdict !== "clear" ? <Lozenge appearance="removed">Against the verdict</Lozenge> : null}
                    {row.waived > 0 ? (
                      <Text size="small" color="color.text.subtle">
                        {plural(row.waived, "waiver")}
                      </Text>
                    ) : null}
                  </Inline>
                ),
              },
              { key: "after", content: <FirstWeek row={row} /> },
              {
                key: "by",
                content: (
                  <Stack space="space.0">
                    <Text>{row.actorName}</Text>
                    <Text size="small" color="color.text.subtle">
                      {when(row.at)}
                    </Text>
                  </Stack>
                ),
              },
            ],
          }))}
          rowsPerPage={10}
        />
      )}
    </Stack>
  );
}
