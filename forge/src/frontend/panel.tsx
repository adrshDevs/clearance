import React, { useEffect, useState } from "react";
import { invoke } from "@forge/bridge";
import { Box, Button, ButtonGroup, Inline, LinkButton, ModalTransition, SectionMessage, Spinner, Stack, Text } from "@forge/react";
import { formatWeekday, plural, verdictLabel } from "../engine/format";
import { isOwner } from "../engine/score";
import type { ShippedRecord, Signal, WaivedSignal } from "../engine/types";
import type { DeskView, Failure } from "../shared";
import { AnswerModal, answerCopy, submitAnswer, type Answering } from "./answer";
import { ago, EffectLozenge, PersonName, releaseDay, styles, VerdictLozenge } from "./ui";

type IssueResult =
  | Failure
  | { ok: true; empty: "no-version"; issueKey: string; summary: string }
  | {
      ok: true;
      empty: "released";
      issueKey: string;
      summary: string;
      versionName: string;
      releaseDate: string | null;
      shipped: ShippedRecord | null;
    }
  | (DeskView & {
      empty?: undefined;
      issueKey: string;
      summary: string;
      otherVersions: string[];
      implicated: Signal[];
      implicatedWaived: WaivedSignal[];
    });

export function IssuePanel({ issueKey }: { issueKey: string }) {
  const [result, setResult] = useState<IssueResult | null>(null);
  const [answering, setAnswering] = useState<Answering | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = () =>
    invoke<IssueResult>("getIssueBrief", { issueKey })
      .then(setResult)
      .catch((reason: unknown) => setResult({ ok: false, error: reason instanceof Error ? reason.message : "Clearance failed." }));

  useEffect(() => {
    load();
  }, [issueKey]);

  if (!result) return <Spinner label="Checking the release" />;
  if (!result.ok) {
    return (
      <SectionMessage appearance="error">
        <Text>{result.error}</Text>
      </SectionMessage>
    );
  }
  if (result.empty === "no-version") {
    return (
      <Text color="color.text.subtle">
        {`Put ${result.issueKey} in an unreleased fix version and Clearance shows whether that release can ship, and whether this work item is part of the reason.`}
      </Text>
    );
  }
  if (result.empty === "released") return <ShippedPanel result={result} />;

  const { brief, release, path } = result;
  const people = path.people.filter((group) => group.person).length;
  const me = result.me ? { actorName: result.me.name, actorAccountId: result.me.accountId } : null;
  const requests = me ? result.requests.filter((request) => isOwner(me, request.owner)) : [];
  const signOffs = me
    ? result.signOffs.filter((acknowledgement) => acknowledgement.status === "asked" && acknowledgement.person && isOwner(me, acknowledgement.person))
    : [];
  const base = { projectKey: result.projectKey, versionId: result.versionId, release: release.name };

  const answer = async (text: string) => {
    if (!answering) return;
    setBusy(true);
    const outcome = await submitAnswer(answering, text);
    setBusy(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setAnswering(null);
    setError("");
    setDone(outcome.comment);
    load();
  };

  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <VerdictLozenge verdict={brief.verdict} />
          <Text weight="semibold">{release.name}</Text>
        </Inline>
        <Text weight="semibold">{`${brief.score}/100`}</Text>
      </Inline>
      <Text size="small" color="color.text.subtle">
        {`${releaseDay(release.releaseDate)} · ${brief.headline}`}
      </Text>
      {done ? (
        <SectionMessage appearance="success">
          <Text>{done}</Text>
        </SectionMessage>
      ) : null}
      {requests.length + signOffs.length > 0 ? (
        <SectionMessage appearance="discovery" title="Waiting on you">
          <Stack space="space.150">
            {requests.map((request) => (
              <Stack key={request.id} space="space.075">
                <Text>{`${request.requestedBy.name} asks you to waive “${request.title}”: ${request.reason}`}</Text>
                <ButtonGroup>
                  <Button appearance="primary" isDisabled={busy} onClick={() => setAnswering({ kind: "decide", ...base, request, approve: true })}>
                    Approve
                  </Button>
                  <Button isDisabled={busy} onClick={() => setAnswering({ kind: "decide", ...base, request, approve: false })}>
                    Decline
                  </Button>
                </ButtonGroup>
              </Stack>
            ))}
            {signOffs.map((acknowledgement) => (
              <Stack key={acknowledgement.role} space="space.075">
                <Text>{`Your ${acknowledgement.role} sign-off is needed for ${release.name}.`}</Text>
                <ButtonGroup>
                  <Button
                    appearance="primary"
                    isDisabled={busy}
                    onClick={() => setAnswering({ kind: "signoff", ...base, role: acknowledgement.role, decision: "acknowledged" })}
                  >
                    Sign off
                  </Button>
                  <Button isDisabled={busy} onClick={() => setAnswering({ kind: "signoff", ...base, role: acknowledgement.role, decision: "declined" })}>
                    Decline
                  </Button>
                </ButtonGroup>
              </Stack>
            ))}
          </Stack>
        </SectionMessage>
      ) : null}
      {result.implicated.length > 0 ? (
        <Stack space="space.100">
          <Text weight="semibold">{`${result.issueKey} is named in ${plural(result.implicated.length, "signal")}`}</Text>
          {result.implicated.map((signal) => (
            <Box key={signal.id} xcss={styles.quiet}>
              <Stack space="space.050">
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <EffectLozenge effect={signal.effect} />
                  <Text weight="semibold">{signal.title}</Text>
                </Inline>
                {signal.action ? <Text size="small">{signal.action}</Text> : null}
                {signal.owner ? (
                  <Inline space="space.075" alignBlock="center">
                    <Text size="small" color="color.text.subtlest">
                      Named
                    </Text>
                    <PersonName person={signal.owner} />
                  </Inline>
                ) : null}
              </Stack>
            </Box>
          ))}
        </Stack>
      ) : (
        <Text>{`${result.issueKey} is not named in any open signal on this release.`}</Text>
      )}
      {result.implicatedWaived.length > 0 ? (
        <Stack space="space.050">
          <Text weight="semibold">Waived</Text>
          {result.implicatedWaived.map((signal) => (
            <Text key={signal.id} size="small">
              {`${signal.title}: ${signal.waiver.actorName}, “${signal.waiver.reason}”`}
            </Text>
          ))}
        </Stack>
      ) : null}
      <Text size="small" color="color.text.subtle">
        {path.steps.length === 0
          ? "Nothing stands between this release and Clear."
          : `Path to Clear: ${plural(path.steps.length, "thing")}, ${plural(people, "person", "people")}. Open the Clearance page in the project sidebar to act on them.`}
      </Text>
      {result.otherVersions.length > 0 ? (
        <Text size="small" color="color.text.subtlest">{`Also in ${result.otherVersions.join(", ")}.`}</Text>
      ) : null}
      {result.versionUrl ? (
        <Inline>
          <LinkButton appearance="subtle" href={result.versionUrl} target="_blank">
            Open the version
          </LinkButton>
        </Inline>
      ) : null}
      <ModalTransition>
        {answering ? (
          <AnswerModal
            copy={answerCopy(answering, result.me?.name ?? "you")}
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
    </Stack>
  );
}

function ShippedPanel({ result }: { result: { issueKey: string; versionName: string; releaseDate: string | null; shipped: ShippedRecord | null } }) {
  const { shipped } = result;
  if (!shipped) {
    return (
      <Text color="color.text.subtle">
        {`${result.issueKey} shipped in ${result.versionName}${result.releaseDate ? ` on ${formatWeekday(result.releaseDate)}` : ""}. It was released before Clearance started recording verdicts at release, so there is no verdict on record.`}
      </Text>
    );
  }
  return (
    <Stack space="space.150">
      <Inline spread="space-between" alignBlock="center">
        <Inline space="space.100" alignBlock="center">
          <VerdictLozenge verdict={shipped.verdict} />
          <Text weight="semibold">{`Shipped in ${shipped.versionName}`}</Text>
        </Inline>
        <Text weight="semibold">{`${shipped.score}/100`}</Text>
      </Inline>
      <Text size="small" color="color.text.subtle">
        {`Released by ${shipped.actorName} ${ago(shipped.at)}. ${shipped.headline}`}
      </Text>
      {shipped.verdict !== "clear" ? (
        <SectionMessage appearance="warning" title={`Released at ${verdictLabel(shipped.verdict)}, against the verdict`}>
          <Text>{shipped.open.length > 0 ? `Open when it shipped: ${shipped.open.join("; ")}.` : shipped.headline}</Text>
        </SectionMessage>
      ) : shipped.waived > 0 ? (
        <Text size="small">{`Clear, with ${plural(shipped.waived, "waiver")} on the record.`}</Text>
      ) : null}
    </Stack>
  );
}
