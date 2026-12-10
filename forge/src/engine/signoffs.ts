import type { Acknowledgement, RoleRequirement, SignOff } from "./types";

export function applySignOffs(
  acknowledgements: Acknowledgement[],
  required: RoleRequirement[],
  signOffs: SignOff[],
): Acknowledgement[] {
  const byRole = new Map<string, Acknowledgement>();
  for (const acknowledgement of acknowledgements) {
    byRole.set(acknowledgement.role.toLowerCase(), { ...acknowledgement });
  }
  for (const need of required) {
    const key = need.role.toLowerCase();
    const existing = byRole.get(key);
    if (!existing) {
      byRole.set(key, { role: need.role, person: need.person, status: need.person ? "asked" : "missing", issueKeys: [] });
      continue;
    }
    if (!existing.person && need.person) existing.person = need.person;
    if (existing.status === "missing" && existing.person) existing.status = "asked";
  }
  for (const signOff of latestByRole(signOffs)) {
    const key = signOff.role.toLowerCase();
    const current = byRole.get(key) ?? { role: signOff.role, status: "asked" as const, issueKeys: [] };
    byRole.set(key, {
      ...current,
      person: { name: signOff.actorName, accountId: signOff.actorAccountId },
      status: signOff.status,
      note: signOff.note,
      at: signOff.at,
    });
  }
  return [...byRole.values()];
}

function latestByRole(signOffs: SignOff[]): SignOff[] {
  const latest = new Map<string, SignOff>();
  for (const signOff of signOffs) {
    const key = signOff.role.toLowerCase();
    const previous = latest.get(key);
    if (!previous || previous.at <= signOff.at) latest.set(key, signOff);
  }
  return [...latest.values()];
}
