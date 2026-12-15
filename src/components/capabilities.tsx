"use client";

import { useEffect, useId, useState, type ReactNode } from "react";

/* One framed block: a picture on the left, the capabilities on the right; the open one shows its words and its
   picture. Structure after Graphite's "Interactive product capabilities" (21st.dev Sites), driven by click and
   keyboard instead of the scroll position, in the landing kit's own type, lines and ground (site.css .caps). */

export type Capability = {
  /** the hash that opens this item ("agent" for #agent) */
  hash: string;
  /** the item's element id, when a link should scroll to the item itself rather than the section */
  id?: string;
  label: string;
  title: string;
  lead: string;
  details?: ReactNode;
  link?: { href: string; label: string };
  /** a product screen: a .stage and what it holds */
  visual: ReactNode;
  /** what the picture shows, for screen readers */
  visualLabel: string;
};

export function Capabilities({ items, label }: { items: Capability[]; label: string }) {
  const [open, setOpen] = useState(0);
  const base = useId();

  /* a link to #agent (the nav's Chat, the footer's Release chat) opens that item */
  useEffect(() => {
    const sync = () => {
      const index = items.findIndex((item) => `#${item.hash}` === window.location.hash);
      if (index >= 0) setOpen(index);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="caps">
      <div className="caps__stage">
        {items.map((item, index) => (
          <div
            key={item.hash}
            className="caps__visual"
            data-on={index === open}
            role="img"
            aria-label={item.visualLabel}
            aria-hidden={index !== open}
            inert={index !== open}
          >
            {item.visual}
          </div>
        ))}
      </div>
      <div className="caps__list" role="group" aria-label={label}>
        {items.map((item, index) => {
          const on = index === open;
          const panel = `${base}-panel-${index}`;
          return (
            <article key={item.hash} id={item.id} className="caps__item" data-on={on}>
              <span className="caps__rail" aria-hidden="true" />
              <h3 className="caps__h">
                <button type="button" aria-expanded={on} aria-controls={panel} onClick={() => setOpen(index)}>
                  <span className="caps__label">{item.label}</span>
                  <span className="caps__title">{item.title}</span>
                </button>
              </h3>
              <div id={panel} className="caps__details" inert={!on}>
                <div>
                  <p className="caps__lead">{item.lead}</p>
                  {item.details}
                  {item.link ? (
                    <p className="caps__link">
                      <a className="link" href={item.link.href}>
                        {item.link.label}
                      </a>
                    </p>
                  ) : null}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
