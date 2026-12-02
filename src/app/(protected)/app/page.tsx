import { addDays, format, startOfDay, subDays } from "date-fns";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { BellRing, CalendarRange, ChevronLeft, Palmtree, Scale, Settings, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { LiveClockCard, type ClockCategory } from "@/components/clock/live-clock-card";
import { EntryEditorProvider, EntryEditorTrigger } from "@/components/entries/entry-editor";
import type { EditableEntry, EntryFormCategory } from "@/components/entries/entry-form";
import { WeekBoard, type WeekBoardBlock, type WeekBoardDay, type WeekBoardLegendItem } from "@/components/dashboard/week-board";
import { ReportAlerts } from "@/components/reports/report-alerts";
import { formatCurrency, formatLocalDate, formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";
import { createClient } from "@/lib/supabase/server";
import { requireSuccessfulQueries } from "@/lib/supabase/query-error";
import { requireUser } from "@/lib/supabase/session";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { measureServerTask } from "@/lib/performance/server-timing";
import { demoEntries, demoReportRows, isDemoMode } from "@/lib/demo";
import { getIsraelCalendarRules } from "@/lib/holidays/israel";
import { applyIsraelCalendar } from "@/lib/reports/israel-calendar";
import { buildReportAnalytics } from "@/lib/reports/analytics";
import { elapsedCurrentDayTarget } from "@/lib/reports/current-target";
import { estimateMonthlyCompensation, type CompensationEstimate, type CompensationTerm } from "@/lib/reports/compensation";
import { expectedMinutesForDate, reconcileReportDays, scheduledStartTimeForDate, type ReportCalendarException } from "@/lib/reports/reconcile-days";
import { completedWorkedMinutes } from "@/lib/reports/worked-minutes";
import { calculateLeaveBalances, type ExceptionForBalance, type LeaveEntryForBalance, type ScheduleForBalance } from "@/lib/leave/balances";

type DashboardReportRow = {
  work_date: string; expected_minutes: number; worked_minutes: number; credited_absence_minutes: number;
  manual_adjustment_minutes: number; final_balance_minutes: number; missing_minutes: number; overtime_minutes: number;
  first_clock_in: string | null; last_clock_out: string | null;
  sessions: number; holiday_label: string | null; shortened_day: boolean; provisional?: boolean;
};
type ReminderSetting = {
  reminder_type: "clock_in" | "clock_out";
  local_time: string;
  timezone: string;
  weekdays: number[];
};
type EmploymentTermRow = {
  effective_from: string;
  effective_to: string | null;
  compensation_enabled: boolean;
  mode: "hidden" | "hourly" | "global";
  hourly_rate: number | null;
  monthly_salary: number | null;
};

function findNextReminder(settings: ReminderSetting[], now: Date, timezone: string) {
  const localNow = toZonedTime(now, timezone);
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = addDays(startOfDay(localNow), offset);
    const candidates = settings
      .filter((setting) => setting.weekdays.includes(day.getDay()))
      .map((setting) => {
        const [hours, minutes] = setting.local_time.split(":").map(Number);
        const due = new Date(day);
        due.setHours(hours, minutes, 0, 0);
        return { setting, due };
      })
      .filter(({ due }) => due > localNow)
      .sort((a, b) => a.due.getTime() - b.due.getTime());
    if (candidates[0]) return candidates[0].setting;
  }
  return null;
}

export default async function DashboardPage() {
  const now = new Date();
  const today = formatInTimeZone(now, "Asia/Jerusalem", "yyyy-MM-dd");
  const monthStart = today.slice(0, 7) + "-01";
  const user = await requireUser();
  let profile: { username: string; timezone: string } | null = null;
  let active: { clock_in: string; category_id?: string | null } | null = null;
  let recent: Array<{ id: string; clock_in: string; clock_out: string | null; category_id: string | null; note: string | null }> = [];
  let categories: EntryFormCategory[] = [];
  let weeklyWorked = 0;
  let weeklyExpected = 0;
  let todayWorked = 0;
  let todayExpected = 0;
  let vacationMinutes = 0;
  let sickMinutes = 0;
  let nextReminder: ReminderSetting | null = null;
  let compensation: CompensationEstimate = { visible: false, amount: 0, mode: "hidden" };
  let currentDayExpectedMinutes: number | undefined;
  let dashboardAnalytics = buildReportAnalytics({ days: [], today, leaves: [] });
  let weekStart = today;
  let weekEntries: Array<{ id: string; clock_in: string; clock_out: string | null; category_id: string | null; note: string | null }> = [];

  if (isDemoMode()) {
    profile = { username: user.user_metadata.username, timezone: "Asia/Jerusalem" };
    const activeValue = (await cookies()).get("clockin_demo_active")?.value;
    active = activeValue ? { clock_in: activeValue, category_id: (await cookies()).get("clockin_demo_category")?.value ?? null } : null;
    recent = demoEntries().map((entry) => ({ id: entry.id, clock_in: entry.clockIn, clock_out: entry.clockOut, category_id: entry.categoryId ?? null, note: entry.note ?? null }));
    weeklyWorked = recent.reduce((total, entry) => total + (entry.clock_out ? Math.round((new Date(entry.clock_out).getTime() - new Date(entry.clock_in).getTime()) / 60000) : 0), 0);
    const demoDays = demoReportRows(today.slice(0, 7));
    const demoCompensationTerms: CompensationTerm[] = [{ effectiveFrom: monthStart, effectiveTo: null, enabled: true, mode: "hourly", hourlyRate: 62.5, monthlySalary: null }];
    compensation = estimateMonthlyCompensation(demoDays.filter((day) => day.date <= today), demoCompensationTerms, false);
    const demoToday = demoDays.find((day) => day.date === today);
    currentDayExpectedMinutes = demoToday ? elapsedCurrentDayTarget({ date: today, now, timezone: "Asia/Jerusalem", startTime: "08:30:00", targetMinutes: demoToday.expectedMinutes }) : undefined;
    dashboardAnalytics = buildReportAnalytics({ days: demoDays, today, leaves: [], currentDayExpectedMinutes });
    const localNow = toZonedTime(now, "Asia/Jerusalem");
    weekStart = format(subDays(localNow, localNow.getDay()), "yyyy-MM-dd");
    categories = demoCategories();
    weekEntries = demoWeekEntries(weekStart, today);
    if (active) weekEntries.push({ id: "demo-active", clock_in: active.clock_in, clock_out: null, category_id: active.category_id ?? null, note: null });
    for (const entry of weekEntries.filter((item) => item.clock_out)) {
      const minutes = Math.round((new Date(entry.clock_out!).getTime() - new Date(entry.clock_in).getTime()) / 60000);
      weeklyWorked += minutes;
      if (entry.clock_in.slice(0, 10) === today) todayWorked += minutes;
    }
    weeklyExpected = 510 * Math.min(5, localNow.getDay() + 1);
    todayExpected = localNow.getDay() <= 4 ? 510 : 0;
  } else {
    profile = await getCurrentProfile();
    const supabase = await createClient();
    const timezone = profile?.timezone ?? "Asia/Jerusalem";
    const localNow = toZonedTime(new Date(), timezone);

    weekStart = format(subDays(localNow, localNow.getDay()), "yyyy-MM-dd");
    const rangeStart = weekStart < monthStart ? weekStart : monthStart;
    const rangeStartsAt = fromZonedTime(rangeStart + "T00:00:00", timezone).toISOString();
    const calendarRulesPromise = Promise.all([...new Set([weekStart.slice(0, 4), today.slice(0, 4)])].map((year) => getIsraelCalendarRules(Number(year))));
    const monthStartsAt = fromZonedTime(monthStart + "T00:00:00", timezone).toISOString();
    const tomorrowStartsAt = fromZonedTime(format(addDays(localNow, 1), "yyyy-MM-dd") + "T00:00:00", timezone).toISOString();

    const [recentResult, balancesResult, remindersResult, leavesResult, schedulesResult, exceptionsResult, categoriesResult, compensationReportResult, compensationTermsResult, monthEntriesResult] = await measureServerTask("dashboard-data", Promise.all([
      supabase.from("time_entries").select("id,clock_in,clock_out,category_id,note").is("deleted_at", null).order("clock_in", { ascending: false }).limit(20),
      supabase.from("leave_balance_adjustments").select("leave_type,minutes").lte("effective_date", today),
      supabase.from("reminder_settings").select("reminder_type,local_time,timezone,weekdays").eq("enabled", true),
      supabase.from("leave_entries").select("leave_type,start_date,end_date,partial_minutes").eq("status", "approved").lte("start_date", today),
      supabase.from("work_schedule_versions").select("effective_from,effective_to,work_schedule_days(weekday,is_workday,target_minutes,expected_start_time)").order("effective_from"),
      supabase.from("calendar_exceptions").select("exception_date,exception_type,target_minutes").lte("exception_date", today),
      supabase.from("work_categories").select("id,name,is_active").order("sort_order").order("created_at"),
      supabase.rpc("monthly_report", { month_start: monthStart, month_end: today, include_future: false }),
      supabase.from("employment_terms").select("effective_from,effective_to,compensation_enabled,mode,hourly_rate,monthly_salary").lte("effective_from", today).or(`effective_to.is.null,effective_to.gte.${monthStart}`).order("effective_from"),
      supabase.from("time_entries").select("id,clock_in,clock_out,category_id,note").gte("clock_in", rangeStartsAt).lt("clock_in", tomorrowStartsAt).is("deleted_at", null).order("clock_in"),
    ]));
    requireSuccessfulQueries("dashboard", [recentResult, balancesResult, remindersResult, leavesResult, schedulesResult, exceptionsResult, categoriesResult, compensationReportResult, compensationTermsResult, monthEntriesResult]);

    active = recentResult.data?.find((entry) => !entry.clock_out) ?? null;
    recent = (recentResult.data ?? []).filter((entry) => Boolean(entry.clock_out)).slice(0, 4);
    categories = (categoriesResult.data ?? []).map((category) => ({ id: category.id, name: category.name, isActive: category.is_active }));
    const calendarRules = (await calendarRulesPromise).flat();
    const leaveRows: LeaveEntryForBalance[] = (leavesResult.data ?? []).map((entry) => ({ leaveType: entry.leave_type as "vacation" | "sick", startDate: entry.start_date, endDate: entry.end_date, partialMinutes: entry.partial_minutes }));
    const normalizedSchedules: ScheduleForBalance[] = (schedulesResult.data ?? []).map((schedule) => ({ effectiveFrom: schedule.effective_from, effectiveTo: schedule.effective_to, days: schedule.work_schedule_days.map((day) => ({ weekday: day.weekday, isWorkday: day.is_workday, targetMinutes: Number(day.target_minutes), expectedStartTime: day.expected_start_time })) }));
    const calendarExceptions: ReportCalendarException[] = (exceptionsResult.data ?? []).map((item) => ({ date: item.exception_date, type: item.exception_type as ReportCalendarException["type"], targetMinutes: item.target_minutes == null ? null : Number(item.target_minutes) }));
    let monthDays = applyIsraelCalendar((compensationReportResult.data ?? []).map((row: DashboardReportRow) => ({
      date: row.work_date,
      expectedMinutes: Number(row.expected_minutes) || 0,
      workedMinutes: completedWorkedMinutes(row.worked_minutes, row.first_clock_in, row.last_clock_out),
      creditedAbsenceMinutes: Number(row.credited_absence_minutes) || 0,
      manualAdjustmentMinutes: Number(row.manual_adjustment_minutes) || 0,
      finalBalanceMinutes: Number(row.final_balance_minutes) || 0,
      missingMinutes: Number(row.missing_minutes) || 0,
      overtimeMinutes: Number(row.overtime_minutes) || 0,
      sessions: Number(row.sessions) || 0,
      future: row.work_date > today,
      provisional: Boolean(row.provisional) || row.work_date === today,
      holidayLabel: row.holiday_label ?? null,
      shortenedDay: Boolean(row.shortened_day),
    })), calendarRules, false);
    monthDays = monthDays.map((day) => ({
      ...day,
      expectedMinutes: expectedMinutesForDate({ date: day.date, rpcExpectedMinutes: day.expectedMinutes, schedules: normalizedSchedules, exceptions: calendarExceptions, rules: calendarRules }),
    }));
    monthDays = reconcileReportDays(monthDays, leaveRows, false);
    const monthToday = monthDays.find((day) => day.date === today);
    currentDayExpectedMinutes = monthToday ? elapsedCurrentDayTarget({ date: today, now, timezone, startTime: scheduledStartTimeForDate(today, normalizedSchedules), targetMinutes: monthToday.expectedMinutes }) : undefined;
    const rangeEntries = monthEntriesResult.data ?? [];
    const monthStartTime = new Date(monthStartsAt).getTime();
    const monthEntries = rangeEntries.filter((entry) => new Date(entry.clock_in).getTime() >= monthStartTime);
    weekEntries = rangeEntries.filter((entry) => formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd") >= weekStart);
    const incompleteEntryDates = [...new Set(monthEntries.filter((entry) => !entry.clock_out).map((entry) => formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd")))];
    dashboardAnalytics = buildReportAnalytics({
      days: monthDays,
      today,
      leaves: leaveRows,
      currentDayExpectedMinutes,
      incompleteEntryDates,
      entries: monthEntries.filter((entry): entry is typeof entry & { clock_out: string } => Boolean(entry.clock_out)).map((entry) => ({ id: entry.id, clockIn: entry.clock_in, clockOut: entry.clock_out })),
    });
    const compensationDays = monthDays.map((day) => ({ date: day.date, workedMinutes: day.workedMinutes, creditedAbsenceMinutes: day.creditedAbsenceMinutes, future: day.future }));
    const compensationTerms: CompensationTerm[] = ((compensationTermsResult.data ?? []) as EmploymentTermRow[]).map((term) => ({
      effectiveFrom: term.effective_from,
      effectiveTo: term.effective_to,
      enabled: term.compensation_enabled,
      mode: term.mode,
      hourlyRate: term.hourly_rate == null ? null : Number(term.hourly_rate),
      monthlySalary: term.monthly_salary == null ? null : Number(term.monthly_salary),
    }));
    compensation = estimateMonthlyCompensation(compensationDays, compensationTerms, false);

    const weekDays = monthDays.filter((row) => row.date >= weekStart);

    for (const row of weekDays) {
      weeklyWorked += row.workedMinutes;
      weeklyExpected += row.date === today
        ? Math.max(currentDayExpectedMinutes ?? row.expectedMinutes, row.creditedAbsenceMinutes)
        : row.expectedMinutes;
      if (row.date === today) {
        todayWorked = row.workedMinutes;
        todayExpected = row.expectedMinutes;
      }
    }

    const leaveYearSet = new Set<number>([Number(today.slice(0, 4))]);
    for (const entry of leaveRows) {
      for (let year = Number(entry.startDate.slice(0, 4)); year <= Number(entry.endDate.slice(0, 4)); year += 1) leaveYearSet.add(year);
    }
    const leaveYears = [...leaveYearSet];
    const leaveRules = (await Promise.all(leaveYears.map((year) => getIsraelCalendarRules(year)))).flat();
    const leaveBalances = calculateLeaveBalances({
      asOf: today,
      adjustments: (balancesResult.data ?? []).map((item) => ({ leaveType: item.leave_type as "vacation" | "sick", minutes: Number(item.minutes) })),
      leaves: leaveRows,
      schedules: normalizedSchedules,
      exceptions: calendarExceptions as ExceptionForBalance[],
      rules: leaveRules,
    });
    vacationMinutes = leaveBalances.vacation;
    sickMinutes = leaveBalances.sick;

    nextReminder = findNextReminder((remindersResult.data ?? []) as ReminderSetting[], new Date(), timezone);
  }

  const reminderLabel = nextReminder?.reminder_type === "clock_in" ? he.clock.start : he.clock.stop;
  const compensationDetail = compensation.mode === "hourly" ? he.dashboard.compensationHourlyDetail : compensation.mode === "global" ? he.dashboard.compensationGlobalDetail : he.dashboard.compensationMixedDetail;

  const timezone = profile?.timezone ?? "Asia/Jerusalem";
  const weeklyRemaining = Math.max(0, weeklyExpected - weeklyWorked);
  const monthBalance = dashboardAnalytics.balanceToDateMinutes;
  const monthDone = dashboardAnalytics.workedToDateMinutes + dashboardAnalytics.creditedToDateMinutes + dashboardAnalytics.adjustmentToDateMinutes;
  const board = buildWeekBoard({ weekStart, today, now, timezone, entries: weekEntries, categories });
  const clockCategories: ClockCategory[] = categories.map((category, index) => ({ id: category.id, name: category.name, tone: (index % 5) + 1, isActive: category.isActive }))
    .filter((category) => category.isActive || category.id === active?.category_id)
    .map(({ id, name, tone }) => ({ id, name, tone }));

  return (
    <EntryEditorProvider categories={categories} timezone={timezone}>
      <div className="grid gap-5">
        <header className="app-page-header flex flex-wrap items-center justify-between gap-3">
          <div><h1>{he.dashboard.pageTitle}</h1><p className="muted text-sm">{formatLocalDate(now, { dateStyle: undefined, weekday: "long", day: "numeric", month: "long" })}</p></div>
          <div className="flex items-center gap-2">
            <EntryEditorTrigger ariaLabel={he.entries.add} showLabel variant="secondary" />
            <Link href="/app/settings" aria-label={he.dashboard.openSettings} className="icon-button"><Settings aria-hidden size={20} /></Link>
          </div>
        </header>

        <LiveClockCard activeClockIn={active?.clock_in} activeCategoryId={active?.category_id ?? null} categories={clockCategories} workedMinutes={todayWorked} expectedMinutes={todayExpected} />

        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label={he.dashboard.weeklySnapshot} role="group">
          <StatCard tone={2} icon={CalendarRange} label={he.dashboard.weeklyProgress} value={formatMinutes(weeklyWorked)} detail={weeklyExpected ? `${he.dashboard.outOf} ${formatMinutes(weeklyExpected)} · ${he.dashboard.weekRemaining} ${formatMinutes(weeklyRemaining)}` : he.dashboard.noWeeklyTarget} progress={weeklyExpected ? weeklyWorked / weeklyExpected : 0} progressLabel={he.dashboard.weeklyProgress} />
          <StatCard tone={3} icon={Scale} label={he.dashboard.monthBalance} value={`${monthBalance > 0 ? "+" : ""}${formatMinutes(monthBalance)}`} detail={`${he.dashboard.monthWorked} ${formatMinutes(monthDone)}`} progress={dashboardAnalytics.targetToDateMinutes ? monthDone / dashboardAnalytics.targetToDateMinutes : 0} />
          {compensation.visible
            ? <StatCard tone={5} icon={Wallet} label={he.dashboard.compensation} value={formatCurrency(compensation.amount)} detail={compensationDetail} progress={dashboardAnalytics.fullTargetMinutes ? monthDone / dashboardAnalytics.fullTargetMinutes : 0} />
            : <StatCard tone={5} icon={Palmtree} label={he.dashboard.vacation} value={formatMinutes(vacationMinutes)} detail={`${he.dashboard.sick} ${formatMinutes(sickMinutes)}`} />}
          <StatCard tone={4} icon={BellRing} label={he.dashboard.reminder} value={nextReminder?.local_time.slice(0, 5) ?? "—"} detail={nextReminder ? reminderLabel : he.dashboard.noReminder} />
        </div>

        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ReportAlerts analytics={dashboardAnalytics} month={today.slice(0, 7)} />
          <section className="card p-5" aria-labelledby="balances-title">
            <h2 id="balances-title" className="mb-4 text-base font-semibold">{he.dashboard.balances}</h2>
            <Balance label={he.dashboard.vacationShort} minutes={vacationMinutes} tone={2} />
            <Balance label={he.dashboard.sickShort} minutes={sickMinutes} tone={4} />
            <Link href="/app/report" className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--primary)]">{he.dashboard.fullReport}<ChevronLeft aria-hidden size={16} /></Link>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">{he.dashboard.myWeek}</h2>
          <Link href="/app/entries" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--primary)]">{he.dashboard.allEntries}<ChevronLeft aria-hidden size={16} /></Link>
        </div>
        <WeekBoard days={board.days} blocks={board.blocks} nowMinute={board.nowMinute} legend={board.legend} />
      </div>
    </EntryEditorProvider>
  );
}

function StatCard({ tone, icon: Icon, label, value, detail, progress, progressLabel }: { tone: number; icon: LucideIcon; label: string; value: string; detail?: string; progress?: number; progressLabel?: string }) {
  const percent = Math.max(0, Math.min(100, Math.round((progress ?? 0) * 100)));
  const barProps = progressLabel
    ? { role: "progressbar" as const, "aria-label": progressLabel, "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": percent }
    : { "aria-hidden": true as const };
  return <article className={`stat-card tone-${tone}`}>
    <div className="stat-card-head">
      <h3 className="stat-card-label">{label}</h3>
      <span className="stat-card-icon" aria-hidden><Icon size={18} strokeWidth={2} /></span>
    </div>
    <div className="min-w-0">
      <p className="stat-card-value metric-value text-start">{value}</p>
      {detail && <p className="stat-card-detail" title={detail}>{detail}</p>}
    </div>
    {progress !== undefined && <span className="stat-card-bar" {...barProps}><span style={{ width: `${percent}%` }} /></span>}
  </article>;
}

function Balance({ label, minutes, tone }: { label: string; minutes: number; tone: number }) {
  const percent = Math.max(0, Math.min(100, (minutes / (20 * 510)) * 100));
  return <div className="mb-3">
    <div className="flex items-center justify-between text-sm"><span>{label}</span><b className="metric-value">{formatMinutes(minutes)}</b></div>
    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]"><span className={`block h-full rounded-full tone-${tone}`} style={{ width: `${percent}%`, background: "var(--tone)" }} /></div>
  </div>;
}

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
type BoardEntry = { id: string; clock_in: string; clock_out: string | null; category_id: string | null; note: string | null };

