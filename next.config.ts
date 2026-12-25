import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const isDev = process.env.NODE_ENV === "development";
const supabaseOrigin = supabaseUrl ? new URL(supabaseUrl).origin : "";
const turnstile = "https://challenges.cloudflare.com";

// Static CSP (no nonces), so pages stay prerendered under cacheComponents.
// Inline scripts are needed for Next's bootstrap and the theme script; React
// needs eval only in dev. Supabase: Storage images, browser uploads, sign-in.
// PayMongo is a full-page redirect, so it needs nothing here.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${turnstile}${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' blob: data: ${supabaseOrigin}`,
  "font-src 'self'",
  `connect-src 'self' ${supabaseOrigin} ${supabaseOrigin.replace(/^https/, "wss")}`,
  `frame-src 'self' ${turnstile}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Dev only: lets a phone on the same Wi-Fi (http://192.168.x.x:3000) load the
  // dev scripts, so pages work when testing on a real device.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // PDF routes read their fonts and the fallback logo from disk at runtime.
  outputFileTracingIncludes: {
    "/admin/**/pdf": ["src/assets/fonts/*.ttf", "public/brand/logo.jpg"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Only public Supabase Storage objects (portfolio, logo, service covers).
    remotePatterns: supabaseUrl ? [new URL(`${supabaseUrl}/storage/v1/object/public/**`)] : [],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
