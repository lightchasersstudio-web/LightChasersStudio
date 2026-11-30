export const SITE_NAV = [
  { href: "/", label: "Home" },
  { href: "/services", label: "Services" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/about", label: "About" },
  { href: "/faq", label: "FAQ" },
  { href: "/contact", label: "Contact" },
] as const;

export const BOOK_HREF = "/book";

/** The booking wizard, with a package (and one of its variations) already chosen when given. */
export function bookHref(serviceSlug?: string, variationId?: string): string {
  if (!serviceSlug) return BOOK_HREF;
  const params = new URLSearchParams({ service: serviceSlug });
  if (variationId) params.set("variation", variationId);
  return `${BOOK_HREF}?${params}`;
}

/**
 * Where a package's "Book now" goes: its page's variations when it has any (clients pick
 * one there, owner request 2026-11-30), else straight into the wizard.
 */
export function packageBookHref(service: { slug: string; variations: readonly unknown[] }): string {
  return service.variations.length > 0
    ? `/services/${encodeURIComponent(service.slug)}#variations`
    : bookHref(service.slug);
}
