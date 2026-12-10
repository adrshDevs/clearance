import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@forge/bridge";
import {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Checkbox,
  Heading,
  Inline,
  LinkButton,
  LoadingButton,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  ProgressBar,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  xcss,
} from "@forge/react";
import { effectLabel, plural, verdictLabel } from "../engine/format";
import { project } from "../engine/plan";
import { signOffLabel } from "../engine/record";
import { isOwner, whyFileIsBlocked, whyWaiveIsBlocked } from "../engine/score";
import {
  MIN_WAIVER_REASON,
  type Acknowledgement,
  type Effect,
  type HistoryKind,
  type Person,
  type Signal,
  type WaivedSignal,
  type WaiverRequest,
} from "../engine/types";
import type { DeskView, Failure } from "../shared";
import { decideCopy } from "./answer";
import { SAMPLE_PEOPLE, sampleSource, sampleVersions } from "./sample";
import { ago, daysLeft, EffectLozenge, Note, PersonName, releaseDay, Section, SourceLink, styles, VerdictLozenge, when } from "./ui";

export type Result = DeskView | Failure;

export type DeskSource = {
  load(): Promise<Result>;
  waive(signalId: string, reason: string): Promise<Result>;
  withdraw(signalId: string): Promise<Result>;
  request(signalId: string, reason: string): Promise<Result>;
  decide(requestId: string, approve: boolean, note: string): Promise<Result>;
  signOff(role: string, decision: "acknowledged" | "declined", note: string): Promise<Result>;
  ask(role: string): Promise<Result>;
  file(note: string, writeRecord: boolean): Promise<Result>;
};

type VersionOption = { id: string; name: string; releaseDate: string | null };

type ModalState =
  | { kind: "waive"; signal: Signal }
  | { kind: "request"; signal: Signal }
  | { kind: "decide"; request: WaiverRequest; approve: boolean }
  | { kind: "decline-signoff"; role: string }
  | { kind: "file" };

const narrow = xcss({ width: "260px" });

export function liveSource(projectKey: string, versionId: string): DeskSource {
  const call = (name: string, extra: Record<string, string | boolean> = {}) =>
    invoke<Result>(name, { projectKey, versionId, ...extra });
  return {
    load: () => call("getBrief"),
    waive: (signalId, reason) => call("waiveSignal", { signalId, reason }),
    withdraw: (signalId) => call("withdrawWaiver", { signalId }),
    request: (signalId, reason) => call("requestWaiver", { signalId, reason }),
    decide: (requestId, approve, note) => call("decideRequest", { requestId, approve, note }),
    signOff: (role, decision, note) => call("signOff", { role, decision, note }),
    ask: (role) => call("askForSignOff", { role }),
    file: (note, writeRecord) => call("fileDecision", { note, writeRecord }),
  };
}

