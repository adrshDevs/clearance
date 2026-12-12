# Devpost submission draft: Clearance

Fill these in before you paste anything:

- `[INSTALL LINK]`: developer console → Clearance → Distribution → enable sharing, then copy the installation link. Production runs version 3.1.0, which predates builds, the freeze banner, `clearanceBlocking()`, the Clearance permissions, incidents after release, named CI tokens, and the audit page. Deploy production and upgrade its installs before you submit. It is not eligible for Runs on Atlassian, because the deploy gate returns a dynamic response, so do not claim the badge.
- The build provider's `homeUrl` in `forge/manifest.yml` is a placeholder (the Codegeist page). Point it at the website once it is hosted.
- `[VIDEO LINK]`: public YouTube video, under five minutes. The shot list is in `docs/video-script.md`.
- `[WEBSITE LINK]`: only if you host the Next.js site. Otherwise delete that line and the sentence about the sample desk.
- `[REPO LINK]`: only if you share the code. The seed-script option in the testing steps needs it.
- Check the MCP address in the bonus section against the developer console before you submit.
- Rewrite "What I learned" in your own words. Judges can tell.

---

## Project name

Clearance

## Elevator pitch

Your pipeline checks the code. Clearance checks the company: it reads Jira, Confluence, incidents, and Teamwork Graph, and stamps each release Clear, Hold, or No-go with signed waivers.

## About the project

### Inspiration

Most teams decide whether to ship by looking at one thing: did the pipeline pass? That proves the code builds and the tests run. It does not know that the VP of Engineering froze the storefront for Black Friday week, that search has an open sev-1, or that nobody on call has agreed to carry the release. Those facts already live in Jira and Confluence. They are just not in front of the person tagging the release, and they are not in front of the pipeline either.

I wanted a release desk that reads that context, answers one question honestly (are we clear to ship this version, and if not, why not and who can change that?), and puts the answer where the pipeline can see it.

### What it does

Clearance judges one Jira fix version at a time and stamps it **Clear**, **Hold**, or **No-go**.

- **It reads the company, not the code.** Work items in the version (priority, status, assignee, components, blocked-by links, anything added in the last two days), Confluence pages labelled `decision` or `freeze`, open sev-1 and sev-2 incidents on the components being shipped, past misses that rhyme with this release, sign-offs, and the goals, pull requests, and deployments that Teamwork Graph links to each work item.
- **Every finding is a signal** with a severity, a source, the person it names, and a next step. The score starts at 100 and each signal subtracts points. Any no-go caps it at 49, any hold caps it at 79, and under 70 is a hold. A green pipeline is shown as a fact and never adds points.
- **A deploy gate.** A web trigger your CI calls before it tags. It answers 200 for Clear, 409 for Hold, and 423 for No-go, so a release inside an accepted freeze fails the pipeline step even when every test passed. Each check is logged on the release desk. A GitHub Action writes a job summary of the blockers and their owners and can post a check on the pull request, and GitLab CI, Bitbucket Pipelines, and Jenkins get a ready curl step.
- **It tells the person who can fix it.** When the gate stops a build, Clearance mentions the people who can clear each blocker on a work item in the version, once a day at most however many builds fail. The gate's answer says who was told.
- **It says when a release gets worse.** A project can switch on an hourly check of releases due in the next two weeks. When one drops from Clear to Hold, or Hold to No-go, or a waiver lapses, Clearance comments once on the work item behind the change, mentioning the release's watchers and the owners of what changed. The first look only takes note, and the same change is never told twice.
- **Signed waivers.** Anyone can override a signal, but only with a waiver signed by their Atlassian account and a reason of at least 20 characters. If you waive a signal that names someone else, the waiver counts, and a dissent stays on the brief until the named person waives it too.
- **Ask the owner.** Instead of waiving someone else's signal, choose "Ask Lena Ortiz to waive". Clearance mentions her on the work item, and she approves or declines on the desk, in her own name.
- **Waivers lapse.** A waiver covers the risk as it was when someone signed it. If a waived hold becomes a no-go, for example an incident raised from sev-2 to sev-1, the waiver stops counting and the desk says why.
- **Path to Clear.** Every no-go and hold, who owns it, and the score the release reaches when they are done, grouped by person. Untick what will not get done and Clearance reruns the same rules to project the verdict.
- **Sign-offs.** Project admins name the roles every release needs, such as Security or On-call, and the person for each. That person signs off or declines on the desk. A decline needs a reason and holds the release.
- **Waiting on you.** Every waiver request and sign-off that names you, across every project, in one list at the top of Clearance releases, with Approve, Decline, and Sign off right there. The work item that Jira's mention notification links to has the same buttons in its Clearance panel. The requests you made are listed with their answers.
- **The verdict at release.** Jira lets anyone with permission click Release. Clearance cannot block that, so it records it: the verdict at that moment, who released it, and what was still open. A release at Hold or No-go gets a comment on a work item saying it shipped against the verdict, and the version's work items keep showing the verdict they shipped with.
- **A Confluence freeze block.** Type `/Clearance freeze` on a page to add a structured freeze, constraint, or approval: a window, components, versions, and the one person who can waive it. The block shows its live impact, meaning every unreleased version that ships inside the window and its verdict.
- **The freeze page says what it is blocking.** Every page labelled freeze gets a banner, such as "This freeze is blocking CART 4.0 Black Friday (No-go). 2 releases ship inside its window.", using the desk's verdict with its waivers.
- **Filing.** Filing records the verdict on screen, comments on a work item, and can write a Confluence decision record page with the verdict, the open signals, the waivers, and the sign-offs. You cannot file a softer verdict than the one the engine computed.
- **Gate checks are Jira builds.** Every deploy gate check shows in the Development panel of the version's work items, failed for Hold or No-go, and links back to the CI run.
- **Blockers in JQL.** `issue in clearanceBlocking("PAY")` finds the work items holding back unreleased versions, for filters, boards, and dashboards.
- **Jira permissions.** A project can require *Waive Clearance signals* and *File Clearance verdicts*, granted in its permission scheme like any Jira permission.
- **It checks itself against what happened.** An incident opened in a release's first week, on a component the release touched, goes on that release's record and shows under Recently shipped. Once resolved, it becomes a past miss for the next release on those components. Incidents can come from other projects too, such as a service desk.
- **Admin tools.** A CI token per pipeline, limited to the projects it deploys, with when it was last used and its own revoke. An audit page in Confluence for any date range: what shipped against its verdict, every waiver and its reason, filed verdicts, gate checks, and incidents after release.

