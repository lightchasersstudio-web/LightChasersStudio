import { describe, expect, it } from "vitest";

import { groupHours } from "./opening-hours";

const open = [{ start: "08:00", end: "19:00" }];
const week = (pick: (day: number) => typeof open) =>
  [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day, windows: pick(day) }));

describe("groupHours", () => {
  it("says every day when the whole week matches", () => {
    expect(groupHours(week(() => open))).toEqual([
      { days: "Every day", text: "8:00 AM – 7:00 PM" },
    ]);
  });

  it("folds runs of the same hours and keeps closed days", () => {
    const rows = groupHours(
      week((d) => (d === 0 ? [] : d === 6 ? [{ start: "09:00", end: "17:00" }] : open)),
    );
    expect(rows).toEqual([
      { days: "Monday – Friday", text: "8:00 AM – 7:00 PM" },
      { days: "Saturday", text: "9:00 AM – 5:00 PM" },
      { days: "Sunday", text: "Closed" },
    ]);
  });
});
