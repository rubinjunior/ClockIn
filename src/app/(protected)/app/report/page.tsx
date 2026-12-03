import Link from "next/link";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { CalendarDays, ChevronLeft, ChevronRight, LayoutList } from "lucide-react";
import { ReportActions } from "@/components/reports/report-actions";
import { ReportDayFocus } from "@/components/reports/report-day-focus";
import { ReportDayAction, ReportDayActionProvider, type ReportVacation } from "@/components/reports/report-day-action";
import { ReportOverview, type CompositionItem } from "@/components/reports/report-overview";
import { type EditableEntry, type EntryFormCategory } from "@/components/entries/entry-form";
import { EntryEditorProvider } from "@/components/entries/entry-editor";
import { ReportEntryPicker } from "@/components/reports/report-entry-picker";
import { createClient } from "@/lib/supabase/server";
import { requireSuccessfulQueries } from "@/lib/supabase/query-error";
import { measureServerTask } from "@/lib/performance/server-timing";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { summarizeCategorizedSessions } from "@/lib/reports/category-summary";
import { formatMinutes, formatTime } from "@/lib/formatting";
import { demoCategories, demoEntries, demoReportRows, isDemoMode } from "@/lib/demo";
import { he } from "@/lib/i18n/he";
import { getIsraelCalendarRules } from "@/lib/holidays/israel";
import { applyIsraelCalendar } from "@/lib/reports/israel-calendar";
import { type LeaveEntryForBalance, type ScheduleForBalance } from "@/lib/leave/balances";
import { israelMonth, israelToday } from "@/lib/time/israel";
import { buildReportAnalytics, type ReportDayStatus } from "@/lib/reports/analytics";
import { elapsedCurrentDayTarget } from "@/lib/reports/current-target";
import { displayedWorkedMinutes } from "@/lib/reports/displayed-hours";
import { completedWorkedMinutes } from "@/lib/reports/worked-minutes";
import { expectedMinutesForDate, reconcileReportDays, scheduledStartTimeForDate, type ReportCalendarException } from "@/lib/reports/reconcile-days";

type ReportDay = {
  date: string;
  expectedMinutes: number;
  workedMinutes: number;
  creditedAbsenceMinutes: number;
  manualAdjustmentMinutes: number;
  finalBalanceMinutes: number;
  missingMinutes: number;
  overtimeMinutes: number;
  sessions: number;
  firstClockIn: string | null;
  lastClockOut: string | null;
  future: boolean;
  provisional?: boolean;
  holidayLabel: string | null;
  shortenedDay: boolean;
};

type ReportEntry = {
  id: string;
  clock_in: string;
  clock_out: string;
  category_id: string | null;
  note: string | null;
};

type ReportLeave = {
  id: string;
  leave_type: string;
  start_date: string;
  end_date: string;
  partial_minutes: number | null;
  note: string | null;
};

function shiftMonth(month: string, offset: number) {
  const date = new Date(month + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 7);
}

function reportHref(month: string, view: "list" | "calendar", extra: Record<string, string> = {}) {
  return "?" + new URLSearchParams({ month, view, ...extra }).toString();
}

