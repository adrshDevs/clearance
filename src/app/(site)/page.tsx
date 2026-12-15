/*
  software
  deal: hero split, nav nav-centre, close close-type, footer footer-dark, rhythm surface-pairs, buttons arrow, mark arc,
  ground sand; palette blue-black-cornflower (the first two put green on the actions, and green is the Clear verdict),
  type schibsted, radius sharp; effect grain-gradient in #gate's [data-visual] frame; ground bg-dusk #faq.
  Unslopped: no colour wash behind #desk, and #rules' figures stand still (no odometer roll on scroll)
*/
import type { CSSProperties } from "react";
import { Arrow, INSTALL_HREF, INSTALL_LABEL, PRIMARY, SIGN_IN_HREF, SiteFooter, SiteNav } from "@/components/kit";
import { allSampleSnapshots, cartwheelSnapshots } from "../../../forge/src/engine/fixtures";
import { formatCivil, formatWeekday, verdictLabel } from "../../../forge/src/engine/format";
import { gateReport } from "../../../forge/src/engine/gate";
import { pathToClear } from "../../../forge/src/engine/plan";
import { assess } from "../../../forge/src/engine/score";
import type { Verdict } from "../../../forge/src/engine/types";

const vars = (values: Record<string, string>) => values as CSSProperties;
const mask = (src: string) => vars({ WebkitMaskImage: `url(${src})`, maskImage: `url(${src})` });

const friday = cartwheelSnapshots[0];
const brief = assess(friday);
const path = pathToClear(brief, friday);
const report = gateReport(brief, { pipeline: friday.ci.pipeline, build: "7712" }, { snapshot: friday });

const RANK: Record<Verdict, number> = { nogo: 0, hold: 1, clear: 2 };
const VERSIONS = allSampleSnapshots
  .map((snapshot) => ({ snapshot, brief: assess(snapshot) }))
  .sort((a, b) => RANK[a.brief.verdict] - RANK[b.brief.verdict] || a.brief.score - b.brief.score);

const short = (name: string) => name.split(" ")[0];
const initials = (name: string) =>
  name
    .split(" ")
    .map((word) => word[0])
    .join("");
const dayMonth = (iso: string | null) => (iso ? formatCivil(iso).replace(/ \d{4}$/, "") : "No date");
const tally = ({ nogo, hold }: { nogo: number; hold: number }) =>
  [nogo ? `${nogo} no-go` : "", hold ? `${hold} hold` : ""].filter(Boolean).join(", ") || "nothing open";

const WAITING = allSampleSnapshots.flatMap((snapshot) => {
  const version = `${snapshot.project.key} ${short(snapshot.release.name)}`;
  return [
    ...snapshot.acknowledgements
      .filter((ack) => ack.status === "asked")
      .map((ack) => ({ name: ack.person?.name ?? ack.role, item: `${ack.role} sign-off · ${version}`, state: "Asked" })),
    ...snapshot.decisions
      .filter((decision) => decision.status === "proposed")
      .map((decision) => ({ name: decision.owner.name, item: `Decision · ${version}`, state: "Proposed" })),
  ];
});

/* one waiver, start to finish, on the 3.9.2 hotfix: the chat drafts the request, the owner signs it, the engine
   scores the version again. Every number below comes from the engine, not from the copy. */
const hotfix = cartwheelSnapshots.find((snapshot) => snapshot.release.name.includes("3.9.2")) ?? cartwheelSnapshots[0];
const hotfixBrief = assess(hotfix);
const sev1 = hotfixBrief.signals.find((signal) => signal.effect === "nogo") ?? hotfixBrief.signals[0];
const sev1Key = sev1.id.split(":")[1] ?? sev1.issueKeys[0];
const sev1Owner = sev1.owner?.name ?? "the owner";
const requester = hotfix.project.lead?.name ?? "The release lead";
const WAIVE_REASON = `${short(hotfix.release.name)} ships the fix for ${sev1Key}, so the incident closes when it ships.`;
const hotfixWaived = assess(hotfix, [
  { signalId: sev1.id, reason: WAIVE_REASON, actorName: sev1Owner, at: "2026-11-20T10:14:00Z", effect: sev1.effect, points: sev1.points },
]);
const TRAIL = [
  { who: requester, step: "Requested", time: "10:02", text: `${requester} asked ${sev1Owner} to waive ${sev1Key}` },
  { who: "jira", step: "Jira comment", time: "10:02", text: `Clearance mentioned ${sev1Owner} on ${sev1.issueKeys[0] ?? sev1Key}` },
  { who: sev1Owner, step: "Signed", time: "10:14", text: `${sev1Owner} waived ${sev1Key} as its owner, with the reason` },
] as const;

const AGENT_FACTS = [
  ["Answers with work item keys and page titles", ["jira", "confluence"]],
  ["Drafts waivers, sign-off requests and filings", ["jira"]],
  ["Answers about your project and nothing else", ["confluence"]],
] as const;

const COUNT = (verdict: Verdict) => VERSIONS.filter((row) => row.brief.verdict === verdict).length;
const PROJECTS = [...new Set(allSampleSnapshots.map((snapshot) => snapshot.project.key))];
const TONE: Record<string, string> = { CART: "1", PAY: "4" };

