import { ArrowUpRightIcon, MapPinIcon, PhoneIcon } from "lucide-react";
import Link from "next/link";

import { BrandLockup } from "@/components/public/brand-lockup";
import { BOOK_HREF, SITE_NAV } from "@/components/public/site-nav";
import { FacebookIcon } from "@/components/shared/facebook-icon";
import { Sparkle } from "@/components/shared/sparkle";
import { displayUrl, studioMapsUrl } from "@/lib/utils/social";
import { currentYear, getPublicSettings } from "@/server/queries/public";

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

/**
 * Brand on the left; the studio's address (opens Google Maps), Facebook page and
 * number on the right. Email and the full list of ways to reach us live on /contact.
 */
export async function SiteFooter() {
  const [s, year] = await Promise.all([getPublicSettings(), currentYear()]);
  const place = s.address ?? s.city;
  const otherSocials = socialLinks(s).filter((l) => l.label !== "Facebook");
  const linkClass =
    "group inline-flex min-h-11 items-start gap-3 text-panel-foreground/90 hover:text-panel-foreground";
  const iconClass =
    "grid size-9 shrink-0 place-items-center rounded-full bg-panel-foreground/10 transition-colors group-hover:bg-panel-foreground/20";

  return (
    <footer id="site-footer" className="mt-24 bg-panel text-panel-foreground">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.3fr_0.7fr_0.8fr_1.4fr]">
        <div className="space-y-4">
          <BrandLockup name={s.business_name} tone="light" className="text-xl" />
          <p className="flex items-center gap-2 font-script text-2xl text-panel-foreground">
            <Sparkle className="size-3.5 text-terracotta" />
            {s.tagline ?? "chasing the light"}
          </p>
          {otherSocials.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {otherSocials.map(({ label, href }) => (
                <li key={label}>
                  <a
                    href={href}
                    {...NEW_TAB}
                    className="inline-flex min-h-11 items-center gap-1 rounded-full border border-panel-foreground/25 px-4 text-sm font-semibold transition-colors hover:bg-panel-foreground/10"
                  >
                    {label}
                    <ArrowUpRightIcon className="size-3.5" aria-hidden />
                    <span className="sr-only">(opens in a new tab)</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>

        <nav aria-label="Footer" className="contents">
          <FooterLinks
            title="Explore"
            links={SITE_NAV.filter((l) => l.href !== "/").map((l) => ({ ...l }))}
          />
          <FooterLinks
            title="Bookings"
            links={[
              { href: BOOK_HREF, label: "Book a session" },
              { href: "/booking", label: "Find my booking" },
              { href: "/faq", label: "Deposits & payment" },
            ]}
          />
        </nav>

        <address className="not-italic">
          <ul className="space-y-3">
            <li>
              <a href={studioMapsUrl(s)} {...NEW_TAB} className={linkClass}>
                <span className={iconClass}>
                  <MapPinIcon className="size-4" aria-hidden />
                </span>
                <span className="pt-1.5">
                  <span className="underline-offset-4 group-hover:underline">{place}</span>
                  <span className="sr-only"> (opens Google Maps in a new tab)</span>
                </span>
              </a>
            </li>
            {s.facebook_url && (
              <li>
                <a href={s.facebook_url} {...NEW_TAB} className={linkClass}>
                  <span className={iconClass}>
                    <FacebookIcon className="size-4" />
                  </span>
                  <span className="pt-1.5 break-all underline-offset-4 group-hover:underline">
                    {displayUrl(s.facebook_url)}
                    <span className="sr-only"> (our Facebook page, opens in a new tab)</span>
                  </span>
                </a>
              </li>
            )}
            {s.phone && (
              <li>
                <a href={`tel:${s.phone.replace(/[^\d+]/g, "")}`} className={linkClass}>
                  <span className={iconClass}>
                    <PhoneIcon className="size-4" aria-hidden />
                  </span>
                  <span className="pt-1.5 underline-offset-4 group-hover:underline">
                    <span className="sr-only">Call </span>
                    {s.phone}
                  </span>
                </a>
              </li>
            )}
          </ul>
        </address>
      </div>
      <div className="border-t border-panel-foreground/15">
        <p className="mx-auto max-w-6xl px-4 py-5 text-center text-sm text-panel-foreground/85 sm:px-6">
          © {year} {s.business_name} · {s.city}, Philippines ·{" "}
          {/* The booking form's privacy consent points here, so it stays reachable. */}
          <Link
            href="/privacy"
            className="underline-offset-4 hover:text-panel-foreground hover:underline"
          >
            Privacy policy
          </Link>
        </p>
      </div>
    </footer>
  );
}

function FooterLinks({
  title,
  links,
}: {
  title: string;
  links: { href: string; label: string }[];
}) {
  return (
    <div>
      <h2 className="font-script text-2xl text-panel-foreground">{title}</h2>
      <ul className="mt-2 grid grid-cols-2 sm:grid-cols-1">
        {links.map(({ href, label }) => (
          <li key={href + label}>
            <Link
              href={href}
              className="inline-flex min-h-10 items-center text-panel-foreground/85 underline-offset-4 transition-colors hover:text-panel-foreground hover:underline"
            >
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function socialLinks(s: {
  facebook_url: string | null;
  instagram_url: string | null;
  tiktok_url: string | null;
}) {
  return [
    { label: "Facebook", href: s.facebook_url },
    { label: "Instagram", href: s.instagram_url },
    { label: "TikTok", href: s.tiktok_url },
  ].filter((l): l is { label: string; href: string } => Boolean(l.href));
}
