import type { Decision, Goal, Incident, Issue, PastMiss, Person, Snapshot } from "./types";

export const SAMPLED_AT = "2026-11-11T16:20:00+05:30";

const priya: Person = { name: "Priya Shah", role: "Finance ops" };
const arun: Person = { name: "Arun Mehta", role: "Payments" };
const anika: Person = { name: "Anika Rao", role: "Security" };
const dev: Person = { name: "Dev Patel", role: "On-call" };
const leah: Person = { name: "Leah Okonkwo", role: "Support" };
const rohan: Person = { name: "Rohan Iyer", role: "Engineering manager" };
const kabir: Person = { name: "Kabir Das", role: "Checkout" };
const maya: Person = { name: "Maya Chen", role: "Design" };

const project = {
  key: "PAY",
  name: "Northwind Payments",
  lead: rohan,
};

function issue(partial: Pick<Issue, "key" | "summary"> & Partial<Issue>): Issue {
  return {
    type: "Story",
    statusCategory: "indeterminate",
    statusName: "In progress",
    priority: "Medium",
    assignee: null,
    components: [],
    labels: [],
    created: "2026-10-02T10:00:00+05:30",
    goalIds: [],
    blockedBy: [],
    ...partial,
  };
}

const freeze = {
  id: "dec-freeze",
  title: "Gateway freeze, 9–15 Nov",
  owner: priya,
  status: "accepted" as const,
  summary:
    "Do not ship payment-gateway changes from 9 Nov through 15 Nov 2026. Income-tax filing week. Waivers in writing from Priya Shah only.",
  kind: "freeze" as const,
  window: { start: "2026-11-09", end: "2026-11-15" },
  appliesToComponents: ["payment-gateway"],
  source: "confluence" as const,
};

const incident = {
  key: "INC-88",
  summary: "Capture retries are stacking on the gateway",
  severity: "sev-2" as const,
  status: "open" as const,
  components: ["payment-gateway"],
  openedAt: "2026-11-10T09:40:00+05:30",
  commander: dev,
  inRelease: false,
};

const goal = {
  id: "g1",
  title: "Cut failed captures below 1.2%",
  status: "on-track" as const,
  owner: rohan,
};

const past = {
  id: "miss-2025",
  title: "Filing-week retry storm",
  when: "2025-11-12",
  components: ["payment-gateway"],
  summary: "A retry change during filing week doubled capture latency for six hours.",
};

