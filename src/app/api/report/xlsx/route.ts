import { NextRequest, NextResponse } from "next/server";
import { fromZonedTime } from "date-fns-tz";
import { DEFAULT_LOCALE, DEFAULT_TIMEZONE } from "@/lib/constants";
import { getIsraelCalendarRules } from "@/lib/holidays/israel";
import { he } from "@/lib/i18n/he";
import { applyIsraelCalendar, type CalendarAwareReportDay } from "@/lib/reports/israel-calendar";
import { buildReportExcel } from "@/lib/reports/report-excel";
import { completedWorkedMinutes } from "@/lib/reports/worked-minutes";
import { createClient } from "@/lib/supabase/server";
import { israelMonth, israelToday } from "@/lib/time/israel";

type ReportRow = { work_date: string; expected_minutes: number; worked_minutes: number; credited_absence_minutes: number; manual_adjustment_minutes: number; final_balance_minutes: number; missing_minutes: number; overtime_minutes: number; first_clock_in: string | null; last_clock_out: string | null; sessions: number; holiday_label: string | null; shortened_day: boolean; provisional?: boolean };
type CategoryRow = { category_id: string; category_name: string; minutes: number };
type EntryRow = { id: string; clock_in: string; clock_out: string | null; category_id: string | null; note: string | null };

function statusForDay(day: CalendarAwareReportDay) {
  if (day.holidayLabel) return day.holidayLabel;
  if (day.future) return he.report.future;
  if (day.provisional) return he.report.inProgress;
  if (day.creditedAbsenceMinutes > 0) return he.report.credited;
  if (day.missingMinutes > 0) return he.status.missing;
  if (day.overtimeMinutes > 0) return he.status.overtime;
  if (day.expectedMinutes === 0 && day.workedMinutes === 0) return he.report.unscheduled;
  return he.report.completed;
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: he.auth.sessionExpired }, { status: 401 });
  const month = request.nextUrl.searchParams.get("month") ?? israelMonth();
  if (!/^\d{4}-\d{2}$/.test(month)) return NextResponse.json({ message: he.validation.required }, { status: 400 });

  const first = `${month}-01`;
  const endExclusiveDate = new Date(`${month}-01T12:00:00Z`);
  endExclusiveDate.setUTCMonth(endExclusiveDate.getUTCMonth() + 1);
  const endExclusive = endExclusiveDate.toISOString().slice(0, 10);
  const lastDate = new Date(`${endExclusive}T12:00:00Z`);
  lastDate.setUTCDate(0);
  const last = lastDate.toISOString().slice(0, 10);
  const startsAt = fromZonedTime(`${first}T00:00:00`, DEFAULT_TIMEZONE).toISOString();
  const endsAt = fromZonedTime(`${endExclusive}T00:00:00`, DEFAULT_TIMEZONE).toISOString();

  const [reportResult, categoriesResult, profileResult, entriesResult, openEntriesResult, calendarRules] = await Promise.all([
    supabase.rpc("monthly_report", { month_start: first, month_end: last, include_future: false }),
    supabase.rpc("monthly_category_summary", { month_start: first, month_end: last }),
    supabase.from("profiles").select("username,full_name").eq("id", user.id).single(),
    supabase.from("time_entries").select("id,clock_in,clock_out,category_id,note").lt("clock_in", endsAt).gt("clock_out", startsAt).is("deleted_at", null).not("clock_out", "is", null).order("clock_in"),
    supabase.from("time_entries").select("id,clock_in,clock_out,category_id,note").gte("clock_in", startsAt).lt("clock_in", endsAt).is("clock_out", null).is("deleted_at", null).order("clock_in"),
    getIsraelCalendarRules(Number(month.slice(0, 4))),
  ]);
  if (reportResult.error || categoriesResult.error || profileResult.error || entriesResult.error || openEntriesResult.error) {
    console.error("[report-xlsx] data query failed", { reportCode: reportResult.error?.code, categoriesCode: categoriesResult.error?.code, profileCode: profileResult.error?.code, entriesCode: entriesResult.error?.code, openEntriesCode: openEntriesResult.error?.code });
    return NextResponse.json({ message: he.errors.dataLoadDescription }, { status: 500 });
  }

  const today = israelToday();
  const baseDays: CalendarAwareReportDay[] = ((reportResult.data ?? []) as ReportRow[]).map((row) => ({ date: row.work_date, expectedMinutes: Number(row.expected_minutes) || 0, workedMinutes: completedWorkedMinutes(row.worked_minutes, row.first_clock_in, row.last_clock_out), creditedAbsenceMinutes: Number(row.credited_absence_minutes) || 0, manualAdjustmentMinutes: Number(row.manual_adjustment_minutes) || 0, finalBalanceMinutes: Number(row.final_balance_minutes) || 0, missingMinutes: Number(row.missing_minutes) || 0, overtimeMinutes: Number(row.overtime_minutes) || 0, sessions: Number(row.sessions) || 0, future: row.work_date > today, holidayLabel: row.holiday_label, shortenedDay: Boolean(row.shortened_day), provisional: Boolean(row.provisional) }));
  const days = applyIsraelCalendar(baseDays, calendarRules, false);
  const categories = (categoriesResult.data ?? []) as CategoryRow[];
  const categoryNames = new Map(categories.map((category) => [category.category_id, category.category_name]));
  const entries = ([...(entriesResult.data ?? []), ...(openEntriesResult.data ?? [])] as EntryRow[]).sort((a, b) => a.clock_in.localeCompare(b.clock_in));
  const monthLabel = new Intl.DateTimeFormat(DEFAULT_LOCALE, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
  const workbook = buildReportExcel({
    monthLabel,
    username: profileResult.data.full_name || profileResult.data.username,
    days: days.map((day) => ({ ...day, status: statusForDay(day) })),
    entries: entries.map((entry) => ({ id: entry.id, clockIn: entry.clock_in, clockOut: entry.clock_out, categoryName: entry.category_id ? categoryNames.get(entry.category_id) ?? he.report.uncategorized : he.report.uncategorized, note: entry.note ?? "" })),
    categories: categories.filter((category) => Number(category.minutes) > 0).map((category) => ({ name: category.category_name, minutes: Number(category.minutes) || 0 })),
  });
  const safeName = profileResult.data.username.replace(/[^\p{L}\p{N}_-]+/gu, "_");
  return new NextResponse(Buffer.from(workbook), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`ClockIn_${safeName}_${month}.xlsx`)}`, "Cache-Control": "private, no-store" } });
}