Where it shows up:

- A **release desk** on every Jira project, with tabs for signals, path to Clear, sign-offs, activity, and sources, plus what changed since you last looked.
- A **Clearance panel** on every work item, showing its release's verdict, the signals that name it, anything waiting on you, and after release, the verdict it shipped with.
- **Clearance releases**, a global page and a dashboard gadget: what is waiting on you, every unreleased version across projects, and what shipped recently.
- An **admin page** with setup checks, CI tokens, the audit page, and the CI step for GitHub Actions, GitLab, Bitbucket, Jenkins, or any shell, and a **project settings page** for sign-offs, who can waive and file, who Clearance tells, builds, page labels, spaces, incidents, and where decision records go.
- The **Clearance freeze** block in Confluence, and the **freeze banner** on every page labelled freeze.
- **Builds** in Jira's Development panel, the **`clearanceBlocking()`** JQL function, and two **project permissions**.
- A **Rovo agent** with three skills, and an **MCP server** that exposes the same five actions to outside AI tools.

### How I built it

Clearance is a Forge app built with UI Kit, `@forge/resolver`, `@forge/api`, and `@forge/kvs`, and a Next.js website that is a release desk on the web. The Forge app does all the reading, scoring and recording inside the customer's site. The website keeps no database: people sign in with Atlassian (OAuth 2.0 3LO), and every request goes to a Forge web trigger on their site, which confirms the person with Atlassian and runs the same resolver as the Jira screens, as them, through Forge user impersonation.

