import { describe, expect, it } from "vitest";
import { elapsedCurrentDayTarget } from "@/lib/reports/current-target";

const base = {
  date: "2026-09-03",
  timezone: "Asia/Jerusalem",
  startTime: "09:00:00",
  targetMinutes: 540,
};

describe("תקן מצטבר ביום הנוכחי", () => {
  it("נשאר אפס בחצות ולפני שעת ההתחלה", () => {
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-02T21:00:00Z") })).toBe(0);
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T05:59:00Z") })).toBe(0);
  });

  it("מתחיל להצטבר רק משעת ההתחלה", () => {
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T06:00:00Z") })).toBe(0);
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T07:15:00Z") })).toBe(75);
  });

  it("נעצר בתקן היומי המלא", () => {
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T16:30:00Z") })).toBe(540);
  });
});
