import { WEEKDAYS } from "@/lib/catalog";
import { formatTime } from "@/lib/utils/format";

type Day = { day: number; windows: { start: string; end: string }[] };

/**
 * Folds days in a row with the same hours into one line ("Monday – Friday"),
 * so a week of identical hours reads as one row instead of seven.
 */
export function groupHours(days: Day[]): { days: string; text: string }[] {
  const rows: { first: number; last: number; text: string }[] = [];
  for (const { day, windows } of days) {
    const text = windows.length
      ? windows.map((w) => `${formatTime(w.start)} – ${formatTime(w.end)}`).join(", ")
      : "Closed";
    const prev = rows.at(-1);
    if (prev && prev.text === text) prev.last = day;
    else rows.push({ first: day, last: day, text });
  }
  if (rows.length === 1 && days.length === 7) {
    return [{ days: "Every day", text: rows[0]!.text }];
  }
  return rows.map(({ first, last, text }) => ({
    days: first === last ? WEEKDAYS[first]! : `${WEEKDAYS[first]} – ${WEEKDAYS[last]}`,
    text,
  }));
}
