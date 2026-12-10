import React, { useState } from "react";
import { invoke } from "@forge/bridge";
import {
  Button,
  LoadingButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  SectionMessage,
  Stack,
  Text,
  TextArea,
} from "@forge/react";
import { MIN_WAIVER_REASON, type WaiverRequest } from "../engine/types";

export type AnswerCopy = {
  title: string;
  intro: string[];
  placeholder: string;
  cta: string;
  optional: boolean;
  danger: boolean;
  hint?: string;
};

/** What someone is answering from outside the release desk: a waiver request, or a sign-off. */
export type Answering =
  | { kind: "decide"; projectKey: string; versionId: string; request: WaiverRequest; approve: boolean; release: string }
  | { kind: "signoff"; projectKey: string; versionId: string; role: string; decision: "acknowledged" | "declined"; release: string };

export function decideCopy(request: WaiverRequest, approve: boolean, me: string): AnswerCopy {
  return approve
    ? {
        title: `Approve: ${request.title}`,
        intro: [`${request.requestedBy.name} asked: “${request.reason}”`, `Approving waives the signal in your name, ${me}.`],
        placeholder: "Add your own reason (optional)",
        cta: "Approve and waive",
        optional: true,
        danger: false,
        hint: "Optional. Leave it empty to keep the requester's reason.",
      }
    : {
        title: `Decline: ${request.title}`,
        intro: [`${request.requestedBy.name} asked: “${request.reason}”`, "Say why, so they know what to fix."],
        placeholder: "What needs to happen first?",
        cta: "Decline",
        optional: false,
        danger: true,
      };
}

export function answerCopy(answering: Answering, me: string): AnswerCopy {
  if (answering.kind === "decide") {
    const copy = decideCopy(answering.request, answering.approve, me);
    return { ...copy, intro: [`Release: ${answering.release}`, ...copy.intro] };
  }
  if (answering.decision === "acknowledged") {
    return {
      title: `Sign off ${answering.role}`,
      intro: [`Release: ${answering.release}`, `Signed as ${me}, and kept on the release record.`],
      placeholder: "Anything the release manager should know (optional)",
      cta: "Sign off",
      optional: true,
      danger: false,
      hint: "Optional. A note needs at least 20 characters.",
    };
  }
  return {
    title: `Decline ${answering.role}`,
    intro: [`Release: ${answering.release}`, "A decline holds the release until it is resolved. Say what you need."],
    placeholder: "What is blocking your sign-off?",
    cta: "Decline sign-off",
    optional: false,
    danger: true,
  };
}

export function AnswerModal({
  copy,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  copy: AnswerCopy;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const length = text.trim().length;
  const valid = copy.optional ? length === 0 || length >= MIN_WAIVER_REASON : length >= MIN_WAIVER_REASON;
  return (
    <Modal onClose={onClose}>
      <ModalHeader>
        <ModalTitle>{copy.title}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.150">
          {copy.intro.map((line, index) => (
            <Text key={index}>{line}</Text>
          ))}
          <TextArea
            id="clearance-answer"
            value={text}
            placeholder={copy.placeholder}
            minimumRows={3}
            onChange={(event) => setText(String(event.target.value ?? ""))}
          />
          <Text size="small" color={valid ? "color.text.subtlest" : "color.text.subtle"}>
            {copy.optional && length === 0
              ? copy.hint ?? "Optional."
              : length >= MIN_WAIVER_REASON
                ? `${length} characters`
                : `${MIN_WAIVER_REASON - length} more characters needed`}
          </Text>
          {error ? (
            <SectionMessage appearance="error">
              <Text>{error}</Text>
            </SectionMessage>
          ) : null}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>
          Cancel
        </Button>
        <LoadingButton appearance={copy.danger ? "warning" : "primary"} isLoading={busy} isDisabled={!valid} onClick={() => onSubmit(text)}>
          {copy.cta}
        </LoadingButton>
      </ModalFooter>
    </Modal>
  );
}

/** Sends the answer through the same resolvers the release desk uses, and returns the desk's confirmation or an error. */
export async function submitAnswer(answering: Answering, text: string): Promise<{ ok: true; comment: string } | { ok: false; error: string }> {
  type Reply = { ok: boolean; comment?: string; error?: string };
  const base = { projectKey: answering.projectKey, versionId: answering.versionId };
  let result: Reply | undefined;
  try {
    result =
      answering.kind === "decide"
        ? await invoke<Reply>("decideRequest", { ...base, requestId: answering.request.id, approve: answering.approve, note: text })
        : await invoke<Reply>("signOff", { ...base, role: answering.role, decision: answering.decision, note: text });
  } catch (reason) {
    return { ok: false, error: reason instanceof Error ? reason.message : "Clearance could not save that." };
  }
  if (!result?.ok) return { ok: false, error: result?.error ?? "Clearance could not save that." };
  const fallback = answering.kind === "decide" ? (answering.approve ? "Approved." : "Declined.") : `${answering.role} answered.`;
  return { ok: true, comment: `${answering.release}: ${result.comment ?? fallback}` };
}