- **One deterministic engine.** All the rules live in pure TypeScript with no network access. The Jira app, the Confluence block, the deploy gate, Rovo, MCP, the website's live desk and its sample desk all go through it, so they always agree. The repo has 147 tests. They pin the verdict of every sample release, and they run the GitHub Action and every CI step against a stand-in gate.
- **Live data, as the person looking.** Every Jira, Confluence, and Teamwork Graph read runs as the current user, so Clearance never shows anyone more than they can already see. The deploy gate runs without a user, so it reads as the admin who created its token, through Forge user impersonation. Only a SHA-256 hash of each token is kept, in Forge secret storage, and it is compared in constant time.
- **Jira and Confluence, joined through Jira.** The two installs of a Forge app do not share storage. The Jira side publishes each release's verdict, waivers included, to a project property. The Confluence banner reads that and falls back to computing the verdict itself when it is stale. A content property on freeze pages, kept in step by a label trigger, is what the banner's display condition checks.
- **A JQL function that stays fast.** `clearanceBlocking()` uses Jira's precomputations. Clearance pushes new answers when a release's blocking set changes and reconciles them hourly, so a search never waits on the engine.
- **Teamwork Graph.** For the open work items in a version, the app reads the curated goal, linked pull request, and linked deployment fields with `requestTeamworkGraph`. Goals become "still serves this goal" and goal-drift signals, pull requests become review signals, and failed or rolled-back deployments turn the pipeline red. If the graph is empty, the brief says so in a note instead of failing.
- **Reading free text, and not needing to.** Decision pages are written by people, so the engine parses date ranges like "9–15 Nov 2026" and "Nov 9-15, 2026", matches component names inside prose, and credits the person the text names after "Owner:" or "waivers from". The freeze block removes the guesswork: its fields are read straight from the page's stored parameters, and Clearance labels the page so every release desk finds it immediately.
- **AI that explains but cannot decide.** Rovo and the MCP tools call the same actions as the UI. `record-clearance-decision` refuses unless `confirmVerdict` matches the verdict the engine just computed, so a model cannot file Clear on a No-go release, even if a user asks it to.
- **An append-only activity log.** Waivers, requests, decisions on requests, sign-offs, filings, deploy-gate checks, and releases are added to a per-release log in Forge storage and never edited.
- **A record at release.** A Forge trigger on `avi:jira:released:version` reads the version as the person who clicked Release and stores the verdict it had. Cross-release views read a small summary kept beside each release record, so the queue never loads activity logs.
- **Telling people without nagging them.** Before Clearance mentions someone, it claims a key for that person, blocker, and day in Forge storage with a create-only write. The gate and the hourly check share those keys, so ten failed builds still mean one mention. The hourly check is a Forge scheduled trigger. It reads as the admin who switched it on, compares each release with what it saw last hour, and keeps the date in the claim key rather than relying on storage expiry, which can lag.

### Challenges I ran into

- **Search indexing.** On a new site, Confluence search took close to an hour to find a newly created page, so a freeze did not exist yet as far as the app could tell. I moved discovery to page labels, which are immediate, and made the freeze block add its own label. Every brief also lists where its data came from and what was missing, so an empty source is a note and never silently "no risk".
- **Who owns a decision?** Confluence pages do not reliably say. Clearance takes the owner from the freeze block, then from the page text, and only then from the page author, so a dissent is never pinned on the wrong person.
- **Accountable overrides.** A typed name proves nothing, so waivers are signed by the account that files them. Asking the owner turned out to matter more than waiving: it puts the decision with the person who made the original call.
- **A gate with no user.** Web triggers have no signed-in user, but Clearance reads everything as a person. Impersonating the admin who created the token keeps the gate inside that person's permissions.
- **A Release button Clearance cannot stop.** Jira has no hook that blocks releasing a version. Rather than pretend, Clearance records the verdict at release and says so publicly when a release went out against it.
- **Two installs, one answer.** The freeze page in Confluence has to show the verdict the Jira desk shows, waivers included, but the Confluence install cannot read the Jira install's storage. Publishing to a Jira project property, with a freshness window and a live fallback, kept the two in agreement.
- **Keeping the model honest.** It would be easy to let an LLM decide whether to ship. I kept the verdict deterministic and made the AI layer explain it, so the same inputs always produce the same verdict.

### Accomplishments that I'm proud of

- A green pipeline inside an accepted freeze fails the deploy step with a 423, and the desk shows the freeze, the window, and the person who can waive it.
- Overrides are accountable instead of hidden: signed, explained, logged, and visible as a dissent when the wrong person signs.
- A waiver that stops being true stops counting on its own.
- The path to Clear turns a no-go into a short list of people to talk to.
- Jira, Confluence, CI, Rovo, and MCP all go through one engine and one set of actions.

### What I learned

