import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { BookingWizard } from "@/components/booking/booking-wizard";
import { SectionHeading } from "@/components/public/section-heading";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { contractForWizard } from "@/lib/booking/contract";
import { depositPercents } from "@/lib/booking/pricing";
import { acceptedPaymentMethods } from "@/lib/payments/paymongo";
import {
  getPublicSettings,
  getStudioPolicy,
  listActiveAddOns,
  listActiveServices,
} from "@/server/queries/public";

export const metadata: Metadata = {
  title: "Book now",
  description: "Pick a package, choose a free date and time, and hold it with a deposit.",
};

export default function BookPage({ searchParams }: PageProps<"/book">) {
  return (
    <section className="bg-studio">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
        <SectionHeading
          as="h1"
          eyebrow="let's make memories"
          title="Book your session"
          description="It takes about two minutes. Only free times are shown."
        />
        <div className="mt-10 rounded-[2rem] border bg-background px-3.5 py-5 shadow-sm sm:p-8">
          {/* searchParams (?service=slug) is request data, so it's read inside Suspense. */}
          <Suspense fallback={<WizardSkeleton />}>
            <Wizard searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </section>
  );
}

async function Wizard({ searchParams }: Pick<PageProps<"/book">, "searchParams">) {
  const [{ service: slug, variation }, services, addOns, settings, policyText] = await Promise.all([
    searchParams,
    listActiveServices(),
    listActiveAddOns(),
    getPublicSettings(),
    getStudioPolicy(),
  ]);
  const policy = contractForWizard(policyText);
  if (services.length === 0) {
    return (
      <div className="space-y-4 text-center">
        <p className="text-lg">Online booking opens soon. Message us and we&apos;ll set it up.</p>
        <Button asChild>
          <Link href="/contact">Contact us</Link>
        </Button>
      </div>
    );
  }
  const initial = services.find((s) => s.slug === (Array.isArray(slug) ? slug[0] : slug));
  // ?variation= from a variation's "Book" button, only if it's one of that package's.
  const variationId = Array.isArray(variation) ? variation[0] : variation;
  const initialVariation =
    initial?.variations.find((v) => v.id === variationId) ??
    (initial?.variations.length === 1 ? initial.variations[0] : undefined);
  return (
    // Keyed by the chosen package: Next keeps this page's client state between visits, and the
    // form only reads its starting values on mount, so a new "Book now" choice must remount it.
    <BookingWizard
      key={`${initial?.id ?? "none"}:${initialVariation?.id ?? ""}`}
      services={services.map(
        ({
          id,
          slug,
          name,
          category,
          summary,
          price_cents,
          deposit_cents,
          deposit_group,
          booking_category,
          duration_minutes,
          contract,
          reschedule_fee_cents,
          variations,
        }) => ({
          id,
          slug,
          name,
          category,
          summary,
          price_cents,
          deposit_cents,
          duration_minutes,
          deposit_group,
          booking_category,
          reschedule_fee_cents,
          variations,
          ...contractForWizard(contract),
        }),
      )}
      addOns={addOns}
      initialServiceId={initial?.id ?? null}
      initialVariationId={initialVariation?.id ?? null}
      businessName={settings.business_name}
      depositPercents={depositPercents(settings)}
      vatPercent={settings.vat_percent}
      holdMinutes={settings.hold_minutes}
      paymentMethods={acceptedPaymentMethods()}
      maxAdvanceDays={settings.max_advance_days}
      studioPolicy={
        policy.contract && policy.contractHash
          ? { text: policy.contract, hash: policy.contractHash }
          : null
      }
    />
  );
}

function WizardSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true">
      <Skeleton className="h-1.5 w-full rounded-full" />
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-2/3" />
    </div>
  );
}
