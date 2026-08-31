import { formatInTimeZone } from "date-fns-tz";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";
import { createExcelWorkbook, type ExcelCell, type ExcelSheet } from "@/lib/reports/excel-workbook";

export type ExportDay = {
  date: string;
  expectedMinutes: number;
  workedMinutes: number;
  creditedAbsenceMinutes: number;
  manualAdjustmentMinutes: number;
  finalBalanceMinutes: number;
  missingMinutes: number;
  overtimeMinutes: number;
  sessions: number;
  status: string;
};

export type ExportEntry = {
  id: string;
  clockIn: string;
  clockOut: string | null;
  categoryName: string;
  note: string;
};

export type ExportCategory = { name: string; minutes: number };

function localDate(value: string) {
  return formatInTimeZone(value, DEFAULT_TIMEZONE, "dd/MM/yyyy");
}

function localTime(value: string) {
  return formatInTimeZone(value, DEFAULT_TIMEZONE, "HH:mm");
}

function weekday(value: string) {
  const day = new Date(`${value}T12:00:00Z`).getUTCDay();
  return he.days[day];
}

function durationMinutes(start: string, end: string) {
  return Math.max(0, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000));
}

function balanceStyle(minutes: number) {
  return minutes > 0 ? 8 : minutes < 0 ? 9 : 11;
}

function titleRow(title: string, width: number): Array<ExcelCell> {
  return [{ value: title, style: 1 }, ...Array.from({ length: width - 1 }, () => ({ value: null }))];
}

export function buildReportExcel(input: {
  monthLabel: string;
  username: string;
  days: ExportDay[];
  entries: ExportEntry[];
  categories: ExportCategory[];
}) {
  const totals = input.days.reduce((sum, day) => ({
    expected: sum.expected + day.expectedMinutes,
    worked: sum.worked + day.workedMinutes,
    credited: sum.credited + day.creditedAbsenceMinutes,
    balance: sum.balance + day.finalBalanceMinutes,
    sessions: sum.sessions + day.sessions,
  }), { expected: 0, worked: 0, credited: 0, balance: 0, sessions: 0 });

  const summaryHeaders = [he.report.date, he.clock.today, he.report.expected, he.report.worked, he.report.credited, he.report.adjustments, he.report.balance, he.report.missing, he.report.overtime, he.report.entriesCount, he.report.status];
  const summaryRows: ExcelSheet["rows"] = [
    titleRow(`${he.report.title} · ${input.monthLabel}`, 11),
    [{ value: input.username, style: 2 }, { value: `${he.report.pageSubtitle} · ${input.monthLabel}`, style: 2 }],
    [],
    [he.report.expected, he.report.worked, he.report.credited, he.report.balance, he.report.entriesCount].map((value) => ({ value, style: 7 })),
    [formatMinutes(totals.expected), formatMinutes(totals.worked), formatMinutes(totals.credited), { value: formatMinutes(totals.balance), style: balanceStyle(totals.balance) }, totals.sessions],
    [],
    summaryHeaders.map((value) => ({ value, style: 3 })),
    ...input.days.map((day) => [
      { value: localDate(`${day.date}T12:00:00Z`), style: 5 },
      { value: weekday(day.date), style: 4 },
      { value: formatMinutes(day.expectedMinutes), style: 5 },
      { value: formatMinutes(day.workedMinutes), style: 5 },
      { value: formatMinutes(day.creditedAbsenceMinutes), style: 5 },
      { value: formatMinutes(day.manualAdjustmentMinutes), style: 5 },
      { value: formatMinutes(day.finalBalanceMinutes), style: balanceStyle(day.finalBalanceMinutes) },
      { value: formatMinutes(day.missingMinutes), style: day.missingMinutes > 0 ? 9 : 5 },
      { value: formatMinutes(day.overtimeMinutes), style: day.overtimeMinutes > 0 ? 8 : 5 },
      { value: day.sessions, style: 5 },
      { value: day.status, style: day.status.includes("חופשה") || day.status.includes("חג") ? 10 : 5 },
    ]),
  ];

  const entriesByDate = new Map<string, ExportEntry[]>();
  for (const entry of input.entries) {
    const date = formatInTimeZone(entry.clockIn, DEFAULT_TIMEZONE, "yyyy-MM-dd");
    entriesByDate.set(date, [...(entriesByDate.get(date) ?? []), entry]);
  }
  const detailHeaders = [he.report.date, he.clock.today, he.report.entriesCount, he.report.startTime, he.report.endTime, he.entries.duration, he.entries.category, he.report.notes];
  const detailRows: ExcelSheet["rows"] = [
    titleRow(`${he.entries.title} · ${input.monthLabel}`, 8),
    [{ value: input.username, style: 2 }, { value: he.entries.monthSummary, style: 2 }],
    [],
    detailHeaders.map((value) => ({ value, style: 3 })),
  ];
  for (const [date, entries] of [...entriesByDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    entries.forEach((entry, index) => {
      detailRows.push([
        { value: localDate(entry.clockIn), style: 5 },
        { value: weekday(date), style: 4 },
        { value: `${index + 1} / ${entries.length}`, style: 5 },
        { value: localTime(entry.clockIn), style: 5 },
        { value: entry.clockOut ? localTime(entry.clockOut) : he.entries.open, style: 5 },
        { value: entry.clockOut ? formatMinutes(durationMinutes(entry.clockIn, entry.clockOut)) : "—", style: 6 },
        { value: entry.categoryName || he.report.uncategorized, style: 4 },
        { value: entry.note || he.report.noNotes, style: 4 },
      ]);
    });
  }
  if (!input.entries.length) detailRows.push([{ value: he.entries.empty, style: 2 }]);

  const categoryRows: ExcelSheet["rows"] = [
    titleRow(`${he.categories.title} · ${input.monthLabel}`, 2),
    [{ value: input.username, style: 2 }],
    [],
    [{ value: he.entries.category, style: 3 }, { value: he.entries.duration, style: 3 }],
    ...input.categories.map((category) => [{ value: category.name, style: 4 }, { value: formatMinutes(category.minutes), style: 6 }]),
  ];
  if (!input.categories.length) categoryRows.push([{ value: he.categories.empty, style: 2 }]);

  return createExcelWorkbook([
    { name: he.report.title, rows: summaryRows, columns: [13, 16, 12, 14, 16, 12, 12, 12, 12, 11, 18], merges: ["A1:K1"], freezeRows: 7, autoFilter: `A7:K${summaryRows.length}` },
    { name: he.entries.title, rows: detailRows, columns: [13, 16, 12, 13, 13, 15, 22, 38], merges: ["A1:H1"], freezeRows: 4, autoFilter: `A4:H${Math.max(4, detailRows.length)}` },
    { name: he.categories.title, rows: categoryRows, columns: [30, 18], merges: ["A1:B1"], freezeRows: 4, autoFilter: `A4:B${Math.max(4, categoryRows.length)}` },
  ]);
}
