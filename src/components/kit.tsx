import type { ReactNode } from "react";

export const INSTALL_URL = process.env.NEXT_PUBLIC_INSTALL_URL ?? "";

/* The website is the release desk: people sign in with Atlassian and work on their own site's releases.
   Clearance itself is installed once per site, by an admin, and that install is what the website talks to. */
export const PRIMARY = "Sign in with Atlassian";
export const SIGN_IN_HREF = "/api/auth/login?returnTo=/desk";
export const INSTALL_LABEL = "Add Clearance to your site";
export const INSTALL_HREF = INSTALL_URL || "/docs#install";

export function Arrow() {
  return (
    <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
      <path className="m-arrow__stem" d="M1 6h8" />
      <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
    </svg>
  );
}

function Chev() {
  return (
    <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ href, className = "nav__logo" }: { href: string; className?: string }) {
  return (
    <a className={className} href={href} aria-label="Clearance">
      <span className="mark" data-mark="arc" aria-hidden="true" />
      <span className="nav__name">Clearance</span>
    </a>
  );
}

type Page = "home" | "docs" | "privacy";

const WORDS = [
  ["gate", "Gate"],
  ["desk", "Desk"],
  ["rules", "Rules"],
  ["agent", "Chat"],
  ["start", "Get started"],
  ["faq", "Questions"],
] as const;

const DOCS_MENU = [
  {
    group: "Get started",
    links: [
      ["/docs#install", "Add it to your site", "Once, by a site admin"],
      ["/docs#web", "Sign in on the web", "Your releases, live"],
      ["/docs#gate", "Deploy gate", "Stop a build on a No-go"],
    ],
  },
  {
    group: "Reference",
    links: [
      ["/docs#scoring", "Scoring rules", "Every signal and its points"],
      ["/docs#rovo", "Rovo and MCP", "Ask the agent about a release"],
      ["/privacy", "Privacy", "What it reads and keeps"],
    ],
  },
] as const;

export function SiteNav({ page }: { page: Page }) {
  const home = page === "home";
  const at = (id: string) => (home ? `#${id}` : `/#${id}`);
  return (
    <header className="nav nav--centre">
      <div className="wrap nav__bar">
        <a className="skip-link" href="#top">
          Skip to content
        </a>
        <Logo href={home ? "#top" : "/"} />
        <nav className="nav__links" aria-label="Main">
          {WORDS.map(([id, word]) => (
            <div className="nav__item" key={id}>
              <a className="nav__link" href={at(id)}>
                {word}
              </a>
            </div>
          ))}
          <div className="nav__item">
            <a className="nav__link" href="/docs" aria-current={page === "docs" ? "page" : undefined}>
              Docs <Chev />
            </a>
            <div className="nav__menu">
              <div className="wrap grid">
                {DOCS_MENU.map((col) => (
                  <div className="menu-col span-3" key={col.group}>
                    <p className="t-label">{col.group}</p>
                    {col.links.map(([href, name, line]) => (
                      <a href={href} key={href}>
                        {name}
                        <span>{line}</span>
                      </a>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </nav>
        <div className="nav__actions">
          <a className="nav__link" href="/desk">
            Your desk
          </a>
          <a className="btn btn--primary" href={SIGN_IN_HREF}>
            {PRIMARY}
            <Arrow />
          </a>
        </div>
        <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </header>
  );
}

function FooterCol({ title, links, more }: { title: string; links: Array<[string, string]>; more?: boolean }) {
  return (
    <div className={more ? "span-2 footer__col footer__col--more" : "span-2 footer__col"}>
      <h3>{title}</h3>
      <ul>
        {links.map(([href, label]) => (
          <li key={href}>
            <a href={href}>{label}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter({ page }: { page: Page }) {
  const home = page === "home";
  const at = (id: string) => (home ? `#${id}` : `/#${id}`);
  return (
    <footer className="footer closing footer--dark ground-inverse" id="contact" aria-labelledby="close-h">
      <div className="wrap">
        <div className="closing__cta close--type">
          <div className="section-head">
            <h2 id="close-h">Check your next release before the tag</h2>
            <p className="t-small muted">
              Sign in with your Atlassian account. Not on your site yet? <a href={INSTALL_HREF}>{INSTALL_LABEL}</a>.
            </p>
          </div>
          <a className="btn btn--primary btn--xl btn--wide" href={SIGN_IN_HREF}>
            {PRIMARY}
            <Arrow />
          </a>
        </div>
        <div className="closing__links">
          <div className="grid">
            <div className="span-4 stack-4">
              <Logo href={home ? "#top" : "/"} className="footer__mark" />
              <p className="footer__lede">The release desk for Jira teams, on the web and inside Jira.</p>
            </div>
            <FooterCol
              title="Product"
              links={[
                [at("gate"), "Deploy gate"],
                [at("desk"), "Desk"],
                [at("rules"), "Rules"],
                [at("works"), "Integrations"],
                [at("agent"), "Release chat"],
              ]}
            />
            <FooterCol
              title="Docs"
              links={[
                ["/docs#install", "Add it to your site"],
                ["/docs#web", "Sign in on the web"],
                ["/docs#gate", "Gate setup"],
                ["/docs#scoring", "Scoring rules"],
              ]}
            />
            <FooterCol
              title="Use it"
              more
              links={[
                ["/desk", "Your desk"],
                ["/desk?sample=1", "Try a sample company"],
                ["/docs#rovo", "Rovo and MCP"],
              ]}
            />
            <FooterCol
              title="Company"
              more
              links={[
                [at("faq"), "Questions"],
                ["/privacy", "Privacy"],
              ]}
            />
          </div>
          <div className="footer__legal">
            <span>
              &copy; 2026 Clearance &nbsp; <a href="/privacy">Privacy</a>
            </span>
            <span>Product names and logos are trademarks of their owners.</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function Code({ children, label }: { children: string; label?: string }) {
  return (
    <figure className="code-block">
      {label ? <figcaption className="t-label">{label}</figcaption> : null}
      <pre>
        <code>{children}</code>
      </pre>
    </figure>
  );
}

export function K({ children }: { children: ReactNode }) {
  return <code className="k">{children}</code>;
}

export function Longform({
  title,
  lead,
  toc,
  children,
}: {
  title: string;
  lead: string;
  toc: ReadonlyArray<readonly [string, string]>;
  children: ReactNode;
}) {
  return (
    <article>
      <header className="page-head">
        <div className="wrap">
          <h1>{title}</h1>
          <p className="t-lead">{lead}</p>
        </div>
      </header>
      <div className="wrap longform">
        <nav className="longform__toc" aria-label="On this page">
          <ul>
            {toc.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`}>{label}</a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="longform__body">{children}</div>
      </div>
    </article>
  );
}

export function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`}>{title}</h2>
      {children}
    </section>
  );
}

export function Table({ head, rows, mono = false }: { head: ReadonlyArray<string>; rows: ReadonlyArray<ReadonlyArray<string>>; mono?: boolean }) {
  return (
    <div className="table">
      <table>
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, index) => (
                <td key={index} className={mono && index === 0 ? "mono" : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
