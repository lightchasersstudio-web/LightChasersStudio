import type { Metadata } from "next";
import { Suspense } from "react";

import { FaqManager } from "@/components/admin/faq-manager";
import { PageHeader } from "@/components/admin/page-header";
import { ListSkeleton } from "@/components/admin/skeletons";
import type { FaqSettings } from "@/lib/faq";
import { requireAdmin } from "@/server/auth";
import { listFaqsForAdmin } from "@/server/queries/faq";
import { getBusinessSettingsForAdmin } from "@/server/queries/settings";

export const metadata: Metadata = { title: "FAQ" };

export default function AdminFaqPage() {
  return (
    <>
      <PageHeader
        eyebrow="good to know"
        title="Questions & answers"
        description="What clients see on the FAQ page. Switch a question off to hide it, and use the arrows to set the order within each topic."
      />
      <Suspense fallback={<ListSkeleton rows={5} />}>
        <Faqs />
      </Suspense>
    </>
  );
}

async function Faqs() {
  await requireAdmin();
  const [faqs, settings] = await Promise.all([listFaqsForAdmin(), getBusinessSettingsForAdmin()]);
  // The list shows answers as clients read them, with {tokens} filled in.
  const tokens: FaqSettings = {
    default_deposit_percent: settings.default_deposit_percent,
    events_deposit_percent: settings.events_deposit_percent,
    vat_percent: settings.vat_percent,
    hold_minutes: settings.hold_minutes,
    max_advance_days: settings.max_advance_days,
    city: settings.city,
    business_name: settings.business_name,
  };
  return <FaqManager faqs={faqs} settings={tokens} />;
}