const filingWeek: Snapshot = {
  generatedAt: SAMPLED_AT,
  project,
  release: {
    id: "rel-24",
    name: "2.4 Filing week",
    releaseDate: "2026-11-13",
    released: false,
    description: "UPI capture retries, scheduled across the filing-week freeze.",
  },
  issues: [
    issue({
      key: "PAY-201",
      summary: "Idempotent capture keys",
      statusCategory: "done",
      statusName: "Done",
      priority: "High",
      assignee: arun,
      components: ["payment-gateway"],
      goalIds: ["g1"],
      created: "2026-10-02T10:00:00+05:30",
    }),
    issue({
      key: "PAY-214",
      summary: "Retry failed UPI captures",
      statusCategory: "indeterminate",
      statusName: "In Review",
      priority: "Critical",
      assignee: arun,
      components: ["payment-gateway"],
      goalIds: ["g1"],
      created: "2026-10-12T11:00:00+05:30",
    }),
    issue({
      key: "PAY-219",
      summary: "Dashboard copy for the retry state",
      statusCategory: "done",
      statusName: "Done",
      priority: "Low",
      assignee: leah,
      components: ["checkout"],
      created: "2026-10-18T11:00:00+05:30",
    }),
    issue({
      key: "PAY-221",
      summary: "Alert when retries are exhausted",
      statusCategory: "done",
      statusName: "Done",
      priority: "Medium",
      assignee: dev,
      components: ["payment-gateway"],
      goalIds: ["g1"],
      created: "2026-10-20T11:00:00+05:30",
    }),
    issue({
      key: "PAY-228",
      summary: "Festival banner on checkout",
      statusCategory: "todo",
      statusName: "To Do",
      priority: "Medium",
      assignee: kabir,
      components: ["checkout"],
      created: "2026-11-10T18:05:00+05:30",
    }),
    issue({
      key: "PAY-230",
      summary: "Security review of the retry backoff",
      statusCategory: "indeterminate",
      statusName: "In Progress",
      priority: "High",
      assignee: null,
      components: ["payment-gateway"],
      labels: ["security-review"],
      goalIds: ["g1"],
      created: "2026-11-03T11:00:00+05:30",
    }),
  ],
  decisions: [freeze],
  incidents: [incident],
  goals: [goal],
  pullRequests: [
    {
      id: "pr-214",
      title: "Retry UPI captures with a capped backoff",
      issueKey: "PAY-214",
      status: "open",
      author: arun,
      reviewers: [dev],
    },
    {
      id: "pr-228",
      title: "Festival banner on the checkout header",
      issueKey: "PAY-228",
      status: "changes-requested",
      author: kabir,
      reviewers: [maya],
    },
  ],
  acknowledgements: [
    { role: "Security", person: anika, status: "asked", issueKeys: ["PAY-230"] },
    { role: "On-call", person: dev, status: "acknowledged", issueKeys: [] },
    { role: "Support", person: leah, status: "acknowledged", issueKeys: [] },
  ],
  history: [past],
  ci: {
    status: "green",
    pipeline: "payments-release",
    detail: "Build 4811 passed on main.",
  },
};

const ledgerPatch: Snapshot = {
  generatedAt: SAMPLED_AT,
  project,
  release: {
    id: "rel-231",
    name: "2.3.1 Ledger patch",
    releaseDate: "2026-11-11",
    released: false,
    description: "Checksums on refund rows. Does not touch the gateway.",
  },
  issues: [
    issue({
      key: "PAY-198",
      summary: "Write checksums on refund rows",
      statusCategory: "done",
      statusName: "Done",
      priority: "High",
      assignee: arun,
      components: ["ledger-writer"],
      goalIds: ["g1"],
      created: "2026-10-20T11:00:00+05:30",
    }),
  ],
  decisions: [
    freeze,
    {
      id: "dec-checksum",
      title: "Hotfix path for ledger checksum",
      owner: rohan,
      status: "accepted",
      summary: "The checksum-on-refund patch may ship without a full release review.",
      kind: "approval",
      appliesToComponents: ["ledger-writer"],
      source: "confluence",
    },
  ],
  incidents: [incident],
  goals: [goal],
  pullRequests: [
    {
      id: "pr-198",
      title: "Checksum refund rows before commit",
      issueKey: "PAY-198",
      status: "merged",
      author: arun,
      reviewers: [dev],
    },
  ],
  acknowledgements: [
    { role: "Security", person: anika, status: "acknowledged", issueKeys: [] },
    { role: "On-call", person: dev, status: "acknowledged", issueKeys: [] },
    { role: "Support", person: leah, status: "acknowledged", issueKeys: [] },
  ],
  history: [past],
  ci: {
    status: "green",
    pipeline: "payments-release",
    detail: "Build 4802 passed on the patch branch.",
  },
};

