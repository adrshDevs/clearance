---
name: assess-clearance
description: Decide whether a Jira fix version is clear to ship, and what it would take to get to Clear. Use when someone asks if a release or version can ship, what is blocking it, what it takes to clear it, asks for a comparison, or wants the release-channel note.
allowed-tools: get-clearance list-unreleased-versions
---

# Assess clearance

1. If the user did not name a project, ask for the project key. Do not guess one.
2. If they did not name a version, call `list-unreleased-versions` and use the soonest unreleased version. Say which one you chose.
3. Call `get-clearance` with that project key and version name.
4. Treat the tool result as the only source of truth. Do not add risks, issue keys, owners, incidents, or dates that are not in the result.
5. Lead with the verdict and the headline. Then list each no-go and hold with its action. Mention signals that are in the team's favor after that, in one or two sentences.
6. If `lapsed` is not empty, say which waiver lapsed and why, using its `lapse` text. A lapsed waiver no longer counts.
7. If `filed` is set, say who filed which verdict and when.
8. If the tool returns an error, say what failed. Do not guess a verdict.

The scoring rules in `references/rules.md` explain a signal the tool already returned. They are not a reason to add a signal the tool left out.

## What it takes to clear

When someone asks what it takes, what is left, or who needs to act, use `pathToClear`. Give the summary, then one line per step with the owner and the action. End with the projected verdict from the summary. Do not invent steps the tool left out, and do not promise a date.

## Release-channel note

When asked to draft a note, use the headline, the verdict, and the actions from `get-clearance`. Keep it under 150 words. Do not soften a no-go into a hold.
