// Seeds a Jira + Confluence Cloud site with the sample companies from the sample desk, so the
// Forge app has something real to judge. Safe to re-run: existing items are reused by name.
//
//   node --env-file=.env.local scripts/seed-site.mjs            # both companies
//   node --env-file=.env.local scripts/seed-site.mjs cartwheel  # one company
//
// Needs ATLASSIAN_SITE (example.atlassian.net), ATLASSIAN_EMAIL or FORGE_EMAIL, and
// ATLASSIAN_API_TOKEN, for a site admin. Jira cannot backdate `created`, so every open work item
// reads as late scope for the first 48 hours after it is created.
//
// Cartwheel's freeze page carries a Clearance freeze block bound to one Forge environment. Set
// CLEARANCE_ENVIRONMENT=production (and CLEARANCE_ENVIRONMENT_ID) when seeding for the
// production install.

import { randomUUID } from "node:crypto";

const site = process.env.ATLASSIAN_SITE;
const email = process.env.ATLASSIAN_EMAIL ?? process.env.FORGE_EMAIL;
const token = process.env.ATLASSIAN_API_TOKEN;
if (!site || !email || !token) {
  console.error("Set ATLASSIAN_SITE, ATLASSIAN_EMAIL (or FORGE_EMAIL), and ATLASSIAN_API_TOKEN.");
  process.exit(1);
}

const APP_ID = "be14f1f1-3070-4a3e-a6ea-c06144f68b79";
const ENVIRONMENT = (process.env.CLEARANCE_ENVIRONMENT ?? "development").toLowerCase();
const ENVIRONMENT_ID =
  process.env.CLEARANCE_ENVIRONMENT_ID ??
  (ENVIRONMENT === "production" ? "06516fb4-d88b-4fd2-873f-b2275a513e9e" : "353a8ff3-ec25-4bec-b328-6f03ae34ec6a");

const ME = "me";

const NORTHWIND = {
  id: "northwind",
  project: { key: "PAY", name: "Northwind Payments", description: "Sample company for Clearance." },
  space: { key: "PAY", name: "Northwind Payments", description: "Release decisions for Northwind Payments." },
  components: ["payment-gateway", "checkout", "ledger-writer"],
  versions: [
    {
      name: "2.4 Filing week",
      releaseDate: "2026-11-13",
      description: "UPI capture retries, scheduled across the filing-week freeze.",
    },
    {
      name: "2.3.1 Ledger patch",
      releaseDate: "2026-11-11",
      description: "Checksums on refund rows. Does not touch the gateway.",
    },
    {
      name: "2.5 Checkout refresh",
      releaseDate: "2026-12-02",
      description: "Type, spacing, and the promo field. Design has not accepted it.",
    },
  ],
  issues: [
    { summary: "Idempotent capture keys", version: "2.4 Filing week", status: "done", priority: "High", assignee: ME, components: ["payment-gateway"] },
    { summary: "Retry failed UPI captures", version: "2.4 Filing week", status: "indeterminate", priority: "Critical", assignee: ME, components: ["payment-gateway"] },
    { summary: "Dashboard copy for the retry state", version: "2.4 Filing week", status: "done", priority: "Low", assignee: ME, components: ["checkout"] },
    { summary: "Alert when retries are exhausted", version: "2.4 Filing week", status: "done", priority: "Medium", assignee: ME, components: ["payment-gateway"] },
    { summary: "Festival banner on checkout", version: "2.4 Filing week", status: "todo", priority: "Medium", assignee: ME, components: ["checkout"] },
    { summary: "Security review of the retry backoff", version: "2.4 Filing week", status: "indeterminate", priority: "High", assignee: null, components: ["payment-gateway"], labels: ["security-review"] },
    { summary: "Write checksums on refund rows", version: "2.3.1 Ledger patch", status: "done", priority: "High", assignee: ME, components: ["ledger-writer"] },
    { summary: "Checkout type scale", version: "2.5 Checkout refresh", status: "todo", priority: "Medium", assignee: null, components: ["checkout"] },
    { summary: "Basket summary spacing", version: "2.5 Checkout refresh", status: "indeterminate", priority: "Medium", assignee: ME, components: ["checkout"] },
    { summary: "Promo code field", version: "2.5 Checkout refresh", status: "todo", priority: "Medium", assignee: null, components: ["checkout"] },
    { summary: "Capture retries are stacking on the gateway", type: "Incident", status: "indeterminate", priority: "High", assignee: ME, components: ["payment-gateway"], labels: ["sev-2"] },
    { summary: "Filing-week retry storm", type: "Incident", status: "done", priority: "High", assignee: ME, components: ["payment-gateway"], labels: ["sev-2"] },
  ],
  links: [],
  // Each page names only its own version and component: the live app infers a decision's scope
  // from the page text, and a page with no known component applies to the whole version.
  pages: [
    {
      title: "Gateway freeze, 9–15 Nov 2026",
      label: "freeze",
      body: "<p>Do not ship payment-gateway changes from 9 Nov through 15 Nov 2026. Income-tax filing week.</p><p>This covers 2.4 Filing week. Waivers in writing from Priya Shah only.</p>",
    },
    {
      title: "Hotfix path for ledger checksum",
      label: "decision",
      body: "<p>The checksum-on-refund patch in 2.3.1 Ledger patch may ship without a full release review. It only touches ledger-writer.</p><p>Owner: Rohan Iyer.</p>",
    },
    {
      title: "Checkout refresh visual language",
      label: "decision",
      body: "<p>Proposed only. The new checkout type scale waits until design accepts it. Applies to 2.5 Checkout refresh.</p><p>Owner: Maya Chen.</p>",
    },
  ],
};

