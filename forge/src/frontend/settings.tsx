import React, { useEffect, useState } from "react";
import { invoke } from "@forge/bridge";
import {
  Box,
  Button,
  Checkbox,
  CodeBlock,
  DatePicker,
  DynamicTable,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  Textfield,
  UserPicker,
  xcss,
} from "@forge/react";
import { ciSnippets } from "../engine/ci";
import { plural, verdictLabel } from "../engine/format";
import { tokenScope } from "../engine/tokens";
import type { Failure, GateView, HealthCheck, SettingsView } from "../shared";
import { HealthList } from "./overview";
import { ago, Section, styles, when } from "./ui";

type Draft = SettingsView["settings"];
type Option = { label: string; value: string };

const WAIVER_POLICIES: Option[] = [
  { label: "Anyone. A waiver from someone else stays as a dissent", value: "open" },
  { label: "Only the person named on it. Everyone else has to ask", value: "owners" },
  { label: "People with the Waive Clearance signals permission", value: "permission" },
];

const FILE_POLICIES: Option[] = [
  { label: "Anyone who can see the release", value: "open" },
  { label: "People with the File Clearance verdicts permission", value: "permission" },
];

const roleField = xcss({ width: "220px" });
const tabBody = xcss({ paddingBlockStart: "space.150", width: "100%" });
const personField = xcss({ width: "280px" });