const checkout: Snapshot = {
  generatedAt: SAMPLED_AT,
  project,
  release: {
    id: "rel-25",
    name: "2.5 Checkout refresh",
    releaseDate: "2026-12-02",
    released: false,
    description: "Type, spacing, and the promo field. Design has not accepted it.",
  },
  issues: [
    issue({
      key: "PAY-310",
      summary: "Checkout type scale",
      statusCategory: "todo",
      statusName: "To Do",
      assignee: null,
      components: ["checkout"],
      created: "2026-10-28T11:00:00+05:30",
    }),
    issue({
      key: "PAY-314",
      summary: "Basket summary spacing",
      statusCategory: "indeterminate",
      statusName: "In Progress",
      assignee: maya,
      components: ["checkout"],
      created: "2026-11-01T11:00:00+05:30",
    }),
    issue({
      key: "PAY-318",
      summary: "Promo code field",
      statusCategory: "todo",
      statusName: "To Do",
      assignee: null,
      components: ["checkout"],
      created: "2026-11-08T11:00:00+05:30",
    }),
  ],
  decisions: [
    freeze,
    {
      id: "dec-visual",
      title: "Checkout refresh visual language",
      owner: maya,
      status: "proposed",
      summary: "Proposed only. Do not ship the new type scale until design accepts it.",
      kind: "note",
      appliesToComponents: ["checkout"],
      source: "confluence",
    },
  ],
  incidents: [incident],
  goals: [goal],
  pullRequests: [],
  acknowledgements: [],
  history: [past],
  ci: {
    status: "green",
    pipeline: "checkout-release",
    detail: "Build 220 passed on main.",
  },
};

export const sampleSnapshots: Snapshot[] = [filingWeek, ledgerPatch, checkout];

export const CART_SAMPLED_AT = "2026-11-20T09:30:00-05:00";

const lena: Person = { name: "Lena Ortiz", role: "VP Engineering" };
const sam: Person = { name: "Sam Whitfield", role: "Search lead" };
const marcus: Person = { name: "Marcus Bell", role: "Payments lead" };
const ana: Person = { name: "Ana Costa", role: "Merchandising" };
const jo: Person = { name: "Jo Park", role: "On-call" };
const tomas: Person = { name: "Tomás Reyes", role: "Storefront" };
const nadia: Person = { name: "Nadia Haddad", role: "Checkout" };

const cartwheel = {
  key: "CART",
  name: "Cartwheel Commerce",
  lead: lena,
};

const peakFreeze: Decision = {
  id: "cart-freeze",
  title: "Peak-season change freeze, 23–30 Nov 2026",
  owner: lena,
  status: "accepted",
  summary:
    "Black Friday through Cyber Monday. Storefront, search, and checkout changes stay out of production. Only fixes for open incidents ship, with a written waiver from Lena Ortiz.",
  kind: "freeze",
  window: { start: "2026-11-23", end: "2026-11-30" },
  appliesToComponents: ["storefront", "search", "checkout"],
  source: "confluence",
};

const searchIncident: Incident = {
  key: "CART-150",
  summary: "Search is timing out on facet queries",
  severity: "sev-1",
  status: "open",
  components: ["search"],
  openedAt: "2026-11-19T21:10:00-05:00",
  commander: sam,
  inRelease: false,
};

const peakGoal: Goal = {
  id: "g-peak",
  title: "Hold conversion above 3.1% through peak week",
  status: "on-track",
  owner: lena,
};

const brownout: PastMiss = {
  id: "cart-brownout",
  title: "Checkout brownout under the October load test",
  when: "2026-10-14",
  components: ["checkout"],
  summary: "The cart service shed requests at three times normal traffic for forty minutes.",
};

