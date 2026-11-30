import { CameraIcon, ClockIcon } from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { packageBookHref } from "@/components/public/site-nav";
import { Button } from "@/components/ui/button";
import { sharedDurationMinutes, startingPriceCents } from "@/lib/booking/variations";
import { categoryLabel } from "@/lib/catalog";
import { publicImageUrl } from "@/lib/storage";
import { formatDuration } from "@/lib/utils/format";
import { formatPeso } from "@/lib/utils/money";
import type { PublicService } from "@/server/queries/public";

/**
 * Whole card links to the package; "Book now" sits above that link: it opens the package's
 * variations when it has any, else the wizard with it chosen.
 */
export function ServiceCard({ service }: { service: PublicService }) {
  return (
    <article className="group relative flex w-full flex-col overflow-hidden rounded-3xl border bg-card transition-all duration-300 focus-within:ring-3 focus-within:ring-ring/50 hover:-translate-y-1 hover:border-terracotta/40 hover:shadow-xl motion-reduce:hover:translate-y-0">
      <div className="relative aspect-[4/3] overflow-hidden bg-accent">
        {service.cover_image_path ? (
          <Image
            src={publicImageUrl("portfolio", service.cover_image_path)}
            alt=""
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
          />
        ) : (
          <CameraIcon className="absolute inset-0 m-auto size-12 text-terracotta/70" aria-hidden />
        )}
        <span className="absolute top-3 left-3 rounded-full bg-background/90 px-3 py-1 text-xs font-semibold backdrop-blur">
          {categoryLabel(service.category)}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <h3 className="text-xl font-semibold">
          <Link
            href={`/services/${service.slug}`}
            className="outline-none after:absolute after:inset-0"
          >
            {service.name}
          </Link>
        </h3>
        {service.summary && <p className="mt-2 text-muted-foreground">{service.summary}</p>}
        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div>
            <p className="text-xs text-muted-foreground">
              {service.variations.length > 0 ? "Starts at" : "from"}
            </p>
            <p className="font-heading text-2xl font-semibold">
              {formatPeso(startingPriceCents(service))}
            </p>
            {sharedDurationMinutes(service) !== null && (
              <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <ClockIcon className="size-3.5" aria-hidden />
                {formatDuration(sharedDurationMinutes(service)!)}
              </p>
            )}
          </div>
          <Button asChild className="relative z-10 shrink-0">
            <Link href={packageBookHref(service)} aria-label={`Book now: ${service.name}`}>
              Book now
            </Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
