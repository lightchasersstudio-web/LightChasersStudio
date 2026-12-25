"use client";

import { useSyncExternalStore } from "react";

import { bannerPrice } from "@/lib/booking/workshop";
import { formatPeso } from "@/lib/utils/money";
import type { PublicService } from "@/server/queries/public";

const noop = () => () => {};

/**
 * The workshop banner's price. The banner is cached for days, so whether early
 * bird is still open is checked in the browser (like <HideAfter>); the server
 * render shows the plain Regular price.
 */
export function WorkshopPromoPrice({
  workshop,
  vatPercent,
}: {
  workshop: PublicService;
  vatPercent: number;
}) {
  // A string snapshot: useSyncExternalStore needs a value that compares equal between calls.
  const snapshot = useSyncExternalStore(
    noop,
    () => JSON.stringify(bannerPrice(workshop)),
    () => {
      const p = bannerPrice(workshop, new Date(0));
      return JSON.stringify(p && { ...p, from: null, labels: [] });
    },
  );
  const price = JSON.parse(snapshot) as ReturnType<typeof bannerPrice>;
  if (!price) return null;
  const vat =
    vatPercent > 0 ? (
      <span className="ml-1.5 text-sm text-primary-foreground/80">+ VAT</span>
    ) : null;

  if (price.from === null) {
    return (
      <p>
        <span className="font-heading text-2xl font-semibold">{formatPeso(price.regular)}</span>
        {vat}
      </p>
    );
  }
  return (
    <p className="leading-tight">
      <span className="text-sm text-primary-foreground/80">From </span>
      <span className="font-heading text-2xl font-semibold">{formatPeso(price.from)}</span>
      {vat}
      <span className="block text-sm text-primary-foreground/80">
        {price.labels.join(" & ")} ·{" "}
        <s className="decoration-primary-foreground/60">{formatPeso(price.regular)}</s>
        <span className="sr-only"> regular price</span>
      </span>
    </p>
  );
}