const blackFriday: Snapshot = {
  generatedAt: CART_SAMPLED_AT,
  project: cartwheel,
  release: {
    id: "rel-40",
    name: "4.0 Black Friday",
    releaseDate: "2026-11-26",
    released: false,
    description: "Deals page, deal-first search ranking, and the cart drawer. Lands inside the peak-season freeze.",
  },
  issues: [
    issue({
      key: "CART-141",
      summary: "Search ranking for deals",
      statusName: "In Progress",
      priority: "Blocker",
      assignee: sam,
      components: ["search"],
      goalIds: ["g-peak"],
      created: "2026-10-26T10:00:00-05:00",
    }),
    issue({
      key: "CART-142",
      summary: "Deals landing page",
      statusCategory: "done",
      statusName: "Done",
      priority: "High",
      assignee: tomas,
      components: ["storefront"],
      goalIds: ["g-peak"],
      created: "2026-10-20T10:00:00-05:00",
    }),
    issue({
      key: "CART-143",
      summary: "Countdown banner on the deals page",
      statusCategory: "todo",
      statusName: "To Do",
      assignee: tomas,
      components: ["storefront"],
      goalIds: ["g-peak"],
      blockedBy: [{ key: "CART-141", summary: "Search ranking for deals", done: false }],
      created: "2026-10-29T10:00:00-05:00",
    }),
    issue({
      key: "CART-144",
      summary: "Cart drawer redesign",
      statusName: "In Review",
      assignee: nadia,
      components: ["checkout"],
      goalIds: ["g-peak"],
      created: "2026-10-22T10:00:00-05:00",
    }),
    issue({
      key: "CART-145",
      summary: "On-call handover for Black Friday",
      statusCategory: "todo",
      statusName: "To Do",
      assignee: jo,
      components: ["storefront"],
      labels: ["ack-oncall"],
      goalIds: ["g-peak"],
      created: "2026-11-02T10:00:00-05:00",
    }),
    issue({
      key: "CART-146",
      summary: "Load test the deals page at five times normal traffic",
      statusCategory: "todo",
      statusName: "To Do",
      priority: "High",
      assignee: null,
      components: ["storefront"],
      goalIds: ["g-peak"],
      created: "2026-11-04T10:00:00-05:00",
    }),
  ],
  decisions: [
    peakFreeze,
    {
      id: "cart-ranking",
      title: "Black Friday search ranking sign-off",
      owner: ana,
      status: "accepted",
      summary: "Merchandising approved the deal-first search ranking for 4.0 Black Friday.",
      kind: "approval",
      appliesToComponents: ["search"],
      source: "confluence",
    },
  ],
  incidents: [searchIncident],
  goals: [peakGoal],
  pullRequests: [
    {
      id: "pr-141",
      title: "Rank deals first for sale-tagged queries",
      issueKey: "CART-141",
      status: "open",
      author: sam,
      reviewers: [ana],
    },
    {
      id: "pr-144",
      title: "Cart drawer with saved-for-later",
      issueKey: "CART-144",
      status: "changes-requested",
      author: nadia,
      reviewers: [marcus],
    },
  ],
  acknowledgements: [{ role: "On-call", person: jo, status: "asked", issueKeys: ["CART-145"] }],
  history: [brownout],
  ci: {
    status: "green",
    pipeline: "storefront-release",
    detail: "Build 7712 passed on main.",
  },
};

const searchHotfix: Snapshot = {
  generatedAt: CART_SAMPLED_AT,
  project: cartwheel,
  release: {
    id: "rel-392",
    name: "3.9.2 Search hotfix",
    releaseDate: "2026-11-20",
    released: false,
    description: "Fixes the facet-query timeouts behind CART-150. The incident it fixes is the only thing holding it.",
  },
  issues: [
    issue({
      key: "CART-147",
      summary: "Fix facet query timeouts in search",
      statusName: "In Review",
      priority: "High",
      assignee: sam,
      components: ["search"],
      goalIds: ["g-peak"],
      created: "2026-11-17T08:00:00-05:00",
    }),
    issue({
      key: "CART-148",
      summary: "Alarm on slow facet queries",
      statusCategory: "done",
      statusName: "Done",
      assignee: jo,
      components: ["search"],
      goalIds: ["g-peak"],
      created: "2026-11-17T09:00:00-05:00",
    }),
  ],
  decisions: [peakFreeze],
  incidents: [searchIncident],
  goals: [peakGoal],
  pullRequests: [
    {
      id: "pr-147",
      title: "Cap facet fan-out and add a query timeout",
      issueKey: "CART-147",
      status: "merged",
      author: sam,
      reviewers: [jo],
    },
  ],
  acknowledgements: [{ role: "On-call", person: jo, status: "acknowledged", issueKeys: [] }],
  history: [],
  ci: {
    status: "green",
    pipeline: "search-hotfix",
    detail: "Build 7720 passed on the hotfix branch.",
  },
};

