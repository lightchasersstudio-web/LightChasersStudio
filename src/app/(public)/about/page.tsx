import { ArrowRightIcon, MapPinIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { BookCta } from "@/components/public/book-cta";
import { BrandLogo } from "@/components/public/brand-logo";
import { CATEGORY_ICONS } from "@/components/public/category-icons";
import { PhotoPolaroid, PlaceholderPolaroid } from "@/components/public/photo-polaroid";
import { SectionHeading } from "@/components/public/section-heading";
import { Sparkle } from "@/components/shared/sparkle";
import { Button } from "@/components/ui/button";
import { SERVICE_CATEGORIES } from "@/lib/catalog";
import { formatPeso } from "@/lib/utils/money";
import { getPublicSettings, listActiveServices, listFeaturedPhotos } from "@/server/queries/public";

export const metadata: Metadata = {
  title: "About",
  description: "Meet Light Chasers Studio, a photography studio in Zamboanga City.",
};

export default async function AboutPage() {
  const [s, photos, services] = await Promise.all([
    getPublicSettings(),
    listFeaturedPhotos(5),
    listActiveServices(),
  ]);
  // The hero uses the first photo; the strip shows the next ones, an even number
  // (2 or 4) so the grid never ends with one photo on its own.
  const rest = photos.slice(1, 5);
  const strip = rest.slice(0, rest.length - (rest.length % 2));
  // The saved address often already ends with the city ("…Tetuan, Zamboanga City").
  const studioAddress = !s.address
    ? s.city
    : s.address.toLowerCase().includes(s.city.toLowerCase())
      ? s.address
      : `${s.address}, ${s.city}`;
  // Only kinds of shoot with a bookable package (e.g. Versa Space once it's switched on).
  const categories = SERVICE_CATEGORIES.filter(({ value }) =>
    services.some((sv) => sv.category === value),
  );

  return (
    <>
      <section className="bg-studio">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 md:grid-cols-[1.2fr_1fr] md:py-24">
          <div>
            <SectionHeading as="h1" eyebrow="hello there" title={`About ${s.business_name}`} />
            {s.about ? (
              <p className="mt-6 text-lg leading-relaxed whitespace-pre-line text-muted-foreground">
                {s.about}
              </p>
            ) : (
              <p className="mt-6 text-lg text-muted-foreground">
                A photography studio in {s.city}, capturing weddings, portraits, events and
                products.
              </p>
            )}
          </div>
          <div className="relative mx-auto grid w-full max-w-sm [grid-template-areas:'stack']">
            <div className="z-10 w-3/5 -rotate-3 justify-self-start [grid-area:stack]">
              <div className="polaroid pb-9">
                <BrandLogo
                  logoPath={s.logo_path}
                  name={s.business_name}
                  size={220}
                  className="rounded-none p-0 shadow-none ring-0"
                />
                <p className="absolute inset-x-0 bottom-2 text-center font-script text-lg">
                  that&apos;s us!
                </p>
              </div>
            </div>
            {photos[0] ? (
              <PhotoPolaroid
                photo={photos[0]}
                caption={photos[0].caption}
                sizes="(min-width: 768px) 220px, 55vw"
                className="mt-24 w-3/5 rotate-6 justify-self-end [grid-area:stack]"
              />
            ) : (
              <PlaceholderPolaroid
                index={0}
                className="mt-24 w-3/5 rotate-6 justify-self-end [grid-area:stack]"
              />
            )}
            <Sparkle className="absolute -top-2 right-6 size-6 animate-twinkle text-terracotta" />
          </div>
        </div>
      </section>

      <section aria-labelledby="we-shoot" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <SectionHeading
          id="we-shoot"
          eyebrow="what we love"
          title="The moments we chase"
          align="center"
        />
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {categories.map(({ value, label }) => {
            const Icon = CATEGORY_ICONS[value];
            const packages = services.filter((sv) => sv.category === value);
            const from = Math.min(...packages.map((sv) => sv.price_cents));
            return (
              <li key={value}>
                <Link
                  href={`/services#${value}`}
                  className="group flex h-full items-center gap-4 rounded-3xl border bg-card p-5 transition-all duration-300 hover:-translate-y-0.5 hover:border-terracotta/40 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6 motion-reduce:transition-none">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-heading text-xl font-semibold">{label}</span>
                    <span className="block text-sm text-muted-foreground">
                      {packages.length} {packages.length === 1 ? "package" : "packages"} · from{" "}
                      {formatPeso(from)}
                    </span>
                  </span>
                  <ArrowRightIcon
                    className="size-5 shrink-0 text-terracotta-ink transition-transform group-hover:translate-x-0.5"
                    aria-hidden
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {strip.length > 0 && (
        <section aria-labelledby="our-work" className="bg-blush/50 py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <SectionHeading
                id="our-work"
                eyebrow="recent favourites"
                title="A peek at our work"
              />
              <Button asChild variant="outline">
                <Link href="/portfolio">
                  See the portfolio
                  <ArrowRightIcon aria-hidden />
                </Link>
              </Button>
            </div>
            <ul className="mt-10 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {strip.map((p, i) => (
                <li key={p.id} className={i % 2 ? "rotate-2" : "-rotate-2"}>
                  <PhotoPolaroid photo={p} sizes="(min-width: 1024px) 18rem, 45vw" />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section aria-labelledby="visit" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="grid items-center gap-6 rounded-3xl border bg-card p-6 sm:p-10 md:grid-cols-[1fr_auto]">
          <div className="flex items-start gap-4">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
              <MapPinIcon className="size-5" aria-hidden />
            </span>
            <div>
              <h2 id="visit" className="text-2xl font-semibold">
                Come say hi
              </h2>
              <p className="mt-1 text-muted-foreground">
                {studioAddress}. Message us first so we&apos;re in when you drop by.
              </p>
            </div>
          </div>
          <Button asChild size="lg" variant="outline">
            <Link href="/contact">
              Contact & opening hours
              <ArrowRightIcon aria-hidden />
            </Link>
          </Button>
        </div>
      </section>

      <BookCta />
    </>
  );
}
