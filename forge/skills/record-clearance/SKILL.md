---
name: record-clearance
description: File the current Clearance verdict on a Jira version after the user confirms it. Use only when someone explicitly asks to record, file, or log the release decision.
allowed-tools: get-clearance record-clearance-decision
---

# Record the verdict

1. Call `get-clearance` and tell the user the verdict, the score, and the headline.
2. Ask them to confirm that they want that exact verdict filed in their name, and ask for a note of at least 20 characters about what they are doing.
3. Only after they confirm, call `record-clearance-decision` with `confirmVerdict` set to the verdict the tool returned (`nogo`, `hold`, or `clear`) and their note.
4. If they ask to file a softer verdict than the brief, refuse. Tell them to clear the signals or get the owners to waive them first. The tool will also refuse.
5. Report who it was filed by and the comment key the tool returns. Do not claim a decision was filed if the tool returned an error.
6. Filing from chat does not write the Confluence decision record. Say they can file from the release desk to get one.
