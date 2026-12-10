import React, { useEffect, useState } from "react";
import { invoke } from "@forge/bridge";
import ForgeReconciler, {
  Box,
  DatePicker,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
  User,
  UserPicker,
  useConfig,
  useProductContext,
} from "@forge/react";
import { formatCivil } from "../engine/format";
import type { ImpactRow, PageState } from "../engine/freeze";
import { freezeBlockFrom } from "../engine/map";
import type { Failure } from "../shared";
import { styles, VerdictLozenge } from "./ui";

const KINDS = [
  { label: "Change freeze", value: "freeze" },
  { label: "Constraint (must or must not)", value: "constraint" },
  { label: "Approval needed", value: "approval" },
];
const STATUSES = [
  { label: "Accepted", value: "accepted" },
  { label: "Proposed", value: "proposed" },
];

type Impact = Failure | { ok: true; labelled: boolean; rows: ImpactRow[] };

const STATE_TEXT: Record<PageState, string> = {
  blocking: "This freeze holds it",
  waived: "Waived on the release desk",
  noted: "This freeze is on its brief",
};

function Config() {
  return (
    <>
      <Label labelFor="kind">Kind</Label>
      <Select name="kind" options={KINDS} defaultValue={KINDS[0]} />
      <Label labelFor="start">Starts</Label>
      <DatePicker name="start" />
      <Label labelFor="end">Ends</Label>
      <DatePicker name="end" />
      <Label labelFor="components">Components, comma separated. Leave empty for the whole release.</Label>
      <Textfield name="components" placeholder="search, checkout" />
      <Label labelFor="versions">Versions, comma separated. Leave empty for every release in the window.</Label>
      <Textfield name="versions" placeholder="4.0 Black Friday" />
      <Label labelFor="owner">Who can waive it</Label>
      <UserPicker name="owner" label="Owner" />
      <Label labelFor="status">Status</Label>
      <Select name="status" options={STATUSES} defaultValue={STATUSES[0]} />
      <Label labelFor="note">Note</Label>
      <TextArea name="note" placeholder="What is frozen and why" />
    </>
  );
}

function FreezeBlock() {
  const config = useConfig() as Record<string, unknown> | undefined;
  const context = useProductContext();
  const pageId = (context?.extension as { content?: { id?: string } } | undefined)?.content?.id;
  const block = freezeBlockFrom(flatten(config));
  const [impact, setImpact] = useState<Impact | null>(null);
  const signature = JSON.stringify(block);

  useEffect(() => {
    if (!block.start) return;
    setImpact(null);
    invoke<Impact>("freezeImpact", {
      pageId: pageId ?? "",
      start: block.start,
      end: block.end ?? block.start,
      versions: block.versions.join(","),
    })
      .then(setImpact)
      .catch((reason: unknown) => setImpact({ ok: false, error: reason instanceof Error ? reason.message : "Clearance failed." }));
  }, [signature, pageId]);

  if (!block.start) {
    return (
      <SectionMessage appearance="information" title="Set up this Clearance freeze">
        <Text>Edit the page, select this block, and choose the pencil to set the dates, components, and the person who can waive it.</Text>
      </SectionMessage>
    );
  }

  const kind = KINDS.find((item) => item.value === block.kind)?.label ?? "Change freeze";
  const window = block.end && block.end !== block.start ? `${formatCivil(block.start)} to ${formatCivil(block.end)}` : formatCivil(block.start);
  return (
    <Box xcss={styles.card}>
      <Stack space="space.150">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={block.status === "proposed" ? "default" : "removed"} isBold>
            {kind}
          </Lozenge>
          {block.status === "proposed" ? <Lozenge appearance="moved">Proposed</Lozenge> : null}
          <Heading size="small">{window}</Heading>
        </Inline>
        {block.note ? <Text>{block.note}</Text> : null}
        <Inline space="space.200" shouldWrap alignBlock="center">
          <Text size="small">{`Components: ${block.components.length ? block.components.join(", ") : "the whole release"}`}</Text>
          <Text size="small">{`Versions: ${block.versions.length ? block.versions.join(", ") : "every release in the window"}`}</Text>
          {block.owner?.accountId ? (
            <Inline space="space.075" alignBlock="center">
              <Text size="small">Waivers from</Text>
              <User accountId={block.owner.accountId} />
            </Inline>
          ) : null}
        </Inline>
        <Stack space="space.075">
          <Text weight="semibold">Live impact</Text>
          {!impact ? (
            <Spinner size="small" label="Checking releases" />
          ) : !impact.ok ? (
            <Text color="color.text.subtle">{impact.error}</Text>
          ) : impact.rows.length === 0 ? (
            <Text color="color.text.subtle">No unreleased version ships inside this window.</Text>
          ) : (
            impact.rows.map((row) => (
              <Inline key={`${row.projectKey}-${row.versionName}`} spread="space-between" alignBlock="center">
                <Text>{`${row.projectKey} ${row.versionName} · ${row.releaseDate ? formatCivil(row.releaseDate) : "no date"}`}</Text>
                <Inline space="space.100" alignBlock="center">
                  {row.verdict ? <VerdictLozenge verdict={row.verdict} /> : null}
                  <Text size="small" color="color.text.subtle">
                    {row.state ? STATE_TEXT[row.state] : row.affected ? "This freeze is on its brief" : "Not touched"}
                  </Text>
                </Inline>
              </Inline>
            ))
          )}
          {impact?.ok && impact.labelled ? (
            <Text size="small" color="color.text.subtlest">
              Clearance labelled this page “freeze” so release desks find it.
            </Text>
          ) : null}
        </Stack>
      </Stack>
    </Box>
  );
}

function flatten(config: Record<string, unknown> | undefined): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(config ?? {})) {
    if (typeof value === "string") out[key] = value;
    else if (Array.isArray(value)) out[key] = value.map((item) => (typeof item === "object" && item ? String((item as { value?: unknown }).value ?? "") : String(item))).join(",");
    else if (value && typeof value === "object" && "value" in value) out[key] = String((value as { value: unknown }).value);
  }
  return out;
}

ForgeReconciler.render(<FreezeBlock />);
ForgeReconciler.addConfig(<Config />);
