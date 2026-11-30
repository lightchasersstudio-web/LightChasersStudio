import { CheckIcon, ClockIcon } from "lucide-react";
import Link from "next/link";

import { SectionHeading } from "@/components/public/section-heading";
import { bookHref } from "@/components/public/site-nav";
import { Reveal } from "@/components/shared/reveal";
import { ScrollIntoViewOnHash } from "@/components/shared/scroll-into-view-on-hash";
import { Button } from "@/components/ui/button";
import { onSale, variationGroups, type Variation } from "@/lib/booking/variations";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { formatPeso } from "@/lib/utils/money";
import type { PublicService } from "@/server/queries/public";

/**
 * The package's variations (owner request 2026-11-30), replacing the old side-by-side
 * comparison: a card each with its price, length and what's included, and a "Book"
 * button that opens the wizard with that variation chosen. Grouped options (e.g.
 * Sports: Photo only / Video only / Photo & Video) get a heading per group.
 * Nothing shows for a package without any.
 */
export function PackageVariations({
  service,
  vatPercent,
}: {
  service: Pick<PublicService, "slug" | "name" | "duration_minutes" | "variations">;
  vatPercent: number;
}) {
  if (service.variations.length === 0) return null;
  const groups = variationGroups(service.variations);
  const sections: { title: string | null; items: Variation[] }[] = groups.length
    ? [
        ...groups.map((g) => ({
          title: g,
          items: service.variations.filter((v) => v.group_name === g),
        })),
        { title: null, items: service.variations.filter((v) => v.group_name === null) },
      ].filter((s) => s.items.length > 0)
    : [{ title: null, items: service.variations }];

  return (
    <section
      id="variations"
      aria-labelledby="variations-title"
      className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-20 sm:px-6"
    >
      <ScrollIntoViewOnHash id="variations" />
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
      {sections.map((section) => (
        <div key={section.title ?? "other"} className="mt-8">
          {section.title && (
            <h3 className="font-heading text-2xl font-semibold">{section.title}</h3>
          )}
          {/* Phones: swipe sideways. Wider screens: all variations in a row. */}
          <ul
            className={cn(
              "-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pt-3 pb-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3",
              section.title && "mt-2",
            )}
          >
            {section.items.map((v) => (
              <VariationCard
                key={v.id}
                variation={v}
                slug={service.slug}
                serviceName={service.name}
                packageMinutes={service.duration_minutes}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

function VariationCard({
  variation: v,
  slug,
  serviceName,
  packageMinutes,
}: {
  variation: Variation;
  slug: string;
  serviceName: string;
  packageMinutes: number | null;
}) {
  const minutes = v.duration_minutes ?? packageMinutes;
  return (
    <li className="flex w-[80%] shrink-0 snap-center flex-col rounded-3xl border bg-card p-5 transition-all duration-200 hover:border-terracotta/40 hover:shadow-lg sm:w-auto">
      <h4 className="font-heading text-xl font-semibold">{v.name}</h4>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <span>
          {onSale(v) && (
            <s className="mr-2 text-base text-muted-foreground">
              <span className="sr-only">Was </span>
              {formatPeso(v.regular_price_cents!)}
            </s>
          )}
          <span
            className={cn(
              "font-heading text-2xl font-semibold",
              onSale(v) && "text-terracotta-ink",
            )}
          >
            {onSale(v) && <span className="sr-only">Now </span>}
            {formatPeso(v.price_cents)}
          </span>
        </span>
        {minutes != null && (
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <ClockIcon className="size-3.5" aria-hidden />
            {formatDuration(minutes)}
          </span>
        )}
      </p>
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
        <Link href={bookHref(slug, v.id)} aria-label={`Book ${serviceName}: ${v.name}`}>
          Book
        </Link>
      </Button>
    </li>
  );
}
