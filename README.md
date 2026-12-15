<div align="center">

<img src="forge/assets/clearance.svg" alt="" width="64" height="64" />

# Clearance

**Your pipeline checks the code. Clearance checks the company.**

A release desk for Jira and Confluence. It reads everything around a fix version and stamps it **Clear**, **Hold** or **No-go**, with a signed record of every exception.

Built on Atlassian Forge for [Codegeist 2026](https://codegeist2026.devpost.com/) · Category: Apps for Software Teams

[What it does](#what-it-does) · [Architecture](#architecture) · [Quick start](#quick-start) · [Install the Forge app](#install-the-forge-app) · [Deploy gate](#deploy-gate) · [Project structure](#project-structure)

</div>

---

![The Clearance desk on the Northwind Payments sample: PAY 2.4 is No-go at 31 out of 100, with its Path to Clear and the chat beside it](docs/guide/img/desk.png)

## Contents

- [Why Clearance](#why-clearance)
- [What it does](#what-it-does)
- [How a verdict is made](#how-a-verdict-is-made)
- [Architecture](#architecture)
- [Where it shows up in Atlassian](#where-it-shows-up-in-atlassian)
- [The website](#the-website)
- [The chat agent](#the-chat-agent)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Install the Forge app](#install-the-forge-app)
- [Seed a test site](#seed-a-test-site)
- [Deploy gate](#deploy-gate)
- [Project structure](#project-structure)
- [Tests and checks](#tests-and-checks)
- [Security and privacy](#security-and-privacy)
- [Limits](#limits)
- [Stack](#stack)

## Why Clearance

CI can be green while a release still should not ship. The reasons live outside the code:

- a sev-1 incident still open on a component the release touches
- an accepted freeze in Confluence that covers the release date
- a security sign-off nobody has given
- a blocker that landed two days ago

Clearance reads all of that from Jira, Confluence and Teamwork Graph, turns each risk into a **signal** with an owner and a next step, and gives the version one verdict.

When someone ships anyway, they waive the signal with their Atlassian account and a reason of at least 20 characters. That waiver stays on the record.

> In the Cartwheel Commerce sample, `storefront-release` build 7712 passed on main. The Black Friday release is still No-go: an open blocker, an open sev-1 on search, and an accepted peak-season freeze that covers its release date.

## What it does

<table>
<tr><td width="50%" valign="top">

**Decide**

- **One verdict per unreleased version.** Clear, Hold or No-go, with a score out of 100.
- **Path to Clear.** Every no-go and hold, who owns it, and the score the release reaches when they are done.
- **What changed since you last looked.** The signals that appeared, cleared or moved, with their points.
- **Sign-offs.** Security, on-call or any role a project needs. A decline holds the release.

</td><td width="50%" valign="top">

**Record**

- **Signed waivers.** A waiver needs your account and a reason. A waiver of someone else's signal stays on the brief as a dissent.
- **Ask the owner.** Clearance mentions them on the work item; they approve or decline in their own name.
- **Waivers that lapse.** If a waived hold becomes a no-go, the waiver stops counting.
- **Decision records.** Filing comments on a work item and can write a Confluence page. You cannot file a softer verdict than the one on screen.

</td></tr>
<tr><td valign="top">

**Enforce**

- **Deploy gate.** CI asks before it ships: `200` Clear, `409` Hold, `423` No-go.
- **GitHub Action** with a job summary and an optional pull request check. Curl steps for GitLab, Bitbucket and Jenkins.
- **Gate checks as Jira builds** in the Development panel.
- **A token per pipeline**, limited to projects and revoked one at a time.

</td><td valign="top">

**Notify and report**

- **Waiting on you.** Every waiver request and sign-off that names you, across projects.
- **It tells the owner** when the gate stops a build, once a day at most.
- **Hourly check.** Alerts when a release due soon gets worse.
- **The verdict at release**, recorded when someone clicks Release, plus incidents in the week after.
- **Audit page** in Confluence for any date range.

</td></tr>
</table>

Also: the `issue in clearanceBlocking()` JQL function, a banner on every Confluence page labelled `freeze`, incidents read from a service desk project, and Jira permissions for who may waive and file.

## How a verdict is made

Rules decide the verdict, never a language model. The engine in [`forge/src/engine`](forge/src/engine) is pure TypeScript with no network access, and both the Forge app and the website import it.

```mermaid
flowchart LR
    subgraph Sources["Read as the person looking"]
        J["Jira<br/>work items, priorities,<br/>blockers, incidents"]
        C["Confluence<br/>decision and freeze pages"]
        G["Teamwork Graph<br/>goals, pull requests,<br/>deployments"]
        S["Forge storage<br/>waivers, sign-offs,<br/>requests"]
    end

    J & C & G --> SNAP["Snapshot<br/>of the version"]
    SNAP --> RULES["Rules<br/>one signal per risk"]
    S --> RULES
    RULES --> SIG["Signals<br/>no-go · hold · watch · support<br/>each with points, owner, next step"]
    SIG --> SCORE["Score<br/>100 minus open points"]
    SCORE --> V{"Verdict"}
    V -->|"any no-go"| NOGO["No-go<br/>score capped at 49"]
    V -->|"any hold, or score under 70"| HOLD["Hold<br/>score capped at 79"]
    V -->|"otherwise"| CLEAR["Clear"]
```

- A waived signal stops counting, and the waiver is signed by whoever filed it.
- A green pipeline is shown as a fact and never adds points.
- The tests pin every sample verdict, so a rule change that moves one fails the build.

## Architecture

Clearance has two parts that share one engine and one set of records.

| Part | Runs on | Job |
| --- | --- | --- |
| **Forge app** ([`forge/`](forge)) | Atlassian's Forge platform, installed once per site | Reads Jira, Confluence and Teamwork Graph as the person looking. Scores, stores waivers and filings in Forge storage. Runs the Jira and Confluence screens, the deploy gate, triggers, the Rovo agent and the MCP server. Exposes a web API for the website. |
| **Website** ([`src/`](src)) | Next.js | The release desk on the web. People sign in with Atlassian and work on their own site's releases. Also the landing page, docs and privacy pages, and the chat agent. |

```mermaid
flowchart TB
    subgraph Browser
        UI["Desk UI<br/>React"]
    end

    subgraph Website["Website server · Next.js route handlers"]
        AUTH["/api/auth/*<br/>Sign in with Atlassian"]
        SESS["/api/session<br/>who, which sites"]
        ACT["/api/clearance<br/>one desk action"]
        ASK["/api/ask<br/>chat agent"]
    end

    subgraph Atlassian["Atlassian Cloud · your site"]
        OAUTH["auth.atlassian.com<br/>api.atlassian.com"]
        subgraph Forge["Clearance Forge app"]
            WEB["Web API<br/>webtrigger"]
            RES["Resolvers<br/>same as the Jira screens"]
            ENGINE["Engine<br/>rules and score"]
            KVS[("Forge storage")]
        end
        JIRA["Jira"]
        CONF["Confluence"]
        TWG["Teamwork Graph"]
        SCREENS["Jira and Confluence screens,<br/>Rovo agent, MCP, deploy gate"]
    end

    GROQ["Groq<br/>language model"]
    CI["CI pipeline"]

    UI -- "sealed http-only cookie" --> AUTH & SESS & ACT & ASK
    AUTH <--> OAUTH
    ACT -- "user token + CLEARANCE_WEB_KEY" --> WEB
    WEB -- "verify token" --> OAUTH
    WEB --> RES
    SCREENS --> RES
    RES --> ENGINE
    RES <--> KVS
    RES -- "as the person" --> JIRA & CONF & TWG
    ASK -- "question + open brief" --> GROQ
    CI -- "CI token" --> SCREENS
```

### One desk action, end to end

```mermaid
sequenceDiagram
    autonumber
    actor P as Person
    participant B as Browser
    participant W as Website server
    participant A as Atlassian identity
    participant F as Forge web API
    participant J as Jira and Confluence

    P->>B: Waive a signal on /desk
    B->>W: POST /api/clearance {action, payload} + sealed cookie
    W->>W: Unseal session, refresh token if near expiry
    W->>F: POST {action, payload}, Bearer user token, x-clearance-key
    F->>F: Check the website key (constant time)
    F->>A: /me and accessible-resources for this token
    A-->>F: account id, sites it can reach
    F->>F: Run the whitelisted resolver as that person
    F->>J: Read the version (as the person)
    F->>F: Score, store the signed waiver
    F-->>W: The updated desk view
    W-->>B: JSON
    B-->>P: New verdict, waiver in Activity
```

The website stores nothing. The Forge app keeps every record, so a waiver made on the web shows up in Jira immediately, and the reverse.

The Forge app publishes its web API address as a Jira project property (`clearance-web`, or `clearance-web-<environment>` outside production). The website reads it from there. Locally, `CLEARANCE_WEB_API_URL` pins it instead.

## Where it shows up in Atlassian

| Surface | Forge module |
| --- | --- |
| Release desk on every project: verdict, signals, path to Clear, sign-offs, activity, sources | `jira:projectPage` |
| Clearance panel on every work item | `jira:issuePanel` |
| **Apps → Clearance releases**: waiting on you, every unreleased version, recently shipped | `jira:globalPage` |
| Dashboard gadget | `jira:dashboardGadget` |
| **Settings → Apps → Clearance**: CI tokens, audit page, setup checks | `jira:adminPage` |
| **Project settings → Clearance**: policies, sign-offs, notices, labels, spaces, incident sources | `jira:projectSettingsPage` |
| **Clearance freeze** block in Confluence | `macro` |
| Banner on every Confluence page labelled `freeze` | `confluence:pageBanner` |
| Deploy gate checks in the Development panel | `devops:buildInfoProvider` |
| `clearanceBlocking()` in JQL | `jira:jqlFunction` |
| *Waive Clearance signals* and *File Clearance verdicts* permissions | `jira:projectPermission` |
| Deploy gate and the website's web API | `webtrigger` |
| Hourly check of releases due soon | `scheduledTrigger` |
| Verdict at release; freeze label changes; install and upgrade | `trigger` |
| Clearance agent in Rovo, with three skills and five actions | `rovo:agent`, `rovo:skill`, `action` |
| The same five actions as MCP tools | `rovo:mcp` |

## The website

| Route | What it is |
| --- | --- |
| `/` | Landing page |
| `/desk` | **Signed in:** your site's releases, live. Pick a project and version, read the brief, waive or ask the owner, sign off, file the verdict, and ask the chat. **Signed out:** a sample desk on two fixed companies, running the same engine in the browser. |
| `/desk?sample=1` | The sample desk while signed in |
| `/docs` | How to install and use Clearance |
| `/privacy` | What is read, stored and sent where |

| API route | Method | Does |
| --- | --- | --- |
| `/api/auth/login` | GET | Starts Sign in with Atlassian (OAuth 2.0 3LO) |
| `/api/auth/callback` | GET | Checks the state, exchanges the code, seals the session |
| `/api/auth/logout` | POST | Clears the session |
| `/api/session` | GET, PATCH | Who is signed in and their sites; PATCH chooses a site |
| `/api/clearance` | POST | Runs one whitelisted action on the chosen site, as the person |
| `/api/ask` | POST | The chat agent's answer, and at most one proposed action |

The live desk shows the last brief you opened straight away and refreshes it in the background. The backend reads Jira, Confluence and Teamwork Graph in parallel, so a brief takes about 2 seconds.

## The chat agent

The chat beside the live desk answers questions about the open project and release, and can **propose** actions. It never runs one by itself.

```mermaid
sequenceDiagram
    autonumber
    actor P as Person
    participant D as Desk
    participant W as /api/ask
    participant G as Groq model
    participant C as /api/clearance

    P->>D: "Ask the owner of IBUY-9 to waive it, it's behind a flag"
    D->>W: question + recent turns + open brief and project facts
    W->>G: system rules + release data + tools
    G-->>W: tool call request_waiver(signalId, reason)
    W->>W: Check the signal exists and the reason is 20+ characters
    W-->>D: answer + proposal
    D-->>P: Proposal card with Confirm and Cancel
    P->>D: Confirm
    D->>C: requestWaiver, signed by the person
    C-->>D: Updated desk
```

- **Scope.** It answers about the project, its work items, builds and deployments, Confluence decisions, the release verdict, and how Clearance works. Unrelated questions get one fixed reply.
- **Grounded.** It answers from the data on the desk and is told never to invent a work item, page, person or date.
- **Actions.** It can propose: waive a signal, ask for a waiver, sign off, ask for a sign-off, file the verdict. Nothing changes in Jira until you press Confirm.
- **Resilient.** If a model is rate limited it tries the next one. If all are busy, or no key is set, the desk answers with Clearance's own rules.
- **Private.** Only signed-in people can use it. Your Atlassian token never goes to the model.

The sample desk never calls a model. Its chat uses Clearance's built-in rules.

## Quick start

**Prerequisites:** Node.js 22 or later, npm, and for the live desk an Atlassian Cloud site where you can install apps.

```bash
git clone https://github.com/adrshDevs/clearance.git
cd clearance
npm install
cp .env.example .env.local   # fill it in, see below
npm run dev
```

Open [localhost:4317](http://localhost:4317).

- **Without any keys**, `/desk` runs the sample companies in the browser.
- **To use your own site**, set up sign-in:

1. Create an **OAuth 2.0 (3LO)** app at [developer.atlassian.com/console/myapps](https://developer.atlassian.com/console/myapps/).
   - Add the classic scopes listed in `SCOPES` in [`src/lib/server/atlassian.ts`](src/lib/server/atlassian.ts): `read:jira-work`, `write:jira-work`, `read:jira-user`, `read:confluence-content.all`, `read:confluence-content.summary`, `read:confluence-space.summary`, `search:confluence`, `read:me`, `read:account`.
   - Register the callback `http://localhost:4317/api/auth/callback`, and `https://<your-domain>/api/auth/callback` when hosted.
2. Put the client ID and secret in `.env.local`, and generate a session secret with `openssl rand -base64 48`.
3. Generate a web key with `openssl rand -hex 32`. Put it in `.env.local` and give the Forge app the same value:
   ```bash
   forge variables set --encrypt -e production CLEARANCE_WEB_KEY <value>
   ```
4. [Install the Forge app](#install-the-forge-app) on your site, then sign in at `/desk`.

## Environment variables

All of these go in `.env.local`, which git ignores. [`.env.example`](.env.example) lists them with comments.

| Variable | Needed for | Notes |
| --- | --- | --- |
| `ATLASSIAN_CLIENT_ID`, `ATLASSIAN_CLIENT_SECRET` | Sign-in | From your OAuth 2.0 (3LO) app |
| `SESSION_SECRET` | Sign-in | 32+ random characters; seals the session cookie |
| `CLEARANCE_WEB_KEY` | Live desk | Must match the encrypted Forge variable of the same name |
| `CLEARANCE_ENVIRONMENT` | Live desk | Which Forge environment to find: `production` (default) or `development` |
| `CLEARANCE_WEB_API_URL` | Local testing | Pins the web API address instead of discovering it |
| `APP_URL` | Hosting | The public address, so the OAuth callback matches |
| `GROQ_API_KEY` | Chat agent | Without it, the chat answers with Clearance's rules |
| `GROQ_MODEL` | Chat agent | Optional; defaults to `openai/gpt-oss-120b` |
| `NEXT_PUBLIC_SITE_URL` | Hosting | For link previews |
| `NEXT_PUBLIC_INSTALL_URL` | Hosting | Where **Add Clearance to your site** points |
| `ATLASSIAN_SITE`, `ATLASSIAN_EMAIL`, `ATLASSIAN_API_TOKEN` | Seeding | A site admin's API token for `scripts/seed-site.mjs` |
| `FORGE_EMAIL`, `FORGE_API_TOKEN` | Forge CLI | For `forge deploy` without an interactive login |

## Install the Forge app

Judges install from the link on the Devpost submission, which installs the production environment. To build it from source:

```bash
npm install -g @forge/cli
cd forge
npm install
forge register                 # gives the app your own id
forge deploy -e production
forge install --site <your-site>.atlassian.net --product jira -e production
forge install --site <your-site>.atlassian.net --product confluence -e production
```

Install it in both products: decisions and freezes live in Confluence. A version that asks for new permissions waits for an admin under **Settings → Apps → Manage apps**, or run `forge install --upgrade`.

Then, in Jira:

1. Open **Settings → Apps → Clearance**. The setup checks show what Clearance can see. Create a CI token for each pipeline.
2. Open a project and choose **Clearance** in its navigation (under **More** in the new Jira navigation). With no versions yet, choose **See an example**.
3. Open any work item in an unreleased fix version to see its Clearance panel.

## Seed a test site

A new site has nothing to judge. [`scripts/seed-site.mjs`](scripts/seed-site.mjs) builds sample companies on a site you administer: a project, components, versions, work items with blockers, links, labels and incidents, and a Confluence space with labelled decision pages. It reuses anything that already exists, so it is safe to run again.

```bash
node --env-file=.env.local scripts/seed-site.mjs              # Cartwheel and Northwind
node --env-file=.env.local scripts/seed-site.mjs cartwheel    # one company
CLEARANCE_ENVIRONMENT=production node --env-file=.env.local scripts/seed-site.mjs intellibuy
```

| Company | Story |
| --- | --- |
| **Cartwheel Commerce** | Ships its Black Friday release into its own peak-season freeze. 4.0 is No-go 8 while CI is green. |
| **Northwind Payments** | Ships UPI retries into income-tax filing week. 2.4 is No-go 31; the freeze owner's waiver makes it Hold, not Clear. |
| **IntelliBuy** | A visual product reviewer (React, FastAPI, Gemini) shipping price alerts with a sev-1 open and a December freeze. Only seeded when named. |

Two things to know about a freshly seeded site:

- Jira cannot backdate work items, so every open item reads as "landed in the last two days" for its first 48 hours.
- People named in Confluence page text are not Jira accounts, so Clearance cannot notify them. Waive those signals yourself.

## Deploy gate

```mermaid
sequenceDiagram
    participant CI as CI pipeline
    participant G as Clearance deploy gate
    participant J as Jira
    CI->>G: POST project, version, build + CI token
    G->>G: Check the token and its projects
    G->>J: Read the version and score it
    G-->>CI: 200 Clear · 409 Hold · 423 No-go
    G->>J: Log the check as a build, mention the owners of blockers
```

Store the gate URL and token as CI secrets `CLEARANCE_URL` and `CLEARANCE_TOKEN`. On GitHub, copy [`ci/github-action`](ci/github-action) into `.github/actions/clearance` and add a step before the one that deploys:

```yaml
- name: Ask Clearance
  uses: ./.github/actions/clearance
  with:
    url: ${{ secrets.CLEARANCE_URL }}
    token: ${{ secrets.CLEARANCE_TOKEN }}
    project: CART
    version: 4.0 Black Friday
    # fail-on: nogo   # let a Hold through and stop only a No-go
    # check: true     # also post a check on the pull request (needs checks: write)
```

The action has no dependencies. It writes a job summary of blockers and owners and sets the outputs `verdict`, `score`, `ship` and `status`. Anywhere else, one curl call does it:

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
| `200` | Clear. Ship it. |
| `409` | Hold |
| `423` | No-go |
| `401` | Missing or wrong token |
| `403` | The token does not cover that project |
| `400` | No project or version in the request |
| `404` | No such project or version |
| `500` | Clearance could not read Jira |

Get the gate address for an install with:

```bash
forge webtrigger create -f deploy-gate -s <your-site>.atlassian.net -p Jira -e production
```

A token is shown once, and Clearance keeps only a hash of it. The gate reads Jira as the admin who created the token.

## Project structure

```text
clearance/
├── forge/                        Forge app (the backend on each Atlassian site)
│   ├── manifest.yml              modules, scopes, triggers, web triggers, Rovo agent
│   ├── src/
│   │   ├── engine/               pure TypeScript scoring engine, shared with the website
│   │   │   ├── score.ts          signals, points and the verdict
│   │   │   ├── plan.ts           Path to Clear
│   │   │   ├── gate.ts           deploy gate answers
│   │   │   ├── agent.ts          rule-based answers for the sample chat
│   │   │   ├── fixtures.ts       the sample companies
│   │   │   └── *.test.ts         engine tests
│   │   ├── live.ts               Jira and Confluence reads, as the person looking
│   │   ├── graph.ts              Teamwork Graph reads
│   │   ├── service.ts            waivers, requests, sign-offs, filing, activity
│   │   ├── store.ts              Forge storage
│   │   ├── index.ts              resolvers, web API, deploy gate, triggers, JQL function
│   │   └── frontend/             UI Kit screens: desk, panel, releases, settings, macro, banner
│   ├── skills/                   Rovo skills
│   └── prompts/                  Rovo agent prompt
├── src/                          Website (Next.js)
│   ├── app/
│   │   ├── (site)/               landing, /docs, /privacy
│   │   ├── (app)/desk/           the release desk
│   │   └── api/
│   │       ├── auth/             login, callback, logout
│   │       ├── session/          who is signed in
│   │       ├── clearance/        desk actions, forwarded to the Forge web API
│   │       └── ask/              chat agent
│   ├── components/
│   │   ├── desk.tsx              sample desk, and the switch to the live desk
│   │   ├── live-desk.tsx         live desk on your site
│   │   ├── brief-view.tsx        verdict, signals, Path to Clear
│   │   ├── agent-panel.tsx       chat panel and proposal cards
│   │   └── account.tsx           sign-in control and site picker
│   └── lib/server/
│       ├── session.ts            AES-256-GCM sealed cookies
│       ├── atlassian.ts          OAuth 2.0 (3LO) and token refresh
│       ├── auth.ts               current session helpers
│       ├── clearance.ts          web API discovery and calls
│       └── agent.ts              chat agent: prompt, tools, model fallback
├── ci/github-action/             the GitHub Action (Node 24, no dependencies)
├── scripts/seed-site.mjs         seeds a site with sample companies
├── docs/                         user guide and Devpost write-up
└── .env.example                  every environment variable, documented
```

## Tests and checks

```bash
npm test                    # 147 tests: engine, storage, the GitHub Action, CI snippets
npm run lint
npx tsc --noEmit
cd forge && npm run typecheck
```

The tests pin every sample verdict: Northwind 2.4 is No-go 31 and Priya's waiver makes it Hold, Cartwheel 4.0 is No-go 8 with a path that projects Clear, and the 3.9.2 hotfix is Clear 100 after the commander's waiver.

They also cover:
- lapsing waivers, dissents and sign-offs
- the waiting-on-you queue, the freeze block, and decision record pages
- notices and the gate's builds
- `clearanceBlocking()`, the audit page and CI tokens

The GitHub Action runs against a stand-in gate. Every GitLab, Bitbucket, Jenkins and shell step runs through `sh` and `curl`.

## Security and privacy

- **Reads as you.** The Forge app reads Jira and Confluence with the signed-in person's permissions, so nobody sees more through Clearance than they could in Jira.
- **No website database.** OAuth tokens are sealed with AES-256-GCM into http-only cookies and refreshed before they expire.
- **Two checks on every web request.** The Forge web API needs both the website's shared key and a valid Atlassian token for a person who can reach that site. Only whitelisted actions run.
- **Signed records.** Waivers, sign-offs and filings carry the Atlassian account that made them. Entries in the activity log are only ever added.
- **CI tokens** are stored as hashes and scoped to projects.
- **The chat** sends the open brief and your question to Groq from the website's server, never your token. Actions need your confirmation.

The [privacy page](src/app/(site)/privacy/page.tsx) has the full detail.

## Limits

- Goals, pull requests and deployments come from Teamwork Graph. A site with no connected development tools shows them as empty, with a note.
- Clearance reads up to 50 labelled Confluence pages and 200 work items per version.
- Unlabelled decision pages wait for Confluence search to index them.
- The hourly check covers up to 20 projects and 12 releases an hour.
- Release dates are calendar dates, so a brief near midnight UTC can be a day off locally.
- The Confluence freeze banner uses the verdict the Jira side last published, at most 48 hours old.
- `clearanceBlocking()` returns up to 1,000 work items.
- The chat shares one Groq key, so heavy use hits its rate limits and falls back to rule-based answers.
- There is no Marketplace listing.

## Stack

| Layer | Technology |
| --- | --- |
| Atlassian app | Forge, UI Kit, `@forge/api`, `@forge/resolver`, `@forge/kvs`, Rovo, MCP |
| Website | Next.js 16 route handlers, React 19, TypeScript, Tailwind CSS, shadcn primitives |
| Sign-in | Atlassian OAuth 2.0 (3LO), AES-256-GCM sealed cookies |
| Chat | Groq (OpenAI-compatible API) with tool calls |
| Scoring | Pure TypeScript in `forge/src/engine`, shared by both parts |
| CI | GitHub Action on Node 24; curl for everything else |

---

<div align="center">

Built for Atlassian Codegeist 2026. The deadline is 22 Dec 2026, 12:00 pm Pacific time.

</div>