const FAQ = [
  [
    "Does Clearance read our code?",
    "No. It reads Jira work items, Confluence pages, incidents and sign-offs. The gate gets the project, the version and the build, never the diff.",
  ],
  [
    "Do we need to install anything?",
    "Once. A site admin adds Clearance to Jira and Confluence. Then anyone on the site signs in here with their Atlassian account and sees exactly what they can see in Jira.",
  ],
  [
    "Where does Clearance keep our data?",
    "In your Atlassian site. Waivers, sign-offs and the gate log live in Forge storage there. This website keeps no database: your sign-in is an encrypted cookie, and every read runs as you.",
  ],
  [
    "Can someone ship past a no-go?",
    "Only with a waiver, signed by name with a written reason. A waiver from anyone but the owner stays on the brief as a dissent.",
  ],
  [
    "Does the agent set the release verdict?",
    "No. The score comes from fixed rules. The agent, here or in Rovo, explains the brief. It drafts waivers, sign-off requests and filings, and a person confirms each one before Jira changes.",
  ],
  [
    "What does a hold mean?",
    "Something needs an answer before the tag, such as an open pull request or a missing sign-off. A hold clears when it is done or waived.",
  ],
] as const;

/* what else the desk does, from the README's feature list: each a fact the Forge app ships */
const MORE = [
  ["Signed waivers", "Signed by the Atlassian account that files it, with a reason of at least 20 characters. Anyone else's waiver stays as a dissent."],
  ["Sign-offs", "Security, on-call or any role a project needs. The person named signs off or declines on the desk, and a decline holds the release."],
  ["Waiting on you", "Every waiver request and sign-off that names you, across every project, in one list on the Clearance releases page."],
  ["The verdict at release", "Clicking Release in Jira records the verdict the version had at that moment, and says so if it shipped at Hold or No-go."],
  ["clearanceBlocking() in JQL", "The work items holding back unreleased versions, for filters, boards and dashboards, narrowed to a project or a version."],
  ["The freeze page says what it blocks", "Every Confluence page labelled freeze gets a banner naming the releases inside its window and their verdicts."],
] as const;

/* the gate's three facts, each with the tools it names as brand tiles (Medusa UI's IconBadge, large) */
const LOGO_NAME = { github: "GitHub", gitlab: "GitLab", bitbucket: "Bitbucket", jenkins: "Jenkins", jira: "Jira" } as const;
const GATE_FACTS: ReadonlyArray<readonly [string, ReadonlyArray<keyof typeof LOGO_NAME>]> = [
  ["A GitHub Action with a job summary", ["github"]],
  ["One curl call for GitLab, Bitbucket and Jenkins", ["gitlab", "bitbucket", "jenkins"]],
  ["Owners mentioned on Jira once a day at most", ["jira"]],
];

const TICK = "m4.5 8.2 2.3 2.3 4.7-5";
const CROSS = "M5.5 5.5l5 5M10.5 5.5l-5 5";

function PipeStep({ name, tool, cmd, time, state }: { name: string; tool: string; cmd: string; time: string; state?: "done" | "stop" }) {
  return (
    <li className={state ? `ui-pipe__step is-${state}` : "ui-pipe__step"}>
      <span className="ui-pipe__ico">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d={state === "stop" ? CROSS : TICK} />
        </svg>
      </span>
      <span className="ui-pipe__name">
        <span className="ui-pipe__tool" aria-hidden="true">
          <img src={tool} alt="" />
        </span>
        <span className="ui-pipe__nm">{name}</span>
      </span>
      <code className="ui-pipe__cmd">{cmd}</code>
      <span className="ui-pipe__time">{time}</span>
      <span className="ui-pipe__bar">
        <i />
      </span>
    </li>
  );
}

/* the hero's brief card: why the run above stopped, one blocker per row with its owner, then the verdict */
const HERO_BLOCKERS = brief.signals.filter((signal) => signal.effect === "nogo").slice(0, 3);

