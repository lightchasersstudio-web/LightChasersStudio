import { SectionHeading } from "@/components/public/section-heading";
import { VariationOptions } from "@/components/public/variation-options";
import { Reveal } from "@/components/shared/reveal";
import { ScrollIntoViewOnHash } from "@/components/shared/scroll-into-view-on-hash";
import type { PublicService } from "@/server/queries/public";

/**
 * The package's variations (owner request 2026-11-30), replacing the old side-by-side
 * comparison: cards side by side, each with its price, length and what's included and
 * a "Book" button that opens the wizard with that variation chosen. Grouped options
 * (e.g. Sports: Photo only / Video only / Photo & Video) are picked a group at a time.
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
      <VariationOptions
        slug={service.slug}
        serviceName={service.name}
        packageMinutes={service.duration_minutes}
        variations={service.variations}
      />
    </section>
  );
}
