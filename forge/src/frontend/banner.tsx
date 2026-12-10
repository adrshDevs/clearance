import React, { useEffect, useState } from "react";
import { invoke, view } from "@forge/bridge";
import ForgeReconciler, { Button, Inline, Link, Lozenge, Text, useProductContext } from "@forge/react";
import type { BannerCopy } from "../engine/freeze";
import type { Failure } from "../shared";

type Banner = Failure | { ok: true; banner: BannerCopy };

const LOZENGE = { error: "removed", warning: "moved", information: "default" } as const;

function FreezeBanner() {
  const context = useProductContext();
  const pageId = (context?.extension as { content?: { id?: string | number } } | undefined)?.content?.id;
  const [state, setState] = useState<Banner | null>(null);

  useEffect(() => {
    if (pageId === undefined) return;
    invoke<Banner>("freezeBanner", { pageId: String(pageId) })
      .then(setState)
      .catch((reason: unknown) => setState({ ok: false, error: reason instanceof Error ? reason.message : "Clearance failed." }));
  }, [pageId]);

  if (!state) {
    return (
      <Text size="small" color="color.text.subtle">
        Clearance is checking which releases this freeze covers.
      </Text>
    );
  }
  if (!state.ok) {
    return (
      <Text size="small" color="color.text.subtle">
        {`Clearance could not check this freeze: ${state.error}`}
      </Text>
    );
  }
  const { banner } = state;
  return (
    <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
      <Inline space="space.100" alignBlock="center" shouldWrap>
        <Lozenge appearance={LOZENGE[banner.appearance]} isBold>
          Clearance
        </Lozenge>
        <Text>{banner.text}</Text>
        {banner.window ? (
          <Text size="small" color="color.text.subtle">
            {`Freeze ${banner.window}`}
          </Text>
        ) : null}
        {banner.url ? (
          <Link href={banner.url} openNewTab>
            Open in Jira
          </Link>
        ) : null}
      </Inline>
      <Button appearance="subtle" onClick={() => void view.close()}>
        Dismiss
      </Button>
    </Inline>
  );
}

ForgeReconciler.render(<FreezeBanner />);