- How far one Forge manifest stretches: project pages, issue panels, a global page, a gadget, admin and settings pages, a Confluence macro, a web trigger, Rovo, and MCP, all sharing one resolver and one engine.
- How to read Teamwork Graph through curated queries, and how to degrade gracefully when a site has not connected a source.
- That the most useful AI feature here was a refusal.

### What's next for Clearance

- Read pipeline status from connected Bitbucket and GitHub deployments on more sites.
- Per-project point values for each kind of signal.
- Publish the GitHub Action to the GitHub Marketplace, so a workflow can use it without copying files.
- Send the same notices to Slack or Microsoft Teams for teams that want them there as well as on Jira.
- A Marketplace listing.

## Built with

atlassian-forge, forge-ui-kit, rovo, atlassian-mcp, teamwork-graph, graphql, jira, confluence, typescript, react, node.js, next.js, tailwindcss, shadcn-ui

## Try it out

- Install link: [INSTALL LINK]
- Demo video: [VIDEO LINK]
- Website, the release desk on the web (sign in with Atlassian, or try a sample company with no install): [WEBSITE LINK]
- Code: [REPO LINK]

---

## Hackathon questions

### Category

Apps for Software Teams.

### Bonus prizes

- **Best Agents (Rovo).** A `rovo:agent` named Clearance, three `rovo:skill` modules (`assess-clearance`, `explain-hold`, `record-clearance`), and five `action` modules (`get-clearance`, `explain-clearance-signal`, `list-unreleased-versions`, `record-clearance-decision`, `list-waiting-on-me`). The agent answers from the brief, walks the path to Clear, tells you what is waiting on you, and files only the verdict the engine computed.
- **Best app with Atlassian MCP.** A `rovo:mcp` module named Clearance exposes the same five actions to outside AI clients at `https://mcp.atlassian.com/forge/be14f1f1-3070-4a3e-a6ea-c06144f68b79`.
- **Best apps with Teamwork Graph integration.** The app reads Teamwork Graph with `requestTeamworkGraph`, using curated queries for each work item's goals, linked pull requests, and linked deployments. They become goal, goal-drift, review, and failed-deployment signals.

### How the project meets the technology requirement

Everything that reads, scores and stores runs on Forge, hosted by Atlassian. The website is a desk onto it with no database of its own.

- Jira: `jira:projectPage`, `jira:issuePanel`, `jira:globalPage`, `jira:dashboardGadget`, `jira:adminPage`, and `jira:projectSettingsPage`, all built with UI Kit, plus `jira:jqlFunction`, two `jira:projectPermission` modules, and `devops:buildInfoProvider`.
- Confluence: a `macro` with a configuration panel, and a `confluence:pageBanner` with a display condition.
- A `webtrigger` for the deploy gate, a `trigger` on Jira's version released and unreleased events, a `trigger` on Confluence label events and app install and upgrade, and a `scheduledTrigger` for the hourly check.
- Rovo: a `rovo:agent`, three `rovo:skill` modules, five `action` modules, and a `rovo:mcp` module.
- `requestJira`, `requestConfluence`, and `requestTeamworkGraph`, as the current user. Forge KVS and secret storage for waivers, requests, sign-offs, settings, the activity log, verdicts at release, and the gate token.
- Two web triggers: the deploy gate, which answers CI requests that carry the site's token, and the web API, which answers the Clearance website only (a shared key in an encrypted Forge variable) and only as a person Atlassian confirms. Its one outbound call is to `api.atlassian.com`, to confirm that person. Forge LLMs are not used: Rovo is the model, and the verdict comes from deterministic code.

### Testing instructions for judges

**1. Install.** Open the install link and install Clearance on a site with both Jira and Confluence. Install it in both products.

**2. The two-minute look, no setup.** Open any Jira project and choose **Clearance** in the sidebar. Choose **See an example**. This is Northwind Payments, shipping UPI retries into income-tax filing week.

1. `2.4 Filing week` is **No-go 31** with CI green. The reasons are an accepted gateway freeze, an open sev-2, a Critical retry change, and a missing security sign-off.
2. Switch **Viewing as** to Rohan Iyer, the release manager. On the freeze, choose **Ask Priya Shah to waive** and give a reason of at least 20 characters.
3. Switch **Viewing as** to Priya Shah. A "Waiting on you" banner appears. Choose **Approve**. The freeze moves to Waived, signed by Priya, and the stamp moves to **Hold**, not Clear, because other holds are still open.
4. Open **Path to Clear**. Each remaining step names its owner. Untick one and watch the projected verdict change.
5. Open **Activity**. The request and the approval are there, newest first, each with the person who made it.