function editableEntry(entry: ReportEntry, timezone: string): EditableEntry {
  return {
    id: entry.id,
    clockInLocal: formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd'T'HH:mm"),
    clockOutLocal: formatInTimeZone(entry.clock_out, timezone, "yyyy-MM-dd'T'HH:mm"),
    categoryId: entry.category_id,
    note: entry.note,
  };
}

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ month?: string; view?: string; editDate?: string; category?: string; status?: string; week?: string }> }) {
  const now = new Date();
  const params = await searchParams;
  const current = israelMonth(now);
  const month = /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month! : current;
  const view = params.view === "calendar" ? "calendar" : "list";
  const focusDate = /^\d{4}-\d{2}-\d{2}$/.test(params.editDate ?? "") ? params.editDate : undefined;
  const categoryFilter = params.category?.slice(0, 80);
  const statusValue = params.status?.slice(0, 40);
  const statusFilter = (["future", "inProgress", "holiday", "shortened", "vacation", "sick", "incomplete", "missingReport", "missingHours", "overtime", "completed", "friday"] as const).find((value) => value === statusValue);
  const weekFilter = /^\d{4}-\d{2}-\d{2}$/.test(params.week ?? "") ? params.week : undefined;
  const start = month + "-01";
  const last = new Date(month + "-01T00:00:00Z");
  last.setUTCMonth(last.getUTCMonth() + 1);
  last.setUTCDate(0);
  const end = last.toISOString().slice(0, 10);
  const endExclusiveDate = new Date(end + "T12:00:00Z");
  endExclusiveDate.setUTCDate(endExclusiveDate.getUTCDate() + 1);
  const today = israelToday(now);
  const demoMode = isDemoMode();
  const calendarRulesPromise = getIsraelCalendarRules(Number(month.slice(0, 4)));

  let timezone = "Asia/Jerusalem";
  let days: ReportDay[];
  let leaveEntries: ReportLeave[] = [];
  let categories: EntryFormCategory[] = [];
  let reportEntries: ReportEntry[] = [];
  let incompleteEntryDates: string[] = [];
  let schedules: ScheduleForBalance[] = [];
  let calendarExceptions: ReportCalendarException[] = [];

  if (demoMode) {
    days = demoReportRows(month).map((day) => ({ ...day, firstClockIn: null, lastClockOut: null, holidayLabel: null, shortenedDay: false, provisional: day.date === today }));
    categories = demoCategories();
    reportEntries = demoEntries()
      .filter((entry): entry is typeof entry & { clockOut: string } => Boolean(entry.clockOut) && formatInTimeZone(entry.clockIn, timezone, "yyyy-MM") === month)
      .map((entry) => ({ id: entry.id, clock_in: entry.clockIn, clock_out: entry.clockOut, category_id: entry.categoryId ?? null, note: entry.note ?? null }));
  } else {
    const [profile, supabase] = await Promise.all([getCurrentProfile(), createClient()]);
    timezone = profile.timezone;
    const startsAt = fromZonedTime(start + "T00:00:00", timezone).toISOString();
    const endsAt = fromZonedTime(endExclusiveDate.toISOString().slice(0, 10) + "T00:00:00", timezone).toISOString();

    const [reportResult, leaveResult, categoriesResult, entriesResult, incompleteResult, schedulesResult, exceptionsResult] = await measureServerTask("report-data", Promise.all([
      supabase.rpc("monthly_report", { month_start: start, month_end: end, include_future: true }),
      supabase.from("leave_entries").select("id,leave_type,start_date,end_date,partial_minutes,note").eq("status", "approved").lte("start_date", end).gte("end_date", start),
      supabase.from("work_categories").select("id,name,is_active").order("sort_order").order("created_at"),
      supabase.from("time_entries").select("id,clock_in,clock_out,category_id,note").lt("clock_in", endsAt).gt("clock_out", startsAt).is("deleted_at", null).not("clock_out", "is", null).order("clock_in"),
      supabase.from("time_entries").select("clock_in").gte("clock_in", startsAt).lt("clock_in", endsAt).is("clock_out", null).is("deleted_at", null),
      supabase.from("work_schedule_versions").select("effective_from,effective_to,work_schedule_days(weekday,is_workday,target_minutes,expected_start_time)").order("effective_from"),
      supabase.from("calendar_exceptions").select("exception_date,exception_type,target_minutes"),
    ]));
    requireSuccessfulQueries("report", [reportResult, leaveResult, categoriesResult, entriesResult, incompleteResult, schedulesResult, exceptionsResult]);

    days = (reportResult.data ?? []).map((row: {
      work_date: string;
      expected_minutes: number;
      worked_minutes: number;
      credited_absence_minutes: number;
      manual_adjustment_minutes: number;
      final_balance_minutes: number;
      missing_minutes: number;
      overtime_minutes: number;
      first_clock_in: string | null;
      last_clock_out: string | null;
      sessions: number;
      holiday_label: string | null;
      shortened_day: boolean;
      provisional?: boolean;
    }) => ({
      date: row.work_date,
      expectedMinutes: Number(row.expected_minutes),
      workedMinutes: completedWorkedMinutes(row.worked_minutes, row.first_clock_in, row.last_clock_out),
      creditedAbsenceMinutes: Number(row.credited_absence_minutes),
      manualAdjustmentMinutes: Number(row.manual_adjustment_minutes),
      finalBalanceMinutes: Number(row.final_balance_minutes),
      missingMinutes: Number(row.missing_minutes),
      overtimeMinutes: Number(row.overtime_minutes),
      firstClockIn: row.first_clock_in,
      lastClockOut: row.last_clock_out,
      sessions: Number(row.sessions),
      future: row.work_date > today,
      holidayLabel: row.holiday_label ?? null,
      shortenedDay: Boolean(row.shortened_day),
      provisional: Boolean(row.provisional),
    }));
    leaveEntries = leaveResult.data ?? [];
    categories = (categoriesResult.data ?? []).map((category) => ({ id: category.id, name: category.name, isActive: category.is_active }));
    reportEntries = (entriesResult.data ?? []).filter((entry): entry is ReportEntry => Boolean(entry.clock_out));
    incompleteEntryDates = [...new Set((incompleteResult.data ?? []).map((entry) => formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd")))];
    schedules = (schedulesResult.data ?? []).map((schedule) => ({ effectiveFrom: schedule.effective_from, effectiveTo: schedule.effective_to, days: schedule.work_schedule_days.map((day) => ({ weekday: day.weekday, isWorkday: day.is_workday, targetMinutes: Number(day.target_minutes), expectedStartTime: day.expected_start_time })) }));
    calendarExceptions = (exceptionsResult.data ?? []).map((item) => ({ date: item.exception_date, type: item.exception_type as ReportCalendarException["type"], targetMinutes: item.target_minutes == null ? null : Number(item.target_minutes) }));
  }

  const calendarRules = await calendarRulesPromise;
  if (schedules.length) {
    days = days.map((day) => ({
      ...day,
      expectedMinutes: expectedMinutesForDate({
        date: day.date,
        rpcExpectedMinutes: day.expectedMinutes,
        schedules,
        exceptions: calendarExceptions,
        rules: calendarRules,
      }),
    }));
  }
  days = applyIsraelCalendar(days, calendarRules, true);

  const normalizedLeaveEntries: LeaveEntryForBalance[] = leaveEntries.map((entry) => ({ leaveType: entry.leave_type as "vacation" | "sick", startDate: entry.start_date, endDate: entry.end_date, partialMinutes: entry.partial_minutes }));
  days = reconcileReportDays(days, normalizedLeaveEntries, true);
  const currentDay = days.find((day) => day.date === today);
  const currentDayExpectedMinutes = currentDay
    ? elapsedCurrentDayTarget({
        date: today,
        now,
        timezone,
        startTime: demoMode ? "08:30:00" : scheduledStartTimeForDate(today, schedules),
        targetMinutes: currentDay.expectedMinutes,
        workedMinutes: currentDay.workedMinutes + currentDay.creditedAbsenceMinutes,
      })
    : undefined;
  const vacationByDate: Record<string, ReportVacation> = {};
  const otherLeaveByDate: Record<string, true> = {};
  for (const day of days) {
    const leave = leaveEntries.find((entry) => entry.start_date <= day.date && entry.end_date >= day.date);
    if (leave?.leave_type === "vacation") vacationByDate[day.date] = { id: leave.id, startDate: leave.start_date, endDate: leave.end_date, partialMinutes: leave.partial_minutes, note: leave.note };
    else if (leave) otherLeaveByDate[day.date] = true;
  }
  const analytics = buildReportAnalytics({
    days,
    today,
    leaves: normalizedLeaveEntries,
    currentDayExpectedMinutes,
    incompleteEntryDates,
    entries: reportEntries.map((entry) => ({ id: entry.id, clockIn: entry.clock_in, clockOut: entry.clock_out })),
  });
  const vacationDays = days
    .filter((day) => analytics.statusByDate[day.date] === "vacation" && day.expectedMinutes > 0)
    .reduce((sum, day) => sum + day.creditedAbsenceMinutes / day.expectedMinutes, 0);
  const sickDays = days
    .filter((day) => analytics.statusByDate[day.date] === "sick" && day.expectedMinutes > 0)
    .reduce((sum, day) => sum + day.creditedAbsenceMinutes / day.expectedMinutes, 0);
  const monthLabel = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric" }).format(new Date(month + "-01T12:00:00Z"));
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const categorySummary = summarizeCategorizedSessions(reportEntries.map((entry) => ({ clockIn: entry.clock_in, clockOut: entry.clock_out, categoryId: entry.category_id })), timezone, start, end);
  const entriesByDate: Record<string, ReportEntry[]> = {};
  for (const entry of reportEntries) {
    const date = formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd");
    (entriesByDate[date] ??= []).push(entry);
  }
  const visibleCategories = categories.filter((category) => category.isActive || (categorySummary.totals[category.id] ?? 0) > 0);
  const fridayDays = days.filter((day) => new Date(day.date + "T12:00:00Z").getUTCDay() === 5 && day.workedMinutes > 0);
  const fridayMinutes = fridayDays.reduce((sum, day) => sum + day.workedMinutes, 0);
  const vacationMinutes = days.filter((day) => analytics.statusByDate[day.date] === "vacation").reduce((sum, day) => sum + day.creditedAbsenceMinutes, 0);
  const vacationToDateMinutes = days.filter((day) => day.date <= today && analytics.statusByDate[day.date] === "vacation").reduce((sum, day) => sum + day.creditedAbsenceMinutes, 0);
  const sickMinutes = days.filter((day) => analytics.statusByDate[day.date] === "sick").reduce((sum, day) => sum + day.creditedAbsenceMinutes, 0);
  const composition: CompositionItem[] = visibleCategories
    .filter((category) => (categorySummary.totals[category.id] ?? 0) > 0)
    .map((category) => ({ key: category.id, label: category.name, minutes: categorySummary.totals[category.id] ?? 0, days: categorySummary.dayCounts[category.id] ?? 0, href: reportHref(month, "list", { category: category.id }), tone: (categories.indexOf(category) % 5) + 1 }));
  if (categorySummary.uncategorizedMinutes > 0) composition.push({ key: "uncategorized", label: he.report.uncategorized, minutes: categorySummary.uncategorizedMinutes, days: categorySummary.uncategorizedDays, href: reportHref(month, "list", { category: "uncategorized" }), tone: 0 });
  if (fridayMinutes > 0) composition.push({ key: "friday", label: he.report.fridayWork, minutes: fridayMinutes, days: fridayDays.length, href: reportHref(month, "list", { status: "friday" }) });
  if (vacationDays > 0) composition.push({ key: "vacation", label: he.report.vacationDays, minutes: vacationMinutes, days: vacationDays, href: reportHref(month, "list", { status: "vacation" }) });
  if (sickDays > 0) composition.push({ key: "sick", label: he.report.sickDays, minutes: sickMinutes, days: sickDays, href: reportHref(month, "list", { status: "sick" }) });

  let visibleDays = days;
  let filterLabel: string | undefined;
  if (weekFilter) {
    const week = analytics.weeks.find((item) => item.key === weekFilter);
    if (week) {
      visibleDays = days.filter((day) => day.date >= week.startDate && day.date <= week.endDate);
      filterLabel = `${he.report.week} ${week.number}`;
    }
  } else if (categoryFilter === "uncategorized") {
    visibleDays = days.filter((day) => (categorySummary.uncategorizedByDate[day.date] ?? 0) > 0);
    filterLabel = he.report.uncategorized;
  } else if (categoryFilter && categoryNames.has(categoryFilter)) {
    visibleDays = days.filter((day) => (categorySummary.byDate[day.date]?.[categoryFilter] ?? 0) > 0);
    filterLabel = categoryNames.get(categoryFilter);
  } else if (statusFilter === "friday") {
    visibleDays = fridayDays;
    filterLabel = he.report.fridayWork;
  } else if (statusFilter) {
    visibleDays = days.filter((day) => analytics.statusByDate[day.date] === statusFilter);
    filterLabel = reportStatusLabel(statusFilter as ReportDayStatus);
  }

  return (
    <EntryEditorProvider categories={categories} timezone={timezone}>
      <ReportDayActionProvider>
      <div className="grid gap-4 sm:gap-5">
      <header className="app-page-header flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1>{he.report.title}</h1>
          <p className="muted text-sm">{monthLabel}{month !== current && <> · <Link className="font-semibold text-[var(--primary-hover)]" href={reportHref(current, view)}>{he.report.currentMonth}</Link></>}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <nav className="month-nav" aria-label={he.report.currentMonth}>
            <Link aria-label={he.report.previousMonth} href={reportHref(shiftMonth(month, -1), view)}><ChevronRight aria-hidden size={20} /></Link>
            <Link aria-label={he.report.nextMonth} href={reportHref(shiftMonth(month, 1), view)}><ChevronLeft aria-hidden size={20} /></Link>
          </nav>
          <ReportActions month={month} />
        </div>
      </header>

      <ReportOverview analytics={analytics} month={month} composition={composition} vacationMinutes={vacationToDateMinutes} />


      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="section-title">{he.report.daily}</h2>
          <div className="segmented-control no-print" role="group" aria-label={he.report.chooseView}>
            <Link href={reportHref(month, "list")} aria-current={view === "list" ? "page" : undefined} className="gap-2 whitespace-nowrap"><LayoutList aria-hidden size={18} />{he.report.listView}</Link>
            <Link href={reportHref(month, "calendar")} aria-current={view === "calendar" ? "page" : undefined} className="gap-2 whitespace-nowrap"><CalendarDays aria-hidden size={18} />{he.report.calendarView}</Link>
          </div>
        </div>

        {filterLabel && <div className="no-print mb-3 flex items-center justify-between gap-3 rounded-2xl bg-[var(--primary-soft)] px-4 py-3 text-sm font-bold text-[var(--primary)]"><span>{he.report.activeFilter}: {filterLabel}</span><Link href={reportHref(month, "list")} className="min-h-11 rounded-full bg-white px-4 py-2.5">{he.report.clearFilter}</Link></div>}

        {view === "calendar" ? (
          <CalendarView days={days} statusByDate={analytics.statusByDate} month={month} entriesByDate={entriesByDate} categoryByDate={categorySummary.byDate} categoryNames={categoryNames} vacationByDate={vacationByDate} otherLeaveByDate={otherLeaveByDate} />
        ) : (
          <ListView focusDate={focusDate} days={visibleDays} statusByDate={analytics.statusByDate} filtered={Boolean(filterLabel)} entriesByDate={entriesByDate} vacationByDate={vacationByDate} otherLeaveByDate={otherLeaveByDate} timezone={timezone} categoryNames={categoryNames} />
        )}
      </section>

      </div>
      </ReportDayActionProvider>
    </EntryEditorProvider>
  );
}

function ListView({ focusDate, days, statusByDate, filtered, entriesByDate, vacationByDate, otherLeaveByDate, timezone, categoryNames }: {
  focusDate?: string;
  days: ReportDay[];
  statusByDate: Record<string, ReportDayStatus>;
  filtered: boolean;
  entriesByDate: Record<string, ReportEntry[]>;
  vacationByDate: Record<string, ReportVacation>;
  otherLeaveByDate: Record<string, true>;
  timezone: string;
  categoryNames: Map<string, string>;
}) {
  if (!days.length) return <div className="card p-8 text-center"><p className="font-bold">{filtered ? he.report.filteredEmpty : he.report.empty}</p></div>;
  const headers = [he.report.date, he.report.startTime, he.report.endTime, he.report.worked, he.report.notes, he.report.status, he.report.edit];
  const grid = "md:grid-cols-[1.15fr_0.85fr_0.85fr_0.9fr_minmax(12rem,2fr)_1.2fr_0.9fr]";
  return (
    <>
      <ReportDayFocus date={focusDate} />
      <div className="grid gap-3 md:card md:block md:overflow-hidden" role="table" aria-label={he.report.daily}>
        <div role="row" className={`hidden bg-[var(--primary-soft)] text-sm text-[var(--primary)] md:grid ${grid}`}>
          {headers.map((header, index) => <div role="columnheader" className={`p-3 font-bold align-middle ${index === 0 || index === 4 || index === 5 ? "text-start" : "text-center"}`} key={header}>{header}</div>)}
        </div>
        {days.map((day) => {
          const entries = entriesByDate[day.date] ?? [];
          const notes = [...new Set([...entries.map((entry) => entry.note?.trim()), vacationByDate[day.date]?.note?.trim()].filter((note): note is string => Boolean(note)))];
          const status = statusByDate[day.date];
          return (
            <article
              role="row"
              tabIndex={-1}
              data-report-date={day.date}
              data-date={day.date}
              data-status={status}
              key={day.date}
              className={`card grid grid-cols-2 gap-3 p-4 md:rounded-none md:border-x-0 md:border-b-0 md:p-0 md:shadow-none md:grid ${grid}${status === "holiday" ? " report-row-holiday" : status === "shortened" ? " report-row-shortened" : ""}`}
            >
              <div role="cell" data-cell="date" className="text-start md:p-3">
                <span className="muted block text-xs md:hidden">{he.report.date}</span>
                <strong>{new Intl.DateTimeFormat("he-IL", { weekday: "short", day: "numeric", month: "numeric" }).format(new Date(day.date + "T12:00:00Z"))}</strong>
              </div>
              <ReportTimeCell cell="start" label={he.report.startTime} value={day.firstClockIn} timezone={timezone} />
              <ReportTimeCell cell="end" label={he.report.endTime} value={day.lastClockOut} timezone={timezone} />
              <DailyValue label={he.report.worked} minutes={day.workedMinutes} expectedMinutes={day.expectedMinutes} creditedMinutes={day.creditedAbsenceMinutes} balanceMinutes={day.finalBalanceMinutes} status={status} cell="worked" />
              <div role="cell" data-cell="notes" className="col-span-2 min-w-0 md:col-auto md:p-3">
                <span className="muted block text-xs md:hidden">{he.report.notes}</span>
                <span className={notes.length ? "block break-words text-sm" : "muted block text-sm"}>{notes.length ? notes.join(" · ") : he.report.noNotes}</span>
              </div>
              <div role="cell" data-cell="status" className="md:p-3 md:text-start"><span className="muted mb-1 block text-xs md:hidden">{he.report.status}</span><StatusBadge status={status} label={day.holidayLabel ?? reportStatusLabel(status)} /></div>
              <div role="cell" data-cell="actions" className="border-t border-[var(--border-soft)] pt-3 text-center md:border-0 md:p-2"><span className="muted mb-1 block text-xs md:hidden">{he.report.edit}</span><DayEntryActions date={day.date} entries={entries} timezone={timezone} categoryNames={categoryNames} expectedMinutes={day.expectedMinutes} workedMinutes={day.workedMinutes} allowTimeEntry={!day.future} vacation={vacationByDate[day.date]} hasOtherLeave={Boolean(otherLeaveByDate[day.date])} /></div>
            </article>
          );
        })}
      </div>
    </>
  );
}

function DailyValue({ label, minutes, expectedMinutes, creditedMinutes, balanceMinutes, status, cell }: { label: string; minutes: number; expectedMinutes: number; creditedMinutes: number; balanceMinutes: number; status: ReportDayStatus; cell: string }) {
  const balanceTone = balanceMinutes < 0 ? "text-[var(--error)]" : balanceMinutes > 0 ? "text-[var(--success)]" : "text-[var(--text-secondary)]";
  const showTargetDetail = expectedMinutes > 0 || balanceMinutes !== 0;
  const vacationCredit = status === "vacation" && creditedMinutes > 0;
  return <div role="cell" data-cell={cell} className="text-center md:p-3"><span className="muted block text-xs md:hidden">{label}</span><MinuteValue minutes={minutes + (vacationCredit ? creditedMinutes : 0)} />{vacationCredit ? <span className="mt-1 block text-[10px] leading-4 text-[var(--vacation)]">(<span className="metric-value inline-block">{formatMinutes(creditedMinutes)}</span> {he.report.vacationHoursIncluded})<span aria-hidden> · </span>{he.report.difference} <span className="metric-value inline-block">{formatMinutes(balanceMinutes)}</span></span> : showTargetDetail && (status === "inProgress"
    ? <span className="mt-1 block text-[10px] leading-4 text-[var(--text-secondary)]"><span>{he.report.dailyStandard} </span><span className="metric-value inline-block">{formatMinutes(expectedMinutes)}</span></span>
    : <span className={`mt-1 block text-[10px] leading-4 ${balanceTone}` }><span>{he.report.dailyStandard} </span><span className="metric-value inline-block">{formatMinutes(expectedMinutes)}</span><span aria-hidden> · </span>{he.report.difference} <span className="metric-value inline-block">{formatMinutes(balanceMinutes)}</span></span>)}</div>;
}

function ReportTimeCell({ cell, label, value, timezone }: { cell: string; label: string; value: string | null; timezone: string }) {
  return <div role="cell" data-cell={cell} className="text-center md:p-3"><span className="muted block text-xs md:hidden">{label}</span>{value ? <time className="metric-value" dateTime={value} dir="ltr">{formatTime(value, timezone)}</time> : <span className="muted" aria-label={he.report.noTime}>—</span>}</div>;
}

function CalendarView({ days, statusByDate, month, entriesByDate, categoryByDate, categoryNames, vacationByDate, otherLeaveByDate }: {
  days: ReportDay[];
  statusByDate: Record<string, ReportDayStatus>;
  month: string;
  entriesByDate: Record<string, ReportEntry[]>;
  categoryByDate: Record<string, Record<string, number>>;
  categoryNames: Map<string, string>;
  vacationByDate: Record<string, ReportVacation>;
  otherLeaveByDate: Record<string, true>;
}) {
  const offset = new Date(month + "-01T12:00:00Z").getUTCDay();
  return (
    <div className="card p-2 sm:p-4">
      <div className="grid grid-cols-7 gap-1 sm:gap-2" aria-hidden>{he.weekdaysShort.map((day) => <div key={day} className="p-1 text-center text-xs font-semibold text-[var(--text-secondary)]">{day}</div>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1 sm:gap-2">
        {Array.from({ length: offset }, (_, index) => <div key={"blank-" + index} aria-hidden />)}
        {days.map((day) => {
          const entries = entriesByDate[day.date] ?? [];
          const categoryMinutes = categoryByDate[day.date] ?? {};
          const status = statusByDate[day.date];
          return (
            <article key={day.date} data-status={status} className="cal-day min-w-0 overflow-hidden">
              <Link href={reportHref(month, "list", { editDate: day.date })} aria-label={`${he.report.openDay} ${day.date}`} className="absolute inset-0 rounded-[14px] sm:hidden" />
              <div className="flex items-start justify-between gap-1">
                <time className="text-sm font-bold" dateTime={day.date}>{Number(day.date.slice(-2))}</time>
                <span className="hidden sm:block"><ReportDayAction date={day.date} expectedMinutes={day.expectedMinutes} workedMinutes={day.workedMinutes} allowTimeEntry={!day.future} vacation={vacationByDate[day.date]} hasOtherLeave={Boolean(otherLeaveByDate[day.date])} /></span>
              </div>
              {(() => {
                const shown = displayedWorkedMinutes(day.workedMinutes, status === "vacation" ? day.creditedAbsenceMinutes : 0);
                const quiet = (status === "future" || status === "unscheduled") && shown === 0;
                return quiet ? null : <>
                  <p className="metric-value text-center text-[11px] font-bold sm:text-sm">{formatMinutes(shown)}</p>
                  <p className="hidden truncate text-center text-[11px] font-semibold sm:block" title={day.holidayLabel ?? reportStatusLabel(status)}>{day.holidayLabel ?? reportStatusLabel(status)}</p>
                </>;
              })()}
              <div className="hidden gap-1 lg:grid">
                {Object.entries(categoryMinutes).slice(0, 2).map(([categoryId, minutes]) => <span key={categoryId} className="truncate rounded-md bg-white/70 px-1 py-0.5 text-[10px]" title={categoryNames.get(categoryId)}>{categoryNames.get(categoryId)} · {formatMinutes(minutes)}</span>)}
              </div>
              {entries.length > 1 && <p className="muted text-center text-[10px]">{entries.length} {he.entries.multipleEntries}</p>}
            </article>
          );
        })}
      </div>
    </div>
  );
}

function DayEntryActions({ date, entries, timezone, categoryNames, expectedMinutes, workedMinutes, allowTimeEntry, vacation, hasOtherLeave }: { date: string; entries: ReportEntry[]; timezone: string; categoryNames: Map<string, string>; expectedMinutes: number; workedMinutes: number; allowTimeEntry: boolean; vacation?: ReportVacation; hasOtherLeave: boolean }) {
  const dateLabel = new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "numeric" }).format(new Date(date + "T12:00:00Z"));
  const editableEntries = entries.map((entry) => ({ id: entry.id, startTime: formatTime(entry.clock_in, timezone), endTime: formatTime(entry.clock_out, timezone), duration: formatMinutes(Math.round((new Date(entry.clock_out).getTime() - new Date(entry.clock_in).getTime()) / 60_000)), category: entry.category_id ? categoryNames.get(entry.category_id) ?? he.entries.noCategory : he.entries.noCategory, note: entry.note ?? "", editable: editableEntry(entry, timezone) }));
  return (
    <div className="flex flex-wrap items-center justify-center gap-1">
      <ReportEntryPicker entries={editableEntries} dateLabel={dateLabel} />
      <ReportDayAction date={date} expectedMinutes={expectedMinutes} workedMinutes={workedMinutes} allowTimeEntry={allowTimeEntry} vacation={vacation} hasOtherLeave={hasOtherLeave} />
    </div>
  );
}

function MinuteValue({ minutes }: { minutes: number }) {
  return <span className="metric-value inline-flex min-w-[6.5ch] justify-center text-center" dir="ltr">{formatMinutes(minutes)}</span>;
}
function reportStatusLabel(status: ReportDayStatus) {
  if (status === "future") return he.report.future;
  if (status === "inProgress") return he.report.inProgress;
  if (status === "unscheduled") return he.report.unscheduled;
  if (status === "holiday") return he.status.holiday;
  if (status === "shortened") return he.status.shortened;
  if (status === "vacation") return he.status.vacation;
  if (status === "sick") return he.status.sick;
  if (status === "incomplete") return he.report.statusIncomplete;
  if (status === "missingReport") return he.report.statusMissingReport;
  if (status === "missingHours") return he.report.statusMissingHours;
  if (status === "overtime") return he.status.overtime;
  return he.report.completed;
}

function StatusBadge({ status, label, compact = false }: { status: ReportDayStatus; label: string; compact?: boolean }) {
  const tones: Record<ReportDayStatus, string> = {
    future: "bg-[var(--surface-muted)] text-[var(--status-future)]",
    inProgress: "bg-[var(--primary-soft)] text-[var(--primary)]",
    unscheduled: "text-[var(--text-secondary)]",
    holiday: "bg-[var(--holiday-soft)] text-[var(--holiday)]",
    shortened: "bg-[var(--shortened-soft)] text-[var(--shortened)]",
    vacation: "bg-[var(--vacation-soft)] text-[var(--vacation)]",
    sick: "bg-[var(--sick-soft)] text-[var(--sick)]",
    incomplete: "bg-[var(--error-soft)] text-[var(--error)]",
    missingReport: "border border-[var(--missing-report-border)] bg-[var(--missing-report-soft)] text-[var(--missing-report)]",
    missingHours: "bg-[var(--error-soft)] text-[var(--error)]",
    overtime: "bg-[var(--success-soft)] text-[var(--success)]",
    completed: "bg-[var(--success-soft)] text-[var(--success)]",
  };
  const size = compact ? "max-w-full truncate px-1.5 py-0.5 text-[10px] sm:px-2" : "px-3 py-1 text-xs";
  if (status === "unscheduled") return <span aria-label={label} title={label} className="muted inline-flex justify-center">—</span>;
  return <span title={label} className={`inline-flex rounded-full font-bold ${size} ${tones[status]}`}>{label}</span>;
}
