import type { Metadata } from "next";
import { Longform, Part, SiteFooter, SiteNav } from "@/components/kit";

export const metadata: Metadata = {
  title: "Privacy",
  description: "What Clearance reads, what it stores, and what it writes back, in Jira and on this website. Your data stays on your Atlassian site.",
};

const SECTIONS = [
  ["reads", "What it reads"],
  ["stores", "What it stores"],
  ["writes", "What it writes back"],
  ["ai", "AI"],
  ["website", "This website"],
  ["removing", "Removing it"],
] as const;

export default function PrivacyPage() {
  return (
    <>
      <SiteNav page="privacy" />
      <main id="top">
        <Longform
          title="Your data stays on your site"
          lead="Clearance runs on Atlassian Forge, inside your site, and keeps its records there. This website is a desk onto it: it signs you in with Atlassian, keeps no database and no analytics, and passes each request to Clearance on your site, which checks who you are first. This page says exactly what each part touches."
          toc={SECTIONS}
        >
          <Part id="reads" title="What it reads">
            <p>
              Work items, versions, components, and people in Jira, and incidents from the project and from any projects its settings name.
              Confluence pages with the labels you choose, and the spaces they sit in. Goals, pull requests, and deployments from Teamwork
              Graph, where your site has them.
            </p>
            <p>
              It reads when someone opens Clearance, in Jira or on this website, and it reads as that person, with their permissions. The freeze banner reads as the
              person looking at the page. The deploy gate reads as the admin who created its token. When someone releases a version in Jira,
              Clearance reads that version as the person who released it, to record its verdict. If a project switches on the hourly check,
              Clearance reads that project&apos;s releases due soon once an hour, as the admin who switched it on.
            </p>
            <p>
              Two reads happen as the Clearance app rather than as a person: finding the Confluence pages labelled freeze, so the banner shows
              on them, and reading the verdicts the Jira side published for the banner.
            </p>
          </Part>

          <Part id="stores" title="What it stores">
            <p>Clearance keeps its own records in Forge storage, inside Atlassian, for your site only:</p>
            <ul>
              <li>waivers, waiver requests, sign-offs, and filed decisions, with the name and account of the person who made them</li>
              <li>the activity history of each release, up to its last 200 events</li>
              <li>a summary of the last brief each release had, to show what changed since</li>
              <li>the verdict each version had when it was released, who released it, and the components it touched</li>
              <li>
                for incidents opened in a release&apos;s first week on a component it touched: the key, summary, severity, and components, on
                that release&apos;s record
              </li>
              <li>the Jira ids of the work items blocking each unreleased version, to answer clearanceBlocking()</li>
              <li>project settings</li>
              <li>
                for each CI token: its name, the projects it covers, who created it, and the release it last asked about. The token itself is
                kept only as a hash, in Forge secret storage
              </li>
              <li>
                for the hourly check, each release&apos;s last verdict, score, and blocking signals, kept for 30 days, and when the check last
                ran
              </li>
              <li>a note of who was told about which blocker each day, so nobody is told twice, kept for three days</li>
            </ul>
            <p>
              It does not copy work items or page bodies into storage, and the only incidents it keeps are the ones above. Everything else is
              read fresh every time.
            </p>
          </Part>

          <Part id="writes" title="What it writes back">
            <p>When someone asks it to, in that person&apos;s name:</p>
            <ul>
              <li>comments on Jira work items when someone asks for a waiver, answers one, asks for a sign-off, or files a decision</li>
              <li>a Confluence decision record page, when the person filing chooses to write one</li>
              <li>the label “freeze” on a page that holds a Clearance freeze block</li>
              <li>a Confluence audit page, when a Jira admin writes one</li>
            </ul>
            <p>As the Clearance app, so the parts of Clearance in Jira and Confluence can work together:</p>
            <ul>
              <li>
                a property on the Jira project for each unreleased version, with its verdict, score, headline, and which freeze and decision
                pages affect it. People who can browse the project can read it. This is why Clearance asks for permission to manage projects.
                It changes nothing else about them
              </li>
              <li>a property on each Confluence page labelled freeze, so the banner knows to show there</li>
              <li>a build on the version&apos;s work items for each deploy gate check, unless the project turns builds off</li>
              <li>the answer to clearanceBlocking(), which Jira keeps: the ids of the blocking work items</li>
            </ul>
            <p>It writes comments on its own, as the Clearance app, in three cases:</p>
            <ul>
              <li>a version is released at Hold or No-go, so the team can see it shipped against the verdict</li>
              <li>
                the deploy gate stops a build, to mention the people who can clear each blocker, once a day at most. A project can turn this
                off.
              </li>
              <li>the hourly check finds a release got worse, if the project switched the check on</li>
            </ul>
          </Part>

          <Part id="ai" title="AI">
            <p>
              No model decides a verdict. The score comes from fixed rules you can read in the docs. The Rovo agent runs inside Atlassian Rovo,
              explains the brief the rules produced, and can only file the verdict the brief already says, after you confirm it.
            </p>
            <p>
              The chat on this website is a language model served by Groq. When you ask it something, the website&apos;s server sends Groq your
              question, the last few messages, and the brief you have open: its verdict, signals, owners, sign-offs, waiver requests and recent
              activity. It never sends your Atlassian token, and Clearance on your site never talks to Groq. The chat can propose a waiver, a
              waiver request, a sign-off or filing the verdict. Nothing happens until you press Confirm, and then it goes through the same
              signed-in path as the buttons on the desk. Only signed-in people can use it. If the server has no model key, the chat answers with
              Clearance&apos;s own rules instead and nothing leaves the website.
            </p>
          </Part>

          <Part id="website" title="This website">
            <p>When you sign in with Atlassian:</p>
            <ul>
              <li>
                Atlassian gives the website an access token for your account, limited to the scopes you approve. The website seals it with
                AES-256-GCM into http-only cookies in your browser. Page scripts cannot read it, and the server stores nothing.
              </li>
              <li>
                Each request goes from the website&apos;s server to Clearance on your site, with your token and a key only the website holds.
                Clearance asks Atlassian whose token it is and whether it reaches your site, then acts as you. This check is the only call
                Clearance makes outside your site, and it goes to Atlassian.
              </li>
              <li>
                The website lists your sites and projects with the same token, so you can pick one. It does not copy them anywhere.
              </li>
              <li>Sign out removes the cookies. You can also revoke the website&apos;s access in your Atlassian account settings.</li>
            </ul>
            <p>
              The site loads no trackers. Signed out, the sample desk saves your waivers and filings in your browser&apos;s local storage and
              nowhere else; “Reset the sample” clears them. The GitHub Action you download here talks only to your own gate URL, and to
              GitHub when you ask it to post a check.
            </p>
          </Part>

          <Part id="removing" title="Removing it">
            <p>
              Withdrawing a waiver or revoking a CI token takes effect immediately. Uninstalling Clearance ends all of its access, and
              Atlassian removes its Forge storage for your site under the Forge data retention rules.
            </p>
          </Part>
        </Longform>
      </main>
      <SiteFooter page="privacy" />
    </>
  );
}
