"use client";

import {
  CalendarDaysIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
} from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { adminNavGroups } from "@/components/admin/admin-nav";
import { Sparkle } from "@/components/shared/sparkle";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { signOut } from "@/server/actions/auth";

type ShellAdmin = { email: string | null; fullName: string | null };

export function AdminShell({ admin, children }: { admin: ShellAdmin; children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    // --admin-tabbar: the phone tab bar's height, so sticky "Save" bars sit above it.
    <div className="flex flex-1 [--admin-tabbar:calc(4rem+env(safe-area-inset-bottom))] md:[--admin-tabbar:0px] print:[--admin-tabbar:0px]">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r bg-sidebar md:flex print:hidden">
        <SidebarContent admin={admin} pillId="admin-nav-pill" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b bg-background/85 px-4 backdrop-blur-xl md:h-auto md:py-2 print:hidden">
          <Link
            href="/admin"
            className="rounded-full focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:hidden"
          >
            <BrandMark compact />
          </Link>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>
        <main
          id="main"
          className="flex-1 p-4 pb-[calc(var(--admin-tabbar)+1.5rem)] md:p-10 print:p-0"
        >
          {children}
        </main>
      </div>

      <MobileTabBar onMenu={() => setMobileOpen(true)} menuOpen={mobileOpen} />
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 bg-sidebar p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Admin navigation</SheetTitle>
          </SheetHeader>
          <SidebarContent
            admin={admin}
            pillId="admin-nav-pill-sheet"
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** The pages staff open most on shoot days; everything else is under "Menu". */
const TABS = [
  { href: "/admin", label: "Home", icon: LayoutDashboardIcon },
  { href: "/admin/today", label: "Today", icon: ClipboardCheckIcon },
  { href: "/admin/calendar", label: "Calendar", icon: CalendarDaysIcon },
  { href: "/admin/bookings", label: "Bookings", icon: ClipboardListIcon },
] as const;

/** Phones only: a thumb-reach tab bar fixed to the bottom of the screen. */
function MobileTabBar({ onMenu, menuOpen }: { onMenu: () => void; menuOpen: boolean }) {
  const pathname = usePathname();
  const onTab = TABS.some(({ href }) => isActive(pathname, href));
  const itemClass =
    "flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-2xl text-[11px] font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

  return (
    <nav
      aria-label="Quick links"
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/90 px-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden print:hidden"
    >
      <ul className="mx-auto flex max-w-md gap-1">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <li key={href} className="flex flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(itemClass, active ? "text-primary" : "text-muted-foreground")}
              >
                <span
                  className={cn(
                    "grid h-7 w-12 place-items-center rounded-full transition-colors",
                    active && "bg-primary/12",
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                </span>
                {label}
              </Link>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button
            type="button"
            onClick={onMenu}
            aria-expanded={menuOpen}
            aria-label="More pages"
            className={cn(itemClass, !onTab || menuOpen ? "text-primary" : "text-muted-foreground")}
          >
            <span
              className={cn(
                "grid h-7 w-12 place-items-center rounded-full transition-colors",
                (!onTab || menuOpen) && "bg-primary/12",
              )}
            >
              <MenuIcon className="size-5" aria-hidden />
            </span>
            Menu
          </button>
        </li>
      </ul>
    </nav>
  );
}

function isActive(pathname: string, href: string) {
  return href === "/admin" ? pathname === href : pathname.startsWith(href);
}

function SidebarContent({
  admin,
  pillId,
  onNavigate,
}: {
  admin: ShellAdmin;
  /** Unique per rendered sidebar, so the desktop and phone menus each slide their own pill. */
  pillId: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col">
      <div className="px-5 py-5 pointer-fine:py-3">
        <Link
          href="/admin"
          onClick={onNavigate}
          className="inline-block rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <BrandMark />
        </Link>
      </div>
      <MotionConfig reducedMotion="user">
        {/* Scrolls on short screens so every item stays reachable. */}
        <nav
          aria-label="Admin"
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-3 pb-2 pointer-fine:space-y-3"
        >
          {adminNavGroups.map((group) => (
            <div key={group.label} role="group" aria-labelledby={`${pillId}-${group.label}`}>
              <p
                id={`${pillId}-${group.label}`}
                className="px-4 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase"
              >
                {group.label}
              </p>
              <div className="space-y-1 pointer-fine:space-y-0.5">
                {group.items.map(({ href, label, icon: Icon }) => {
                  const active = isActive(pathname, href);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        // 44px for touch; a mouse needs less, so every item fits a laptop screen.
                        "group relative flex min-h-11 items-center gap-3 rounded-full px-4 text-sm font-medium transition-colors duration-200 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none pointer-fine:min-h-9",
                        active &&
                          "text-sidebar-primary-foreground hover:bg-transparent hover:text-sidebar-primary-foreground",
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId={pillId}
                          className="absolute inset-0 rounded-full bg-sidebar-primary shadow-sm"
                          transition={{ type: "spring", stiffness: 420, damping: 34 }}
                          aria-hidden
                        />
                      )}
                      <Icon
                        className="relative size-4 transition-transform duration-200 group-hover:scale-110 group-hover:-rotate-6"
                        aria-hidden
                      />
                      <span className="relative">{label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </MotionConfig>
      {/* One row (who's signed in + sign out) so the menu above gets the room. */}
      <div className="m-3 flex items-center gap-2 rounded-2xl border bg-card py-2 pr-2 pl-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{admin.fullName ?? "Admin"}</p>
          {admin.email && <p className="truncate text-xs text-muted-foreground">{admin.email}</p>}
        </div>
        <form action={signOut}>
          <Button
            type="submit"
            variant="ghost"
            size="icon"
            aria-label="Sign out"
            title="Sign out"
            className="shrink-0"
          >
            <LogOutIcon aria-hidden />
          </Button>
        </form>
      </div>
    </div>
  );
}

/** The studio logo (on white, so it reads in dark mode too) with an "admin" tag. */
function BrandMark({ compact = false }: { compact?: boolean }) {
  const size = compact ? 40 : 56;
  return (
    <span className={cn("flex items-center", compact ? "gap-2" : "gap-3")}>
      <span className="relative shrink-0 overflow-hidden rounded-full bg-white shadow-sm ring-1 ring-black/5">
        <Image
          src="/brand/logo.jpg"
          alt="Light Chasers Studio"
          width={size}
          height={size}
          sizes={`${size}px`}
          priority
        />
      </span>
      <span className="flex items-center gap-1.5 font-script text-lg text-terracotta-ink">
        <Sparkle className="size-3 text-terracotta" />
        studio admin
      </span>
    </span>
  );
}