export function ProjectDesk({ projectKey }: { projectKey: string }) {
  const [versions, setVersions] = useState<VersionOption[] | null>(null);
  const [selected, setSelected] = useState("");
  const [sample, setSample] = useState(false);
  const [viewer, setViewer] = useState<Person>(SAMPLE_PEOPLE[0]);
  const [error, setError] = useState("");

  useEffect(() => {
    invoke<{ ok: boolean; versions?: VersionOption[]; error?: string }>("listVersions", { projectKey })
      .then((result) => {
        if (!result?.ok) {
          setError(result?.error ?? "Clearance could not read the versions.");
          setVersions([]);
          return;
        }
        setVersions(result.versions ?? []);
      })
      .catch((reason: unknown) => {
        setError(message(reason));
        setVersions([]);
      });
  }, [projectKey]);

  const list: VersionOption[] = sample ? sampleVersions() : versions ?? [];
  const active = list.find((version) => version.id === selected) ?? list[0];
  const source = useMemo(
    () => (active ? (sample ? sampleSource(active.id, viewer) : liveSource(projectKey, active.id)) : null),
    [sample, active?.id, viewer.name, projectKey],
  );

  if (versions === null && !sample) return <Spinner label="Reading versions" />;

  const versionOptions = list.map((version) => ({ label: `${version.name} · ${releaseDay(version.releaseDate)}`, value: version.id }));
  const viewerOptions = SAMPLE_PEOPLE.map((person) => ({ label: `Viewing as ${person.name}`, value: person.name }));

  return (
    <Stack space="space.200">
      <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.100">
        <Stack space="space.050">
          <Heading size="medium">Release desk</Heading>
          <Text color="color.text.subtle">
            {sample ? "Sample data · Northwind Payments" : `${projectKey} · one verdict per unreleased version`}
          </Text>
        </Stack>
        <Inline space="space.100" alignBlock="center" shouldWrap>
          {list.length > 0 ? (
            <Box xcss={narrow}>
              <Select
                inputId="clearance-version"
                options={versionOptions}
                value={versionOptions.find((option) => option.value === active?.id)}
                onChange={(option: { value: string }) => setSelected(option.value)}
              />
            </Box>
          ) : null}
          {sample ? (
            <Box xcss={narrow}>
              <Select
                inputId="clearance-viewer"
                options={viewerOptions}
                value={viewerOptions.find((option) => option.value === viewer.name)}
                onChange={(option: { value: string }) =>
                  setViewer(SAMPLE_PEOPLE.find((person) => person.name === option.value) ?? SAMPLE_PEOPLE[0])
                }
              />
            </Box>
          ) : null}
          <Button
            appearance="subtle"
            onClick={() => {
              setSample(!sample);
              setSelected("");
            }}
          >
            {sample ? "Back to this project" : "See an example"}
          </Button>
        </Inline>
      </Inline>
      {error && !sample ? (
        <SectionMessage appearance="error" title="Clearance could not read this project">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {!sample && list.length === 0 && !error ? (
        <SectionMessage appearance="information" title={`No unreleased versions in ${projectKey}`}>
          <Stack space="space.100">
            <Text>
              {`Create a fix version under Releases and put the work that is shipping into it. Open this page again and Clearance stamps that version.`}
            </Text>
            <Text>
              A freeze or a decision counts when its Confluence page is labelled decision or freeze, or when the page has a Clearance freeze block. Name the owner with a Jira user so Clearance can ask them.
            </Text>
            <Inline>
              <Button appearance="subtle" onClick={() => setSample(true)}>
                See an example
              </Button>
            </Inline>
          </Stack>
        </SectionMessage>
      ) : null}
      {source && active ? <Desk key={`${sample}-${active.id}-${viewer.name}`} source={source} sample={sample} /> : null}
    </Stack>
  );
}

export function Desk({ source, sample }: { source: DeskSource; sample: boolean }) {
  const [view, setView] = useState<DeskView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<ModalState | null>(null);
  const [tab, setTab] = useState(0);

  const run = async (action: () => Promise<Result>, closeModal = true) => {
    setBusy(true);
    try {
      const result = await action();
      if (result.ok) {
        setView(result);
        setError("");
        if (closeModal) setModal(null);
      } else {
        setError(result.error);
      }
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    run(() => source.load());
  }, [source]);

  if (!view) {
    return error ? (
      <SectionMessage appearance="error" title="Clearance could not build the brief">
        <Text>{error}</Text>
      </SectionMessage>
    ) : (
      <Spinner label="Reading Jira, Confluence, and the Teamwork Graph" />
    );
  }

  const me = view.me;
  const forMe = view.requests.filter((request) => me && isOwner({ actorName: me.name, actorAccountId: me.accountId }, request.owner));

  return (
    <Stack space="space.250">
      <VerdictCard view={view} onFile={() => setModal({ kind: "file" })} onPath={() => setTab(1)} onRefresh={() => run(() => source.load())} busy={busy} />
      {view.comment ? (
        <SectionMessage appearance="success">
          <Text>{view.comment}</Text>
        </SectionMessage>
      ) : null}
      {error && !modal ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {forMe.length > 0 ? (
        <SectionMessage appearance="discovery" title={forMe.length === 1 ? "Waiting on you" : `${forMe.length} requests are waiting on you`}>
          <Stack space="space.150">
            {forMe.map((request) => (
              <Stack key={request.id} space="space.075">
                <Text>
                  {request.requestedBy.name} asks you to waive “{request.title}”: {request.reason}
                </Text>
                <ButtonGroup>
                  <Button appearance="primary" onClick={() => setModal({ kind: "decide", request, approve: true })}>
                    Approve
                  </Button>
                  <Button onClick={() => setModal({ kind: "decide", request, approve: false })}>Decline</Button>
                </ButtonGroup>
              </Stack>
            ))}
          </Stack>
        </SectionMessage>
      ) : null}
      {view.brief.lapsed.length > 0 ? (
        <SectionMessage appearance="warning" title={view.brief.lapsed.length === 1 ? "A waiver lapsed" : "Waivers lapsed"}>
          <Stack space="space.075">
            {view.brief.lapsed.map((signal) => (
              <Text key={signal.id}>
                {signal.title}: {signal.lapse}
              </Text>
            ))}
          </Stack>
        </SectionMessage>
      ) : null}
      <Tabs id="clearance-desk" selected={tab} onChange={(index: number) => setTab(index)}>
        <TabList>
          <Tab>{`Signals (${view.brief.signals.filter((signal) => signal.effect !== "support").length})`}</Tab>
          <Tab>Path to Clear</Tab>
          <Tab>{`Sign-offs (${view.signOffs.length})`}</Tab>
          <Tab>Activity</Tab>
          <Tab>Sources</Tab>
        </TabList>
        <TabPanel>
          <Box xcss={styles.page}>
            <SignalsTab
              view={view}
              sample={sample}
              busy={busy}
              onWaive={(signal) => setModal({ kind: "waive", signal })}
              onRequest={(signal) => setModal({ kind: "request", signal })}
              onWithdraw={(signal) => run(() => source.withdraw(signal.id))}
            />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={styles.page}>
            <PathTab view={view} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={styles.page}>
            <SignOffsTab
              view={view}
              sample={sample}
              busy={busy}
              onSign={(role) => run(() => source.signOff(role, "acknowledged", ""))}
              onDecline={(role) => setModal({ kind: "decline-signoff", role })}
              onAsk={(role) => run(() => source.ask(role))}
            />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={styles.page}>
            <ActivityTab view={view} />
          </Box>
        </TabPanel>
        <TabPanel>
          <Box xcss={styles.page}>
            <SourcesTab view={view} />
          </Box>
        </TabPanel>
      </Tabs>
      <ModalTransition>
        {modal ? (
          <DeskModal
            modal={modal}
            view={view}
            busy={busy}
            error={error}
            onClose={() => {
              setModal(null);
              setError("");
            }}
            onSubmit={(text, flag) => {
              if (modal.kind === "waive") return run(() => source.waive(modal.signal.id, text));
              if (modal.kind === "request") return run(() => source.request(modal.signal.id, text));
              if (modal.kind === "decide") return run(() => source.decide(modal.request.id, modal.approve, text));
              if (modal.kind === "decline-signoff") return run(() => source.signOff(modal.role, "declined", text));
              return run(() => source.file(text, flag));
            }}
          />
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

function VerdictCard({
  view,
  busy,
  onFile,
  onPath,
  onRefresh,
}: {
  view: DeskView;
  busy: boolean;
  onFile: () => void;
  onPath: () => void;
  onRefresh: () => void;
}) {
  const { brief, release, path } = view;
  const people = path.people.filter((group) => group.person).length;
  const fileBlocked = view.sample ? null : whyFileIsBlocked(view.filePolicy, view.granted.file);
  const counts = [
    brief.counts.nogo ? plural(brief.counts.nogo, "no-go") : "",
    brief.counts.hold ? plural(brief.counts.hold, "hold") : "",
    brief.counts.watch ? plural(brief.counts.watch, "watch", "watches") : "",
    brief.waived.length ? `${brief.waived.length} waived` : "",
  ].filter(Boolean);
  return (
    <Box xcss={styles[brief.verdict]}>
      <Stack space="space.150">
        <Inline spread="space-between" alignBlock="start" shouldWrap rowSpace="space.100">
          <Stack space="space.100">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <VerdictLozenge verdict={brief.verdict} />
              <Text weight="semibold">{release.name}</Text>
              <Text color="color.text.subtle">
                {releaseDay(release.releaseDate)} · {daysLeft(release.releaseDate, view.generatedAt)}
              </Text>
            </Inline>
            <Heading size="large">{verdictSentence(brief.verdict)}</Heading>
            <Text>{brief.headline}</Text>
          </Stack>
          <Stack space="space.0" alignInline="end">
            <Heading size="xxlarge">{String(brief.score)}</Heading>
            <Text size="small" color="color.text.subtle">
              out of 100
            </Text>
          </Stack>
        </Inline>
        <ProgressBar value={brief.score / 100} appearance={brief.verdict === "clear" ? "success" : "default"} ariaLabel={`Score ${brief.score} of 100`} />
        <Inline space="space.200" shouldWrap alignBlock="center">
          <Text size="small">{counts.length ? counts.join(" · ") : "No open signals"}</Text>
          <Text size="small">
            {path.steps.length === 0
              ? "Nothing stands between this version and Clear"
              : `Path to Clear: ${plural(path.steps.length, "thing")}, ${plural(people, "person", "people")}`}
          </Text>
          <Text size="small">
            {brief.decision
              ? `Filed ${verdictLabel(brief.decision.verdict)} by ${brief.decision.actorName}, ${ago(brief.decision.at)}`
              : "Not filed yet"}
          </Text>
        </Inline>
        <Inline space="space.100" shouldWrap alignBlock="center">
          <Button appearance="primary" isDisabled={Boolean(fileBlocked)} onClick={onFile}>
            File this verdict
          </Button>
          {path.steps.length > 0 ? <Button onClick={onPath}>See the path to Clear</Button> : null}
          <LoadingButton appearance="subtle" isLoading={busy} onClick={onRefresh}>
            Refresh
          </LoadingButton>
          {view.versionUrl ? (
            <LinkButton appearance="subtle" href={view.versionUrl} target="_blank">
              Open the version in Jira
            </LinkButton>
          ) : null}
          {brief.decision?.recordUrl ? (
            <LinkButton appearance="subtle" href={brief.decision.recordUrl} target="_blank">
              Decision record
            </LinkButton>
          ) : null}
        </Inline>
        {fileBlocked ? (
          <Text size="small" color="color.text.subtle">
            {fileBlocked}
          </Text>
        ) : null}
      </Stack>
    </Box>
  );
}

function SignalsTab({
  view,
  sample,
  busy,
  onWaive,
  onRequest,
  onWithdraw,
}: {
  view: DeskView;
  sample: boolean;
  busy: boolean;
  onWaive: (signal: Signal) => void;
  onRequest: (signal: Signal) => void;
  onWithdraw: (signal: WaivedSignal) => void;
}) {
  const groups: Array<[Effect, string]> = [
    ["nogo", "No-go"],
    ["hold", "Hold"],
    ["watch", "Watch"],
    ["support", "In your favor"],
  ];
  const waivedIds = new Set(view.brief.waived.map((signal) => signal.id));
  const changes = view.changes?.items ?? [];
  return (
    <Stack space="space.300">
      {changes.length > 0 && view.changes ? (
        <Box xcss={styles.card}>
          <Stack space="space.100">
            <Text weight="semibold">{`What changed since ${when(view.changes.since)}`}</Text>
            {changes.map((change) => (
              <Inline key={`${change.kind}-${change.id}`} spread="space-between" alignBlock="center">
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Lozenge appearance={change.kind === "removed" ? "success" : change.kind === "added" ? "removed" : "moved"}>
                    {change.kind === "removed" ? (waivedIds.has(change.id) ? "Waived" : "Cleared") : change.kind === "added" ? "New" : "Changed"}
                  </Lozenge>
                  <Text>{change.title}</Text>
                  {change.kind === "changed" && change.before ? (
                    <Text color="color.text.subtle">{`${effectLabel(change.before)} → ${effectLabel(change.effect)}`}</Text>
                  ) : null}
                </Inline>
                <Badge appearance={change.delta >= 0 ? "added" : "removed"}>{`${change.delta >= 0 ? "+" : "−"}${Math.abs(change.delta)}`}</Badge>
              </Inline>
            ))}
          </Stack>
        </Box>
      ) : null}
      {groups.map(([effect, label]) => {
        const items = view.brief.signals.filter((signal) => signal.effect === effect);
        if (items.length === 0) return null;
        return (
          <Section key={effect} title={`${label} (${items.length})`}>
            <Stack space="space.100">
              {items.map((signal) => (
                <SignalCard
                  key={signal.id}
                  signal={signal}
                  view={view}
                  sample={sample}
                  busy={busy}
                  pending={view.requests.find((request) => request.signalId === signal.id)}
                  onWaive={() => onWaive(signal)}
                  onRequest={() => onRequest(signal)}
                />
              ))}
            </Stack>
          </Section>
        );
      })}
      {view.brief.waived.length > 0 ? (
        <Section title={`Waived (${view.brief.waived.length})`}>
          <Stack space="space.100">
            {view.brief.waived.map((signal) => (
              <WaivedCard key={signal.id} signal={signal} view={view} sample={sample} busy={busy} onWithdraw={() => onWithdraw(signal)} />
            ))}
          </Stack>
        </Section>
      ) : null}
      {view.brief.signals.length === 0 && view.brief.waived.length === 0 ? (
        <Note>Nothing is open on this version. Clearance found no freeze, incident, blocker, or missing sign-off that touches it.</Note>
      ) : null}
    </Stack>
  );
}

function SignalCard({
  signal,
  view,
  sample,
  busy,
  pending,
  onWaive,
  onRequest,
}: {
  signal: Signal;
  view: DeskView;
  sample: boolean;
  busy: boolean;
  pending?: WaiverRequest;
  onWaive: () => void;
  onRequest: () => void;
}) {
  const mine = view.mine.includes(signal.id);
  const lapsed = view.brief.lapsed.some((item) => item.id === signal.id);
  const owner = signal.owner;
  const waiveBlocked =
    sample || !view.me
      ? null
      : whyWaiveIsBlocked(view.waiverPolicy, owner, { actorName: view.me.name, actorAccountId: view.me.accountId }, view.granted.waive);
  const needsPermission = view.waiverPolicy === "permission" && Boolean(waiveBlocked);
  return (
    <Box xcss={styles.card}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="start">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <EffectLozenge effect={signal.effect} />
            <Text weight="semibold">{signal.title}</Text>
            {lapsed ? <Lozenge appearance="removed">Waiver lapsed</Lozenge> : null}
            {pending ? <Lozenge appearance="inprogress">{`Waiting on ${pending.owner.name}`}</Lozenge> : null}
            {mine ? <Lozenge appearance="new">Yours</Lozenge> : null}
          </Inline>
          {signal.points ? <Badge appearance="removed">{`−${signal.points}`}</Badge> : null}
        </Inline>
        <Text>{signal.detail}</Text>
        {signal.action ? <Text color="color.text.subtle">{`Next: ${signal.action}`}</Text> : null}
        <Inline space="space.200" alignBlock="center" shouldWrap>
          <Inline space="space.075" alignBlock="center">
            <Text size="small" color="color.text.subtlest">
              Named
            </Text>
            <PersonName person={owner} />
          </Inline>
          <SourceLink label={signal.sourceLabel} url={signal.url} />
          {signal.issueKeys.length > 0 ? (
            <Text size="small" color="color.text.subtle">
              {signal.issueKeys.slice(0, 5).join(", ")}
              {signal.issueKeys.length > 5 ? ` and ${signal.issueKeys.length - 5} more` : ""}
            </Text>
          ) : null}
        </Inline>
        {signal.effect !== "support" ? (
          <Inline space="space.100" shouldWrap alignBlock="center">
            {mine || !owner ? (
              waiveBlocked ? (
                <Text size="small" color="color.text.subtle">
                  {waiveBlocked}
                </Text>
              ) : (
                <Button isDisabled={busy} onClick={onWaive}>
                  Waive
                </Button>
              )
            ) : (
              <>
                {pending || (!owner.accountId && !sample) ? null : (
                  <Button isDisabled={busy} onClick={onRequest}>
                    {`Ask ${owner.name} to waive`}
                  </Button>
                )}
                {waiveBlocked ? null : (
                  <Button appearance="subtle" isDisabled={busy} onClick={onWaive}>
                    Waive anyway
                  </Button>
                )}
                {!owner.accountId && !sample ? (
                  <Text size="small" color="color.text.subtle">
                    {view.waiverPolicy === "owners"
                      ? `${owner.name} is not a Jira user. Only they could waive this, and Clearance cannot notify them. Name a Jira user on the page, or allow anyone to waive in project settings.`
                      : needsPermission
                        ? `${owner.name} is not a Jira user, so Clearance cannot notify them, and waiving it yourself needs the Waive Clearance signals permission in this project.`
                        : `${owner.name} is not a Jira user, so Clearance cannot notify them. You can still waive it yourself.`}
                  </Text>
                ) : needsPermission ? (
                  <Text size="small" color="color.text.subtle">
                    Waiving it yourself needs the Waive Clearance signals permission in this project.
                  </Text>
                ) : null}
              </>
            )}
          </Inline>
        ) : null}
      </Stack>
    </Box>
  );
}

function WaivedCard({
  signal,
  view,
  sample,
  busy,
  onWithdraw,
}: {
  signal: WaivedSignal;
  view: DeskView;
  sample: boolean;
  busy: boolean;
  onWithdraw: () => void;
}) {
  const me = view.me;
  const signer = { name: signal.waiver.actorName, accountId: signal.waiver.actorAccountId };
  const byOwner = signal.owner ? isOwner(signal.waiver, signal.owner) : true;
  const canWithdraw =
    sample ||
    !signal.waiver.actorAccountId ||
    (me?.accountId !== undefined && me.accountId === signal.waiver.actorAccountId) ||
    view.mine.includes(signal.id);
  return (
    <Box xcss={styles.card}>
      <Stack space="space.100">
        <Inline spread="space-between" alignBlock="center">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Lozenge appearance="new">Waived</Lozenge>
            <Text weight="semibold">{signal.title}</Text>
            {!byOwner ? <Lozenge appearance="moved">Not the named owner</Lozenge> : null}
          </Inline>
          <Text size="small" color="color.text.subtle">{`Was ${effectLabel(signal.effect)}, −${signal.points}`}</Text>
        </Inline>
        <Text>{`“${signal.waiver.reason}”`}</Text>
        <Inline space="space.075" alignBlock="center" shouldWrap>
          <Text size="small" color="color.text.subtlest">
            Signed by
          </Text>
          <PersonName person={signer} />
          <Text size="small" color="color.text.subtle">
            {ago(signal.waiver.at)}
            {signal.owner && !byOwner ? ` · named on it: ${signal.owner.name}` : ""}
          </Text>
        </Inline>
        {canWithdraw ? (
          <Inline>
            <Button appearance="subtle" isDisabled={busy} onClick={onWithdraw}>
              Withdraw waiver
            </Button>
          </Inline>
        ) : null}
      </Stack>
    </Box>
  );
}

function PathTab({ view }: { view: DeskView }) {
  const steps = view.path.steps;
  const [picked, setPicked] = useState<string[]>(steps.map((step) => step.signalId));
  if (steps.length === 0) {
    return (
      <SectionMessage appearance="success" title="Nothing stands between this version and Clear">
        <Text>{view.brief.headline}</Text>
      </SectionMessage>
    );
  }
  const projection = project(view.brief.signals, picked);
  const people = view.path.people;
  const toggle = (id: string) => setPicked(picked.includes(id) ? picked.filter((item) => item !== id) : [...picked, id]);
  return (
    <Stack space="space.250">
      <Box xcss={styles.card}>
        <Stack space="space.150">
          <Heading size="small">
            {`${plural(steps.length, "thing")}, ${plural(people.filter((group) => group.person).length, "person", "people")} between ${view.release.name} and Clear`}
          </Heading>
          <Text color="color.text.subtle">
            Untick anything you do not expect to get done. Clearance reruns the same rules, so this is the verdict you would get.
          </Text>
          <Inline space="space.150" alignBlock="center" shouldWrap>
            <Text>Now</Text>
            <VerdictLozenge verdict={view.brief.verdict} />
            <Text weight="semibold">{String(view.brief.score)}</Text>
            <Text color="color.text.subtle">→</Text>
            <Text>{`With ${plural(picked.length, "step")} done`}</Text>
            <VerdictLozenge verdict={projection.verdict} />
            <Text weight="semibold">{String(projection.score)}</Text>
          </Inline>
          <ProgressBar value={projection.score / 100} appearance={projection.verdict === "clear" ? "success" : "default"} ariaLabel="Projected score" />
        </Stack>
      </Box>
      <Section title="Steps">
        <Stack space="space.100">
          {steps.map((step) => (
            <Box key={step.signalId} xcss={styles.card}>
              <Stack space="space.075">
                <Inline spread="space-between" alignBlock="center" shouldWrap>
                  <Checkbox isChecked={picked.includes(step.signalId)} onChange={() => toggle(step.signalId)} label={step.title} />
                  <Inline space="space.100" alignBlock="center">
                    <EffectLozenge effect={step.effect} />
                    <Badge appearance="added">{`+${step.points}`}</Badge>
                  </Inline>
                </Inline>
                <Text color="color.text.subtle">{step.action}</Text>
                <Inline space="space.075" alignBlock="center">
                  <Text size="small" color="color.text.subtlest">
                    Who
                  </Text>
                  <PersonName person={step.owner} fallback="Nobody named yet" />
                </Inline>
              </Stack>
            </Box>
          ))}
        </Stack>
      </Section>
      <Section title="People to talk to">
        <Stack space="space.075">
          {people.map((group, index) => (
            <Inline key={group.person?.accountId ?? group.person?.name ?? `none-${index}`} spread="space-between" alignBlock="center">
              <PersonName person={group.person} fallback="Nobody named yet" />
              <Text color="color.text.subtle">{plural(group.steps, "step")}</Text>
            </Inline>
          ))}
        </Stack>
      </Section>
    </Stack>
  );
}

function SignOffsTab({
  view,
  sample,
  busy,
  onSign,
  onDecline,
  onAsk,
}: {
  view: DeskView;
  sample: boolean;
  busy: boolean;
  onSign: (role: string) => void;
  onDecline: (role: string) => void;
  onAsk: (role: string) => void;
}) {
  if (view.signOffs.length === 0) {
    return (
      <Note>
        No sign-offs are required for this version. A project admin can name roles such as Security review or On-call under Project settings, then Clearance. Until then Clearance also reads the ack-security and ack-oncall labels on work items.
      </Note>
    );
  }
  const me = view.me;
  return (
    <Stack space="space.100">
      {view.signOffs.map((acknowledgement) => {
        const canAnswer = !acknowledgement.person || (me ? isOwner({ actorName: me.name, actorAccountId: me.accountId }, acknowledgement.person) : false);
        return (
          <Box key={acknowledgement.role} xcss={styles.card}>
            <Stack space="space.100">
              <Inline spread="space-between" alignBlock="center">
                <Inline space="space.100" alignBlock="center">
                  <Text weight="semibold">{acknowledgement.role}</Text>
                  <SignOffLozenge status={acknowledgement.status} />
                </Inline>
                <PersonName person={acknowledgement.person} />
              </Inline>
              {acknowledgement.note ? <Text>{`“${acknowledgement.note}”`}</Text> : null}
              {acknowledgement.at ? (
                <Text size="small" color="color.text.subtle">
                  {`${signOffLabel(acknowledgement.status)} ${ago(acknowledgement.at)}`}
                </Text>
              ) : null}
              <Inline space="space.100" shouldWrap>
                {canAnswer && acknowledgement.status !== "acknowledged" ? (
                  <Button appearance="primary" isDisabled={busy} onClick={() => onSign(acknowledgement.role)}>
                    Sign off
                  </Button>
                ) : null}
                {canAnswer && acknowledgement.status !== "declined" ? (
                  <Button isDisabled={busy} onClick={() => onDecline(acknowledgement.role)}>
                    Decline
                  </Button>
                ) : null}
                {!canAnswer && acknowledgement.person?.accountId && acknowledgement.status !== "acknowledged" && !sample ? (
                  <Button appearance="subtle" isDisabled={busy} onClick={() => onAsk(acknowledgement.role)}>
                    {`Ask ${acknowledgement.person.name} on Jira`}
                  </Button>
                ) : null}
                {!canAnswer && acknowledgement.person && !acknowledgement.person.accountId ? (
                  <Text size="small" color="color.text.subtle">
                    {`${acknowledgement.person.name} is not a Jira user, so Clearance cannot notify them.`}
                  </Text>
                ) : null}
              </Inline>
            </Stack>
          </Box>
        );
      })}
    </Stack>
  );
}

function SignOffLozenge({ status }: { status: Acknowledgement["status"] }) {
  const appearance = status === "acknowledged" ? "success" : status === "declined" ? "removed" : status === "asked" ? "inprogress" : "default";
  return <Lozenge appearance={appearance}>{signOffLabel(status)}</Lozenge>;
}

const KIND: Record<HistoryKind, { label: string; appearance: "success" | "removed" | "inprogress" | "new" | "default" | "moved" }> = {
  waived: { label: "Waived", appearance: "new" },
  withdrawn: { label: "Withdrawn", appearance: "default" },
  requested: { label: "Asked", appearance: "inprogress" },
  approved: { label: "Approved", appearance: "success" },
  declined: { label: "Declined", appearance: "removed" },
  filed: { label: "Filed", appearance: "moved" },
  acknowledged: { label: "Signed", appearance: "success" },
  "signoff-declined": { label: "Declined", appearance: "removed" },
  gate: { label: "Deploy gate", appearance: "inprogress" },
  alerted: { label: "Got worse", appearance: "moved" },
  released: { label: "Released", appearance: "default" },
  unreleased: { label: "Unreleased", appearance: "default" },
  incident: { label: "After release", appearance: "removed" },
};

function ActivityTab({ view }: { view: DeskView }) {
  if (view.history.length === 0) {
    return (
      <Note>
        Nothing recorded yet. Waivers, requests, sign-offs, filed verdicts, and deploy-gate checks land here, newest first. Entries are only ever added.
      </Note>
    );
  }
  return (
    <Stack space="space.100">
      {view.history.map((event, index) => (
        <Box key={`${event.at}-${index}`} xcss={styles.card}>
          <Inline spread="space-between" alignBlock="start" shouldWrap>
            <Stack space="space.050">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                <Lozenge appearance={KIND[event.kind].appearance}>{KIND[event.kind].label}</Lozenge>
                <Text weight="semibold">{event.title}</Text>
              </Inline>
              {event.note ? <Text color="color.text.subtle">{event.note}</Text> : null}
              <Text size="small" color="color.text.subtlest">
                {event.actorName}
              </Text>
            </Stack>
            <Text size="small" color="color.text.subtle">
              {when(event.at)}
            </Text>
          </Inline>
        </Box>
      ))}
    </Stack>
  );
}

function SourcesTab({ view }: { view: DeskView }) {
  const { sources } = view;
  return (
    <Stack space="space.250">
      <Section title="Jira">
        <Text>{`${plural(sources.issues, "work item")} in ${view.release.name}, plus ${plural(sources.incidents, "open incident")} in ${view.projectKey}.`}</Text>
      </Section>
      <Section title="Confluence">
        <Stack space="space.075">
          {sources.pages.length === 0 ? (
            <Text>No decision or freeze page mentions this version.</Text>
          ) : (
            sources.pages.map((page) => (
              <Inline key={page.id} spread="space-between" alignBlock="center" shouldWrap>
                <Inline space="space.100" alignBlock="center">
                  <SourceLink label={page.title} url={page.url} />
                  {page.structured ? <Lozenge appearance="new">Freeze block</Lozenge> : null}
                </Inline>
                <Text size="small" color="color.text.subtle">
                  {[page.spaceKey, page.owner].filter(Boolean).join(" · ")}
                </Text>
              </Inline>
            ))
          )}
          <Text size="small" color="color.text.subtlest">
            {sources.pageLookup === "labels"
              ? "Found by page label, so new pages count right away."
              : sources.pageLookup === "search"
                ? "Found by Confluence search. New pages can take a while to be indexed."
                : "Clearance looked by label and by search."}
          </Text>
        </Stack>
      </Section>
      <Section title="Teamwork Graph">
        <Stack space="space.050">
          {sources.graph.map((line, index) => (
            <Text key={index}>{line}</Text>
          ))}
        </Stack>
      </Section>
      <Section title="Notes">
        <Stack space="space.050">
          {view.notes.map((line, index) => (
            <Text key={index} color="color.text.subtle">
              {line}
            </Text>
          ))}
        </Stack>
      </Section>
      <Text size="small" color="color.text.subtlest">
        {`Computed ${when(view.generatedAt)}. Clearance reads everything fresh when you open the desk. Only waivers, sign-offs, and the activity log are stored.`}
      </Text>
    </Stack>
  );
}

function DeskModal({
  modal,
  view,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  modal: ModalState;
  view: DeskView;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (text: string, flag: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [record, setRecord] = useState(Boolean(view.recordSpace));
  const me = view.me?.name ?? "you";
  const copy = modalCopy(modal, view, me);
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
            id="clearance-reason"
            value={text}
            placeholder={copy.placeholder}
            minimumRows={3}
            onChange={(event) => setText(String(event.target.value ?? ""))}
          />
          <Text size="small" color={valid ? "color.text.subtlest" : "color.text.subtle"}>
            {copy.optional && length === 0
              ? "Optional. Leave it empty to keep the requester's reason."
              : length >= MIN_WAIVER_REASON
                ? `${length} characters`
                : `${MIN_WAIVER_REASON - length} more characters needed`}
          </Text>
          {modal.kind === "file" && view.recordSpace ? (
            <Checkbox
              isChecked={record}
              onChange={() => setRecord(!record)}
              label={`Also write a decision record page to Confluence space ${view.recordSpace}`}
            />
          ) : null}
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
        <LoadingButton appearance={copy.danger ? "warning" : "primary"} isLoading={busy} isDisabled={!valid} onClick={() => onSubmit(text, record)}>
          {copy.cta}
        </LoadingButton>
      </ModalFooter>
    </Modal>
  );
}

function modalCopy(modal: ModalState, view: DeskView, me: string) {
  if (modal.kind === "waive") {
    const owner = modal.signal.owner;
    const mine = view.mine.includes(modal.signal.id);
    return {
      title: `Waive: ${modal.signal.title}`,
      intro: [
        `This is signed as ${me}, with your reason, and stays on the record.`,
        owner && !mine
          ? `${owner.name} is the person named on this signal. A waiver from anyone else lifts the ${effectLabel(modal.signal.effect)} but adds a visible dissent until ${owner.name} agrees.`
          : `If the facts get worse later, for example the incident is raised to sev-1, the waiver lapses on its own.`,
      ],
      placeholder: "Why is it safe to ship anyway?",
      cta: "Waive and sign",
      optional: false,
      danger: Boolean(owner && !mine),
    };
  }
  if (modal.kind === "request") {
    const owner = modal.signal.owner?.name ?? "the owner";
    return {
      title: `Ask ${owner} to waive`,
      intro: [
        `Clearance comments on the work item and mentions ${owner}, so Jira notifies them. They approve or decline here, and either answer is recorded.`,
        `Signal: ${modal.signal.title}`,
      ],
      placeholder: `What should ${owner} know?`,
      cta: "Send request",
      optional: false,
      danger: false,
    };
  }
  if (modal.kind === "decide") return decideCopy(modal.request, modal.approve, me);
  if (modal.kind === "decline-signoff") {
    return {
      title: `Decline ${modal.role}`,
      intro: ["A decline holds the release until it is resolved. Say what you need."],
      placeholder: "What is blocking your sign-off?",
      cta: "Decline sign-off",
      optional: false,
      danger: true,
    };
  }
  return {
    title: `File ${verdictLabel(view.brief.verdict)} for ${view.release.name}`,
    intro: [
      `${verdictLabel(view.brief.verdict)} at ${view.brief.score}/100. ${view.brief.headline}`,
      `Filed as ${me}. Clearance comments on a work item in the version so the team sees it. You cannot file a softer verdict than this one.`,
    ],
    placeholder: "What are you doing about it?",
    cta: `File ${verdictLabel(view.brief.verdict)}`,
    optional: false,
    danger: false,
  };
}

function verdictSentence(verdict: DeskView["brief"]["verdict"]): string {
  if (verdict === "nogo") return "Do not ship this version";
  if (verdict === "hold") return "Hold until the open items clear";
  return "Clear to ship";
}

function message(reason: unknown): string {
  return reason instanceof Error ? reason.message : "Something went wrong.";
}