export function ProjectSettings({ projectKey }: { projectKey: string }) {
  const [view, setView] = useState<SettingsView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [busy, setBusy] = useState(false);
  const [labelsText, setLabelsText] = useState("");

  useEffect(() => {
    invoke<SettingsView | Failure>("getSettings", { projectKey }).then((result) => {
      if (!result.ok) return setError(result.error);
      setView(result);
      setDraft(result.settings);
      setLabelsText(result.settings.labels.join(", "));
    });
  }, [projectKey]);

  if (error && !view) {
    return (
      <SectionMessage appearance="error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }
  if (!view || !draft) return <Spinner label="Reading settings" />;

  const spaceOptions: Option[] = view.spaces.map((space) => ({ label: `${space.name} (${space.key})`, value: space.key }));
  const recordOptions: Option[] = [{ label: "Same space as the decision pages", value: "" }, ...spaceOptions];
  const projectOptions: Option[] = [
    ...view.projects.map((project) => ({ label: `${project.name} (${project.key})`, value: project.key })),
    ...draft.incidentProjects.filter((key) => !view.projects.some((project) => project.key === key)).map((key) => ({ label: key, value: key })),
  ];
  const set = (patch: Partial<Draft>) => {
    setDraft({ ...draft, ...patch });
    setSaved("");
  };

  const save = async () => {
    setBusy(true);
    try {
      const labels = labelsText.split(",").map((label) => label.trim()).filter(Boolean);
      const result = await invoke<SettingsView | Failure>("saveSettings", { projectKey, settings: { ...draft, labels } });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setView(result);
      setDraft(result.settings);
      setLabelsText(result.settings.labels.join(", "));
      setError("");
      setSaved("Saved. The next brief uses these settings.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.400">
      <Stack space="space.050">
        <Heading size="medium">Clearance</Heading>
        <Text color="color.text.subtle">{`How Clearance judges releases in ${view.projectName}.`}</Text>
      </Stack>
      {!view.canEdit ? (
        <SectionMessage appearance="information">
          <Text>Only project admins and Jira admins can change these settings.</Text>
        </SectionMessage>
      ) : null}
      <Section title="Sign-offs every release needs">
        <Stack space="space.150">
          <Text color="color.text.subtle">
            Each role holds the release until its person signs off on the release desk. Only that person can sign or decline.
          </Text>
          {draft.roles.map((role, index) => (
            <Inline key={index} space="space.150" alignBlock="end" shouldWrap>
              <Box xcss={roleField}>
                <Stack space="space.050">
                  <Label labelFor={`role-${index}`}>Role</Label>
                  <Textfield
                    id={`role-${index}`}
                    value={role.role}
                    placeholder="Security review"
                    onChange={(event) =>
                      set({ roles: draft.roles.map((item, at) => (at === index ? { ...item, role: String(event.target.value ?? "") } : item)) })
                    }
                  />
                </Stack>
              </Box>
              <Box xcss={personField}>
                <UserPicker
                  label="Person"
                  name={`person-${index}`}
                  defaultValue={role.person?.accountId}
                  onChange={(user) =>
                    set({
                      roles: draft.roles.map((item, at) =>
                        at === index ? { ...item, person: user ? { name: user.name, accountId: user.id } : undefined } : item,
                      ),
                    })
                  }
                />
              </Box>
              <Button appearance="subtle" onClick={() => set({ roles: draft.roles.filter((_, at) => at !== index) })}>
                Remove
              </Button>
            </Inline>
          ))}
          <Inline>
            <Button onClick={() => set({ roles: [...draft.roles, { role: "" }] })}>Add a sign-off</Button>
          </Inline>
        </Stack>
      </Section>
      <Section title="Where decisions live">
        <Stack space="space.150">
          <Stack space="space.050">
            <Label labelFor="labels">Confluence page labels</Label>
            <Textfield
              id="labels"
              value={labelsText}
              onChange={(event) => {
                setLabelsText(String(event.target.value ?? ""));
                setSaved("");
              }}
            />
            <Text size="small" color="color.text.subtle">
              Pages with any of these labels that mention a version become decisions on it. A Clearance freeze block labels its page automatically.
            </Text>
          </Stack>
          <Stack space="space.050">
            <Label labelFor="spaces">Only read these spaces</Label>
            <Select
              inputId="spaces"
              isMulti
              options={spaceOptions}
              value={spaceOptions.filter((option) => draft.spaces.includes(option.value))}
              placeholder="All spaces"
              onChange={(options: Option[] | null) => set({ spaces: (options ?? []).map((option) => option.value) })}
            />
          </Stack>
        </Stack>
      </Section>
      <Section title="How a waiver works">
        <Stack space="space.150">
          <Stack space="space.050">
            <Label labelFor="waiver-policy">Who can waive a signal</Label>
            <Select
              inputId="waiver-policy"
              options={WAIVER_POLICIES}
              value={WAIVER_POLICIES.find((option) => option.value === draft.waiverPolicy) ?? WAIVER_POLICIES[0]}
              onChange={(option: Option) =>
                set({ waiverPolicy: option.value === "owners" || option.value === "permission" ? option.value : "open" })
              }
            />
            <Text size="small" color="color.text.subtle">
              The person named on a signal can always waive it. Asking someone mentions them on the work item, so Jira notifies them. Clearance will not ask a name that has no Jira account.
            </Text>
          </Stack>
          <Stack space="space.050">
            <Label labelFor="file-policy">Who can file a verdict</Label>
            <Select
              inputId="file-policy"
              options={FILE_POLICIES}
              value={FILE_POLICIES.find((option) => option.value === draft.filePolicy) ?? FILE_POLICIES[0]}
              onChange={(option: Option) => set({ filePolicy: option.value === "permission" ? "permission" : "open" })}
            />
            {draft.waiverPolicy === "permission" || draft.filePolicy === "permission" ? (
              <Text size="small" color="color.text.subtle">
                Grant the Clearance permissions in this project's permission scheme, under Project settings, Permissions. Give them to a role or group, such as release managers. A Jira admin may need to do it if the scheme is shared.
              </Text>
            ) : null}
          </Stack>
          <Stack space="space.050">
            <Label labelFor="late-scope">Hours that count as late scope</Label>
            <Textfield
              id="late-scope"
              value={String(draft.lateScopeHours)}
              onChange={(event) => set({ lateScopeHours: Number(String(event.target.value ?? "").replace(/[^\d]/g, "")) || 0 })}
            />
            <Text size="small" color="color.text.subtle">
              Unfinished work added to the version inside this many hours is a hold. 48 is two days. 0 turns the rule off. 336 is the longest window.
            </Text>
          </Stack>
        </Stack>
      </Section>
      <Section title="Telling people">
        <Stack space="space.200">
          <Stack space="space.050">
            <Checkbox
              isChecked={draft.notices.gate}
              onChange={() => set({ notices: { ...draft.notices, gate: !draft.notices.gate } })}
              label="When the deploy gate stops a build, mention the people who can clear it"
            />
            <Text size="small" color="color.text.subtle">
              Clearance comments on the work item behind the worst blocker, as the Clearance app, and mentions each owner. An owner hears about the same blocker once a day at most.
            </Text>
          </Stack>
          <Stack space="space.050">
            <Checkbox
              isChecked={draft.notices.watch}
              onChange={() => set({ notices: { ...draft.notices, watch: !draft.notices.watch } })}
              label="Check upcoming releases every hour and say when one gets worse"
            />
            <Text size="small" color="color.text.subtle">
              It looks at versions due in the next 14 days or up to a week late. When one drops a verdict, or a waiver stops applying, Clearance comments once on the work item behind it and mentions the owner. The first check only notes where each release stands.
            </Text>
            <WatchStatus view={view} watching={draft.notices.watch} />
          </Stack>
          {draft.notices.watch ? (
            <Box xcss={personField}>
              <UserPicker
                label="Also tell"
                name="watchers"
                isMulti
                defaultValue={draft.notices.watchers.flatMap((person) => (person.accountId ? [person.accountId] : []))}
                description="Mentioned on every alert, for example the release manager. Up to five people."
                onChange={(value: unknown) => {
                  const users = (Array.isArray(value) ? value : value ? [value] : []) as Array<{ id: string; name: string }>;
                  set({ notices: { ...draft.notices, watchers: users.slice(0, 5).map((user) => ({ name: user.name, accountId: user.id })) } });
                }}
              />
            </Box>
          ) : null}
        </Stack>
      </Section>
      <Section title="Builds in Jira">
        <Stack space="space.050">
          <Checkbox
            isChecked={draft.builds}
            onChange={() => set({ builds: !draft.builds })}
            label="Show each deploy gate check as a build on the version's work items"
          />
          <Text size="small" color="color.text.subtle">
            A check that answers Hold or No-go is a failed build, and Clear is a successful one. It shows in the Development panel of up to 100 work items, blockers first, and links to the CI run when the pipeline sends one.
          </Text>
        </Stack>
      </Section>
      <Section title="Incidents">
        <Stack space="space.150">
          <Stack space="space.050">
            <Label labelFor="incident-type">Incident work type</Label>
            <Textfield
              id="incident-type"
              value={draft.incidentType}
              onChange={(event) => set({ incidentType: String(event.target.value ?? "") })}
            />
            <Text size="small" color="color.text.subtle">
              Open work items of this type count against releases that touch the same components.
            </Text>
          </Stack>
          <Stack space="space.050">
            <Label labelFor="incident-projects">Also read incidents from</Label>
            <Select
              inputId="incident-projects"
              isMulti
              options={projectOptions}
              value={projectOptions.filter((option) => draft.incidentProjects.includes(option.value))}
              placeholder="Only this project"
              onChange={(options: Option[] | null) => set({ incidentProjects: (options ?? []).slice(0, 5).map((option) => option.value) })}
            />
            <Text size="small" color="color.text.subtle">
              For example the Jira Service Management project where incidents are raised. Clearance reads work items of the type above there too, and matches them to a release by component name. Up to five projects.
            </Text>
          </Stack>
        </Stack>
      </Section>
      <Section title="Decision records">
        <Stack space="space.050">
          <Label labelFor="record-space">Write decision record pages to</Label>
          <Select
            inputId="record-space"
            options={recordOptions}
            value={recordOptions.find((option) => option.value === draft.recordSpace)}
            onChange={(option: Option) => set({ recordSpace: option.value })}
          />
          <Text size="small" color="color.text.subtle">
            When someone files a verdict they can also write a Confluence page with the verdict, open signals, waivers, and sign-offs.
          </Text>
        </Stack>
      </Section>
      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {saved ? (
        <SectionMessage appearance="success">
          <Text>{saved}</Text>
        </SectionMessage>
      ) : null}
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} isDisabled={!view.canEdit} onClick={save}>
          Save settings
        </LoadingButton>
      </Inline>
    </Stack>
  );
}

function WatchStatus({ view, watching }: { view: SettingsView; watching: boolean }) {
  const saved = view.settings.notices;
  if (!watching) return null;
  if (!saved.watch || !saved.watchAs) {
    return <Text size="small">Saving switches it on with your Jira access, so the check sees what you can see.</Text>;
  }
  const run = view.watching;
  const last = run
    ? ` Last check ${ago(run.at)}: ${plural(run.checked, "release")} looked at, ${plural(run.alerted, "alert")}.`
    : " The first check runs within the hour.";
  return (
    <Stack space="space.050">
      <Text size="small">{`Checks read Jira as ${saved.watchAs.name}, who switched them on.${last}`}</Text>
      {run?.error ? (
        <SectionMessage appearance="warning">
          <Text>{run.error}</Text>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

export function AdminPage() {
  const [gate, setGate] = useState<GateView | null>(null);
  const [checks, setChecks] = useState<HealthCheck[] | null>(null);
  const [spaces, setSpaces] = useState<Array<{ key: string; name: string }>>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [draft, setDraft] = useState<{ name: string; projects: string[] }>({ name: "", projects: [] });
  const [audit, setAudit] = useState({ from: daysAgo(30), to: daysAgo(0), spaceKey: "" });
  const [written, setWritten] = useState<{ url?: string; title: string } | null>(null);

  useEffect(() => {
    invoke<GateView | Failure>("getGate").then((result) => (result.ok ? setGate(result) : setError(result.error)));
    invoke<{ ok: true; checks: HealthCheck[] } | Failure>("health").then((result) => {
      if (result.ok) setChecks(result.checks);
    });
    invoke<{ ok: true; spaces: Array<{ key: string; name: string }> } | Failure>("listSpaces").then((result) => {
      if (result.ok) setSpaces(result.spaces);
    });
  }, []);

  async function call<T>(name: string, payload: Record<string, unknown>, done: (result: T) => void, key = name) {
    setBusy(key);
    try {
      const result = await invoke<(T & { ok: true }) | Failure>(name, payload);
      if (result.ok) {
        done(result);
        setError("");
      } else {
        setError(result.error);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Clearance failed.");
    } finally {
      setBusy("");
    }
  }

  const snippets = ciSnippets({ url: gate?.url ?? undefined });
  const projectOptions: Option[] = (gate?.projects ?? []).map((project) => ({ label: `${project.name} (${project.key})`, value: project.key }));
  const spaceOptions: Option[] = spaces.map((space) => ({ label: `${space.name} (${space.key})`, value: space.key }));

  return (
    <Stack space="space.400">
      <Stack space="space.050">
        <Heading size="medium">Clearance</Heading>
        <Text color="color.text.subtle">The deploy gate and a quick check of what Clearance can see on this site.</Text>
      </Stack>
      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      <Box xcss={styles.card}>
        <Stack space="space.200">
          <Heading size="small">Deploy gate</Heading>
          <Text>
            Call this before a build is tagged. Clearance does not read the diff. It answers from the version's work, freezes, incidents, and sign-offs. Clear is 200. Hold is 409. No-go is 423. The failed step prints each blocker, who owns it, and the next step. The same check is logged on the release desk.
          </Text>
          <Text>
            When it stops a build, Clearance also mentions the people who can clear each blocker on a work item in the version, once a day at most. A project can turn that off in its Clearance settings.
          </Text>
          {!gate ? (
            <Spinner label="Reading the gate" />
          ) : (
            <Stack space="space.150">
              <Text weight="semibold">Gate URL</Text>
              <CodeBlock text={gate.url ?? "Deploy the app to get a URL."} language="text" />
              {gate.revealed ? (
                <SectionMessage appearance="warning" title="Copy this token now">
                  <Stack space="space.100">
                    <Text>It is shown once. Store it as a CI secret named CLEARANCE_TOKEN in the pipeline it is named after.</Text>
                    <CodeBlock text={gate.revealed.token} language="text" />
                  </Stack>
                </SectionMessage>
              ) : null}
              <Text weight="semibold">CI tokens</Text>
              {gate.tokens.length === 0 ? (
                <Text>No token yet. Create one to switch the gate on.</Text>
              ) : (
                <DynamicTable
                  head={{
                    cells: [
                      { key: "name", content: "Token" },
                      { key: "covers", content: "Covers" },
                      { key: "created", content: "Created" },
                      { key: "used", content: "Last used" },
                      { key: "revoke", content: "" },
                    ],
                  }}
                  rows={gate.tokens.map((token) => ({
                    key: token.id,
                    cells: [
                      {
                        key: "name",
                        content: (
                          <Stack space="space.0">
                            <Text weight="semibold">{token.name}</Text>
                            <Text size="small" color="color.text.subtle">
                              {token.hint}
                            </Text>
                          </Stack>
                        ),
                      },
                      { key: "covers", content: <Text>{tokenScope(token.projects)}</Text> },
                      {
                        key: "created",
                        content: (
                          <Stack space="space.0">
                            <Text>{token.createdBy}</Text>
                            <Text size="small" color="color.text.subtle">
                              {when(token.createdAt)}
                            </Text>
                          </Stack>
                        ),
                      },
                      {
                        key: "used",
                        content: token.lastUsed ? (
                          <Stack space="space.0">
                            <Text>{`${token.lastUsed.project} ${token.lastUsed.version}${token.lastUsed.verdict ? `, ${verdictLabel(token.lastUsed.verdict)}` : ""}`}</Text>
                            <Text size="small" color="color.text.subtle">
                              {ago(token.lastUsed.at)}
                            </Text>
                          </Stack>
                        ) : (
                          <Text color="color.text.subtlest">Never</Text>
                        ),
                      },
                      {
                        key: "revoke",
                        content: gate.canEdit ? (
                          <LoadingButton
                            appearance="subtle"
                            isLoading={busy === `revoke:${token.id}`}
                            isDisabled={Boolean(busy)}
                            onClick={() => call<GateView>("revokeGateToken", { id: token.id }, setGate, `revoke:${token.id}`)}
                          >
                            Revoke
                          </LoadingButton>
                        ) : null,
                      },
                    ],
                  }))}
                />
              )}
              <Text size="small" color="color.text.subtle">
                A check runs with the Jira access of the admin who created the token. A token that covers only some projects gets 403 for the others.
              </Text>
              {gate.canEdit ? (
                gate.tokens.length >= gate.limit ? (
                  <Text size="small" color="color.text.subtle">
                    {`There are ${gate.limit} tokens, the most Clearance keeps. Revoke one to create another.`}
                  </Text>
                ) : (
                  <Inline space="space.100" alignBlock="end" shouldWrap>
                    <Stack space="space.050">
                      <Label labelFor="token-name">Name it after the pipeline</Label>
                      <Box xcss={personField}>
                        <Textfield
                          id="token-name"
                          value={draft.name}
                          placeholder="Payments deploy"
                          onChange={(event) => setDraft({ ...draft, name: String(event.target.value ?? "") })}
                        />
                      </Box>
                    </Stack>
                    <Stack space="space.050">
                      <Label labelFor="token-projects">Projects it covers</Label>
                      <Box xcss={personField}>
                        <Select
                          inputId="token-projects"
                          isMulti
                          options={projectOptions}
                          value={projectOptions.filter((option) => draft.projects.includes(option.value))}
                          placeholder="Every project"
                          onChange={(options: Option[] | null) => setDraft({ ...draft, projects: (options ?? []).map((option) => option.value) })}
                        />
                      </Box>
                    </Stack>
                    <LoadingButton
                      appearance="primary"
                      isLoading={busy === "createGateToken"}
                      isDisabled={Boolean(busy) || !draft.name.trim()}
                      onClick={() =>
                        call<GateView>("createGateToken", draft, (view) => {
                          setGate(view);
                          setDraft({ name: "", projects: [] });
                        })
                      }
                    >
                      Create token
                    </LoadingButton>
                  </Inline>
                )
              ) : (
                <Text size="small" color="color.text.subtle">
                  Only Jira admins can create or revoke tokens.
                </Text>
              )}
              <Text weight="semibold">Add it to your pipeline</Text>
              <Tabs id="clearance-ci">
                <TabList>
                  {snippets.map((snippet) => (
                    <Tab key={snippet.key}>{snippet.label}</Tab>
                  ))}
                </TabList>
                {snippets.map((snippet) => (
                  <TabPanel key={snippet.key}>
                    <Box xcss={tabBody}>
                      <Stack space="space.100">
                        <Text size="small" color="color.text.subtle">
                          {snippet.where}
                        </Text>
                        <CodeBlock text={snippet.text} language={snippet.language} />
                        <Text>{snippet.note}</Text>
                      </Stack>
                    </Box>
                  </TabPanel>
                ))}
              </Tabs>
            </Stack>
          )}
        </Stack>
      </Box>
      <Box xcss={styles.card}>
        <Stack space="space.150">
          <Heading size="small">Audit page</Heading>
          <Text>
            Writes a Confluence page with what Clearance recorded between two days: what shipped and at what verdict, every waiver with its reason, filed verdicts, deploy gate checks, and incidents in a release's first week. It covers the projects you can see.
          </Text>
          <Inline space="space.150" alignBlock="end" shouldWrap>
            <Stack space="space.050">
              <Label labelFor="audit-from">From</Label>
              <DatePicker id="audit-from" value={audit.from} onChange={(value: string) => setAudit({ ...audit, from: value })} />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="audit-to">To</Label>
              <DatePicker id="audit-to" value={audit.to} onChange={(value: string) => setAudit({ ...audit, to: value })} />
            </Stack>
            <Stack space="space.050">
              <Label labelFor="audit-space">Space</Label>
              <Box xcss={personField}>
                <Select
                  inputId="audit-space"
                  options={spaceOptions}
                  value={spaceOptions.find((option) => option.value === audit.spaceKey) ?? null}
                  placeholder="Pick a space"
                  onChange={(option: Option | null) => setAudit({ ...audit, spaceKey: option?.value ?? "" })}
                />
              </Box>
            </Stack>
            <LoadingButton
              appearance="primary"
              isLoading={busy === "writeAudit"}
              isDisabled={Boolean(busy) || !audit.spaceKey || gate?.canEdit === false}
              onClick={() => {
                setWritten(null);
                return call<{ url?: string; title: string }>("writeAudit", audit, setWritten);
              }}
            >
              Write the audit page
            </LoadingButton>
          </Inline>
          {gate?.canEdit === false ? (
            <Text size="small" color="color.text.subtle">
              Only Jira admins can write the audit page.
            </Text>
          ) : null}
          {written ? (
            <SectionMessage appearance="success" title="Audit page written">
              {written.url ? (
                <Link href={written.url} openNewTab>
                  {written.title}
                </Link>
              ) : (
                <Text>{written.title}</Text>
              )}
            </SectionMessage>
          ) : null}
        </Stack>
      </Box>
      {checks ? <HealthList checks={checks} /> : <Spinner label="Checking the site" />}
    </Stack>
  );
}

function daysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}