const CARTWHEEL = {
  id: "cartwheel",
  project: { key: "CART", name: "Cartwheel Commerce", description: "Second sample company for Clearance: an online store going into Black Friday." },
  space: { key: "CART", name: "Cartwheel Commerce", description: "Release decisions for Cartwheel Commerce." },
  components: ["storefront", "search", "checkout", "gift-cards"],
  versions: [
    {
      name: "4.0 Black Friday",
      releaseDate: "2026-11-26",
      description: "Deals page, search ranking for deals, and the cart drawer. Lands inside the peak-season freeze.",
    },
    {
      name: "3.9.2 Search hotfix",
      releaseDate: "2026-11-20",
      description: "Fixes the facet-query timeouts behind the open sev-1. Blocked by the very incident it fixes.",
    },
    {
      name: "4.1 Holiday gift cards",
      releaseDate: "2026-12-09",
      description: "Gift cards with balance checks, and a gift card step in checkout.",
    },
  ],
  issues: [
    { summary: "Search ranking for deals", version: "4.0 Black Friday", status: "indeterminate", priority: "Highest", assignee: ME, components: ["search"] },
    { summary: "Deals landing page", version: "4.0 Black Friday", status: "done", priority: "High", assignee: ME, components: ["storefront"] },
    { summary: "Countdown banner on the deals page", version: "4.0 Black Friday", status: "todo", priority: "Medium", assignee: ME, components: ["storefront"] },
    { summary: "Cart drawer redesign", version: "4.0 Black Friday", status: "indeterminate", priority: "Medium", assignee: ME, components: ["checkout"] },
    { summary: "On-call handover for Black Friday", version: "4.0 Black Friday", status: "todo", priority: "Medium", assignee: ME, components: ["storefront"], labels: ["ack-oncall"] },
    { summary: "Load test the deals page at five times normal traffic", version: "4.0 Black Friday", status: "todo", priority: "High", assignee: null, components: ["storefront"] },
    { summary: "Fix facet query timeouts in search", version: "3.9.2 Search hotfix", status: "indeterminate", priority: "High", assignee: ME, components: ["search"] },
    { summary: "Alarm on slow facet queries", version: "3.9.2 Search hotfix", status: "done", priority: "Medium", assignee: ME, components: ["search"] },
    { summary: "Gift card balance check", version: "4.1 Holiday gift cards", status: "indeterminate", priority: "High", assignee: ME, components: ["gift-cards"] },
    { summary: "Gift card step in checkout", version: "4.1 Holiday gift cards", status: "todo", priority: "Medium", assignee: ME, components: ["checkout"] },
    { summary: "Fraud rules for gift card redemption", version: "4.1 Holiday gift cards", status: "todo", priority: "Medium", assignee: null, components: ["gift-cards"] },
    { summary: "Search is timing out on facet queries", type: "Incident", status: "indeterminate", priority: "Highest", assignee: ME, components: ["search"], labels: ["sev-1"] },
    { summary: "Checkout brownout under the October load test", type: "Incident", status: "done", priority: "High", assignee: ME, components: ["checkout"], labels: ["sev-2"] },
  ],
  links: [{ blocked: "Countdown banner on the deals page", by: "Search ranking for deals" }],
  pages: [
    {
      title: "Peak-season change freeze, 23–30 Nov 2026",
      label: "freeze",
      freeze: {
        intro: "Black Friday through Cyber Monday. Storefront, search, and checkout changes stay out of production while peak traffic runs.",
        params: {
          kind: "freeze",
          start: "2026-11-23",
          end: "2026-11-30",
          components: "storefront, search, checkout",
          versions: "",
          owner: ME,
          status: "accepted",
          note: "Peak season. Only fixes for open incidents ship, and only with a written waiver from the freeze owner.",
        },
        outro: "Hotfixes for an open incident can ship with a waiver from the freeze owner on the release desk.",
      },
    },
    {
      title: "Black Friday search ranking sign-off",
      label: "decision",
      body: "<p>Merchandising approved the deal-first search ranking for 4.0 Black Friday. It touches search only.</p><p>Approved by Ana Costa.</p>",
    },
    {
      title: "Payment flows stay put during peak",
      label: "decision",
      body: "<p>Checkout and payment flows must not change while peak-season traffic runs. 4.1 Holiday gift cards can only ship once its checkout step is out of the release, or the owner signs it off.</p><p>Owner: Marcus Bell.</p>",
    },
  ],
};

