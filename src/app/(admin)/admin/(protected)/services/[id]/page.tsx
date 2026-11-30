import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";

import { ClearStudentIds } from "@/components/admin/clear-student-ids";
import { PageHeader } from "@/components/admin/page-header";
import { ServiceForm } from "@/components/admin/service-form";
import { FormSkeleton } from "@/components/admin/skeletons";
import { WorkshopSlidesManager } from "@/components/admin/workshop-slides-manager";
import { VariationsManager } from "@/components/admin/variations-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { parseWorkshopSlides } from "@/lib/validations/workshop-slides";
import { requireAdmin } from "@/server/auth";
import { getServiceForAdmin } from "@/server/queries/services";

export const metadata: Metadata = { title: "Edit service" };

export default function EditServicePage({ params }: PageProps<"/admin/services/[id]">) {
  return (
    <Suspense
      fallback={
        <div className="space-y-8">
          <Skeleton className="h-10 w-72" />
          <FormSkeleton fields={6} />
        </div>
      }
    >
      <EditService params={params} />
    </Suspense>
  );
}

async function EditService({ params }: Pick<PageProps<"/admin/services/[id]">, "params">) {
  await requireAdmin();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const service = await getServiceForAdmin(id);
  if (!service) notFound();

  return (
    <>
      <PageHeader eyebrow="editing" title={service.name} />
      {/* key: reset the form when navigating between services */}
      <ServiceForm key={service.id} service={service} />
      {service.category !== "workshop" && (
        <VariationsManager
          key={`variations-${service.id}`}
          serviceId={service.id}
          serviceName={service.name}
          packageMinutes={service.duration_minutes}
          variations={service.variations}
        />
      )}
      {service.category === "workshop" && (
        <>
          <WorkshopSlidesManager
            key={`slides-${service.id}`}
            serviceId={service.id}
            slides={parseWorkshopSlides(service.workshop_slides)}
          />
          <ClearStudentIds />
        </>
      )}
    </>
  );
}