const giftCards: Snapshot = {
  generatedAt: CART_SAMPLED_AT,
  project: cartwheel,
  release: {
    id: "rel-41",
    name: "4.1 Holiday gift cards",
    releaseDate: "2026-12-09",
    released: false,
    description: "Gift cards with balance checks, and a gift card step in checkout.",
  },
  issues: [
    issue({
      key: "CART-160",
      summary: "Gift card balance check",
      statusName: "In Progress",
      priority: "High",
      assignee: nadia,
      components: ["gift-cards"],
      created: "2026-11-05T10:00:00-05:00",
    }),
    issue({
      key: "CART-161",
      summary: "Gift card step in checkout",
      statusCategory: "todo",
      statusName: "To Do",
      assignee: nadia,
      components: ["checkout"],
      created: "2026-11-06T10:00:00-05:00",
    }),
    issue({
      key: "CART-162",
      summary: "Fraud rules for gift card redemption",
      statusCategory: "todo",
      statusName: "To Do",
      assignee: null,
      components: ["gift-cards"],
      created: "2026-11-09T10:00:00-05:00",
    }),
  ],
  decisions: [
    peakFreeze,
    {
      id: "cart-payments",
      title: "Payment flows stay put during peak",
      owner: marcus,
      status: "accepted",
      summary: "Checkout and payment flows must not change while peak-season traffic runs.",
      kind: "constraint",
      appliesToComponents: ["checkout"],
      source: "confluence",
    },
  ],
  incidents: [searchIncident],
  goals: [],
  pullRequests: [],
  acknowledgements: [],
  history: [brownout],
  ci: {
    status: "green",
    pipeline: "storefront-release",
    detail: "Build 7712 passed on main.",
  },
};

export const cartwheelSnapshots: Snapshot[] = [blackFriday, searchHotfix, giftCards];

export const sampleCompanies = [
  {
    id: "northwind",
    name: "Northwind Payments",
    pitch: "A payments team shipping UPI retries into income-tax filing week.",
    start: "Start with 2.4. The pipeline is green.",
    filingHint: "Holding the tag until Priya waives the freeze, or moving PAY-214 to 2.5.",
    questions: [
      "Are we clear to ship 2.4?",
      "Why is the freeze a no-go?",
      "What does it take to get 2.4 to clear?",
      "Compare 2.4 with the ledger patch",
      "Draft the note for the release channel",
    ],
    snapshots: sampleSnapshots,
  },
  {
    id: "cartwheel",
    name: "Cartwheel Commerce",
    pitch: "An online store shipping its Black Friday release into its own peak-season freeze.",
    start: "Start with 4.0. The pipeline is green here too.",
    filingHint: "Holding 4.0 until the freeze lifts on 1 Dec, and moving CART-141 to 4.1.",
    questions: [
      "Are we clear to ship 4.0?",
      "What does it take to get 4.0 to clear?",
      "Why is the search hotfix a no-go?",
      "Compare 4.0 with the gift cards release",
      "Draft the note for the release channel",
    ],
    snapshots: cartwheelSnapshots,
  },
] as const;

export const allSampleSnapshots: Snapshot[] = [...sampleSnapshots, ...cartwheelSnapshots];

export function snapshotById(id: string): Snapshot {
  const found = allSampleSnapshots.find((snapshot) => snapshot.release.id === id);
  if (!found) throw new Error(`Unknown release ${id}`);
  return found;
}

export function companyOf(releaseId: string) {
  return sampleCompanies.find((company) => company.snapshots.some((snapshot) => snapshot.release.id === releaseId)) ?? sampleCompanies[0];
}
