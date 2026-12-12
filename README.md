# Clearance

**Your pipeline checks the code. Clearance checks the company.**

Clearance is a release desk for Jira, built on Forge for [Atlassian Codegeist 2026](https://codegeist2026.devpost.com/). It reads everything around a Jira fix version: the work items, Confluence decisions and freezes, open incidents, sign-offs, and the goals, pull requests, and deployments in Teamwork Graph. It then stamps the version **Clear**, **Hold**, or **No-go**. Anyone can override a signal, but only with a waiver signed by their Atlassian account and a reason of at least 20 characters.

It has two parts that share one engine and one set of records:

- **The Forge app**, installed once per Atlassian site. It reads Jira, Confluence and Teamwork Graph as the person looking, scores, stores waivers and filings in Forge storage, and runs the deploy gate, triggers, Rovo agent and MCP server.
- **The website**, a release desk on the web. People sign in with their Atlassian account (OAuth 2.0 3LO) and work on their own site's releases. Every request goes to the Forge app's web API on that site, which confirms who they are with Atlassian and runs the same resolver as the Jira screens, as them.

**Category:** Apps for Software Teams.

The case it is built for: CI is green, and the release still should not ship. In the Cartwheel Commerce sample, `storefront-release` build 7712 passed on main. The Black Friday release still has an open blocker, an open sev-1 on search, and an accepted peak-season freeze that covers its release date.

## What it does

- **One verdict per unreleased version.** Each risk becomes a signal with a severity, a source, the person it names, and a next step. The score starts at 100. Any no-go caps it at 49, any hold caps it at 79, and under 70 is a hold. A green pipeline is shown as a fact and never adds points.
- **Signed waivers.** A waiver is signed by the Atlassian account that files it, with a reason of at least 20 characters. If you waive a signal that names someone else, it still counts, but a dissent stays on the brief until that person waives it too.
- **Ask the owner.** "Ask Priya Shah to waive" mentions her on the work item. She approves or declines on the desk, in her own name.
- **Waivers that lapse.** A waiver covers the risk as it was. If a waived hold becomes a no-go, the waiver stops counting and the desk says why.
- **Path to Clear.** Every no-go and hold, who owns it, and the score the release reaches when they are done. Untick what will not get done, and Clearance reruns the same rules to project the verdict.
- **Sign-offs.** Security, on-call, or any role a project needs. The person named signs off or declines on the desk, and a decline holds the release.
- **Waiting on you.** Every waiver request and sign-off that names you, across every project, in one list on the Clearance releases page. Approve, decline, or sign off right there, or on the work item Jira's mention notification sent you to. The requests you made are listed too, with each answer.
- **The verdict at release.** When someone clicks Release in Jira, Clearance records the verdict the version had at that moment. If it shipped at Hold or No-go, Clearance says so in a comment on a work item in it. Released versions are listed with that verdict, and their work items keep showing it.
- **Deploy gate.** A web trigger your CI calls before tagging. It answers 200 for Clear, 409 for Hold, and 423 for No-go, and every check is logged on the release desk. The GitHub Action in `ci/github-action` writes a job summary of blockers and owners and can post a check on the pull request. GitLab CI, Bitbucket Pipelines, and Jenkins get a curl step.
- **It tells the owner.** When the gate stops a build, Clearance mentions the people who can clear each blocker on a work item in the version, as the app, once a day at most. The gate's answer lists who was told.
- **Alerts when a release gets worse.** Switch on the hourly check in project settings, and Clearance re-scores releases due in the next two weeks. When one drops a verdict or a waiver lapses, it comments once on the work item behind the change, mentioning the release's watchers and the owners of what changed. The first look only takes note, and the same change is never told twice.
- **Decision records.** Filing a verdict comments on a work item and can write a Confluence page with the verdict, the open signals, the waivers, and the sign-offs. You cannot file a softer verdict than the one on screen.
- **What changed since you last looked.** The desk lists the signals that appeared, cleared, or changed since your last visit, with the points each one moved.
- **Gate checks as Jira builds.** Each deploy gate check shows in the Development panel of the version's work items as a build: failed for Hold or No-go, successful for Clear, linked to the CI run when the pipeline sends one.
- **Incidents from a service desk.** A project can also read incidents from other projects, such as the Jira Service Management project where incidents are raised. They count against a release when they touch its components.
- **Jira permissions for waiving and filing.** A project can require the Clearance permissions *Waive Clearance signals* and *File Clearance verdicts*, granted in its permission scheme like any other Jira permission. The person named on a signal can always waive it.
- **`issue in clearanceBlocking()`.** A JQL function for the work items holding back unreleased versions, for filters, boards, and dashboards. `clearanceBlocking("PAY")` narrows it to a project, and `clearanceBlocking("PAY", "2.4 Filing week")` to one version.
- **The freeze page says what it blocks.** Every page labelled freeze gets a banner, for example "This freeze is blocking CART 4.0 Black Friday (No-go). 2 releases ship inside its window." It uses the desk's verdict, waivers included.
- **What happened after release.** An incident opened in a release's first week, on a component it touched, goes on the release's record and shows under Recently shipped. Once resolved, it counts as a past miss for later releases that touch the same components.
- **A token per pipeline.** CI tokens have names, can be limited to some projects, show when each was last used, and are revoked one at a time.
- **Audit page.** A Jira admin can write a Confluence page with everything Clearance recorded between two days: what shipped and at what verdict, waivers with their reasons, filed verdicts, gate checks, and incidents after release.

## Where it shows up

| Surface | Forge module |
| --- | --- |
| Release desk on every project: verdict, signals, path to Clear, sign-offs, activity, sources | `jira:projectPage` |
| Clearance panel on every work item: its release's verdict, the signals that name it, and anything waiting on you, or the verdict it shipped with | `jira:issuePanel` |
| **Apps → Clearance releases**: what is waiting on you, every unreleased version across projects, and what shipped recently | `jira:globalPage` |
| Clearance releases dashboard gadget | `jira:dashboardGadget` |
| **Settings → Apps → Clearance**: CI tokens, the audit page, and setup checks | `jira:adminPage` |
| **Project settings → Clearance**: who can waive and file, late-scope window, sign-offs, who Clearance tells, builds, page labels, spaces, incident type and projects, record space | `jira:projectSettingsPage` |
| **Clearance freeze** block in Confluence: a structured freeze, constraint, or approval with its live impact on releases | `macro` |
| Banner on every Confluence page labelled freeze | `confluence:pageBanner` |
| Deploy gate checks in the Development panel | `devops:buildInfoProvider` |
| `clearanceBlocking()` in JQL | `jira:jqlFunction` |
| *Waive Clearance signals* and *File Clearance verdicts* in permission schemes | `jira:projectPermission` |
| Deploy gate for CI | `webtrigger` |
| The hourly check of releases due soon | `scheduledTrigger` |
| The verdict at release, recorded when a version is released or moved back | `trigger` on `avi:jira:released:version` and `avi:jira:unreleased:version` |
| The banner follows the freeze label, and pages labelled before install are marked on install | `trigger` on `avi:confluence:added:label`, `avi:confluence:removed:label`, `avi:forge:installed:app`, and `avi:forge:upgraded:app` |
| Clearance agent in Rovo, with three skills and five actions, including "what is waiting on me" | `rovo:agent`, `rovo:skill`, `action` |
| The same five actions as MCP tools | `rovo:mcp` |

The verdict is never decided by a model. Rovo explains the brief and can file only the verdict the engine just computed. `record-clearance-decision` refuses unless `confirmVerdict` matches.

## The website

The website is the release desk on the web: landing, `/desk`, `/docs` and `/privacy`.

- **Signed in**, `/desk` is your site's releases, live: pick a project and version, read the brief, waive or ask the owner to waive, and file the verdict, optionally with a Confluence decision page. These are the same records the Jira desk shows.
- **Signed out**, `/desk` is a sample desk on two fixed companies that runs the same engine in the browser (`/desk?sample=1` opens it when signed in).

```bash
npm install
cp .env.example .env.local   # then fill it in, see below
npm run dev
```

Open [localhost:4317](http://localhost:4317).

### How the website reaches your site

```
browser ──(sealed http-only cookie)──► website server (Next.js route handlers)
                                          ├─ /api/auth/*      Sign in with Atlassian (OAuth 2.0 3LO)
                                          ├─ /api/session     who is signed in, which sites
                                          └─ /api/clearance   one action ──► Forge web API on that site
                                                                              ├─ checks CLEARANCE_WEB_KEY
                                                                              ├─ checks the person's token with api.atlassian.com
                                                                              └─ runs the resolver as them (user impersonation)
```

The website keeps no database. Tokens are sealed with AES-256-GCM into http-only cookies and refreshed before they expire. The Forge app publishes its web API address as a project property (`clearance-web`, or `clearance-web-<environment>`) on install and whenever a desk is opened in Jira, and the website reads it from there.

To set it up:

1. Create an OAuth 2.0 (3LO) app at [developer.atlassian.com/console/myapps](https://developer.atlassian.com/console/myapps/). Add the classic scopes the website asks for (`SCOPES` in `src/lib/server/atlassian.ts`): Jira `read:jira-work`, `write:jira-work`, `read:jira-user`; Confluence `read:confluence-content.all`, `read:confluence-content.summary`, `read:confluence-space.summary`, `search:confluence`; User identity `read:me`, `read:account`. Register `http://localhost:4317/api/auth/callback` and your hosted `https://<domain>/api/auth/callback`.
2. Put its client id and secret in `.env.local` as `ATLASSIAN_CLIENT_ID` and `ATLASSIAN_CLIENT_SECRET`, and `SESSION_SECRET` (`openssl rand -base64 48`).
3. Pick a `CLEARANCE_WEB_KEY` (`openssl rand -hex 32`), put it in `.env.local`, and give the Forge app the same value: `forge variables set --encrypt -e production CLEARANCE_WEB_KEY <value>`, then deploy.
4. Hosted, set `APP_URL` to the public address. Locally, `CLEARANCE_ENVIRONMENT=development` finds the development install, and `CLEARANCE_WEB_API_URL` pins one web API address.

### The sample companies

- **Cartwheel Commerce** ships its Black Friday release into its own peak-season freeze. 4.0 is No-go 8 while CI is green. The 3.9.2 search hotfix is held only by the sev-1 it fixes, and Sam Whitfield's waiver as incident commander makes it Clear.
- **Northwind Payments** ships UPI retries into income-tax filing week. 2.4 is No-go 31. Priya Shah's waiver of her freeze makes it Hold, not Clear. Rohan Iyer's waiver of the same freeze leaves a dissent. 2.3.1 touches the ledger, so the gateway freeze does not apply, and it is Clear.

Waive, ask the agent, and file in the sample desk. **Reset the sample** puts everything back.

Set `NEXT_PUBLIC_INSTALL_URL` to the Forge installation link to point every **Add Clearance to your site** button at it. Without it, the buttons go to the install section of the docs. Set `NEXT_PUBLIC_SITE_URL` to the public address when you host the site, so link previews resolve.

## Install the Forge app

Judges install from the link on the Devpost submission. It installs the production environment. To build it from source instead:

```bash
npm install -g @forge/cli
cd forge
npm install
forge register            # gives the app your own id
forge deploy -e production
forge install --site <your-site>.atlassian.net --product jira -e production
forge install --site <your-site>.atlassian.net --product confluence -e production
```

Install it in both products. Clearance reads Confluence for decisions and freezes, and the freeze block and the freeze banner live there. A new version that asks for more permissions waits for an admin to accept them, under **Settings → Apps → Manage apps** in each product, or with `forge install --upgrade`.

Then, in Jira:

1. Open **Settings → Apps → Clearance**. The setup checks show what Clearance can see on the site. Create a CI token for each pipeline that should ask the deploy gate.
2. Open a project and choose **Clearance** in the sidebar. If the project has no versions yet, choose **See an example**, then use **Viewing as** to play each person in Northwind Payments.
3. Open any work item in an unreleased fix version to see its Clearance panel.

To get the deploy gate address for an install:

```bash
forge webtrigger create -f deploy-gate -s <your-site>.atlassian.net -p Jira -e production
```

### Seed a test site

A new site has nothing to judge. `scripts/seed-site.mjs` builds both sample companies on a site you administer. For each one it creates a project, components, three versions, work items with blockers, links, labels, and incidents, and a Confluence space with labelled decision pages. Cartwheel's freeze page uses the Clearance freeze block. The script reuses anything that already exists, so it is safe to run again.

```bash
node --env-file=.env.local scripts/seed-site.mjs             # both companies
node --env-file=.env.local scripts/seed-site.mjs cartwheel   # one company
CLEARANCE_ENVIRONMENT=production node --env-file=.env.local scripts/seed-site.mjs cartwheel
```

`.env.local` needs `ATLASSIAN_SITE`, `ATLASSIAN_EMAIL` (or `FORGE_EMAIL`), and `ATLASSIAN_API_TOKEN` for a site admin. The freeze block is bound to one Forge environment. `CLEARANCE_ENVIRONMENT` (default `development`) picks which one, and re-running with another value rebinds the existing page.

Two things to know about a freshly seeded site:

- Jira cannot backdate when a work item was created, so every open item also reads as "landed in the last two days" for its first 48 hours. The verdicts settle after that.
- Everyone the seed names in Confluence (Priya Shah, Marcus Bell, Ana Costa) is a name in page text, not a Jira account. Clearance cannot notify them, so the desk does not offer to ask them. Waive those signals yourself, with a reason. The assigned work items, the incidents, and the owner of the Cartwheel freeze block are all the account that ran the seed, so that account can waive or sign them.

## Deploy gate

Store the gate URL and the token as CI secrets named `CLEARANCE_URL` and `CLEARANCE_TOKEN`. On GitHub, copy `ci/github-action` into `.github/actions/clearance` and add a step before the one that deploys:

```yaml
- name: Ask Clearance
  uses: ./.github/actions/clearance
  with:
    url: ${{ secrets.CLEARANCE_URL }}
    token: ${{ secrets.CLEARANCE_TOKEN }}
    project: CART
    version: 4.0 Black Friday
    # fail-on: nogo   # let a Hold through and stop only a No-go
    # check: true     # also post a Clearance check on the pull request
```

The action has no dependencies. It fails on Hold or No-go, writes a job summary with a table of blockers and owners, marks each blocker on the run, and sets the outputs `verdict`, `score`, `ship`, and `status`. With `check: true` it also posts a Clearance check on the pull request's head commit, which needs `permissions: checks: write`. `on-error: pass` lets a build through when Clearance cannot be reached. A wrong token or version always fails.

Anywhere else, one curl call does it. The admin page and the docs have the same step for GitLab CI, Bitbucket Pipelines, and Jenkins, from `forge/src/engine/ci.ts`.

```bash
code=$(curl -sS -o clearance.txt -w '%{http_code}' -X POST -G "$CLEARANCE_URL" \
  -H "Authorization: Bearer $CLEARANCE_TOKEN" \
  --data-urlencode "project=CART" \
  --data-urlencode "version=4.0 Black Friday" \
  --data-urlencode "build=$BUILD_NUMBER" \
  --data-urlencode "format=text")
cat clearance.txt
test "$code" = 200
```

| Status | Meaning |
| --- | --- |
| 200 | Clear. Ship it. |
| 409 | Hold. |
| 423 | No-go. |
| 401 | Missing or wrong token. |
| 403 | The token does not cover that project. |
| 400 | No project or version in the request. |
| 404 | No such project or version. |
| 500 | Clearance could not read Jira. |

The gate takes the fields as JSON or as query parameters. It answers JSON, or plain lines with `format=text`. The answer lists each no-go and hold, the person named on it, the next step, and `told`, the people Clearance mentioned on Jira. Clearance does not read the diff. The token is checked before anything else is read. The gate reads Jira as the admin who created the token.

Create a token per pipeline on the admin page, named after it, and limit it to the projects it deploys. A token is shown once, and Clearance keeps only a hash of it. The admin page lists each token with the release it last asked about, and revokes them one at a time. A token from before tokens had names keeps working as **Default**, covering every project, until you revoke it.

Every check is logged on the release desk with the build number, and shows on the version's work items in Jira's Development panel as a build, failed for Hold or No-go. Send `url` (the CI run) and `repository` with the check, and the build links back to the run. The GitHub Action and the curl steps send both. A project can turn the builds off in its Clearance settings.

## Tests and checks

```bash
npm test          # 147 tests: engine, storage, the GitHub Action, and the CI steps
npm run lint
npx tsc --noEmit
cd forge && npm run typecheck
```

The tests pin every sample verdict: Northwind 2.4 is No-go 31 and Priya's waiver makes it Hold, Cartwheel 4.0 is No-go 8 with a path that projects Clear, and the 3.9.2 hotfix is Clear 100 after the commander's waiver. They also cover lapsing waivers, dissents, sign-offs, the waiting-on-you queue, free-text date ranges, the freeze block, the decision record page, and the sample agent's refusal to invent an answer. The notice rules are pinned too: who gets mentioned for a blocked build, what counts as a release getting worse, and that a first look stays quiet. So are the build Jira receives for each check, the waive and file permission rules, what `clearanceBlocking()` returns, the freeze banner's wording, matching incidents to the week after a release, the audit page, and CI tokens. The GitHub Action runs against a stand-in gate, and every GitLab, Bitbucket, Jenkins, and shell step runs through `sh` and `curl`.

## Layout

| Path | What is in it |
| --- | --- |
| `forge/src/engine` | The scoring engine. Pure TypeScript with no network access, shared by the Forge app and the website. |
| `forge/src/live.ts`, `forge/src/graph.ts` | Jira, Confluence, and Teamwork Graph reads, as the person looking. |
| `forge/src/service.ts`, `forge/src/store.ts` | Waivers, requests, sign-offs, filing, the activity log, and Forge storage. |
| `forge/src/index.ts` | Resolvers, Rovo actions, the deploy gate, the JQL function, the version-released and freeze-label triggers, and the hourly check. |
| `forge/src/frontend` | UI Kit: the desk, issue panel, releases overview, settings, the freeze block, and the freeze banner. |
| `forge/skills`, `forge/prompts` | Rovo skills and the agent prompt. |
| `src/app` | The website: landing, `/desk`, `/docs`, `/privacy`, the action's files for download, and the `/api` route handlers. |
| `src/lib/server` | The website's server side: sealed sessions, Atlassian OAuth, and the client for the Forge web API. |
| `ci/github-action` | The GitHub Action. Plain JavaScript on Node 24, with no dependencies. |
| `scripts/seed-site.mjs` | Seeds a site with both sample companies. |

## Limits

- Goals, pull requests, and deployments come from Teamwork Graph. A site with no connected development tools shows those as empty, and the brief says so in a note.
- Clearance reads up to 50 labelled Confluence pages and 200 work items per version.
- A page labelled `decision` or `freeze` is found straight away. Without a label, it waits for Confluence search to index it.
- The hourly check covers up to 20 projects and looks at 12 releases an hour across the site, the ones checked longest ago first. It reads as the admin who switched it on.
- Release dates are calendar dates. A brief computed near midnight UTC can be a day off from a local calendar.
- Confluence cannot read the app's Jira storage. The freeze banner and block use the verdict the Jira side last published to the project, which is at most 48 hours old. Past that, or for a freeze the desk has not read yet, they work the verdict out themselves, without the desk's waivers.
- `clearanceBlocking()` returns up to 1,000 work items. Jira keeps its answer, and Clearance updates it when a verdict changes and once an hour.
- A gate check shows as a build on up to 100 work items, blockers first.
- An incident counts as after a release only if the release recorded its components, which releases shipped before this version did not.
- There is no Marketplace listing.

The Codegeist deadline is 22 Dec 2026, 12:00 pm Pacific time, which is 23 Dec 2026, 1:30 am IST.

## Stack

Forge with UI Kit, `@forge/api`, `@forge/resolver`, `@forge/kvs`, Rovo, and MCP. The website is Next.js (route handlers for the server side), React, TypeScript, Tailwind, and shadcn primitives, with Atlassian OAuth 2.0 (3LO) for sign-in. Scoring lives in `forge/src/engine` and both import it.
