import { describe, expect, it } from "vitest";
import { buildReportExcel } from "@/lib/reports/report-excel";

describe("report Excel export", () => {
  it("keeps every report visible and formats all times without seconds", () => {
    const workbook = buildReportExcel({
      monthLabel: "אוגוסט 2026",
      username: "בדיקת משתמש",
      days: [{ date: "2026-08-03", expectedMinutes: 540, workedMinutes: 210, creditedAbsenceMinutes: 0, manualAdjustmentMinutes: 0, finalBalanceMinutes: -330, missingMinutes: 330, overtimeMinutes: 0, sessions: 2, status: "חסרות שעות" }],
      entries: [
        { id: "first", clockIn: "2026-08-03T05:00:00.000Z", clockOut: "2026-08-03T06:00:00.000Z", categoryName: "משרד", note: "פגישה" },
        { id: "second", clockIn: "2026-08-03T07:15:00.000Z", clockOut: "2026-08-03T09:45:00.000Z", categoryName: "עבודה מהבית", note: "פיתוח & בדיקה" },
      ],
      categories: [{ name: "משרד", minutes: 60 }, { name: "עבודה מהבית", minutes: 150 }],
    });
    const content = new TextDecoder().decode(workbook);

    expect(Array.from(workbook.slice(0, 2))).toEqual([0x50, 0x4b]);
    expect(content).toContain("xl/worksheets/sheet2.xml");
    expect(content).toContain("1 / 2");
    expect(content).toContain("2 / 2");
    expect(content).toContain("08:00");
    expect(content).toContain("10:15");
    expect(content).toContain("01:00");
    expect(content).toContain("02:30");
    expect(content).toContain("פיתוח &amp; בדיקה");
    expect(content).not.toContain("2026-08-03T05:00:00.000Z");
  });

  it("shows an open report without inventing a duration", () => {
    const workbook = buildReportExcel({
      monthLabel: "אוגוסט 2026",
      username: "בדיקה",
      days: [],
      entries: [{ id: "open", clockIn: "2026-08-31T06:00:00.000Z", clockOut: null, categoryName: "", note: "" }],
      categories: [],
    });
    const content = new TextDecoder().decode(workbook);
    expect(content).toContain("פתוח");
    expect(content).toContain("—");
  });
});
