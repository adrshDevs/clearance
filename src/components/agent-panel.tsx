"use client";

import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon, XIcon } from "lucide-react";
import { formatTimestamp } from "../../forge/src/engine/format";
import { AgentDisc, Chip, KeyText, selectWholeKey } from "@/components/desk-ui";
import type { DeskMessage } from "@/lib/persist";

/* The chat, drawn as the landing page draws it (assets/ui/chat): a 44px head with the agent's disc, the
   person's question in a bubble at the right, the answer beside the disc, a rounded input with a send button. */
export function AgentPanel({
  messages,
  onAsk,
  inputId,
  suggestions,
  onClose,
  badge = "Sample answers",
  thinking = false,
  onProposal,
}: {
  messages: DeskMessage[];
  onAsk: (question: string) => void;
  inputId: string;
  suggestions: readonly string[];
  onClose?: () => void;
  /** The chip beside the name: where answers come from. */
  badge?: string;
  /** An answer is on its way. */
  thinking?: boolean;
  /** Confirm or cancel an action the agent proposed. */
  onProposal?: (messageId: string, confirm: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages, thinking]);

  function submit(question: string) {
    const text = question.trim();
    if (!text) return;
    onAsk(text);
    setDraft("");
  }

  async function copy(message: DeskMessage) {
    try {
      await navigator.clipboard.writeText(message.text);
      setCopied(message.id);
      window.setTimeout(() => {
        setCopied((current) => (current === message.id ? null : current));
      }, 2000);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col bg-[#0a0d14]">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line bg-fill pr-3 pl-4 select-none">
        <AgentDisc />
        <p className="font-medium text-ink">Clearance</p>
        <Chip>{badge}</Chip>
        <span className="flex-1" />
        {onClose ? (
          <button
            type="button"
            aria-label="Close chat"
            title="Close chat"
            onClick={onClose}
            className="-mr-1 grid size-7 place-items-center rounded-md text-mute transition-colors outline-none hover:bg-fill-2 hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <XIcon aria-hidden="true" strokeWidth={1.5} className="size-4" />
          </button>
        ) : null}
      </div>

      <div ref={log} onDoubleClick={selectWholeKey} className="min-h-0 flex-1 overflow-y-auto px-4 py-4 scroll-quiet">
        {messages.length === 0 ? (
          <div>
            <p className="text-text-2">
              Ask whether a version is clear to ship. Answers come from the brief on this desk, and Clearance will not invent a work item
              that is not on it.
            </p>
            <p className="mt-5 mb-2 text-soft select-none">Try asking</p>
            <ul className="flex flex-wrap gap-1.5">
              {suggestions.map((suggestion) => (
                <li key={suggestion}>
                  <button
                    type="button"
                    className="h-7 rounded-md px-2.5 text-left font-medium text-text-2 shadow-[inset_0_0_0_1px_var(--color-line-2)] transition-colors outline-none select-none hover:bg-fill-2 hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50"
                    onClick={() => submit(suggestion)}
                  >
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="grid gap-4">
            {messages.map((message) =>
              message.role === "you" ? (
                <article key={message.id} className="flex justify-end">
                  <p className="sr-only">You, {formatTimestamp(message.at)}</p>
                  <p className="max-w-[85%] rounded-[10px] bg-fill-2 px-3 py-1.5 whitespace-pre-wrap text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)]">
                    <KeyText>{message.text}</KeyText>
                  </p>
                </article>
              ) : (
                <article key={message.id} className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-2.5">
                  <AgentDisc className="mt-0.5" />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-baseline gap-x-2 leading-6 text-mute select-none">
                      <span className="font-medium text-ink">Clearance</span>
                      {message.skill ? <span>{message.skill}</span> : null}
                      <time dateTime={message.at} className="text-soft">
                        {formatTimestamp(message.at)}
                      </time>
                    </p>
                    <p className="whitespace-pre-wrap text-text-2">
                      <KeyText>{message.text}</KeyText>
                    </p>
                    {message.proposal ? <ProposalCard message={message} onProposal={onProposal} /> : null}
                    <button
                      type="button"
                      className="mt-1.5 inline-flex h-6 items-center gap-1.5 rounded-md px-1.5 -ml-1.5 text-mute transition-colors outline-none select-none hover:bg-fill-2 hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50"
                      onClick={() => copy(message)}
                    >
                      {copied === message.id ? <CheckIcon aria-hidden="true" strokeWidth={1.5} className="size-4" /> : <CopyIcon aria-hidden="true" strokeWidth={1.5} className="size-4" />}
                      {copied === message.id ? "Copied" : "Copy"}
                    </button>
                  </div>
                </article>
              ),
            )}
            {thinking ? (
              <article className="grid grid-cols-[20px_minmax(0,1fr)] gap-x-2.5" aria-live="polite">
                <AgentDisc className="mt-0.5" />
                <p className="animate-pulse leading-6 text-mute">Reading the brief…</p>
              </article>
            ) : null}
          </div>
        )}
      </div>

      <form
        className="shrink-0 border-t border-line p-3"
        onSubmit={(event) => {
          event.preventDefault();
          submit(draft);
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          Ask Clearance
        </label>
        <div className="flex items-end gap-2 rounded-[10px] bg-fill-2 py-1.5 pr-1.5 pl-3 shadow-[inset_0_0_0_1px_var(--color-line-2)] transition-shadow focus-within:shadow-[inset_0_0_0_1px_#5ab9fc,0_0_0_3px_color-mix(in_oklab,#5ab9fc_30%,transparent)]">
          <textarea
            id={inputId}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask about a release"
            rows={1}
            className="field-sizing-content max-h-32 min-h-7 flex-1 resize-none bg-transparent py-1 text-ink outline-none placeholder:text-soft"
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(draft);
              }
            }}
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Ask"
            className="grid size-7 shrink-0 place-items-center rounded-full bg-harbor text-[#0a0d14] transition-opacity outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40"
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-3.5 fill-none stroke-current [stroke-linecap:round] [stroke-linejoin:round] [stroke-width:1.7]">
              <path d="M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2" />
            </svg>
          </button>
        </div>
      </form>
    </div>
  );
}

const PROPOSAL_STATE: Record<NonNullable<DeskMessage["proposal"]>["state"], string> = {
  pending: "Needs your confirmation",
  running: "Doing it…",
  done: "Done. The desk shows the result.",
  cancelled: "Cancelled. Nothing changed.",
  failed: "It did not go through. The desk shows why.",
};

/** An action the agent proposed: nothing happens in Jira until the person confirms it here. */
function ProposalCard({ message, onProposal }: { message: DeskMessage; onProposal?: (messageId: string, confirm: boolean) => void }) {
  const proposal = message.proposal;
  if (!proposal) return null;
  return (
    <div className="mt-2 rounded-[10px] bg-fill px-3 py-2.5 shadow-[inset_0_0_0_1px_var(--color-line-2)]">
      <p className="leading-4 text-soft select-none">Proposed action</p>
      <p className="mt-1 text-ink">{proposal.summary}</p>
      {proposal.state === "pending" && onProposal ? (
        <div className="mt-2.5 flex gap-2">
          <button type="button" className="k-btn k-btn--accent" onClick={() => onProposal(message.id, true)}>
            Confirm
          </button>
          <button type="button" className="k-btn k-btn--ghost" onClick={() => onProposal(message.id, false)}>
            Cancel
          </button>
        </div>
      ) : (
        <p className="mt-1.5 text-mute">{PROPOSAL_STATE[proposal.state]}</p>
      )}
    </div>
  );
}