function buildWeekBoard({ weekStart, today, now, timezone, entries, categories }: { weekStart: string; today: string; now: Date; timezone: string; entries: BoardEntry[]; categories: EntryFormCategory[] }) {
  const start = new Date(`${weekStart}T12:00:00Z`);
  const days: WeekBoardDay[] = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    const iso = date.toISOString().slice(0, 10);
    return { date: iso, name: DAY_NAMES[index], label: `${iso.slice(8, 10)}.${iso.slice(5, 7)}`, isToday: iso === today, isOff: index >= 5 };
  });
  const toneById = new Map(categories.map((category, index) => [category.id, (index % 5) + 1]));
  const nameById = new Map(categories.map((category) => [category.id, category.name]));
  const minuteOf = (value: Date | string) => {
    const [hours, minutes] = formatInTimeZone(value, timezone, "HH:mm").split(":").map(Number);
    return hours * 60 + minutes;
  };
  const blocks: WeekBoardBlock[] = [];
  for (const entry of entries) {
    const date = formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd");
    const dayIndex = days.findIndex((day) => day.date === date);
    if (dayIndex < 0) continue;
    const live = !entry.clock_out;
    const startMinute = minuteOf(entry.clock_in);
    let endMinute = 24 * 60;
    if (entry.clock_out) {
      if (formatInTimeZone(entry.clock_out, timezone, "yyyy-MM-dd") === date) endMinute = minuteOf(entry.clock_out);
    } else if (date === today) {
      endMinute = minuteOf(now);
    }
    const editable: EditableEntry | undefined = entry.clock_out && !entry.id.startsWith("demo-") ? {
      id: entry.id,
      clockInLocal: formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd'T'HH:mm"),
      clockOutLocal: formatInTimeZone(entry.clock_out, timezone, "yyyy-MM-dd'T'HH:mm"),
      categoryId: entry.category_id,
      note: entry.note,
    } : undefined;
    blocks.push({
      id: entry.id,
      dayIndex,
      startMinute,
      endMinute: Math.max(endMinute, startMinute + 15),
      live,
      tone: entry.category_id ? toneById.get(entry.category_id) ?? 0 : 0,
      title: entry.category_id ? nameById.get(entry.category_id) ?? he.categories.archived : he.dashboard.noCategory,
      editable,
    });
  }
  const legendMap = new Map<string, number>();
  for (const block of blocks) legendMap.set(block.title, block.tone);
  const legend: WeekBoardLegendItem[] = [...legendMap].map(([name, tone]) => ({ name, tone }));
  return { days, blocks, legend, nowMinute: days.some((day) => day.isToday) ? minuteOf(now) : null };
}

