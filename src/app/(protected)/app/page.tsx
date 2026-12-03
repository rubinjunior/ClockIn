import { addDays, format, startOfDay, subDays } from "date-fns";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import { BellRing, CalendarRange, Palmtree, Scale, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { LiveClockCard, type ClockCategory } from "@/components/clock/live-clock-card";
import { EntryEditorProvider, EntryEditorTrigger } from "@/components/entries/entry-editor";
import type { EntryFormCategory } from "@/components/entries/entry-form";
import { DayTimeline, type TimelineLegendItem, type TimelineSegment } from "@/components/dashboard/day-timeline";
import { WeekBars, type WeekBarDay } from "@/components/dashboard/week-bars";
import { ReportAlerts } from "@/components/reports/report-alerts";
import { formatLocalDate, formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";
import { CountUp } from "@/components/shared/count-up";
import { categoryLabel, categoryTone, readCategoryStyle } from "@/lib/categories/style";
import { createClient } from "@/lib/supabase/server";
import { requireSuccessfulQueries } from "@/lib/supabase/query-error";
import { requireUser } from "@/lib/supabase/session";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { measureServerTask } from "@/lib/performance/server-timing";
import { demoCategories, demoReportRows, demoWeekEntries, isDemoMode } from "@/lib/demo";
import { getIsraelCalendarRules } from "@/lib/holidays/israel";
import { applyIsraelCalendar } from "@/lib/reports/israel-calendar";
import { buildReportAnalytics } from "@/lib/reports/analytics";
import { elapsedCurrentDayTarget, shiftEndMinute, weekdayShifts, type WeekdayShifts } from "@/lib/reports/current-target";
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
  let profile: { username: string; timezone: string; displayName: string } | null = null;
  const targetByDate: Record<string, number> = {};
  let active: { clock_in: string; category_id?: string | null } | null = null;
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
  let todayStartTime: string | null = null;
  let shifts: WeekdayShifts = {};
  let dashboardAnalytics = buildReportAnalytics({ days: [], today, leaves: [] });
  let weekStart = today;
  let weekEntries: Array<{ id: string; clock_in: string; clock_out: string | null; category_id: string | null; note: string | null }> = [];

  if (isDemoMode()) {
    profile = { username: user.user_metadata.username, timezone: "Asia/Jerusalem", displayName: user.user_metadata.username ?? "" };
    const activeValue = (await cookies()).get("clockin_demo_active")?.value;
    active = activeValue ? { clock_in: activeValue, category_id: (await cookies()).get("clockin_demo_category")?.value ?? null } : null;
    const demoDays = demoReportRows(today.slice(0, 7));
    const demoCompensationTerms: CompensationTerm[] = [{ effectiveFrom: monthStart, effectiveTo: null, enabled: true, mode: "hourly", hourlyRate: 62.5, monthlySalary: null }];
    compensation = estimateMonthlyCompensation(demoDays.filter((day) => day.date <= today), demoCompensationTerms, false);
    const demoToday = demoDays.find((day) => day.date === today);
    currentDayExpectedMinutes = demoToday ? elapsedCurrentDayTarget({ date: today, now, timezone: "Asia/Jerusalem", startTime: "08:30:00", targetMinutes: demoToday.expectedMinutes, workedMinutes: demoToday.workedMinutes }) : undefined;
    todayStartTime = "08:30:00";
    shifts = weekdayShifts(demoDays.filter((day) => day.expectedMinutes > 0).map((day) => ({ date: day.date, startTime: "08:30:00", targetMinutes: day.expectedMinutes })));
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
    for (let index = 0; index < 5; index += 1) targetByDate[format(addDays(new Date(`${weekStart}T12:00:00`), index), "yyyy-MM-dd")] = 510;
  } else {
    const currentProfile = await getCurrentProfile();
    profile = { username: currentProfile.username, timezone: currentProfile.timezone, displayName: currentProfile.full_name || currentProfile.username };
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
      supabase.from("work_categories").select("*").order("sort_order").order("created_at"),
      supabase.rpc("monthly_report", { month_start: monthStart, month_end: today, include_future: false }),
      supabase.from("employment_terms").select("effective_from,effective_to,compensation_enabled,mode,hourly_rate,monthly_salary").lte("effective_from", today).or(`effective_to.is.null,effective_to.gte.${monthStart}`).order("effective_from"),
      supabase.from("time_entries").select("id,clock_in,clock_out,category_id,note").gte("clock_in", rangeStartsAt).lt("clock_in", tomorrowStartsAt).is("deleted_at", null).order("clock_in"),
    ]));
    requireSuccessfulQueries("dashboard", [recentResult, balancesResult, remindersResult, leavesResult, schedulesResult, exceptionsResult, categoriesResult, compensationReportResult, compensationTermsResult, monthEntriesResult]);

    active = recentResult.data?.find((entry) => !entry.clock_out) ?? null;
    categories = (categoriesResult.data ?? []).map((category) => ({ id: category.id, name: category.name, isActive: category.is_active, ...readCategoryStyle(category) }));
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
    for (let index = 0; index < 7; index += 1) {
      const date = format(addDays(new Date(`${weekStart}T12:00:00`), index), "yyyy-MM-dd");
      const monthDay = monthDays.find((day) => day.date === date);
      targetByDate[date] = monthDay ? monthDay.expectedMinutes : expectedMinutesForDate({ date, rpcExpectedMinutes: 0, schedules: normalizedSchedules, exceptions: calendarExceptions, rules: calendarRules });
    }
    shifts = weekdayShifts(Object.entries(targetByDate).map(([date, targetMinutes]) => ({ date, startTime: scheduledStartTimeForDate(date, normalizedSchedules), targetMinutes })));
    const monthToday = monthDays.find((day) => day.date === today);
    todayStartTime = scheduledStartTimeForDate(today, normalizedSchedules);
    currentDayExpectedMinutes = monthToday ? elapsedCurrentDayTarget({ date: today, now, timezone, startTime: todayStartTime, targetMinutes: monthToday.expectedMinutes, workedMinutes: monthToday.workedMinutes + monthToday.creditedAbsenceMinutes }) : undefined;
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
  const monthBalance = dashboardAnalytics.balanceToDateMinutes;
  const monthDone = dashboardAnalytics.workedToDateMinutes + dashboardAnalytics.creditedToDateMinutes + dashboardAnalytics.adjustmentToDateMinutes;
  const toneById = new Map(categories.map((category, index) => [category.id, categoryTone(category, index)]));
  const nameById = new Map(categories.map((category) => [category.id, categoryLabel(category)]));
  const week = buildWeek({ weekStart, today, now, timezone, entries: weekEntries, toneById, nameById, targetByDate });
  const clockCategories: ClockCategory[] = categories.map((category, index) => ({ id: category.id, name: category.name, icon: category.icon ?? null, tone: categoryTone(category, index), isActive: category.isActive }))
    .filter((category) => category.isActive || category.id === active?.category_id)
    .map(({ id, name, icon, tone }) => ({ id, name, icon, tone }));
  const endMinute = shiftEndMinute(todayStartTime, todayExpected);
  const shiftEndsAt = endMinute == null || endMinute >= 24 * 60 ? null : fromZonedTime(`${today}T${String(Math.floor(endMinute / 60)).padStart(2, "0")}:${String(endMinute % 60).padStart(2, "0")}:00`, timezone).toISOString();
  const localHour = Number(formatInTimeZone(now, timezone, "H"));
  const greeting = localHour < 5 ? he.clock.night : localHour < 12 ? he.clock.morning : localHour < 17 ? he.clock.noon : localHour < 22 ? he.clock.evening : he.clock.night;
  const firstName = (profile?.displayName ?? "").trim().split(/\s+/)[0];

  return (
    <EntryEditorProvider categories={categories} timezone={timezone} shifts={shifts}>
      <div className="grid gap-4 sm:gap-5">
        <header className="app-page-header flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1>{firstName ? `${greeting}, ${firstName}` : greeting}</h1>
            <p className="muted text-sm">{formatLocalDate(now, { dateStyle: undefined, weekday: "long", day: "numeric", month: "long" })}</p>
          </div>
          <EntryEditorTrigger ariaLabel={he.entries.add} variant="secondary" />
        </header>

        <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
          <div className="lg:sticky lg:top-24">
            <LiveClockCard activeClockIn={active?.clock_in} activeCategoryId={active?.category_id ?? null} categories={clockCategories} workedMinutes={todayWorked} expectedMinutes={todayExpected} shiftEndsAt={shiftEndsAt} />
          </div>
          <div className="grid min-w-0 gap-4 sm:gap-5">
            <DayTimeline segments={week.todaySegments} legend={week.todayLegend} nowMinute={week.nowMinute} firstClockIn={week.firstClockIn} />
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label={he.dashboard.weeklySnapshot} role="group">
              <StatTile tone={monthBalance >= 0 ? 5 : 4} icon={Scale} label={he.dashboard.monthBalance} value={<CountUp value={monthBalance} signed />} detail={`${he.dashboard.monthWorked} ${formatMinutes(monthDone)}`} href="/app/report" />
              {compensation.visible && compensation.mode !== "global"
                ? <StatTile tone={2} icon={Wallet} label={he.dashboard.compensation} value={<CountUp value={compensation.amount} kind="currency" />} detail={compensationDetail} />
                : <StatTile tone={2} icon={CalendarRange} label={he.dashboard.weeklyProgress} value={<CountUp value={weeklyWorked} />} detail={weeklyExpected ? `${he.dashboard.outOf} ${formatMinutes(weeklyExpected)}` : he.dashboard.noWeeklyTarget} />}
              <StatTile tone={3} icon={Palmtree} label={he.dashboard.vacation} value={<CountUp value={vacationMinutes} />} detail={`${he.dashboard.sick} ${formatMinutes(sickMinutes)}`} />
              <StatTile tone={1} icon={BellRing} label={he.dashboard.reminder} value={nextReminder?.local_time.slice(0, 5) ?? "—"} detail={nextReminder ? reminderLabel : he.dashboard.noReminder} href="/app/settings" />
            </div>
            <WeekBars days={week.days} workedMinutes={weeklyWorked} expectedMinutes={weeklyExpected} />
            <ReportAlerts analytics={dashboardAnalytics} month={today.slice(0, 7)} />
          </div>
        </div>
      </div>
    </EntryEditorProvider>
  );
}