// A real project, not a sample: IntelliBuy (github.com/adrshDevs/IntelliBuy), for testing Clearance end to
// end with its own repo, CI, and people. Seeded only when named: `scripts/seed-site.mjs intellibuy`.
const INTELLIBUY = {
  id: "intellibuy",
  project: { key: "IBUY", name: "IntelliBuy", description: "Visual product reviewer: React (Vite) frontend, FastAPI backend, Google Gemini analysis. github.com/adrshDevs/IntelliBuy" },
  space: { key: "IBUY", name: "IntelliBuy", description: "Release decisions for IntelliBuy." },
  components: ["web-app", "api", "gemini-analysis", "price-history"],
  versions: [
    {
      name: "1.2 Price alerts",
      releaseDate: "2026-12-18",
      description: "Price-drop alerts on saved products, a 12-month price chart, and the Gemini 2.5 prompt migration.",
    },
    {
      name: "1.1.1 Upload fix",
      releaseDate: "2026-12-12",
      description: "HEIC photos from iPhones fail to upload. Touches web-app only.",
    },
  ],
  issues: [
    { summary: "Price-drop alerts on saved products", version: "1.2 Price alerts", status: "indeterminate", priority: "High", assignee: ME, components: ["price-history", "api"] },
    { summary: "12-month price history chart", version: "1.2 Price alerts", status: "done", priority: "Medium", assignee: ME, components: ["web-app", "price-history"] },
    { summary: "Migrate the analysis prompt to Gemini 2.5", version: "1.2 Price alerts", status: "indeterminate", priority: "Highest", assignee: ME, components: ["gemini-analysis"] },
    { summary: "Email digest for price alerts", version: "1.2 Price alerts", status: "todo", priority: "Medium", assignee: ME, components: ["api"] },
    { summary: "Rate-limit the /analyze endpoint per user", version: "1.2 Price alerts", status: "todo", priority: "High", assignee: null, components: ["api"], labels: ["security-review"] },
    { summary: "Review-authenticity score uses the new schema", version: "1.2 Price alerts", status: "done", priority: "Medium", assignee: ME, components: ["gemini-analysis"] },
    { summary: "Accept HEIC photos on upload", version: "1.1.1 Upload fix", status: "done", priority: "High", assignee: ME, components: ["web-app"] },
    { summary: "Show a clear error when an upload is too large", version: "1.1.1 Upload fix", status: "done", priority: "Medium", assignee: ME, components: ["web-app"] },
    { summary: "Gemini API returns 429 under load and analyses fail", type: "Incident", status: "indeterminate", priority: "Highest", assignee: ME, components: ["gemini-analysis"], labels: ["sev-1"] },
    { summary: "Retailer price scrape returned stale prices", type: "Incident", status: "done", priority: "High", assignee: ME, components: ["price-history"], labels: ["sev-2"] },
  ],
  links: [{ blocked: "Email digest for price alerts", by: "Price-drop alerts on saved products" }],
  pages: [
    {
      title: "API change freeze during the Gemini quota review, 15–19 Dec 2026",
      label: "freeze",
      freeze: {
        intro: "Google is reviewing our Gemini quota. Until it is raised, no changes to the API or the Gemini analysis go to production.",
        params: {
          kind: "freeze",
          start: "2026-12-15",
          end: "2026-12-19",
          components: "api, gemini-analysis",
          versions: "",
          owner: ME,
          status: "accepted",
          note: "Only fixes for the open 429 incident ship, and only with a written waiver from the freeze owner.",
        },
        outro: "The web-app can ship as normal. Ask the freeze owner on the release desk for anything else.",
      },
    },
    {
      title: "Price history uses cached retailer data",
      label: "decision",
      body: "<p>Accepted. The 12-month price chart in 1.2 Price alerts reads cached retailer prices refreshed every 6 hours, not live scrapes. It touches price-history only.</p><p>Owner: Adarsh Kumar.</p>",
    },
  ],
};

