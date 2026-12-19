"use client";

import { useEffect } from "react";

/**
 * Scrolls to `id` when the URL's hash names it. A link like
 * `/services/x#variations` followed inside the site lands before the streamed
 * section exists, so the browser's own jump to the anchor never happens and the
 * page keeps the previous scroll position. Rendered inside that section, this
 * runs once the section is on the page.
 */
export function ScrollIntoViewOnHash({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.hash !== `#${id}`) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth" });
  }, [id]);
  return null;
}
