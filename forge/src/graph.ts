import api from "@forge/api";

export type GraphGoal = {
  id: string;
  name: string;
  url?: string;
  archived?: boolean;
};

export type GraphPullRequest = {
  id: string;
  title: string;
  url?: string;
  status: string;
  needsWork: boolean;
};

export type GraphDeployment = {
  state?: string;
  pipeline?: string;
};

export type GraphEnrichment = {
  goalIdsByIssueKey: Record<string, string[]>;
  goals: GraphGoal[];
  pullRequests: Array<GraphPullRequest & { issueKey: string }>;
  deployments: GraphDeployment[];
  notes: string[];
  /** True when some work items were not looked up, so a goal or a deployment may be missing. */
  incomplete: boolean;
};

const FULL_QUERY = `
  query clearance_workItem($id: ID!) {
    jiraWorkItemGoals(id: $id, first: 10) {
      edges { node { ... on AtlassianGoal { id name url archived } } }
    }
    jiraWorkItemLinkedExternalPullRequests(id: $id, first: 10) {
      edges {
        node {
          ... on ExternalPullRequest {
            id
            title
            displayName
            url
            status
            reviewers { approvalStatus }
          }
        }
      }
    }
    jiraWorkItemLinkedExternalDeployments(id: $id, first: 10) {
      edges {
        node {
          ... on ExternalDeployment {
            state
            displayName
            pipeline { displayName }
          }
        }
      }
    }
  }
`;

const FLAT_QUERY = `
  query clearance_workItemFlat($id: ID!) {
    jiraWorkItemGoals(id: $id, first: 10) {
      edges { node { ... on AtlassianGoal { id name url archived } } }
    }
    jiraWorkItemLinkedExternalPullRequests(id: $id, first: 10) {
      edges { node { ... on ExternalPullRequest { id title displayName url status } } }
    }
    jiraWorkItemLinkedExternalDeployments(id: $id, first: 10) {
      edges { node { ... on ExternalDeployment { state displayName } } }
    }
  }
`;

type Edge = { node?: Record<string, unknown> };

export async function enrichIssues(
  issues: { id?: string; key: string }[],
  cloudId?: string,
  accountId?: string,
): Promise<GraphEnrichment> {
  const run = (query: string, variables: Record<string, unknown>) => runAs(accountId, query, variables);
  const notes: string[] = [];
  const empty: GraphEnrichment = {
    goalIdsByIssueKey: {},
    goals: [],
    pullRequests: [],
    deployments: [],
    notes,
    incomplete: false,
  };
  if (!cloudId) {
    notes.push("Teamwork Graph was skipped because the site id was missing.");
    return empty;
  }

  const echo = await run("query { echo(myString: \"clearance\") }", {});
  if (!echo.ok) {
    notes.push(`Teamwork Graph did not answer: ${echo.error}`);
    return empty;
  }

  const goals = new Map<string, GraphGoal>();
  const goalIdsByIssueKey: Record<string, string[]> = {};
  const pullRequests: Array<GraphPullRequest & { issueKey: string }> = [];
  const deployments: GraphDeployment[] = [];
  let failures = 0;
  let firstError = "";

  const targets = issues.filter((issue) => issue.id).slice(0, 20);
  for (let index = 0; index < targets.length; index += 4) {
    const batch = targets.slice(index, index + 4);
    const results = await Promise.all(
      batch.map(async (issue) => {
        const id = `ari:cloud:jira:${cloudId}:issue/${issue.id}`;
        const full = await run(FULL_QUERY, { id });
        if (full.ok) return { issue, data: full.data };
        const flat = await run(FLAT_QUERY, { id });
        if (flat.ok) return { issue, data: flat.data };
        return { issue, error: flat.error };
      }),
    );
    for (const result of results) {
      if ("error" in result && result.error) {
        failures += 1;
        if (!firstError) firstError = result.error;
        continue;
      }
      if (!("data" in result) || !result.data) continue;
      const data = result.data;
      const linkedGoals = nodes(data.jiraWorkItemGoals);
      goalIdsByIssueKey[result.issue.key] = [];
      for (const goal of linkedGoals) {
        const id = stringField(goal, "id");
        const name = stringField(goal, "name");
        if (!id || !name) continue;
        goals.set(id, {
          id,
          name,
          url: stringField(goal, "url"),
          archived: goal.archived === true,
        });
        goalIdsByIssueKey[result.issue.key].push(id);
      }
      for (const pullRequest of nodes(data.jiraWorkItemLinkedExternalPullRequests)) {
        const reviewers = Array.isArray(pullRequest.reviewers) ? pullRequest.reviewers : [];
        pullRequests.push({
          id: stringField(pullRequest, "id") ?? `${result.issue.key}-pr-${pullRequests.length}`,
          title: stringField(pullRequest, "title") ?? stringField(pullRequest, "displayName") ?? "Pull request",
          url: stringField(pullRequest, "url"),
          status: stringField(pullRequest, "status") ?? "OPEN",
          needsWork: reviewers.some((reviewer) => {
            return (
              reviewer &&
              typeof reviewer === "object" &&
              (reviewer as { approvalStatus?: string }).approvalStatus === "NEEDSWORK"
            );
          }),
          issueKey: result.issue.key,
        });
      }
      for (const deployment of nodes(data.jiraWorkItemLinkedExternalDeployments)) {
        const pipeline = deployment.pipeline;
        deployments.push({
          state: stringField(deployment, "state"),
          pipeline:
            pipeline && typeof pipeline === "object"
              ? stringField(pipeline as Record<string, unknown>, "displayName")
              : undefined,
        });
      }
    }
  }

  if (failures > 0) {
    notes.push(
      `Teamwork Graph missed ${failures} work item${failures === 1 ? "" : "s"}. ${firstError}`.trim(),
    );
  } else {
    notes.push(
      `Teamwork Graph: ${goals.size} goal${goals.size === 1 ? "" : "s"}, ${pullRequests.length} pull request${pullRequests.length === 1 ? "" : "s"}, ${deployments.length} deployment${deployments.length === 1 ? "" : "s"}.`,
    );
  }
  const incomplete = failures > 0 || issues.filter((issue) => issue.id).length > targets.length;
  if (issues.filter((issue) => issue.id).length > targets.length) {
    notes.push("Graph lookups were capped at 20 work items, open work first.");
  }

  return { goalIdsByIssueKey, goals: [...goals.values()], pullRequests, deployments, notes, incomplete };
}

async function runAs(
  accountId: string | undefined,
  query: string,
  variables: Record<string, unknown>,
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  try {
    const response = await api.asUser(accountId).requestTeamworkGraph(query, variables);
    const json = (await response.json()) as {
      data?: Record<string, unknown>;
      errors?: Array<{ message?: string }>;
    };
    if (!response.ok) return { ok: false, error: `HTTP ${response.status}` };
    if (json.errors?.length) return { ok: false, error: json.errors[0]?.message ?? "GraphQL error" };
    return { ok: true, data: json.data ?? {} };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Request failed" };
  }
}

function nodes(connection: unknown): Record<string, unknown>[] {
  if (!connection || typeof connection !== "object") return [];
  const edges = (connection as { edges?: Edge[] }).edges ?? [];
  return edges.flatMap((edge) => (edge.node ? [edge.node] : []));
}

function stringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" && value ? value : undefined;
}
