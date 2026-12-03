import { describe, expect, it } from "vitest";
import { elapsedCurrentDayTarget, shiftEndMinute } from "@/lib/reports/current-target";

const base = {
  date: "2026-09-03",
  timezone: "Asia/Jerusalem",
  startTime: "09:00:00",
  targetMinutes: 540,
};

describe("תקן היום הנוכחי", () => {
  it("נשאר אפס לפני היום", () => {
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-02T21:00:00Z") })).toBe(0);
  });

  it("לפני סוף המשמרת היום לא יוצר מינוס", () => {
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T07:15:00Z") })).toBe(0);
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T12:00:00Z"), workedMinutes: 200 })).toBe(200);
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T14:59:00Z"), workedMinutes: 600 })).toBe(540);
  });

  it("אחרי שעת הסיום התקן המלא נספר", () => {
    // 09:00 + 9h = 18:00 Israel = 15:00Z
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T15:00:00Z"), workedMinutes: 200 })).toBe(540);
    expect(elapsedCurrentDayTarget({ ...base, now: new Date("2026-09-03T20:30:00Z") })).toBe(540);
  });

  it("בלי שעת התחלה היום נספר רק אחרי שהסתיים", () => {
    expect(elapsedCurrentDayTarget({ ...base, startTime: null, now: new Date("2026-09-03T20:30:00Z"), workedMinutes: 100 })).toBe(100);
    expect(elapsedCurrentDayTarget({ ...base, startTime: null, now: new Date("2026-09-04T06:00:00Z"), workedMinutes: 100 })).toBe(540);
  });

  it("שעת הסיום היא התחלה ועוד התקן", () => {
    expect(shiftEndMinute("08:30:00", 510)).toBe(17 * 60);
    expect(shiftEndMinute(null, 510)).toBeNull();
  });
});

describe("שעות רגילות לפי יום בשבוע", () => {
  it("לוקח את השגרה של כל יום ומדלג על ימים בלי תקן", async () => {
    const { weekdayShifts } = await import("@/lib/reports/current-target");
    const shifts = weekdayShifts([
      { date: "2026-12-06", startTime: "09:00:00", targetMinutes: 540 },
      { date: "2026-12-11", startTime: null, targetMinutes: 0 },
    ]);
    expect(shifts[0]).toEqual({ start: "09:00", end: "18:00" });
    expect(shifts[5]).toBeUndefined();
  });
});
