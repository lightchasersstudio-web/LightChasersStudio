import { CheckIcon } from "lucide-react";
import Link from "next/link";

import { SectionHeading } from "@/components/public/section-heading";
import { bookHref } from "@/components/public/site-nav";
import { Reveal } from "@/components/shared/reveal";
import { Button } from "@/components/ui/button";
import { formatPeso } from "@/lib/utils/money";
import type { PublicService } from "@/server/queries/public";

/**
 * The package's variations (owner request 2026-11-30), replacing the old side-by-side
 * comparison: a card each with its price and what's included, and a "Book" button that
 * opens the wizard with that variation chosen. Nothing shows for a package without any.
 */
export function PackageVariations({
  service,
  vatPercent,
}: {
  service: Pick<PublicService, "slug" | "name" | "variations">;
  vatPercent: number;
}) {
  if (service.variations.length === 0) return null;

  return (
    <section
      id="variations"
      aria-labelledby="variations-title"
      className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-20 sm:px-6"
    >
      <Reveal>
        <SectionHeading
          id="variations-title"
          eyebrow="pick your fit"
          title={`${service.name} options`}
          description={
            vatPercent > 0
              ? `Prices are before ${vatPercent}% VAT. Pick one to see open dates.`
              : "Pick one to see open dates."
          }
        />
      </Reveal>
      {/* Phones: swipe sideways. Wider screens: all variations in a row. */}
      <ul className="-mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pt-3 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {service.variations.map((v) => (
          <li
            key={v.id}
            className="flex w-[80%] shrink-0 snap-center flex-col rounded-3xl border bg-card p-5 transition-all duration-200 hover:border-terracotta/40 hover:shadow-lg sm:w-auto"
          >
            <h3 className="font-heading text-xl font-semibold">{v.name}</h3>
            <p className="mt-1 font-heading text-2xl font-semibold">{formatPeso(v.price_cents)}</p>
            {v.description && <p className="mt-2 text-sm text-muted-foreground">{v.description}</p>}
            {v.inclusions.length > 0 ? (
              <ul className="mt-4 flex-1 space-y-2 text-sm">
                {v.inclusions.map((item) => (
                  <li key={item} className="flex gap-2">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex-1" />
            )}
            <Button asChild className="mt-5 self-start">
              <Link
                href={bookHref(service.slug, v.id)}
                aria-label={`Book ${service.name}: ${v.name}`}
              >
                Book
              </Link>
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
