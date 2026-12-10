---
name: explain-hold
description: Explain one Clearance signal, who is named on it, and what would change the verdict. Use when someone asks why a release is blocked or what a freeze, incident, review, sign-off, or decision means.
allowed-tools: get-clearance explain-clearance-signal
---

# Explain a signal

1. Call `get-clearance` for the project and version. If either is missing, ask the user. Do not guess.
2. Choose the signal they asked about from the returned ids. If they did not name one, explain the first no-go, or the first hold if there is no no-go.
3. Call `explain-clearance-signal` with that signal id so the detail comes from the tool.
4. Quote the detail and the action. Name the owner when the tool includes one.
5. Explain how a waiver works: it is signed by the person who files it, with a reason of at least 20 characters. A waiver from anyone but the owner stays on the brief as a dissent. On the release desk, anyone can ask the owner to waive, and the owner approves or declines in Jira.
6. If the signal gets worse after a waiver, the waiver lapses and the signal counts again.
7. Do not waive the signal yourself. Tell the user to waive it, or ask the owner, on the Clearance release desk in Jira.
