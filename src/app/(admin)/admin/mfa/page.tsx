import type { Metadata } from "next";
import { LockIcon, ShieldCheckIcon } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { TwoStepGate } from "@/components/admin/two-step-sign-in";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { safeAdminRedirect } from "@/lib/utils/safe-redirect";
import { adminSignInStage } from "@/server/auth";

export const metadata: Metadata = { title: "Two-step sign-in" };

/**
 * Second step of admin sign-in: the code from an authenticator app (set up
 * here the first time). Outside (protected) so it isn't caught by the admin gate.
 */
export default function AdminMfaPage({ searchParams }: PageProps<"/admin/mfa">) {
  return (
    <main id="main" className="flex flex-1 items-center justify-center bg-studio px-4 py-10">
      <div className="w-full max-w-md">
        <Card className="animate-in shadow-lg duration-500 fill-mode-both fade-in slide-in-from-bottom-4">
          <CardHeader>
            <CardTitle>
              <h1 className="flex items-center gap-2 text-2xl font-semibold">
                <ShieldCheckIcon className="size-6 text-primary" aria-hidden />
                Two-step sign-in
              </h1>
            </CardTitle>
            <CardDescription>
              A code from your phone keeps the admin safe even if someone learns your password.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<GateSkeleton />}>
              <Gate searchParams={searchParams} />
            </Suspense>
          </CardContent>
        </Card>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
          <LockIcon className="size-3.5" aria-hidden />
          Protected area · Light Chasers Studio
        </p>
      </div>
    </main>
  );
}

async function Gate({ searchParams }: Pick<PageProps<"/admin/mfa">, "searchParams">) {
  const { next } = await searchParams;
  const nextPath = typeof next === "string" ? next : undefined;
  const stage = await adminSignInStage();
  if (stage === "signed-out") redirect("/admin/login");
  if (stage === "forbidden") redirect("/admin/login?error=forbidden");
  if (stage === "admin") redirect(safeAdminRedirect(nextPath));
  return <TwoStepGate next={nextPath} />;
}

function GateSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-5 w-3/4" />
      <Skeleton className="h-[4.5rem] w-full" />
      <Skeleton className="h-10 w-full rounded-full" />
    </div>
  );
}
