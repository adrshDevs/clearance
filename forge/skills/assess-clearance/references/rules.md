# How Clearance scores a version

The brief is computed. These rules describe the signals `get-clearance` may return. Do not apply them yourself if the tool already returned a brief.

- An accepted freeze whose window contains the release date, and whose components are in the version, is a no-go. A missing release date makes the same freeze a hold.
- An open blocker, a failed deployment, or an open sev-1 on a component in the version is a no-go.
- An open sev-2, a Critical work item that is not done, a pull request with changes requested, an unmerged pull request inside seven days of release, work added in the last 48 hours, a missing acknowledgement, and a decision that is still only proposed are holds.
- Unassigned work is a hold inside 14 days and a watch after that.
- A past incident on the same component, goal drift, and an unknown pipeline are watches.
- An accepted approval, and an on-track goal the version still serves, are in the team's favor and do not change the score.
- A green pipeline produces no signal. Say that it is green only when the tool says so.
- Any active no-go caps the score at 49. Any active hold caps it at 79. The verdict is no-go, then hold, then clear.
- A waiver is signed by the Atlassian account that files it and needs a reason of at least 20 characters. If the person waiving is not the person named on the signal, the brief keeps a dissent.
- A waiver lapses when its signal gets worse after it was signed, for example a hold that became a no-go. The signal counts again until someone waives it again.
- A required sign-off that is declined is a hold. One that nobody has given yet is a missing acknowledgement.
- The path to Clear is every no-go and hold, plus as few watches as it takes, and the score the version would reach with all of them done.