function demoCategories(): EntryFormCategory[] {
  return [
    { id: "00000000-0000-4000-8000-0000000000c1", name: "פיתוח", isActive: true },
    { id: "00000000-0000-4000-8000-0000000000c2", name: "פגישות", isActive: true },
    { id: "00000000-0000-4000-8000-0000000000c3", name: "תמיכה", isActive: true },
    { id: "00000000-0000-4000-8000-0000000000c4", name: "הדרכה", isActive: true },
  ];
}

function demoWeekEntries(weekStart: string, today: string): BoardEntry[] {
  const plan: Array<[number, string, string, string]> = [
    [0, "08:30", "12:00", "00000000-0000-4000-8000-0000000000c1"], [0, "12:30", "13:30", "00000000-0000-4000-8000-0000000000c2"], [0, "13:45", "17:15", "00000000-0000-4000-8000-0000000000c1"],
    [1, "09:00", "10:00", "00000000-0000-4000-8000-0000000000c2"], [1, "10:00", "14:15", "00000000-0000-4000-8000-0000000000c3"], [1, "14:45", "18:00", "00000000-0000-4000-8000-0000000000c1"],
    [2, "08:15", "11:00", "00000000-0000-4000-8000-0000000000c4"], [2, "11:30", "15:50", "00000000-0000-4000-8000-0000000000c1"],
    [3, "08:40", "12:10", "00000000-0000-4000-8000-0000000000c1"], [3, "13:00", "17:20", "00000000-0000-4000-8000-0000000000c3"],
    [4, "09:10", "13:00", "00000000-0000-4000-8000-0000000000c1"],
  ];
  const start = new Date(`${weekStart}T12:00:00Z`);
  return plan.flatMap(([offset, from, to, category], index) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + offset);
    const date = day.toISOString().slice(0, 10);
    if (date >= today) return [];
    const clockIn = fromZonedTime(`${date}T${from}:00`, "Asia/Jerusalem");
    const clockOut = fromZonedTime(`${date}T${to}:00`, "Asia/Jerusalem");
    return [{ id: `demo-${index}`, clock_in: clockIn.toISOString(), clock_out: clockOut.toISOString(), category_id: category, note: null }];
  });
}
