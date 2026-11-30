"use client";

import { CheckIcon, ClockIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { bookHref } from "@/components/public/site-nav";
import { Button } from "@/components/ui/button";
import { onSale, variationGroups, type Variation } from "@/lib/booking/variations";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { formatPeso } from "@/lib/utils/money";

/**
 * The option cards, side by side (owner 2026-11-30: not stacked down the page).
 * Grouped options (e.g. Sports: Photo only / Video only / Photo & Video) show one
 * group at a time, picked with the buttons above; options without a group always show.
 */
export function VariationOptions({
  slug,
  serviceName,
  packageMinutes,
  variations,
}: {
  slug: string;
  serviceName: string;
  packageMinutes: number | null;
  variations: Variation[];
}) {
  const groups = variationGroups(variations);
  const [group, setGroup] = useState<string | null>(groups[0] ?? null);
  const shown = groups.length
    ? variations.filter((v) => v.group_name === null || v.group_name === group)
    : variations;

  return (
    <div className="mt-8">
      {groups.length > 1 && (
        <div role="tablist" aria-label="Coverage" className="flex flex-wrap gap-2">
          {groups.map((g) => {
            const selected = g === group;
            return (
              <button
                key={g}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="variation-cards"
                onClick={() => setGroup(g)}
                className={cn(
                  "min-h-11 rounded-full border px-5 text-sm font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  selected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-card hover:border-primary",
                )}
              >
                {g}
              </button>
            );
          })}
        </div>
      )}
      {/* Phones: swipe sideways. Wider screens: the options in a row, side by side. */}
      <ul
        id="variation-cards"
        role={groups.length > 1 ? "tabpanel" : undefined}
        aria-label={group ?? undefined}
        className={cn(
          "-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pt-3 pb-4",
          "sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] sm:overflow-visible sm:px-0",
          groups.length > 1 && "mt-3",
        )}
      >
        {shown.map((v) => (
          <VariationCard
            key={v.id}
            variation={v}
            slug={slug}
            serviceName={serviceName}
            packageMinutes={packageMinutes}
          />
        ))}
      </ul>
    </div>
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
    <li className="flex w-[80%] shrink-0 animate-in snap-center flex-col rounded-3xl border bg-card p-5 duration-300 fade-in hover:border-terracotta/40 hover:shadow-lg sm:w-auto">
      <h3 className="font-heading text-xl font-semibold">{v.name}</h3>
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
