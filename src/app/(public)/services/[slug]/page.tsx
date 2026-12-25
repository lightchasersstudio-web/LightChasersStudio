import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CalendarClockIcon,
  CheckIcon,
  ClockIcon,
  WalletIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BookCta } from "@/components/public/book-cta";
import { PackageVariations } from "@/components/public/package-variations";
import { ReviewsSection } from "@/components/public/reviews-section";
import { PhotoPolaroid, PlaceholderPolaroid } from "@/components/public/photo-polaroid";
import { packageBookHref } from "@/components/public/site-nav";
import { NextAvailable } from "@/components/public/next-available";
import { ShareButton } from "@/components/shared/share-button";
import { Sparkle } from "@/components/shared/sparkle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingTotals, depositPercentFor, depositPercents } from "@/lib/booking/pricing";
import { rescheduleFeeNotice } from "@/lib/booking/reschedule-fee";
import { depositRule, sharedDurationMinutes, startingPriceCents } from "@/lib/booking/variations";
import { categoryLabel } from "@/lib/catalog";
import { publicImageUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";
import { formatDuration } from "@/lib/utils/format";
import { formatPeso } from "@/lib/utils/money";
import {
  getActiveServiceBySlug,
  getPublicSettings,
  listActiveServices,
  listPackagePhotos,
} from "@/server/queries/public";

// Cache Components needs at least one param to validate the route at build time.
const PLACEHOLDER = "__none__";

export async function generateStaticParams() {
  const services = await listActiveServices();
  return services.length ? services.map((s) => ({ slug: s.slug })) : [{ slug: PLACEHOLDER }];
}

export async function generateMetadata({
  params,
}: PageProps<"/services/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const service = await getActiveServiceBySlug(slug);
  if (!service) return { title: "Service not found" };
  return {
    title: service.name,
    description: service.summary ?? `${service.name} by Light Chasers Studio, Zamboanga City.`,
    openGraph: service.cover_image_path
      ? { images: [publicImageUrl("portfolio", service.cover_image_path)] }
      : undefined,
  };
}

// params are read inside <Suspense> (Partial Prefetching): pages for slugs added after the
// build get an instant shell, and admin edits can regenerate them in the background.
export default function ServicePage({ params }: PageProps<"/services/[slug]">) {
  return (
    <>
      <Suspense fallback={<ServiceSkeleton />}>
        <ServiceDetail params={params} />
      </Suspense>
    </>
  );
}

async function ServiceDetail({ params }: Pick<PageProps<"/services/[slug]">, "params">) {
  const { slug } = await params;
  const [service, settings] = await Promise.all([
    getActiveServiceBySlug(slug),
    getPublicSettings(),
  ]);
  if (!service) notFound();
  const photos = await listPackagePhotos(service);

  const hasVariations = service.variations.length > 0;
  // With variations, their cards list what's included (owner 2026-11-30).
  const inclusions = hasVariations ? [] : (service.inclusions as string[]);
  const priceCents = startingPriceCents(service);
  const bookLink = packageBookHref(service);
  // Same rule as create_booking() for the package (or its cheapest variation) on its own.
  // The smallest deposit that holds a date: the package's, or its cheapest option's
  // (each option can have its own down payment %). Same rule as create_booking().
  const packagePercent = depositPercentFor(service.deposit_group, depositPercents(settings));
  const depositFor = (cents: number, variation: (typeof service.variations)[number] | null) =>
    bookingTotals({
      packageCents: cents,
      addOnsCents: 0,
      vatPercent: settings.vat_percent,
      ...depositRule(service, variation, packagePercent),
    }).deposit;
  const depositCents = hasVariations
    ? Math.min(...service.variations.map((v) => depositFor(v.price_cents, v)))
    : depositFor(service.price_cents, null);
  // One length for every option (or the package's), else each card shows its own.
  const lengthMinutes = sharedDurationMinutes(service);

  return (
    <>
      <article className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-16">
        <Button asChild variant="ghost" className="-ml-3">
          <Link href="/services">
            <ArrowLeftIcon aria-hidden />
            All services
          </Link>
        </Button>

        <div className="mt-6 grid gap-10 md:grid-cols-[1.1fr_1fr] md:items-start">
          <div className="relative">
            {service.cover_image_path ? (
              <div className="polaroid -rotate-2 pb-4">
                <div className="relative aspect-[4/3] overflow-hidden rounded-[2px]">
                  <Image
                    src={publicImageUrl("portfolio", service.cover_image_path)}
                    alt=""
                    fill
                    priority
                    sizes="(min-width: 768px) 55vw, 100vw"
                    className="object-cover"
                  />
                </div>
              </div>
            ) : (
              <PlaceholderPolaroid
                index={["wedding", "portrait", "event", "commercial"].indexOf(service.category)}
                className="mx-auto w-2/3 -rotate-2"
              />
            )}
            <Sparkle className="absolute -top-3 -right-2 size-7 text-terracotta" />
          </div>

          <div>
            <p className="font-script text-2xl text-terracotta-ink">
              {categoryLabel(service.category)}
            </p>
            <h1 className="mt-1 text-4xl font-semibold sm:text-5xl">{service.name}</h1>
            {service.summary && (
              <p className="mt-4 text-lg text-muted-foreground">{service.summary}</p>
            )}

            <dl
              className={cn("mt-6 grid gap-3", lengthMinutes !== null ? "grid-cols-2" : "max-w-xs")}
            >
              <div className="rounded-2xl border bg-card p-4">
                <dt className="text-sm text-muted-foreground">
                  {hasVariations ? "Starts at" : "Package price"}
                </dt>
                <dd className="font-heading text-2xl font-semibold">{formatPeso(priceCents)}</dd>
                {settings.vat_percent > 0 && (
                  <dd className="text-xs text-muted-foreground">+ {settings.vat_percent}% VAT</dd>
                )}
              </div>
              {lengthMinutes !== null && (
                <div className="rounded-2xl border bg-card p-4">
                  <dt className="flex items-center gap-1 text-sm text-muted-foreground">
                    <ClockIcon className="size-3.5" aria-hidden />
                    Session
                  </dt>
                  <dd className="font-heading text-2xl font-semibold">
                    {formatDuration(lengthMinutes)}
                  </dd>
                </div>
              )}
            </dl>
            {service.category !== "workshop" && (
              <NextAvailable serviceId={service.id} bookHref={bookLink} />
            )}
            {depositCents > 0 && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl bg-accent p-4 text-sm text-accent-foreground">
                <WalletIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  A {hasVariations && "deposit from "}
                  <strong>{formatPeso(depositCents)}</strong>
                  {!hasVariations && " deposit"} holds your date when you book.
                </span>
              </p>
            )}
            {rescheduleFeeNotice(service.reschedule_fee_cents, settings.vat_percent) && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl border p-4 text-sm text-muted-foreground">
                <CalendarClockIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {rescheduleFeeNotice(service.reschedule_fee_cents, settings.vat_percent)}
                </span>
              </p>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href={bookLink}>Book now</Link>
              </Button>
              <ShareButton
                path={`/services/${service.slug}`}
                title={service.name}
                text={service.summary ?? `${service.name} at ${settings.business_name}`}
                size="lg"
                className="w-full sm:w-auto"
              />
            </div>
          </div>
        </div>

        {(service.description || inclusions.length > 0) && (
          <div className="mt-14 grid gap-10 md:grid-cols-[1.1fr_1fr]">
            {service.description && (
              <section aria-labelledby="about-session">
                <h2 id="about-session" className="text-2xl font-semibold">
                  About this session
                </h2>
                <p className="mt-3 text-lg leading-relaxed whitespace-pre-line text-muted-foreground">
                  {service.description}
                </p>
              </section>
            )}
            {inclusions.length > 0 && (
              <section aria-labelledby="included" className="rounded-3xl border bg-card p-6">
                <h2 id="included" className="text-2xl font-semibold">
                  What&apos;s included
                </h2>
                <ul className="mt-4 space-y-3">
                  {inclusions.map((item) => (
                    <li key={item} className="flex gap-3">
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
                        <CheckIcon className="size-3.5" aria-hidden />
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}

        {photos.length > 0 && (
          <section aria-labelledby="package-highlights" className="mt-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="font-script text-2xl text-terracotta-ink">highlights</p>
                <h2 id="package-highlights" className="text-3xl font-semibold">
                  Moments we&apos;ve captured
                </h2>
              </div>
              <Button asChild variant="outline">
                <Link href="/portfolio">
                  View portfolio
                  <ArrowRightIcon aria-hidden />
                </Link>
              </Button>
            </div>
            {/* Columns, so every photo keeps its own shape (no cropping). */}
            <ul className="mt-8 columns-2 gap-4 sm:gap-6 lg:columns-3">
              {photos.map((photo, i) => (
                <li
                  key={photo.id}
                  className={cn(
                    "mb-4 break-inside-avoid sm:mb-6",
                    i % 2 ? "rotate-1" : "-rotate-1",
                    "transition-transform duration-300 hover:-translate-y-1 hover:rotate-0",
                  )}
                >
                  <PhotoPolaroid
                    photo={photo}
                    caption={photo.caption}
                    sizes="(min-width: 1024px) 33vw, 50vw"
                    fit="whole"
                    className="pb-8"
                  />
                </li>
              ))}
            </ul>
          </section>
        )}
      </article>
      <PackageVariations service={service} vatPercent={settings.vat_percent} />
      <ReviewsSection
        category={service.category}
        title="Clients who booked this"
        className="pt-0"
      />
      <BookCta href={bookLink} />
    </>
  );
}

function ServiceSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto max-w-6xl px-4 py-10 sm:px-6 md:py-16">
      <Skeleton className="h-10 w-36 rounded-full" />
      <div className="mt-6 grid gap-10 md:grid-cols-[1.1fr_1fr]">
        <Skeleton className="aspect-[4/3] w-full rounded-2xl" />
        <div className="space-y-4">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-12 w-3/4" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-11 w-48 rounded-full" />
        </div>
      </div>
    </div>
  );
}