const COMPANIES = [NORTHWIND, CARTWHEEL];
const ALL = [...COMPANIES, INTELLIBUY];

const base = `https://${site.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
const auth = `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`;

async function call(method, path, body, { allow404 = false } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { Authorization: auth, Accept: "application/json", "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (allow404 && response.status === 404) return null;
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} failed (${response.status}): ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

function step(message) {
  console.log(`• ${message}`);
}

async function ensureProject(company, me) {
  const { project } = company;
  const existing = await call("GET", `/rest/api/3/project/${project.key}`, undefined, { allow404: true });
  if (existing) {
    step(`Project ${project.key} exists`);
    return existing;
  }
  await call("POST", "/rest/api/3/project", {
    key: project.key,
    name: project.name,
    projectTypeKey: "software",
    projectTemplateKey: "com.pyxis.greenhopper.jira:gh-simplified-scrum-classic",
    leadAccountId: me.accountId,
    assigneeType: "UNASSIGNED",
    description: project.description,
  });
  step(`Created project ${project.key}`);
  return call("GET", `/rest/api/3/project/${project.key}`);
}

async function ensurePriority(name, color, icon) {
  const priorities = await call("GET", "/rest/api/3/priority");
  const found = priorities.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (found) return found;
  const created = await call("POST", "/rest/api/3/priority", {
    name,
    statusColor: color,
    iconUrl: icon,
    description: "Must be fixed before the release ships.",
  });
  step(`Created priority ${name}`);
  return { id: created.id, name };
}

async function ensurePriorityInScheme(project, priority) {
  const schemes = await call("GET", `/rest/api/3/priorityscheme?projectId=${project.id}&expand=priorities`);
  const scheme = schemes.values?.[0];
  if (!scheme) return;
  const ids = (scheme.priorities?.values ?? []).map((item) => String(item.id));
  if (ids.includes(String(priority.id))) return;
  await call("PUT", `/rest/api/3/priorityscheme/${scheme.id}`, {
    priorities: { add: { ids: [Number(priority.id)] } },
  });
  step(`Added ${priority.name} to priority scheme ${scheme.name}`);
}

async function ensureIncidentType(project) {
  const types = await call("GET", "/rest/api/3/issuetype");
  let incident = types.find((item) => item.name === "Incident" && !item.scope);
  if (!incident) {
    incident = await call("POST", "/rest/api/3/issuetype", {
      name: "Incident",
      description: "Something broken in production.",
      hierarchyLevel: 0,
    });
    step("Created issue type Incident");
  }
  const mapping = await call("GET", `/rest/api/3/issuetypescheme/project?projectId=${project.id}`);
  const scheme = mapping.values?.[0]?.issueTypeScheme;
  if (!scheme) throw new Error(`No issue type scheme found for ${project.key}.`);
  const items = await call("GET", `/rest/api/3/issuetypescheme/mapping?issueTypeSchemeId=${scheme.id}&maxResults=100`);
  const inScheme = (items.values ?? []).some((item) => String(item.issueTypeId) === String(incident.id));
  if (!inScheme) {
    await call("PUT", `/rest/api/3/issuetypescheme/${scheme.id}/issuetype`, { issueTypeIds: [String(incident.id)] });
    step(`Added Incident to ${scheme.name}`);
  }
  return incident;
}

async function ensureComponents(company) {
  const existing = await call("GET", `/rest/api/3/project/${company.project.key}/components`);
  for (const name of company.components) {
    if (existing.some((item) => item.name === name)) continue;
    await call("POST", "/rest/api/3/component", { name, project: company.project.key });
    step(`Created component ${name}`);
  }
}

async function ensureVersions(company, project) {
  const existing = await call("GET", `/rest/api/3/project/${company.project.key}/versions`);
  const byName = new Map(existing.map((item) => [item.name, item]));
  for (const version of company.versions) {
    if (byName.has(version.name)) continue;
    const created = await call("POST", "/rest/api/3/version", {
      ...version,
      projectId: Number(project.id),
      released: false,
    });
    byName.set(version.name, created);
    step(`Created version ${version.name}`);
  }
  return byName;
}

async function projectIssues(projectKey) {
  const found = new Map();
  let nextPageToken;
  do {
    const page = await call("POST", "/rest/api/3/search/jql", {
      jql: `project = ${projectKey}`,
      fields: ["summary", "assignee", "status"],
      maxResults: 100,
      nextPageToken,
    });
    for (const issue of page.issues ?? []) found.set(issue.fields.summary, issue);
    nextPageToken = page.isLast ? undefined : page.nextPageToken;
  } while (nextPageToken);
  return found;
}

async function moveTo(key, category) {
  if (category === "todo") return;
  const route = category === "done" ? ["indeterminate", "done"] : ["indeterminate"];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const issue = await call("GET", `/rest/api/3/issue/${key}?fields=status`);
    const current = issue.fields.status.statusCategory.key;
    if (current === category) return;
    const { transitions } = await call("GET", `/rest/api/3/issue/${key}/transitions`);
    const target =
      transitions.find((item) => item.to.statusCategory.key === category) ??
      transitions.find((item) => route.includes(item.to.statusCategory.key) && item.to.statusCategory.key !== current);
    if (!target) throw new Error(`No transition from ${current} toward ${category} on ${key}.`);
    await call("POST", `/rest/api/3/issue/${key}/transitions`, { transition: { id: target.id } });
  }
}

async function ensureIssues(company, me, project, versions, incidentType) {
  const meta = await call("GET", `/rest/api/3/issuetype/project?projectId=${project.id}`);
  const task = meta.find((item) => item.name === "Task") ?? meta.find((item) => item.name === "Story");
  if (!task) throw new Error(`${company.project.key} has no Task or Story issue type.`);
  const existing = await projectIssues(company.project.key);
  const keys = {};
  for (const spec of company.issues) {
    let issue = existing.get(spec.summary);
    if (!issue) {
      const fields = {
        project: { key: company.project.key },
        summary: spec.summary,
        issuetype: { id: String(spec.type === "Incident" ? incidentType.id : task.id) },
        priority: { name: spec.priority },
        components: spec.components.map((name) => ({ name })),
        labels: spec.labels ?? [],
      };
      if (spec.version) fields.fixVersions = [{ id: String(versions.get(spec.version).id) }];
      if (spec.assignee === ME) fields.assignee = { accountId: me.accountId };
      const created = await call("POST", "/rest/api/3/issue", { fields });
      issue = { key: created.key, fields: { assignee: spec.assignee === ME ? me : null } };
      step(`Created ${created.key} ${spec.summary}`);
    }
    if (spec.assignee === null) {
      const current = await call("GET", `/rest/api/3/issue/${issue.key}?fields=assignee`);
      if (current.fields.assignee) await call("PUT", `/rest/api/3/issue/${issue.key}/assignee`, { accountId: null });
    }
    await moveTo(issue.key, spec.status);
    keys[spec.summary] = issue.key;
  }
  return keys;
}

// On the blocked work item, Jira lists the link with `inwardIssue` set to the blocker and the
// type's inward text ("is blocked by"). The engine reads exactly that, so the seed checks it.
function blockerLinks(issue, blockerKey) {
  return (issue.fields.issuelinks ?? []).filter(
    (link) => link.inwardIssue?.key === blockerKey || link.outwardIssue?.key === blockerKey,
  );
}

async function ensureLinks(company, keys) {
  for (const link of company.links) {
    const blocked = keys[link.blocked];
    const blocker = keys[link.by];
    const read = () => call("GET", `/rest/api/3/issue/${blocked}?fields=issuelinks`);
    let issue = await read();
    const correct = () =>
      blockerLinks(issue, blocker).some((item) => item.inwardIssue?.key === blocker && /blocked by/i.test(item.type?.inward ?? ""));
    if (correct()) {
      step(`${blocked} is blocked by ${blocker}`);
      continue;
    }
    for (const stale of blockerLinks(issue, blocker)) await call("DELETE", `/rest/api/3/issueLink/${stale.id}`);
    await call("POST", "/rest/api/3/issueLink", {
      type: { name: "Blocks" },
      inwardIssue: { key: blocked },
      outwardIssue: { key: blocker },
    });
    issue = await read();
    if (!correct()) {
      for (const stale of blockerLinks(issue, blocker)) await call("DELETE", `/rest/api/3/issueLink/${stale.id}`);
      await call("POST", "/rest/api/3/issueLink", {
        type: { name: "Blocks" },
        inwardIssue: { key: blocker },
        outwardIssue: { key: blocked },
      });
      issue = await read();
    }
    if (!correct()) throw new Error(`Could not link ${blocked} as blocked by ${blocker}.`);
    step(`Linked ${blocked} as blocked by ${blocker}`);
  }
}

async function ensureSpace(company) {
  const { space } = company;
  const existing = await call("GET", `/wiki/rest/api/space/${space.key}`, undefined, { allow404: true });
  if (existing) {
    step(`Confluence space ${space.key} exists`);
    return;
  }
  await call("POST", "/wiki/rest/api/space", {
    key: space.key,
    name: space.name,
    description: { plain: { value: space.description, representation: "plain" } },
  });
  step(`Created Confluence space ${space.key}`);
}

function paragraph(text) {
  return { type: "paragraph", content: [{ type: "text", text }] };
}

function freezeDocument(freeze, me) {
  const guestParams = Object.fromEntries(
    Object.entries(freeze.params)
      .map(([key, value]) => [key, value === ME ? me.accountId : value])
      .filter(([, value]) => value !== ""),
  );
  const extensionKey = `${APP_ID}/${ENVIRONMENT_ID}/static/clearance-freeze`;
  return {
    type: "doc",
    version: 1,
    content: [
      paragraph(freeze.intro),
      {
        type: "extension",
        attrs: {
          extensionType: "com.atlassian.ecosystem",
          extensionKey,
          text: "Clearance freeze",
          layout: "default",
          localId: randomUUID(),
          parameters: {
            localId: randomUUID(),
            extensionId: `ari:cloud:ecosystem::extension/${extensionKey}`,
            extensionTitle: "Clearance freeze",
            layout: "default",
            forgeEnvironment: ENVIRONMENT.toUpperCase(),
            render: "native",
            guestParams,
          },
        },
      },
      paragraph(freeze.outro),
    ],
  };
}

async function spaceId(key) {
  const found = await call("GET", `/wiki/api/v2/spaces?keys=${encodeURIComponent(key)}`);
  const id = found.results?.[0]?.id;
  if (!id) throw new Error(`Confluence space ${key} has no id yet.`);
  return id;
}

async function ensurePages(company, me) {
  for (const page of company.pages) {
    const query = new URLSearchParams({ spaceKey: company.space.key, title: page.title, type: "page", expand: "body.storage,version" });
    const found = await call("GET", `/wiki/rest/api/content?${query}`);
    const current = found.results?.[0];
    let id = current?.id;
    if (page.freeze) {
      const body = { representation: "atlas_doc_format", value: JSON.stringify(freezeDocument(page.freeze, me)) };
      const stale = current && !current.body?.storage?.value?.includes(`/${ENVIRONMENT_ID}/static/clearance-freeze`);
      if (stale) {
        await call("PUT", `/wiki/api/v2/pages/${id}`, {
          id,
          status: "current",
          title: page.title,
          body,
          version: { number: current.version.number + 1, message: "Clearance freeze block" },
        });
        step(`Updated page “${page.title}” with a Clearance freeze block`);
      }
      if (!id) {
        const created = await call("POST", "/wiki/api/v2/pages", {
          spaceId: await spaceId(company.space.key),
          status: "current",
          title: page.title,
          body,
        });
        id = created.id;
        step(`Created page “${page.title}” with a Clearance freeze block`);
      }
    } else {
      if (current && current.body?.storage?.value !== page.body) {
        await call("PUT", `/wiki/rest/api/content/${id}`, {
          type: "page",
          title: page.title,
          version: { number: current.version.number + 1 },
          body: { storage: { value: page.body, representation: "storage" } },
        });
        step(`Updated page “${page.title}”`);
      }
      if (!id) {
        const created = await call("POST", "/wiki/rest/api/content", {
          type: "page",
          title: page.title,
          space: { key: company.space.key },
          body: { storage: { value: page.body, representation: "storage" } },
        });
        id = created.id;
        step(`Created page “${page.title}”`);
      }
    }
    await call("POST", `/wiki/rest/api/content/${id}/label`, [{ prefix: "global", name: page.label }]);
  }
}

async function seed(company, me, critical) {
  console.log(`\n${company.project.name} (${company.project.key})`);
  const project = await ensureProject(company, me);
  await ensurePriorityInScheme(project, critical);
  const incidentType = await ensureIncidentType(project);
  await ensureComponents(company);
  const versions = await ensureVersions(company, project);
  const keys = await ensureIssues(company, me, project, versions, incidentType);
  await ensureLinks(company, keys);
  await ensureSpace(company);
  await ensurePages(company, me);
  console.log("  Work items:");
  for (const [summary, key] of Object.entries(keys)) console.log(`    ${key}  ${summary}`);
  console.log(`  Open ${base}/jira/software/c/projects/${company.project.key} and choose Clearance in the project sidebar.`);
}

const wanted = process.argv.slice(2).map((item) => item.toLowerCase());
const chosen = wanted.length === 0 ? COMPANIES : ALL.filter((company) => wanted.includes(company.id) || wanted.includes(company.project.key.toLowerCase()));
if (chosen.length === 0) {
  console.error(`Choose from: ${ALL.map((company) => company.id).join(", ")}.`);
  process.exit(1);
}

const me = await call("GET", "/rest/api/3/myself");
step(`Signed in as ${me.displayName}`);
const critical = await ensurePriority("Critical", "#de350b", "/images/icons/priorities/critical.svg");
for (const company of chosen) await seed(company, me, critical);
