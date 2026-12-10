import type { Person, Snapshot } from "./types";

export function peopleIn(snapshot: Snapshot): Person[] {
  const people = new Map<string, Person>();
  const add = (person?: Person | null) => {
    if (!person?.name) return;
    const key = person.name.toLowerCase();
    if (!people.has(key)) people.set(key, person);
  };

  add(snapshot.project.lead);
  for (const issue of snapshot.issues) add(issue.assignee);
  for (const decision of snapshot.decisions) add(decision.owner);
  for (const incident of snapshot.incidents) add(incident.commander);
  for (const goal of snapshot.goals) add(goal.owner);
  for (const pullRequest of snapshot.pullRequests) {
    add(pullRequest.author);
    for (const reviewer of pullRequest.reviewers) add(reviewer);
  }
  for (const acknowledgement of snapshot.acknowledgements) add(acknowledgement.person);

  return [...people.values()];
}
