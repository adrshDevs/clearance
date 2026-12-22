# Clearance: 5-minute demo video

Aim for 4:30 so you have room. Record each scene on its own, then join them, and record the voice-over last over the finished cut.

Use the real site (adarsh05.atlassian.net) and the live website (clearance-eta-azure.vercel.app), not localhost: judges trust real Jira screens more than a mock.

## Before you record

- [ ] Production is up to date: `cd forge && forge deploy -e production`.
- [ ] Sign in works on clearance-eta-azure.vercel.app and shows CART, PAY and IBUY.
- [ ] The deploy gate runs for real: a CI token from Settings → Apps → Clearance, saved as `CLEARANCE_URL` and `CLEARANCE_TOKEN` secrets on github.com/adrshDevs/IntelliBuy, and the Ask Clearance step added before Deploy. Trigger one run so a failed run is ready to show.
- [ ] A second Atlassian account (your friend) for the waiver scene, or be the owner of the signal yourself.
- [ ] Browser: one window, bookmarks bar hidden, zoom 110 to 125%, notifications off, 1920×1080.
- [ ] Tools: macOS screen recording (Cmd+Shift+5) or Screen Studio / OBS; a quiet room and any USB or headset mic.

## Scenes

| Time | Scene | On screen | What you say |
|---|---|---|---|
| 0:00–0:20 | Hook | Landing page hero: the run stops at Ask Clearance | "Your pipeline checks the code. Clearance checks the company." |
| 0:20–0:50 | Problem | Jira: CART 4.0 Black Friday. CI is green. Then the Confluence peak-season freeze page and the open sev-1 | "Tests passed. But there's an accepted freeze over Black Friday and a sev-1 open on search. Nothing in the pipeline knows that." |
| 0:50–1:50 | The verdict | Clearance desk in Jira on CART 4.0: No-go 8/100, the signals with sources and owners, Path to Clear | "Clearance reads the version's work items, Confluence decisions, incidents and sign-offs. Every point on the score names its source and its owner. Path to Clear says who has to do what to ship." |
| 1:50–2:40 | Deploy gate | GitHub Actions run on IntelliBuy failing at Ask Clearance with 423, the job summary listing blockers, then the Jira comment mentioning the owner | "One step before Deploy. On a no-go the step fails with a 423, prints each blocker and its owner, and the owner is told on Jira, once a day at most." |
| 2:40–3:30 | Signed waiver | On 3.9.2 Search hotfix: Ask the owner to waive the sev-1; switch to the owner's account; approve with a reason; score goes No-go 49 → Clear | "Overrides are allowed, but signed: an Atlassian account and a written reason. If someone else waives it, a dissent stays on the brief, and a waiver lapses if the risk gets worse." |
| 3:30–4:10 | AI that can't decide | Web desk chat: "What does it take to get 4.0 clear?", then "Ask Sam to waive the sev-1", the proposed action, Confirm. A quick cut to the Rovo agent in Jira | "The chat reads the live brief and drafts the waiver or sign-off request. A person confirms before Jira changes. The score itself is fixed rules: the AI can't file a softer verdict." |
| 4:10–4:35 | Everywhere | Issue panel on CART-141; `issue in clearanceBlocking("CART")` in Jira search; the freeze banner on the Confluence page | "It shows up where the release lives: on every work item, in JQL, and on the freeze page itself." |
| 4:35–4:55 | Close | Landing page, then the URL clearance-eta-azure.vercel.app | "Built on Atlassian Forge, one engine for Jira, Confluence, CI, Rovo and the web. Try the sample desk at clearance-eta-azure.vercel.app." |

## If something isn't ready

- No real gate run yet: show the hero's stopped run on the landing page, then run the curl step from the docs in a terminal against the gate and show the 423 and the printed blockers.
- No second account: waive a signal you own yourself, then show a dissent by waiving one that names someone else.
- Sign-in trouble on the day: use the sample desk (clearance-eta-azure.vercel.app/desk?sample=1), which has the same data and the chat's sample answers.

## Upload

- YouTube, Public (Devpost needs a public YouTube, Vimeo or Youku link), under 5:00.
- Title: "Clearance: the release desk for Jira (Codegeist 2026)".
- Paste the link into Devpost's video field and into the `[VIDEO LINK]` line of `docs/devpost.md`.