**3. Real data, about five minutes.**

1. Create a company-managed software project. Any key works; these steps use `SHOP`. Add the component `checkout`.
2. Under Releases, create the version `1.0 Launch` with a release date in the next two weeks.
3. Create two work items in `1.0 Launch` with the component `checkout`. Move one to In Progress.
4. In Confluence, create a page, type `/Clearance freeze`, and choose the pencil on the block. Set **Kind** to Change freeze, **Starts** and **Ends** so the window covers the release date, **Components** to `checkout`, and **Who can waive it** to yourself. Publish. The block's live impact lists `SHOP 1.0 Launch`.
5. Back on the Clearance desk in `SHOP`, `1.0 Launch` is **No-go**: "Accepted freeze covers this release", naming you. Work items created in the last 48 hours also show as late scope. That is a deliberate signal.
6. Choose **Waive** on the freeze. The stamp moves off No-go, the waiver is signed with your account, and **Withdraw waiver** puts the freeze back.
7. In Rovo, choose the Clearance agent and ask "Are we clear to ship 1.0 Launch in SHOP?", then "What does it take to get it to clear?". Then ask it to file the release as Clear. It refuses, because the brief says otherwise.
8. In **Project settings → Clearance**, add the sign-off role `Security review` with yourself as the person, and save. Open **Apps → Clearance releases**: **Waiting on you** lists the Security review sign-off for `SHOP 1.0 Launch`. Choose **Sign off** there.

**4. The deploy gate.** In Jira, open **Settings → Apps → Clearance**, name a token `Judge test`, add `SHOP` under the projects it covers, and choose **Create token**. Copy the gate URL and the token, then run:

```bash
curl -sS -i -X POST "<gate URL>?format=text" \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{"project":"SHOP","version":"1.0 Launch"}'
```

A no-go answers `423 Locked`, a hold `409`, and a clear release `200`, with each blocker, its owner, and the next step. Because the freeze names you, Clearance also mentions you on a work item in `1.0 Launch`, and the answer ends with who was told. Run it again and it says everyone was already told today. The check appears in the desk's **Activity** tab, and as a failed build in the **Development** panel of the work items in `1.0 Launch`. Change `SHOP` to another project key and the gate answers `403`, because the token only covers `SHOP`. The admin page shows when the token was last used, and has the same step for GitHub Actions, GitLab, Bitbucket, and Jenkins.

**4b. The freeze page and JQL.** Open the Confluence page with the freeze block. The banner at the top says the freeze is blocking `SHOP 1.0 Launch` (No-go). In Jira, search `issue in clearanceBlocking("SHOP")` to list the work items holding the release back. This needs a desk or gate check first, which steps 3 and 4 did.

**5. The hourly check, if you have time.** Waive the freeze again, so `1.0 Launch` is on Hold. In **Project settings → Clearance**, tick **Check upcoming releases every hour**, add yourself under **Also tell**, and save. You are already the freeze's owner, but the gate told you about it today, so the alert reaches you as a watcher. The first check runs within the hour and only takes note. Once it has run (the settings page says when), withdraw the waiver. Within the next hour Clearance comments on a work item in the version, mentioning you: it dropped from Hold to No-go, and why.

**6. Release it anyway.** In Jira, open **Releases** and release `1.0 Launch` while the desk still says No-go. Within a minute, Clearance comments on a work item in it that it shipped against the verdict, **Recently shipped** on Clearance releases lists it at No-go, and the work items' Clearance panels show the verdict it shipped with.

**Option B, the full sample on your site.** With the code from [REPO LINK], run `node --env-file=.env.local scripts/seed-site.mjs` with `ATLASSIAN_SITE`, `ATLASSIAN_EMAIL`, and `ATLASSIAN_API_TOKEN` for a site admin. It builds both sample companies: Northwind Payments and Cartwheel Commerce, with versions, blockers, incidents, sign-off labels, and Confluence decision pages, including a freeze block.

The website, linked above, works both ways. Sign in with Atlassian once Clearance is installed on your site, and the desk shows your own releases, live, with waiving and filing on the same records as Jira. Or open its sample company with no install: it runs the same engine on both sample companies, including the pull requests and goals that a new site will not have.
