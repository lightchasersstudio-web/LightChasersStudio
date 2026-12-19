import { describeHistoryEntry } from "@/lib/booking/history";

type Meta = Record<string, unknown>;

/** Filter chips on the Activity page → the audit_logs entities they cover. */
export const ACTIVITY_KINDS = {
  booking: { label: "Bookings", entities: ["booking"] },
  client: { label: "Clients", entities: ["client"] },
  service: { label: "Packages & add-ons", entities: ["service", "add_on"] },
  portfolio: { label: "Portfolio & reviews", entities: ["portfolio_images", "review"] },
  faq: { label: "FAQ", entities: ["faq"] },
  payroll: {
    label: "Staff & payroll",
    entities: ["employee", "contribution_settings", "payroll_period"],
  },
  settings: {
    label: "Hours & settings",
    entities: ["business_settings", "availability_rules", "blackout_dates"],
  },
  account: { label: "Sign-in", entities: ["account"] },
} as const;
export type ActivityKind = keyof typeof ACTIVITY_KINDS;

const SIMPLE: Record<string, string> = {
  "account.two_step_on": "Turned on two-step sign-in",
  "account.two_step_changed": "Moved two-step sign-in to a new authenticator",
  "booking.delete": "Deleted a booking",
  "booking.student_id_accepted": "Accepted a student ID",
  "booking.student_id_rejected": "Rejected a student ID",
  "client.anonymise": "Deleted a client's personal data",
  "employee.create": "Added an employee",
  "employee.update": "Edited an employee",
  "employee.activate": "Reactivated an employee",
  "employee.deactivate": "Deactivated an employee",
  "employee.delete": "Deleted an employee",
  "employee.restore": "Restored an employee",
  "employee.benefit_on": "Turned on a contribution",
  "employee.benefit_off": "Turned off a contribution",
  "payroll.rates": "Changed the payroll settings",
  "attendance.update": "Updated a time record",
  "attendance.update_day": "Updated a day's time record",
  "payroll.save": "Saved a payroll",
  "faq.create": "Added a FAQ question",
  "faq.update": "Edited a FAQ question",
  "faq.publish": "Showed a FAQ question",
  "faq.hide": "Hid a FAQ question",
  "faq.delete": "Deleted a FAQ question",
  "service.create": "Added a package",
  "service.update": "Edited a package",
  "service.activate": "Turned a package on",
  "service.deactivate": "Turned a package off",
  "service.delete": "Deleted a package",
  "service.student_ids_deleted": "Deleted student ID photos",
  "service.workshop_slides": "Changed the workshop slideshow",
  "add_on.create": "Added an add-on",
  "add_on.update": "Edited an add-on",
  "add_on.activate": "Turned an add-on on",
  "add_on.deactivate": "Turned an add-on off",
  "add_on.delete": "Deleted an add-on",
  "portfolio.add": "Added portfolio photos",
  "portfolio.delete": "Deleted a portfolio photo",
  "review.create": "Added a review",
  "review.update": "Edited a review",
  "review.publish": "Published a review",
  "review.hide": "Hid a review",
  "review.delete": "Deleted a review",
  "availability.update": "Changed the opening hours",
  "blackout.add": "Added days off",
  "blackout.remove": "Removed a day off",
  "settings.profile": "Updated the studio profile",
  "settings.booking_rules": "Changed the booking rules",
  "settings.studio_policy": "Edited the studio policy",
  "settings.charge_prices": "Changed the extra charge prices",
};

const BENEFIT_LABEL: Record<string, string> = {
  sss: "SSS",
  philhealth: "PhilHealth",
  pagibig: "Pag-IBIG",
};

/**
 * Last resort for an action with no label yet, so staff never see a raw code
 * like "employee.delete": "employee.some_thing" → "Employee: some thing".
 */
function readableAction(action: string): string {
  const [entity = "", ...rest] = action.split(".");
  const what = rest.join(" ").replace(/_/g, " ").trim();
  const who = entity.replace(/_/g, " ");
  const label = who.charAt(0).toUpperCase() + who.slice(1);
  return what ? `${label}: ${what}` : label;
}

/** One line for the Activity page: what was done, plus the item's name when known. */
export function describeActivity(action: string, metadata: Meta, reference?: string): string {
  const benefit = BENEFIT_LABEL[String(metadata.benefit)];
  if (action === "privacy.auto_delete") {
    const n = Number(metadata.clients ?? 0);
    const ids = Number(metadata.student_ids ?? 0);
    return [
      n > 0 && `Deleted ${n} ${n === 1 ? "client's" : "clients'"} details after the keeping period`,
      ids > 0 && `removed ${ids} student ID ${ids === 1 ? "photo" : "photos"}`,
    ]
      .filter(Boolean)
      .join(", ")
      .replace(/^r/, "R");
  }
  const base =
    ((benefit && action === "employee.benefit_on" && `Turned on ${benefit}`) ||
      (benefit && action === "employee.benefit_off" && `Turned off ${benefit}`) ||
      SIMPLE[action]) ??
    (action.startsWith("booking.") || action.startsWith("payment.")
      ? describeHistoryEntry(action, metadata)
      : readableAction(action));
  const name =
    typeof metadata.name === "string"
      ? metadata.name
      : (reference ?? (typeof metadata.reference === "string" ? metadata.reference : null));
  return name ? `${base} · ${name}` : base;
}

/** Where an entry's item lives in the admin, or null once it's gone. */
export function activityHref(
  action: string,
  entity: string,
  entityId: string | null,
): string | null {
  if (action.endsWith(".delete") || action === "client.anonymise") {
    return action === "client.anonymise" && entityId ? `/admin/clients/${entityId}` : null;
  }
  switch (entity) {
    case "booking":
      return entityId ? `/admin/bookings/${entityId}` : null;
    case "client":
      return entityId ? `/admin/clients/${entityId}` : null;
    case "service":
      return entityId ? `/admin/services/${entityId}` : "/admin/services";
    case "add_on":
      return "/admin/services";
    case "portfolio_images":
      return "/admin/portfolio";
    case "review":
      return "/admin/reviews";
    case "availability_rules":
    case "blackout_dates":
      return "/admin/availability";
    case "business_settings":
      return "/admin/settings";
    case "contribution_settings":
      return "/admin/payroll/settings";
    case "payroll_period":
      return "/admin/payroll";
    case "employee":
      return entityId ? `/admin/employees/${entityId}` : "/admin/employees";
    default:
      return null;
  }
}
