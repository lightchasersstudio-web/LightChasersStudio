import { ArrowUpRightIcon, MapPinIcon, PhoneIcon } from "lucide-react";
import Link from "next/link";

import { BOOK_HREF, SITE_NAV } from "@/components/public/site-nav";
import { FacebookIcon } from "@/components/shared/facebook-icon";
import { displayUrl, studioMapsUrl } from "@/lib/utils/social";
import { currentYear, getPublicSettings } from "@/server/queries/public";

const NEW_TAB = { target: "_blank", rel: "noopener noreferrer" } as const;

/**
 * Compact (owner request 2026-11-29: no logo or tagline, short on phones): page
 * links, then the studio's address (opens Google Maps), Facebook page and number. Email and the full list of ways to reach us live on /contact.
 */
export async function SiteFooter() {
  const [s, year] = await Promise.all([getPublicSettings(), currentYear()]);
  const place = s.address ?? s.city;
  const otherSocials = socialLinks(s).filter((l) => l.label !== "Facebook");
  const linkClass =
    "group inline-flex min-h-10 items-start gap-3 text-sm text-panel-foreground/90 lg:min-h-11 lg:text-base hover:text-panel-foreground";
  const iconClass =
    "grid size-8 shrink-0 place-items-center lg:size-9 rounded-full bg-panel-foreground/10 transition-colors group-hover:bg-panel-foreground/20";

  return (
    <footer id="site-footer" className="mt-16 bg-panel text-panel-foreground sm:mt-24">
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-6 sm:px-6 sm:py-12 lg:grid-cols-[0.8fr_0.8fr_1.4fr] lg:gap-10">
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
              { href: "/faq", label: "Payments" },
            ]}
          />
        </nav>

        <address className="not-italic">
          <ul className="space-y-0.5 lg:space-y-1">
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
          {otherSocials.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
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
        </address>
      </div>
      <div className="border-t border-panel-foreground/15">
        <p className="mx-auto max-w-6xl px-4 py-4 text-center text-xs text-panel-foreground/85 sm:px-6 sm:text-sm">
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
    // Phones: one wrapping row per section so the footer stays short; a column from lg.
    <div>
      <h2 className="font-script text-xl text-panel-foreground lg:text-2xl">{title}</h2>
      <ul className="flex flex-wrap gap-x-4 lg:mt-1 lg:block">
        {links.map(({ href, label }) => (
          <li key={href + label}>
            <Link
              href={href}
              className="inline-flex min-h-10 items-center text-sm text-panel-foreground/85 underline-offset-4 transition-colors hover:text-panel-foreground hover:underline"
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
