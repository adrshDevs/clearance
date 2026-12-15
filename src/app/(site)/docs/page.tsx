import type { Metadata } from "next";
import { Fragment } from "react";
import { Arrow, Code, INSTALL_LABEL, INSTALL_URL, K, Longform, PRIMARY, Part, SIGN_IN_HREF, SiteFooter, SiteNav, Table } from "@/components/kit";
import { ACTION_FILES, ciSnippets } from "../../../../forge/src/engine/ci";

export const metadata: Metadata = {
  title: "Docs",
  description: "Add Clearance to your Atlassian site, sign in on the web, connect Confluence decisions and freezes, set up sign-offs, and put the deploy gate in your pipeline.",
};

const SECTIONS = [
  ["install", "Add it to your site"],
  ["web", "Sign in on the web"],
  ["first-run", "Clearance in Jira"],
  ["confluence", "Decisions and freezes"],
  ["freeze-block", "Clearance freeze block"],
  ["sign-offs", "Sign-offs"],
  ["waivers", "Waivers"],
  ["queue", "Waiting on you"],
  ["path", "Path to Clear"],
  ["released", "The verdict at release"],
  ["after-release", "After release"],
  ["gate", "Deploy gate"],
  ["telling", "Telling people"],
  ["jql", "Blockers in JQL"],
  ["rovo", "Rovo and MCP"],
  ["settings", "Settings"],
  ["permissions", "Permissions"],
  ["audit", "Audit page"],
  ["scoring", "Scoring rules"],
  ["limits", "Limits"],
] as const;

const SIGNALS: Array<[string, string, string]> = [
  ["A deployment linked to the version failed or rolled back", "No-go", "25"],
  ["Open work item with Blocker or Highest priority", "No-go", "22"],
  ["Open sev-1 incident on a component in the version", "No-go", "22"],
  ["Accepted freeze whose window holds the release date", "No-go", "20, or a hold of 8 with no release date"],
  ["Open sev-2 incident on a component in the version", "Hold", "10"],
  ["Work still serving a dropped goal", "Hold", "10"],
  ["Critical work item that is not done", "Hold", "8"],
  ["Accepted constraint that covers open work", "Hold", "8"],
  ["Decision or freeze that is only proposed", "Hold", "8, or a watch of 3 more than 30 days out"],
  ["Missing or declined sign-off", "Hold", "8 for security, 5 for others. A watch more than 14 days out"],
  ["Version with no work items", "Hold", "8"],
  ["Work blocked by an open work item", "Hold", "6"],
  ["Work added in the last 48 hours and not done", "Hold", "6"],
  ["Unassigned work", "Hold", "6 within 14 days, or a watch of 4 within 45 days"],
  ["Pull request with changes requested, or open within 7 days", "Hold", "5, at most 10 across all pull requests"],
  ["Work not linked to the goal the rest of the version serves", "Watch", "4"],
  ["Past miss on the same component, including an incident in the week after an earlier release", "Watch", "3"],
  ["Waiver from someone other than the owner", "Watch", "3, shown as a dissent"],
  ["No deployment linked to the version", "Watch", "2"],
  ["Accepted approval, or an on-track goal the version serves", "In your favor", "0"],
];

const SNIPPETS = ciSnippets();

const ACTION_INPUTS: Array<[string, string]> = [
  ["url, token", "The gate URL and the CI token, from secrets."],
  ["project, version", "The Jira project key and the name of the unreleased version this build ships in."],
  ["fail-on", "hold (the default) fails on Hold or No-go. nogo fails only on No-go. never only reports."],
  ["on-error", "fail (the default) or pass when Clearance cannot be reached. A wrong token or version always fails."],
  ["check", "true also posts a Clearance check on the pull request. The job needs permissions: checks: write."],
  ["build, pipeline", "What the release desk records. They default to the run number and the workflow name."],
];

const STATUS: Array<[string, string]> = [
  ["200", "Clear. Ship it."],
  ["409", "Hold. Something is still open or unwaived."],
  ["423", "No-go. Do not ship."],
  ["400", "The project or version is missing."],
  ["401", "The token is missing, wrong, or revoked."],
  ["403", "The token does not cover that project."],
  ["404", "No unreleased version has that name in that project."],
  ["500", "Clearance could not read Jira. Try again."],
];