function StatTile({ tone, icon: Icon, label, value, detail, href }: { tone: number; icon: LucideIcon; label: string; value: React.ReactNode; detail?: string; href?: string }) {
  const body = <>
    <h3 className="stat-tile-label"><Icon aria-hidden size={16} strokeWidth={2.2} />{label}</h3>
    <p className="stat-tile-value metric-value text-start">{value}</p>
    {detail && <p className="stat-tile-detail" title={detail}>{detail}</p>}
  </>;
  return href
    ? <Link href={href} className={`stat-tile tone-${tone}`}>{body}</Link>
    : <article className={`stat-tile tone-${tone}`}>{body}</article>;
}

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
type BoardEntry = { id: string; clock_in: string; clock_out: string | null; category_id: string | null; note: string | null };

function buildWeek({ weekStart, today, now, timezone, entries, toneById, nameById, targetByDate }: { weekStart: string; today: string; now: Date; timezone: string; entries: BoardEntry[]; toneById: Map<string, number>; nameById: Map<string, string>; targetByDate: Record<string, number> }) {
  const minuteOf = (value: Date | string) => {
    const [hours, minutes] = formatInTimeZone(value, timezone, "HH:mm").split(":").map(Number);
    return hours * 60 + minutes;
  };
  const nowMinute = minuteOf(now);
  const start = new Date(`${weekStart}T12:00:00Z`);
  const days: WeekBarDay[] = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(start.getUTCDate() + index);
    const iso = date.toISOString().slice(0, 10);
    return { date: iso, short: he.weekdaysShort[index], name: DAY_NAMES[index], isToday: iso === today, targetMinutes: targetByDate[iso] ?? 0, parts: [] };
  });
  const partsByDay = days.map(() => new Map<number, number>());
  const todaySegments: TimelineSegment[] = [];
  const legendMap = new Map<string, TimelineLegendItem>();
  let firstClockIn: string | null = null;

  for (const entry of [...entries].sort((a, b) => a.clock_in.localeCompare(b.clock_in))) {
    const date = formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd");
    const dayIndex = days.findIndex((day) => day.date === date);
    if (dayIndex < 0) continue;
    const startMinute = minuteOf(entry.clock_in);
    let endMinute = 24 * 60;
    if (entry.clock_out) {
      if (formatInTimeZone(entry.clock_out, timezone, "yyyy-MM-dd") === date) endMinute = minuteOf(entry.clock_out);
    } else if (date === today) {
      endMinute = nowMinute;
    }
    const minutes = Math.max(0, endMinute - startMinute);
    const tone = entry.category_id ? toneById.get(entry.category_id) ?? 0 : 0;
    partsByDay[dayIndex].set(tone, (partsByDay[dayIndex].get(tone) ?? 0) + minutes);
    if (date === today) {
      firstClockIn ??= formatInTimeZone(entry.clock_in, timezone, "HH:mm");
      todaySegments.push({ id: entry.id, startMinute, endMinute: Math.max(endMinute, startMinute + 5), tone, live: !entry.clock_out });
      const name = entry.category_id ? nameById.get(entry.category_id) ?? he.categories.archived : he.dashboard.noCategory;
      const item = legendMap.get(name) ?? { name, tone, minutes: 0 };
      item.minutes += minutes;
      legendMap.set(name, item);
    }
  }
  days.forEach((day, index) => { day.parts = [...partsByDay[index]].map(([tone, minutes]) => ({ tone, minutes })).filter((part) => part.minutes > 0); });
  return { days, todaySegments, todayLegend: [...legendMap.values()], nowMinute, firstClockIn };
}