function Hero() {
  return (
    <section className="hero hero--stack" data-enter aria-labelledby="hero-h">
      <div className="wrap">
        <div className="hero-text stack-hero">
          <div className="stack-hero__head">
            <div className="stack-hero__title">
            <p className="stack-hero__verdicts">
              <span className="panel__status" data-v="clear">
                Clear
              </span>
              <span className="panel__status" data-v="hold">
                Hold
              </span>
              <span className="panel__status" data-v="nogo">
                No-go
              </span>
              <span className="stack-hero__for">for every Jira release</span>
            </p>
            <h1 id="hero-h">
              Your pipeline checks the code. <span className="muted">Clearance checks the company.</span>
            </h1>
            </div>
            <div className="stack-hero__side">
              <p className="hero__lead">
                Clearance reads the Jira work, Confluence decisions, incidents and sign-offs on a fix version and stamps it Clear, Hold
                or No-go. A no-go fails the deploy step until someone fixes it or signs a waiver.
              </p>
              <div className="btn-row">
                <a className="btn btn--primary" href={SIGN_IN_HREF}>
                  {PRIMARY}
                  <Arrow />
                </a>
                <a className="btn btn--secondary" href="/desk?sample=1">
                  Try a sample company
                </a>
              </div>
            </div>
          </div>
          <div
            className="hero__media stack-hero__stage"
            role="img"
            aria-label={`A CI run stopped at its Ask Clearance step: ${report.project} ${report.version} is ${verdictLabel(report.verdict)} at ${report.score}/100. Beside it, the brief names each no-go and its owner.`}
          >
            <div className="stage">
              <div className="stack-hero__run">
                <HeroRun />
              </div>
              <div className="stack-hero__brief">
                <div className="ui ui-panel receipt">
                  <div className="receipt__bar">
                    <img className="ui-brand" src="/assets/icons/jira.svg" alt="" />
                    <span className="receipt__crumb">
                      {report.project} <i>/</i> <b>{report.version}</b>
                    </span>
                    <span className="ui-spacer" />
                    Brief
                  </div>
                  <ul className="receipt__rows">
                    {HERO_BLOCKERS.map((signal) => (
                      <li className="receipt__row" key={signal.id}>
                        <img className="ui-brand" src={`/assets/icons/${signal.sourceLabel.startsWith("Confluence") ? "confluence" : "jira"}.svg`} alt="" />
                        <span className="receipt__what">
                          <b>{signal.title}</b>
                          <span>{signal.owner ? `Owner: ${signal.owner.name}` : signal.sourceLabel}</span>
                        </span>
                        <span className="receipt__pts" data-v="nogo">
                          &minus;{signal.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="receipt__total" data-v={brief.verdict}>
                    <span className="receipt__verdict">{verdictLabel(brief.verdict)}</span>
                    <span className="receipt__score">
                      {brief.score}
                      <small>/100</small>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroRun() {
  return (
                <div className="ui ui-panel ui-pipe">
                  <div className="ui-pipe__head">
                    <svg className="ui-icon ui-pipe__branch" viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="4.5" cy="3.5" r="1.5" />
                      <circle cx="4.5" cy="12.5" r="1.5" />
                      <circle cx="11.5" cy="5" r="1.5" />
                      <path d="M4.5 5v6M11.5 6.5c0 2.6-2.2 3.6-5.6 4.6" />
                    </svg>
                    <span className="ui-pipe__repo">cartwheel/storefront</span>
                    <i className="ui-pipe__slash">/</i>
                    <code className="ui-pipe__ref">main</code>
                    <span className="ui-pipe__run">#{report.build}</span>
                    <span className="ui-spacer" />
                    <span className="ui-pipe__total">
                      <svg className="ui-icon" viewBox="0 0 16 16" aria-hidden="true">
                        <circle cx="8" cy="8.5" r="5.5" />
                        <path d="M8 5.5v3l2 1.25M6.5 1.75h3" />
                      </svg>
                      <span>2m 37s</span>
                    </span>
                    <span className="ui-chip ui-chip--ink ui-pipe__chip" data-v="nogo">
                      Stopped
                    </span>
                  </div>
                  <div className="ui-pipe__commit">
                    <span className="ui-avatar" data-tone="1">
                      {initials(friday.project.lead?.name ?? "Lena Ortiz")}
                    </span>
                    <span className="ui-pipe__msg">Release {report.version}</span>
                    <code className="ui-pipe__sha">9c41e2b</code>
                    <span className="ui-btn ui-btn--ghost ui-btn--sm ui-pipe__btn">Re-run</span>
                  </div>
                  <ol className="ui-pipe__steps">
                    <PipeStep name="Checkout" tool="/assets/ui/icons/git.svg" cmd="git fetch --depth 1" time="3s" state="done" />
                    <PipeStep name="Install" tool="/assets/ui/icons/npm.svg" cmd="npm ci" time="41s" state="done" />
                    <PipeStep name="Test" tool="/assets/ui/icons/nodejs.svg" cmd="npm test" time="1m 52s" state="done" />
                    <PipeStep name="Ask Clearance" tool="/mark.svg" cmd="curl $CLEARANCE_URL" time="No-go" state="stop" />
                    <PipeStep name="Deploy" tool="/assets/ui/icons/kubernetes.svg" cmd="kubectl apply" time="Skipped" />
                  </ol>
                </div>
  );
}

function Gate() {
  return (
    <section id="gate" aria-labelledby="gate-h">
      <div className="wrap grid">
        <div className="span-5 split-col gate__words">
          <div className="stack-5">
            <h2 id="gate-h">Fails the deploy step until the release is clear</h2>
            <p className="t-lead">
              Add one step before Deploy. It sends the project, the version and the build, and Clearance answers 200, 409 or 423 from the
              brief. The failed step prints each blocker, its owner and the next step.
            </p>
          </div>
          <div className="split-col__end stack-5">
            <ul className="gate__facts">
              {GATE_FACTS.map(([text, logos]) => (
                <li key={text}>
                  <span>{text}</span>
                  <span className="gate__logos" aria-hidden="true">
                    {logos.map((logo) => (
                      <span className="logo-tile" key={logo} title={LOGO_NAME[logo]}>
                        {logo === "github" ? (
                          <span className="ic-mask logo-tile__mask" style={mask("/assets/icons/github.svg")} />
                        ) : (
                          <img src={`/assets/icons/${logo}.svg`} alt="" />
                        )}
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            <p>
              <a className="link" href="/docs#gate">
                Set up the gate
              </a>
            </p>
          </div>
        </div>
        <div
          className="frame frame--split span-6 start-7"
          data-visual
          role="img"
          aria-label="A GitHub Actions workflow with an Ask Clearance step added before Deploy, sending the Jira project CART and the fix version 4.0 Black Friday."
        >
          <div className="stage stage--fade-br">
            <div className="at-rise to-edge" data-ui-loop style={vars({ "--w": "440px", "--ay": "56px" })}>
              <div className="ui ui-panel ui-code" data-ui="code">
                <div className="ui-code__tabs">
                  <span className="ui-code__tab is-on">
                    <i className="ui-code__lang">YML</i>release.yml
                  </span>
                  <span className="ui-code__tab">
                    <i className="ui-code__lang">SH</i>deploy.sh
                  </span>
                  <span className="ui-spacer" />
                  <span className="ui-chip ui-chip--plain ui-code__chip" data-code-chip>
                    1 step added
                  </span>
                </div>
                <pre className="ui-code__pre">
                  <code>
                    <span className="ui-code__ln" data-n="13">
                      <span className="k">deploy</span>:
                    </span>
                    <span className="ui-code__ln" data-n="14">
                      {"  "}
                      <span className="k">runs-on</span>: ubuntu-latest
                    </span>
                    <span className="ui-code__ln" data-n="15">
                      {"  "}
                      <span className="k">steps</span>:
                    </span>
                    <span className="ui-code__ln" data-n="16">
                      {"    - "}
                      <span className="k">uses</span>: actions/checkout@v4
                    </span>
                    <span className="ui-code__ln is-mark" data-n="17">
                      {"    - "}
                      <span className="k">name</span>: <span className="f">Ask Clearance</span>
                    </span>
                    <span className="ui-code__ln" data-n="18">
                      {"      "}
                      <span className="k">uses</span>: ./.github/actions/clearance
                    </span>
                    <span className="ui-code__ln" data-n="19">
                      {"      "}
                      <span className="k">with</span>:
                    </span>
                    <span className="ui-code__ln" data-n="20">
                      {"        "}
                      <span className="k">url</span>: {"${{ secrets.CLEARANCE_URL }}"}
                    </span>
                    <span className="ui-code__ln" data-n="21">
                      {"        "}
                      <span className="k">token</span>: {"${{ secrets.CLEARANCE_TOKEN }}"}
                    </span>
                    <span className="ui-code__ln" data-n="22" data-note="Sends the Jira project key.">
                      {"        "}
                      <span className="k">project</span>: <span className="n">{report.project}</span>
                    </span>
                    <span className="ui-code__ln" data-n="23" data-note="Sends the fix version this build ships in.">
                      {"        "}
                      <span className="k">version</span>: <span className="n">{report.version}</span>
                    </span>
                    <span className="ui-code__ln" data-n="24">
                      {"    - "}
                      <span className="k">name</span>: Deploy
                    </span>
                    <span className="ui-code__ln" data-n="25">
                      {"      "}
                      <span className="k">run</span>: ./scripts/deploy.sh
                    </span>
                  </code>
                </pre>
                <div className="ui-code__hint" data-code-hint>
                  <span data-code-text>Added: Clearance answers before Deploy runs.</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const NAV_ICONS = {
  all: (
    <svg className="ui-icon" viewBox="0 0 16 16">
      <path d="M2.5 9h3l1 1.5h3l1-1.5h3" />
      <path d="M2.5 9 4 3.5h8L13.5 9v3.5h-11z" />
    </svg>
  ),
  nogo: (
    <svg className="ui-icon" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="5.5" />
      <path d="m6 6 4 4M10 6l-4 4" />
    </svg>
  ),
  hold: (
    <svg className="ui-icon" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 5v3l2 1.5" />
    </svg>
  ),
  clear: (
    <svg className="ui-icon" viewBox="0 0 16 16">
      <path d="m3.5 8.4 2.8 2.8 6.2-6.4" />
    </svg>
  ),
};

function Desk() {
  const due = friday.release.releaseDate ? formatWeekday(friday.release.releaseDate) : "No date";
  return (
    <section id="desk" aria-labelledby="desk-h">
      <div className="wrap">
        <div className="grid">
          <h2 id="desk-h" className="span-5">
            Every unreleased version on your site, on one desk
          </h2>
          <p className="span-6 start-7">
            Pick a version. Its brief gives the verdict, the score, every signal with its source and owner, and the path to Clear, read
            live from your site as you. A waiver or filing here is the same record Jira shows.{" "}
            <a className="link" href="/desk">
              Open your desk
            </a>
          </p>
        </div>
        <div
          className="ui app fill"
          role="img"
          aria-label={`The Clearance release desk: six unreleased versions with their verdicts, and the brief of ${report.project} ${report.version} open, ${verdictLabel(brief.verdict)} at ${brief.score}/100, with its path to Clear.`}
          data-ui-pause-host
        >
          <div className="app__pane app__pane--list">
            <div className="ui ui-panel ui-win" data-ui="window" data-open="Queued">
              <div className="ui-win__bar">
                <span className="ui-dots" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="ui-win__crumb">
                  <img className="ui-brand" src="/assets/icons/jira.svg" alt="" />
                  Releases <i>/</i> <b>Unreleased</b>
                </span>
                <span className="ui-spacer" />
                <span className="ui-win__search" aria-hidden="true">
                  <svg className="ui-icon" viewBox="0 0 16 16">
                    <circle cx="7" cy="7" r="4.5" />
                    <path d="m10.5 10.5 3 3" />
                  </svg>
                  <span className="ui-win__ph">Search</span>
                  <span className="ui-kbd">/</span>
                </span>
              </div>
              <div className="ui-win__body">
                <nav className="ui-win__side" aria-hidden="true">
                  <span className="ui-win__nav is-on">
                    {NAV_ICONS.all}Versions<em>{VERSIONS.length}</em>
                  </span>
                  <span className="ui-win__nav">
                    {NAV_ICONS.nogo}No-go<em>{COUNT("nogo")}</em>
                  </span>
                  <span className="ui-win__nav">
                    {NAV_ICONS.hold}Hold<em>{COUNT("hold")}</em>
                  </span>
                  <span className="ui-win__nav">
                    {NAV_ICONS.clear}Clear<em>{COUNT("clear")}</em>
                  </span>
                  <span className="ui-win__label">Projects</span>
                  {PROJECTS.map((key) => (
                    <span className="ui-win__nav" key={key}>
                      <span className="ui-win__hash">#</span>
                      {key}
                    </span>
                  ))}
                </nav>
                <div className="ui-win__main">
                  <div className="ui-win__cols" aria-hidden="true">
                    <span>Version</span>
                    <span>Brief</span>
                    <span>Verdict</span>
                    <span>Due</span>
                  </div>
                  <ul className="ui-win__rows">
                    {VERSIONS.map(({ snapshot, brief: row }) => (
                      <li className={snapshot.release.id === friday.release.id ? "ui-win__row is-sel" : "ui-win__row"} data-row key={snapshot.release.id}>
                        <span className="ui-avatar" data-tone={TONE[snapshot.project.key] ?? "2"}>
                          {initials(snapshot.project.lead?.name ?? snapshot.project.name)}
                        </span>
                        <span className="ui-win__who">
                          {snapshot.project.key} {snapshot.release.name}
                        </span>
                        <span className="ui-win__sub">
                          {row.score}/100 · {tally(row.counts)}
                        </span>
                        <span className="ui-win__st" data-st data-v={row.verdict}>
                          {verdictLabel(row.verdict)}
                        </span>
                        <span className="ui-win__age">{dayMonth(snapshot.release.releaseDate)}</span>
                      </li>
                    ))}
                    <li className="ui-win__group">Waiting on</li>
                    {WAITING.map((wait, i) => (
                      <li className="ui-win__row" data-row key={wait.item}>
                        <span className="ui-avatar" data-tone={String((i % 3) + 2)}>
                          {initials(wait.name)}
                        </span>
                        <span className="ui-win__who">{wait.name}</span>
                        <span className="ui-win__sub">{wait.item}</span>
                        <span className="ui-win__st" data-st>
                          {wait.state}
                        </span>
                        <span className="ui-win__age" />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
          <div className="app__pane app__pane--open" data-ui-loop>
            <div className="brief">
              <div className="brief__bar">
                <span className="brief__crumb">
                  {report.project}
                  <i>/</i>
                  <b>{report.version}</b>
                  <i>·</i>
                  {due}
                </span>
                <span className="ui-spacer" />
                <span className="ui-btn ui-btn--ghost ui-btn--sm">Ask Clearance</span>
                <span className="ui-btn ui-btn--accent ui-btn--sm">File this verdict</span>
              </div>
              <div className="brief__head" data-v={brief.verdict}>
                <span className="brief__stamp">{verdictLabel(brief.verdict)}</span>
                <p className="brief__score">
                  {brief.score}
                  <small>/100</small>
                </p>
              </div>
              <p className="brief__line">{brief.headline}</p>
              <dl className="brief__facts">
                <div>
                  <dt>Pipeline</dt>
                  <dd>
                    {friday.ci.pipeline} · {friday.ci.status}
                  </dd>
                </div>
                <div>
                  <dt>Signals</dt>
                  <dd>
                    {brief.counts.nogo} no-go · {brief.counts.hold} hold · {brief.counts.watch} watch
                  </dd>
                </div>
                <div>
                  <dt>With the path done</dt>
                  <dd>
                    {verdictLabel(path.projected.verdict)} at {path.projected.score}
                  </dd>
                </div>
              </dl>
              <div className="ui ui-panel ui-checks" data-ui="checklist">
                <div className="ui-checks__head">
                  <div className="ui-title">Path to Clear</div>
                  <span className="ui-spacer" />
                  <div className="ui-meta" data-checks-count>
                    0 of {path.steps.length}
                  </div>
                </div>
                <div className="ui-checks__bar">
                  <i data-checks-bar style={vars({ "--k": "0" })} />
                </div>
                <ul className="ui-checks__list">
                  {path.steps.map((step) => (
                    <li className="ui-check" key={step.title}>
                      <span className="ui-check__box">
                        <svg viewBox="0 0 16 16">
                          <path d={TICK} />
                        </svg>
                      </span>
                      <span className="ui-check__label">
                        <b>{step.title}</b>
                        {step.owner ? <span> · {step.owner.name}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const STATS = [
  ["100", "every release starts here"],
  ["49", "the highest score with any no-go"],
  ["79", "the highest score with any hold"],
  ["20", "characters a waiver reason needs"],
] as const;

const refresh = allSampleSnapshots.find((snapshot) => snapshot.project.key === "PAY" && snapshot.release.name.startsWith("2.5"))!;
const refreshBrief = assess(refresh);
const deductions = refreshBrief.signals.filter((signal) => signal.points > 0).sort((a, b) => b.points - a.points);
const afterDeductions = 100 - deductions.reduce((sum, signal) => sum + signal.points, 0);
const SOURCE_ICON: Record<string, string> = { Jira: "jira", Confluence: "confluence" };
const capped = refreshBrief.score < afterDeductions;
const capLine = `${refreshBrief.verdict === "nogo" ? "A no-go" : "A hold"} caps it at`;
const receiptLabel = `How ${refresh.project.key} ${refresh.release.name} scores ${refreshBrief.score}/100: it starts at 100, loses ${deductions
  .map((signal) => `${signal.points} for “${signal.title.split(": ")[0]}”`)
  .join(", ")}, and ends at ${afterDeductions}${capped ? `; ${capLine.toLowerCase()} ${refreshBrief.score}` : ""}.`;

function Rules() {
  return (
    <section id="rules" className="ground-surface g2m" aria-labelledby="rules-h">
      <div className="wrap grid">
        <div className="group split-col span-5">
          <div className="section-head">
            <h2 id="rules-h">A release score you can argue with</h2>
            <p>
              Every point on the score names the work item, page or incident it came from. A waiver needs a name and a reason, and it
              lapses when its signal gets worse.
            </p>
          </div>
          <dl className="stats split-col__end">
            {STATS.map(([figure, caption]) => (
              <div key={figure}>
                <dt>{caption}</dt>
                <dd className="t-stat">{figure}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="group span-6 start-7">
          <div className="panel fill" role="img" aria-label={receiptLabel}>
            <div className="stage">
              <div className="at-rise fit" style={vars({ "--fit-max": "440px", "--ax": "32px", "--ay": "48px", "--ay-sm": "24px" })}>
                <div className="ui ui-panel receipt">
                  <div className="receipt__bar">
                    <img className="ui-brand" src="/assets/icons/jira.svg" alt="" />
                    <span className="receipt__crumb">
                      {refresh.project.key} <i>/</i> <b>{refresh.release.name}</b>
                    </span>
                    <span className="ui-spacer" />
                    Score
                  </div>
                  <ul className="receipt__rows">
                    <li className="receipt__row receipt__row--start">
                      <span className="receipt__what">
                        <b>Every release starts at</b>
                      </span>
                      <span className="receipt__pts">100</span>
                    </li>
                    {deductions.map((signal) => (
                      <li className="receipt__row" key={signal.id}>
                        <img className="ui-brand" src={`/assets/icons/${SOURCE_ICON[signal.sourceLabel.split(" ")[0]] ?? "jira"}.svg`} alt="" />
                        <span className="receipt__what">
                          <b>{signal.title.split(": ")[0]}</b>
                          <span>{signal.sourceLabel}</span>
                        </span>
                        <span className="receipt__pts" data-v={signal.effect === "watch" ? undefined : signal.effect}>
                          &minus;{signal.points}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <dl className="receipt__sum">
                    <div>
                      <dt>After deductions</dt>
                      <dd>{afterDeductions}</dd>
                    </div>
                    {capped ? (
                      <div>
                        <dt>{capLine}</dt>
                        <dd>{refreshBrief.score}</dd>
                      </div>
                    ) : null}
                  </dl>
                  <div className="receipt__total" data-v={refreshBrief.verdict}>
                    <span className="receipt__verdict">{verdictLabel(refreshBrief.verdict)}</span>
                    <span className="receipt__score">
                      {refreshBrief.score}
                      <small>/100</small>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="trail span-12">
          <h3 className="trail__h">
            One waiver on {hotfix.project.key} {hotfix.release.name}, start to finish
          </h3>
          <ol className="trail__list">
            {TRAIL.map((event) => (
              <li key={event.step}>
                <span className="trail__who" aria-hidden="true">
                  {event.who === "jira" ? (
                    <img src="/assets/icons/jira.svg" alt="" width="16" height="16" />
                  ) : (
                    <span className="trail__av" data-tone={event.who === sev1Owner ? "4" : "1"}>
                      {initials(event.who)}
                    </span>
                  )}
                </span>
                <span className="trail__step">
                  {event.step} <time>{event.time}</time>
                </span>
                <p>{event.text}</p>
              </li>
            ))}
            <li className="trail__result">
              <span className="trail__step">
                Scored again <time>10:14</time>
              </span>
              <p className="trail__verdicts">
                <span className="panel__status trail__chip" data-v={hotfixBrief.verdict}>
                  {verdictLabel(hotfixBrief.verdict)} {hotfixBrief.score}
                </span>
                <span aria-hidden="true">&rarr;</span>
                <span className="sr-only">to</span>
                <span className="panel__status trail__chip" data-v={hotfixWaived.verdict}>
                  {verdictLabel(hotfixWaived.verdict)} {hotfixWaived.score}
                </span>
              </p>
            </li>
          </ol>
        </div>
      </div>
    </section>
  );
}

function Works() {
  const signals = brief.signals.filter((signal) => (signal.effect === "nogo" || signal.effect === "hold") && signal.issueKeys.includes("CART-141"));
  const ownerOf = (title: string) => path.steps.find((step) => step.title === title)?.owner?.name ?? "Nobody named";
  return (
    <section id="works" className="ground-surface g2" aria-labelledby="works-h">
      <div className="wrap">
        <div className="group">
          <div className="section-head">
            <h2 id="works-h">
              Works where the release lives. <span className="muted">On the web, in Jira, Confluence, Rovo and your CI.</span>
            </h2>
          </div>
          <div className="grid">
            <article className="card card--row span-6">
              <h3>Mentions the owner on Jira</h3>
              <p>When the gate stops a build, each blocker&apos;s owner is mentioned on the work item, once a day at most.</p>
              <div className="panel panel--flush">
                <div className="stage stage--fade-b">
                  <div
                    className="at-rise fit"
                    data-ui-loop
                    style={vars({ "--fit-max": "380px", "--ax": "32px", "--ay": "calc(100% - 180px)", "--ay-sm": "16px" })}
                  >
                    <div className="ui ui-notify" data-ui="notify">
                      <ul className="ui-notify__list" data-notify-list>
                        <li className="ui-note">
                          <span className="ui-note__ico">
                            <img src="/assets/icons/jira.svg" alt="" />
                          </span>
                          <span className="ui-note__text">
                            <span className="ui-note__title">
                              Build {report.build} stopped<time>now</time>
                            </span>
                            <span className="ui-note__body">
                              {report.version} is {verdictLabel(report.verdict)} at {report.score}/100
                            </span>
                          </span>
                        </li>
                        {report.blocking
                          .filter((block) => block.owner)
                          .slice(0, 1)
                          .concat(report.blocking.filter((block) => block.owner && block.owner !== report.blocking[0]?.owner).slice(0, 1))
                          .map((block, i) => (
                            <li className="ui-note" key={block.title}>
                              <span className="ui-avatar ui-note__av" data-tone={i === 0 ? "3" : "1"}>
                                {initials(block.owner ?? "")}
                              </span>
                              <span className="ui-note__text">
                                <span className="ui-note__title">
                                  {block.owner} mentioned<time>now</time>
                                </span>
                                <span className="ui-note__body">{block.title}</span>
                              </span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            <article className="card card--row span-6">
              <h3>Clearance agent in Rovo</h3>
              <p>Ask whether {short(report.version)} can ship and the agent reads the brief back, with the signals and their sources.</p>
              <div className="panel panel--flush">
                <div className="stage stage--fade-b">
                  <div
                    className="at-rise fit to-edge"
                    style={vars({ "--fit-max": "400px", "--ax": "max(24px, 50% - 200px)", "--ay": "56px", "--ay-sm": "56px" })}
                  >
                    <div className="ui ui-panel ui-chat" data-ui="chat">
                      <div className="ui-head">
                        <span className="ui-agent" aria-hidden="true" />
                        <div className="ui-title">Clearance</div>
                        <span className="ui-chat__online">Rovo agent</span>
                        <span className="ui-spacer" />
                      </div>
                      <div className="ui-chat__body">
                        <div className="ui-chat__day">Today, 9:41</div>
                        <div className="ui-msg ui-msg--me" data-chat-q>
                          <span className="ui-msg__text">Are we clear to ship {short(report.version)}?</span>
                        </div>
                        <div className="ui-msg ui-msg--bot" data-chat-a>
                          <span className="ui-agent ui-msg__av" aria-hidden="true" />
                          <span className="ui-msg__col">
                            <span className="ui-chat__answer">
                              <b>
                                {verdictLabel(brief.verdict)} ({brief.score}/100).
                              </b>{" "}
                              {brief.headline}
                            </span>
                            <span className="ui-chat__srcs">
                              <span className="ui-chat__src">
                                <span className="ui-brand ic-mask" style={mask("/assets/icons/confluence.svg")} />
                                Peak-season change freeze
                              </span>
                              <span className="ui-chat__src">
                                <span className="ui-brand ic-mask" style={mask("/assets/icons/jira.svg")} />
                                {path.steps[0]?.issueKeys?.[0] ?? "CART-141"}
                              </span>
                            </span>
                          </span>
                        </div>
                      </div>
                      <div className="ui-chat__input">
                        <span className="ui-chat__ph">Ask about a release</span>
                        <span className="ui-chat__send" aria-hidden="true">
                          <svg viewBox="0 0 16 16" width="14" height="14">
                            <path d="M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                          </svg>
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </div>
        <div className="group">
          <div className="grid">
            <article className="card card--row span-6">
              <h3>Marks every work item</h3>
              <p>The issue panel in Jira shows the release&apos;s verdict and each signal that names the work item.</p>
              <div className="panel panel--device">
                <div className="panel__bar">
                  <img src="/assets/icons/jira.svg" alt="" width="16" height="16" />
                  CART-141 <span className="muted">Search ranking for deals</span>
                  <span className="sp" />
                  <span className="panel__status" data-v={brief.verdict}>
                    {verdictLabel(brief.verdict)}
                  </span>
                </div>
                <div className="panel__screen">
                  <div className="stage stage--fade-b">
                    <div className="at-corner" style={vars({ "--ax": "24px", "--ay": "28px" })}>
                      <div className="ui ui-panel ui-win ui-win--compact" data-ui="window" data-open="Queued" data-ui-opts='{"compact":true}'>
                        <div className="ui-win__bar">
                          <span className="ui-dots" aria-hidden="true">
                            <i />
                            <i />
                            <i />
                          </span>
                          <span className="ui-win__crumb">
                            <img className="ui-brand" src="/assets/icons/jira.svg" alt="" />
                            CART-141 <i>/</i> <b>Clearance</b>
                          </span>
                          <span className="ui-spacer" />
                        </div>
                        <div className="ui-win__body">
                          <nav className="ui-win__side" aria-hidden="true">
                            <span className="ui-win__nav is-on">
                              {NAV_ICONS.all}Signals<em>{signals.length}</em>
                            </span>
                            <span className="ui-win__nav">
                              {NAV_ICONS.nogo}No-go<em>{signals.filter((signal) => signal.effect === "nogo").length}</em>
                            </span>
                            <span className="ui-win__nav">
                              {NAV_ICONS.hold}Hold<em>{signals.filter((signal) => signal.effect === "hold").length}</em>
                            </span>
                          </nav>
                          <div className="ui-win__main">
                            <ul className="ui-win__rows">
                              {signals.map((signal, i) => {
                                const owner = ownerOf(signal.title);
                                return (
                                  <li className="ui-win__row" data-row key={signal.title}>
                                    <span className="ui-avatar" data-tone={String((i % 4) + 1)}>
                                      {initials(owner)}
                                    </span>
                                    <span className="ui-win__who">{owner}</span>
                                    <span className="ui-win__sub">{signal.title}</span>
                                    <span className="ui-win__st" data-st data-v={signal.effect}>
                                      {signal.effect === "nogo" ? "No-go" : "Hold"}
                                    </span>
                                    <span className="ui-win__age" />
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </article>
            <article className="card card--row span-6">
              <h3>Reads Jira, Confluence and your CI</h3>
              <p>Jira and Confluence are read through Forge as the person looking, with their permissions. CI calls one HTTPS address.</p>
              <div className="panel panel--flush">
                <div
                  className="dg"
                  data-dg-still
                  data-diagram={JSON.stringify({
                    layout: "hub",
                    hoverPlay: false,
                    alt: "Clearance reads Jira and Confluence, and answers GitHub, GitLab, Bitbucket and Jenkins.",
                    center: { label: "Clearance", icon: "/mark.svg" },
                    spokes: [
                      { label: "Jira", icon: "jira" },
                      { label: "Confluence", icon: "confluence" },
                      { label: "GitHub", icon: "github" },
                      { label: "GitLab", icon: "gitlab" },
                      { label: "Bitbucket", icon: "bitbucket" },
                      { label: "Jenkins", icon: "jenkins" },
                    ],
                  })}
                />
              </div>
            </article>
          </div>
        </div>
        <div className="works__more">
          <h3 className="works__more-h">Also on the release desk</h3>
          <ul className="works__list">
            {MORE.map(([title, line]) => (
              <li key={title}>
                <h4>{title}</h4>
                <p>{line}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Agent() {
  return (
    <section id="agent" aria-labelledby="agent-h">
      <div className="wrap grid">
        <div className="span-5 split-col gate__words">
          <div className="stack-5">
            <h2 id="agent-h">A release chat that drafts the waiver and waits for you</h2>
            <p className="t-lead">
              The chat beside your desk reads the live brief: the version&apos;s work items, signals, owners, Confluence decisions and
              builds. Ask it to act and it drafts the waiver, the sign-off request or the filing, checks it against the brief, and
              Jira changes only once you confirm it.
            </p>
          </div>
          <div className="split-col__end stack-5">
            <ul className="gate__facts">
              {AGENT_FACTS.map(([text, logos]) => (
                <li key={text}>
                  <span>{text}</span>
                  <span className="gate__logos" aria-hidden="true">
                    {logos.map((logo) => (
                      <span className="logo-tile" key={logo}>
                        <img src={`/assets/icons/${logo}.svg`} alt="" />
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            <p>
              <a className="link" href="/desk">
                Open your desk
              </a>
            </p>
          </div>
        </div>
        <div
          className="panel fill span-6 start-7 agent__frame"
          role="img"
          aria-label={`The Clearance chat drafts a request asking ${sev1Owner} to waive ${sev1Key} on ${hotfix.project.key} ${hotfix.release.name}, with Confirm and Cancel buttons.`}
        >
          <div className="stage stage--fade-b">
            <div className="at-rise fit to-edge" style={vars({ "--fit-max": "460px", "--ax": "max(24px, 50% - 230px)", "--ay": "48px", "--ay-sm": "32px" })}>
              <div className="ui ui-panel ui-chat" data-ui="chat">
                <div className="ui-head">
                  <span className="ui-agent" aria-hidden="true" />
                  <div className="ui-title">Clearance</div>
                  <span className="ui-chat__online">Live · AI</span>
                  <span className="ui-spacer" />
                </div>
                <div className="ui-chat__body">
                  <div className="ui-chat__day">
                    {hotfix.project.key} {hotfix.release.name}
                  </div>
                  <div className="ui-msg ui-msg--me">
                    <span className="ui-msg__text">
                      Ask {short(sev1Owner)} to waive the sev-1. This hotfix is the fix for it.
                    </span>
                  </div>
                  <div className="ui-msg ui-msg--bot">
                    <span className="ui-agent ui-msg__av" aria-hidden="true" />
                    <span className="ui-msg__col">
                      <span className="ui-chat__answer">
                        <b>
                          {verdictLabel(hotfixBrief.verdict)} ({hotfixBrief.score}/100)
                        </b>{" "}
                        for one reason: {sev1Key}, the open sev-1 on search, owned by {sev1Owner}. I drafted the request.
                      </span>
                      <span className="proposal">
                        <span className="proposal__label">Proposed action</span>
                        <span className="proposal__text">
                          Ask {sev1Owner} to waive &ldquo;{sev1.title}&rdquo;
                        </span>
                        <span className="proposal__why">{WAIVE_REASON}</span>
                        <span className="proposal__actions">
                          <span className="proposal__btn proposal__btn--go">Confirm</span>
                          <span className="proposal__btn">Cancel</span>
                        </span>
                      </span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  ["Add Clearance to your site", "A site admin installs it once, for Jira and Confluence. It runs on Atlassian Forge, inside your site."],
  ["Sign in with Atlassian", "Anyone on the site signs in here with their own account. Clearance reads as them, with their permissions."],
  ["Clear your releases", "Pick a version, see what holds it, waive or sign off, and file the verdict. Jira and the deploy gate see it at once."],
] as const;

function Start() {
  return (
    <section id="start" aria-labelledby="start-h">
      <div className="wrap">
        <div className="grid">
          <h2 id="start-h" className="span-5">
            Your releases, live, in three steps
          </h2>
          <div className="span-6 start-7 stack-4">
            <p className="t-lead">The website is your desk. Clearance on your site is what it talks to, as you.</p>
            <div className="btn-row">
              <a className="btn btn--primary" href={SIGN_IN_HREF}>
                {PRIMARY}
                <Arrow />
              </a>
              <a className="btn btn--secondary" href={INSTALL_HREF}>
                {INSTALL_LABEL}
              </a>
            </div>
          </div>
        </div>
        <div className="grid start__body">
          <ol className="start__steps span-5">
            {STEPS.map(([title, line], index) => (
              <li key={title}>
                <span className="start__n" aria-hidden="true">
                  {index + 1}
                </span>
                <h3>{title}</h3>
                <p>{line}</p>
              </li>
            ))}
          </ol>
          <div className="panel panel--flush span-6 start-7 start__diagram">
            <div
              className="dg"
              data-diagram={JSON.stringify({
                layout: "bowtie",
                alt: "Clearance reads Jira, Confluence and Teamwork Graph as the signed-in person, and gives one verdict, the deploy gate's answer and a signed record.",
                sources: [
                  { label: "Jira", icon: "jira", sub: "Work, incidents" },
                  { label: "Confluence", icon: "confluence", sub: "Decisions, freezes" },
                  { label: "Teamwork Graph", icon: "logos:atlassian", sub: "Pull requests, deploys" },
                ],
                core: { label: "Clearance", icon: "/mark.svg" },
                targets: [
                  { label: "Verdict", icon: "ui:list-checks", sub: "Clear, Hold, No-go" },
                  { label: "Deploy gate", icon: "ui:rocket", sub: "200, 409, 423" },
                  { label: "Signed record", icon: "ui:file-check", sub: "Jira, Confluence" },
                ],
              })}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function FaqItem({ question, answer }: { question: string; answer: string }) {
  return (
    <div className="faq__item">
      <h3>{question}</h3>
      <p>{answer}</p>
    </div>
  );
}

function Faq() {
  return (
    <section id="faq" className="bg-dusk" aria-labelledby="faq-h">
      <div className="wrap">
        <div className="grid faq__top">
          <h2 id="faq-h" className="span-5">
            Questions
          </h2>
          <div className="span-6 start-7 stack-4">
            <p className="t-lead muted">What a release manager asks before switching it on.</p>
            <p>
              <a className="link" href="/docs">
                Read the docs
              </a>
            </p>
          </div>
        </div>
        <div className="faq faq--grid">
          {FAQ.map(([question, answer]) => (
            <FaqItem key={question} question={question} answer={answer} />
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <SiteNav page="home" />
      <main id="top">
        <Hero />
        <Gate />
        <Desk />
        <Rules />
        <Works />
        <Agent />
        <Start />
        <Faq />
      </main>
      <SiteFooter page="home" />
    </>
  );
}