export default function DocsPage() {
  return (
    <>
      <SiteNav page="docs" />
      <main id="top">
        <Longform
          title="Set up Clearance"
          lead="Clearance has two parts. The app runs on Atlassian Forge inside your site and does the reading, scoring, and recording. This website is your release desk: sign in with your Atlassian account and work on your own releases. Jira shows the same desk, and both use the same records."
          toc={SECTIONS}
        >
          <Part id="install" title="Add it to your site">
            <p>A site admin does this once. Everyone on the site can then use Clearance, here and in Jira.</p>
            <ol>
              <li>
                Open the install link and choose your site. Install it for <strong>Jira</strong> and for <strong>Confluence</strong>, so
                Clearance can read decision pages and add the freeze block.
              </li>
              <li>Approve the scopes. Clearance reads as the person looking, so it never shows anyone more than they can already see.</li>
              <li>
                In Jira, open <strong>Settings → Apps → Clearance</strong>. The setup checks there tell you what Clearance found and what is
                still missing.
              </li>
            </ol>
            {INSTALL_URL ? (
              <p>
                <a className="btn btn--primary" href={INSTALL_URL}>
                  {INSTALL_LABEL}
                  <Arrow />
                </a>
              </p>
            ) : null}
            <p className="t-small muted">Clearance is distributed through an install link for Codegeist 2026.</p>
          </Part>

          <Part id="web" title="Sign in on the web">
            <ol>
              <li>
                Choose <strong>{PRIMARY}</strong> and approve the access Clearance asks for. If your account is on more than one site, pick
                the site in the desk&apos;s header.
              </li>
              <li>
                Pick a project and a version. The brief is read live from your site, as you, so you see only what you can already see in
                Jira.
              </li>
              <li>
                Waive a signal, ask its owner to waive it, or file the verdict. Each is signed with your Atlassian account and lands on the
                same record the Jira desk shows, with the same comments and Confluence pages.
              </li>
            </ol>
            <p>
              The website keeps no database. Your sign-in is an encrypted, http-only cookie, and every request goes to Clearance on your
              site, which checks who you are with Atlassian before it reads anything. If Clearance is not on your site yet, the desk says so
              and links to the install.
            </p>
            <p>
              <a className="btn btn--primary" href={SIGN_IN_HREF}>
                {PRIMARY}
                <Arrow />
              </a>
            </p>
          </Part>

          <Part id="first-run" title="Clearance in Jira">
            <p>
              Open any project and choose <strong>Clearance</strong> in the sidebar. The release desk loads the soonest unreleased version.
              Pick another one from the version menu.
            </p>
            <ul>
              <li>
                No versions yet? Choose <strong>See an example</strong> to try the desk on Northwind Payments, then{" "}
                <strong>Back to this project</strong>.
              </li>
              <li>
                <strong>Apps → Clearance releases</strong> starts with what is waiting on you, then lists every unreleased version across
                your projects and what shipped recently. Add the <strong>Clearance releases</strong> gadget to a dashboard for a wall
                screen.
              </li>
              <li>
                Every work item gets a Clearance panel showing its release&apos;s verdict, the signals that name it, and anything waiting on
                you. Once the version ships, the panel shows the verdict it shipped with.
              </li>
            </ul>
          </Part>

          <Part id="confluence" title="Decisions and freezes">
            <p>
              Clearance reads Confluence pages labelled <K>decision</K> or <K>freeze</K>. You can change the labels in project settings. A
              page applies to a version when it names the version, or when it is a freeze in the project&apos;s own space that names no other
              version. A Clearance freeze block goes by its own Versions and Components fields instead, wherever the page lives.
            </p>
            <ul>
              <li>
                <strong>Kind.</strong> “Freeze”, “do not ship”, or “no deploys” make a freeze. “Must not” or “not allowed” make a
                constraint. “Approved” or “cleared to” make an approval.
              </li>
              <li>
                <strong>Status.</strong> Pages are accepted unless they say “proposed”, “draft”, or “RFC”. A page that says “superseded”
                is ignored.
              </li>
              <li>
                <strong>Owner.</strong> Clearance credits the person the page names after “Owner:”, “approved by”, or “waivers from”.
                Otherwise it credits the page owner.
              </li>
              <li>
                <strong>Scope.</strong> Components named on the page limit it to those components. A page that names none covers the whole
                version.
              </li>
            </ul>
          </Part>

          <Part id="freeze-block" title="Clearance freeze block">
            <p>
              Prose works, but a structured block cannot be misread. In the Confluence editor, type <K>/Clearance freeze</K>, then choose
              the pencil to set it up.
            </p>
            <ul>
              <li>
                <strong>Kind</strong>: change freeze, constraint, or approval. <strong>Status</strong>: accepted or proposed.
              </li>
              <li>
                <strong>Starts</strong> and <strong>Ends</strong>: the window. A release dated inside it is a no-go.
              </li>
              <li>
                <strong>Components</strong> and <strong>Versions</strong>: leave them empty to cover every release in the window.
              </li>
              <li>
                <strong>Who can waive it</strong>: a real person. Their waiver clears the freeze. Anyone else&apos;s stays as a dissent.
              </li>
            </ul>
            <p>
              The block shows its live impact: every unreleased version that ships inside the window, with its verdict. Clearance labels the
              page <K>freeze</K> so release desks find it.
            </p>
            <p>
              Every page labelled <K>freeze</K> gets a Clearance banner at the top, whether it holds the block or not. It says which releases the
              freeze is blocking, for example “This freeze is blocking CART 4.0 Black Friday (No-go). 2 releases ship inside its window.”,
              and links to the release in Jira. When the desk has waived the freeze for a release, the banner says that too. A freeze page
              with no dates Clearance can read asks for them instead. Anyone can dismiss the banner for themselves.
            </p>
          </Part>

          <Part id="sign-offs" title="Sign-offs">
            <p>Clearance turns these labels on work items in the version into sign-offs. The assignee is the person asked.</p>
            <ul>
              <li>
                <K>ack-security</K> or <K>security-review</K> for Security
              </li>
              <li>
                <K>ack-oncall</K> for On-call
              </li>
              <li>
                <K>ack-support</K> for Support
              </li>
            </ul>
            <p>
              To require a sign-off on every release, add the role and its person in project settings. The person named signs off or declines
              on the desk. A decline needs a reason and holds the release. <strong>Ask on Jira</strong> mentions them on the work item.
            </p>
          </Part>

          <Part id="waivers" title="Waivers">
            <ul>
              <li>
                A waiver is signed by the Atlassian account that files it. It needs a reason of at least 20 characters, and it shows up in
                the desk&apos;s activity.
              </li>
              <li>
                Waiving a signal that names someone else leaves a dissent on the brief until that person waives it too. A project can
                instead require that only the named person may waive, and everyone else has to ask. Use <strong>Ask to waive</strong>:
                Clearance mentions the owner on the work item, and they approve or decline on the desk. Clearance will not ask a name
                that has no Jira account.
              </li>
              <li>
                A waiver covers the risk as it was. If the signal gets worse, for example a hold that becomes a no-go, the waiver lapses and
                the desk says so.
              </li>
              <li>The person who signed a waiver, or the owner of the signal, can withdraw it.</li>
            </ul>
          </Part>

          <Part id="queue" title="Waiting on you">
            <p>
              Everything that names you lands in one list at the top of <strong>Apps → Clearance releases</strong>, for every project:
              waiver requests addressed to you, and sign-offs where you are the person asked, whether project settings name you or you
              have the open work item with a sign-off label. Approve, decline, or sign off right there.
            </p>
            <ul>
              <li>
                The work item Jira&apos;s mention notification links to shows the same request in its Clearance panel, with the same
                buttons.
              </li>
              <li>
                Requests you made are listed under <strong>Your requests</strong> until two weeks after they are answered, with the answer.
              </li>
              <li>
                The dashboard gadget says how many things are waiting on you. In Rovo, ask the Clearance agent “What is waiting on me?”
              </li>
            </ul>
          </Part>

          <Part id="path" title="Path to Clear">
            <p>
              The Path to Clear tab lists every no-go and hold, then as few watch items as it takes to reach Clear. Each step names its owner,
              and the steps are grouped by person, so you know who to talk to. Every step starts ticked. Untick the ones you do not expect to
              get done, and Clearance reruns the same rules to show the verdict you would get.
            </p>
          </Part>

          <Part id="released" title="The verdict at release">
            <p>
              Jira lets anyone with permission click <strong>Release</strong>, whatever the verdict says. Clearance does not block that. It
              records the verdict the version had at that moment, who released it, and what was still open.
            </p>
            <ul>
              <li>
                Released at Hold or No-go, Clearance comments on a work item in the version, as the Clearance app, naming the open signals.
              </li>
              <li>
                <strong>Recently shipped</strong> on the releases page lists each release with its verdict at release, and the work items in
                it keep showing that verdict in their panel.
              </li>
              <li>
                Moving a version back to unreleased clears the record, and Clearance judges it live again. Both are in the desk&apos;s
                activity.
              </li>
            </ul>
          </Part>

          <Part id="after-release" title="After release">
            <p>
              A verdict is only worth trusting if it is checked against what happened. For seven days after a release, Clearance watches
              for incidents on the components the release touched.
            </p>
            <ul>
              <li>
                An incident opened in that week, on one of those components, goes on the release&apos;s record. <strong>Recently
                shipped</strong> shows it in the <strong>First week</strong> column, and the release desk&apos;s activity says when it was
                found.
              </li>
              <li>
                Once the incident is resolved, it counts as a past miss for later releases that touch the same components. That is a watch
                signal of 3 points, naming the incident and the release it followed.
              </li>
              <li>
                Incidents come from the project and from any projects in <strong>Also read incidents from</strong>. Recently shipped lists
                an incident only to people who can see its project, and the activity names just its key, severity, and components.
              </li>
            </ul>
          </Part>

          <Part id="gate" title="Deploy gate">
            <ol>
              <li>
                In Jira, open <strong>Settings → Apps → Clearance</strong>. Name a token after the pipeline that will use it, pick the
                projects it may ask about, or none for every project, and choose <strong>Create token</strong>. Copy the gate URL and the
                token. The token is shown once.
              </li>
              <li>
                Store both as secrets in your CI, named <K>CLEARANCE_URL</K> and <K>CLEARANCE_TOKEN</K>.
              </li>
              <li>
                Add the step for your CI before the one that deploys. A hold or a no-go fails it, and the log lists each blocker, the
                person named on it, and the next step. Clearance does not read the diff.
              </li>
            </ol>
            {SNIPPETS.map((snippet) => (
              <Fragment key={snippet.key}>
                <Code label={snippet.label}>{snippet.text}</Code>
                <p className="t-small muted">
                  {snippet.where} {snippet.note}
                </p>
                {snippet.key === "github" ? (
                  <p className="t-small">
                    Download{" "}
                    {ACTION_FILES.map((file, index) => (
                      <span key={file}>
                        <a href={`/ci/github-action/${file}`}>{file}</a>
                        {index < ACTION_FILES.length - 2 ? ", " : index === ACTION_FILES.length - 2 ? ", and " : ""}
                      </span>
                    ))}
                    . The action has no dependencies and runs on GitHub&apos;s Node 24.
                  </p>
                ) : null}
              </Fragment>
            ))}
            <Table head={["Action input", "What it does"]} rows={ACTION_INPUTS} mono />
            <p>
              The action writes a job summary with a table of blockers and owners, marks each blocker on the run, and sets the outputs{" "}
              <K>verdict</K>, <K>score</K>, <K>ship</K>, and <K>status</K> for later steps. It tries once more when the gate cannot be
              reached.
            </p>
            <p>
              The gate answers with the brief for that build: verdict, score, whether CI was green, the blocking signals with their owners,
              the path to Clear, and <K>told</K>, the people Clearance mentioned on Jira. Send the fields as JSON or as query parameters.
              Add <K>format=text</K> for plain lines a CI log can print as they are. The gate reads Jira as the admin who created the
              token, and every check appears in the release desk&apos;s activity with the build number and the token&apos;s name.
            </p>
            <p>
              Each check also shows in the Development panel of the version&apos;s work items as a build: failed for Hold or No-go,
              successful for Clear. Send <K>url</K>, the address of the CI run, and <K>repository</K> with the check, and the build links
              back to the run. The action and the steps above send both. Turn the builds off in project settings if you do not want them.
            </p>
            <p>
              Use one token per pipeline. The admin page lists each one with the projects it covers, who created it, and the release it last
              asked about. Revoke a token there and its next check gets a 401. Clearance keeps only a hash of each token it creates, so a
              lost token cannot be shown again. Create a new one instead. A token made before tokens had names is listed as{" "}
              <strong>Default</strong> and covers every project.
            </p>
            <Table head={["Status", "Meaning"]} rows={STATUS} mono />
          </Part>

          <Part id="telling" title="Telling people">
            <p>
              A verdict only helps if the person who can change it hears about it. Clearance comments on a work item in the version, as the
              Clearance app, and mentions the people who can clear each blocker: the person the signal names, or else the assignee of its
              work item.
            </p>
            <ul>
              <li>
                <strong>When the gate stops a build.</strong> Each person hears about a blocker once a day at most, however many builds
                fail. The gate&apos;s answer says who was told. Someone with no Jira account is named in the log but not mentioned.
              </li>
              <li>
                <strong>When a release gets worse.</strong> Switch on the hourly check in project settings. Every hour Clearance looks again
                at unreleased versions due in the next 14 days, or up to 7 days late. When one drops from Clear to Hold, from Hold to No-go,
                or a waiver lapses, it comments once on the work item behind the change. It mentions the people in <strong>Also tell</strong>{" "}
                and the owners of what changed. The first look only takes note, and the same change is never told twice.
              </li>
              <li>
                The hourly check reads Jira as the admin who switched it on, so it sees what they can see. Settings show who that is and when
                it last ran.
              </li>
              <li>Both show in the release desk&apos;s activity, so you can see who was told and when.</li>
            </ul>
          </Part>

          <Part id="jql" title="Blockers in JQL">
            <p>
              <K>issue in clearanceBlocking()</K> finds the work items holding back unreleased versions: the ones named on an open no-go or
              hold. Use it in filters, on boards, and in dashboard gadgets, like any JQL.
            </p>
            <ul>
              <li>
                <K>issue in clearanceBlocking(&quot;PAY&quot;)</K> narrows it to one project, and{" "}
                <K>issue in clearanceBlocking(&quot;PAY&quot;, &quot;2.4 Filing week&quot;)</K> to one version.
              </li>
              <li>
                <K>issue not in clearanceBlocking(&quot;PAY&quot;)</K> is everything else, for example{" "}
                <K>fixVersion = &quot;2.4 Filing week&quot; AND issue not in clearanceBlocking(&quot;PAY&quot;)</K>.
              </li>
              <li>
                A waived signal stops counting, so its work items drop out. Released versions are left out. Jira only returns the work items
                you can see.
              </li>
              <li>
                Jira keeps the function&apos;s answer. Clearance updates it when a verdict changes, from the desk, the gate, or the hourly
                check, and once an hour.
              </li>
            </ul>
          </Part>

          <Part id="rovo" title="Rovo and MCP">
            <p>
              The Clearance agent in Rovo answers from the same brief. Try “Are we clear to ship 2.4?”, “What does it take to get 4.0 to
              clear?”, or “Draft the note for the release channel.” It files a verdict only after you confirm it, in your name, and it refuses
              to file anything softer than the brief.
            </p>
            <p>
              Ask it “What is waiting on me?” and it lists the waiver requests and sign-offs that name you. You answer them in Jira.
            </p>
            <p>The same five tools are exposed over MCP, so Clearance answers in any MCP client connected to your Atlassian site.</p>
            <p>
              The desk on this website has its own chat beside the brief. It answers from the live brief you have open, and when you ask it to
              waive a signal, ask an owner for a waiver, sign off, ask for a sign-off or file the verdict, it proposes the action with what it
              will do and why. Nothing changes in Jira until you press Confirm, and then it is signed by you, exactly as if you had used the
              button.
            </p>
          </Part>

          <Part id="settings" title="Settings">
            <p>
              Project admins and Jira admins open <strong>Project settings → Clearance</strong>.
            </p>
            <ul>
              <li>
                <strong>Sign-offs every release needs</strong>: a role, and the person who answers it.
              </li>
              <li>
                <strong>Confluence page labels</strong> and <strong>Only read these spaces</strong>: which pages count as decisions.
              </li>
              <li>
                <strong>Who can waive a signal</strong>: anyone, with a dissent when it is not the named person; only the named person; or
                people with the <strong>Waive Clearance signals</strong> permission. The named person can always waive their own signal.
              </li>
              <li>
                <strong>Who can file a verdict</strong>: anyone who can see the release, or people with the{" "}
                <strong>File Clearance verdicts</strong> permission.
              </li>
              <li>
                <strong>Hours that count as late scope</strong>: unfinished work added inside this window is a hold. 48 is two days. 0 turns
                it off.
              </li>
              <li>
                <strong>Telling people</strong>: whether the gate mentions the owners of a blocked build (on unless you turn it off),
                whether to check upcoming releases every hour (off until you switch it on), and up to five people to tell about every alert.
              </li>
              <li>
                <strong>Show each deploy gate check as a build</strong>: on unless you turn it off.
              </li>
              <li>
                <strong>Incident work type</strong>: <K>Incident</K> unless you use another name. Severity comes from <K>sev-1</K>,{" "}
                <K>sev-2</K>, and <K>sev-3</K> labels, or from priority.
              </li>
              <li>
                <strong>Also read incidents from</strong>: other projects where incidents are raised, such as a Jira Service Management
                project. Their incidents count when they name a component of the release. A project Clearance cannot open is skipped, and the
                brief says so.
              </li>
              <li>
                <strong>Write decision record pages to</strong>: the space for filed decisions. Without one, Clearance uses the space its
                decision pages came from.
              </li>
            </ul>
          </Part>

          <Part id="permissions" title="Permissions">
            <p>
              Clearance adds two permissions to Jira: <strong>Waive Clearance signals</strong> and <strong>File Clearance verdicts</strong>.
              They do nothing until a project&apos;s Clearance settings ask for them.
            </p>
            <ol>
              <li>
                In <strong>Project settings → Clearance</strong>, set <strong>Who can waive a signal</strong> or{" "}
                <strong>Who can file a verdict</strong> to the permission.
              </li>
              <li>
                In <strong>Project settings → Permissions</strong>, edit the permission scheme. The two Clearance permissions are listed
                with the project permissions. Grant them to a role, a group, or people, like any other.
              </li>
            </ol>
            <p>
              People without the permission see why the button is off, and the server checks again when they try. Rovo and MCP follow the
              same rules.
            </p>
          </Part>

          <Part id="audit" title="Audit page">
            <p>
              A Jira admin can write a Confluence page with everything Clearance recorded between two days. Open{" "}
              <strong>Settings → Apps → Clearance</strong>, pick the dates and a space under <strong>Audit page</strong>, and choose{" "}
              <strong>Write the audit page</strong>.
            </p>
            <ul>
              <li>
                A summary: releases shipped and how many shipped against their verdict, waivers given and withdrawn, verdicts filed, gate
                checks and how many stopped a build, and incidents in a release&apos;s first week.
              </li>
              <li>
                Tables of what shipped, every waiver with its reason, and every filed verdict, then the activity for the range, up to its
                latest 300 events.
              </li>
              <li>
                It covers the projects the admin can see, and up to a year at a time. The page is written in the admin&apos;s name and
                titled with the range and when it was written, so writing it again adds a new page.
              </li>
            </ul>
          </Part>

          <Part id="scoring" title="Scoring rules">
            <p>
              Every version starts at 100 and each open signal subtracts its points. Any no-go caps the score at 49, any hold caps it at 79,
              and a score under 70 is a hold. A waived signal stops counting until it lapses.
            </p>
            <Table head={["Signal", "Effect", "Points"]} rows={SIGNALS} />
          </Part>

          <Part id="limits" title="Limits">
            <ul>
              <li>
                Goals, pull requests, and deployments come from Teamwork Graph. If your site has no connected development tools, those signals
                stay empty and the brief says so.
              </li>
              <li>
                Clearance reads up to 50 labelled pages and 200 work items per version. If a release is bigger than that, the brief stays on
                hold and says the read was incomplete, so a partial look cannot come back Clear.
              </li>
              <li>A new page is found by its label straight away. Without a label, Confluence search can take a while to index it.</li>
              <li>
                The hourly check covers up to 20 projects and looks at 12 releases an hour across the site, the ones checked longest ago
                first.
              </li>
              <li>
                Confluence cannot read what Clearance keeps in Jira. The freeze banner and block use the verdict the Jira side last
                published to the project, at most 48 hours old. Past that, they work the verdict out themselves, without the desk&apos;s
                waivers.
              </li>
              <li>
                <K>clearanceBlocking()</K> returns up to 1,000 work items. A gate check shows as a build on up to 100 work items, blockers
                first.
              </li>
              <li>
                Watching the week after a release needs the components the release touched, which Clearance records from this version on.
              </li>
            </ul>
            <p>
              Questions about data? Read the <a href="/privacy">privacy notes</a>.
            </p>
          </Part>
        </Longform>
      </main>
      <SiteFooter page="docs" />
    </>
  );
}
