import { CheckIcon, ClockIcon } from "lucide-react";
import Link from "next/link";

import { bookHref } from "@/components/public/site-nav";
import { Button } from "@/components/ui/button";
import { onSale, type Variation } from "@/lib/booking/variations";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { formatPeso } from "@/lib/utils/money";

/**
 * The option cards, all side by side in one row (owner 2026-11-30: a flex row, not
 * stacked down the page). When they don't fit, the row scrolls sideways. A grouped
 * option (e.g. Sports: Photo only / Video only / Photo & Video) shows its group on
 * its card.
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
  return (
    <ul
      aria-label={`${serviceName} options`}
      className="-mx-4 mt-8 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pt-3 pb-4 sm:mx-0 sm:px-0"
    >
      {variations.map((v) => (
        <VariationCard
          key={v.id}
          variation={v}
          slug={slug}
          serviceName={serviceName}
          packageMinutes={packageMinutes}
        />
      ))}
    </ul>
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
    <li className="flex w-[80%] max-w-80 shrink-0 snap-start flex-col rounded-3xl border bg-card p-5 transition-shadow hover:border-terracotta/40 hover:shadow-lg sm:w-72">
      {v.group_name && (
        <span className="mb-2 self-start rounded-full bg-secondary px-3 py-0.5 text-xs font-semibold text-secondary-foreground">
          {v.group_name}
        </span>
      )}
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
