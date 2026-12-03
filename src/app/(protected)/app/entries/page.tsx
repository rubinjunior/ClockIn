import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { CalendarClock, ChevronLeft, ChevronRight, FilePenLine, Pencil, Plus } from "lucide-react";
import { EntryEditorProvider, EntryEditorTrigger } from "@/components/entries/entry-editor";
import type { EditableEntry, EntryFormCategory } from "@/components/entries/entry-form";
import { StopActiveEntryButton } from "@/components/entries/stop-active-entry-button";
import { SwipeRow } from "@/components/entries/swipe-row";
import { createClient } from "@/lib/supabase/server";
import { requireSuccessfulQueries } from "@/lib/supabase/query-error";
import { measureServerTask } from "@/lib/performance/server-timing";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { formatLocalDate, formatMinutes, formatTime } from "@/lib/formatting";
import { demoCategories, demoEntries, isDemoMode } from "@/lib/demo";
import { he } from "@/lib/i18n/he";
import { CountUp } from "@/components/shared/count-up";
import { categoryLabel, categoryTone, readCategoryStyle } from "@/lib/categories/style";
import { summarizeEntriesByDay } from "@/lib/entries/entry-summary";
import { israelMonth, israelToday } from "@/lib/time/israel";
import { monthUtcRange } from "@/lib/time/month-range";

type EntryRow = {
  id: string;
  clock_in: string;
  clock_out: string | null;
  source: string;
  note: string | null;
  edit_reason: string | null;
  category_id: string | null;
  updated_at: string;
  created_at: string;
};


function shiftMonth(month: string, amount: number) {
  const date = new Date(`${month}-15T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  return date.toISOString().slice(0, 7);
}

function editableEntry(entry: EntryRow, timezone: string): EditableEntry | undefined {
  if (!entry.clock_out) return undefined;
  return {
    id: entry.id,
    clockInLocal: formatInTimeZone(entry.clock_in, timezone, "yyyy-MM-dd'T'HH:mm"),
    clockOutLocal: formatInTimeZone(entry.clock_out, timezone, "yyyy-MM-dd'T'HH:mm"),
    categoryId: entry.category_id,
    note: entry.note,
  };
}

export default async function EntriesPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams;
  const currentMonth = israelMonth();
  const requestedMonth = /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month! : currentMonth;
  const month = requestedMonth <= currentMonth ? requestedMonth : currentMonth;
  const { startsAt, endsAt } = monthUtcRange(month);

  let entries: EntryRow[] | null;
  let categories: EntryFormCategory[];
  let timezone = "Asia/Jerusalem";
  let error = null;

  if (isDemoMode()) {
    entries = demoEntries().map((entry) => ({
      id: entry.id,
      clock_in: entry.clockIn,
      clock_out: entry.clockOut,
      source: entry.source,
      note: entry.note ?? null,
      edit_reason: entry.edit_reason,
      category_id: entry.categoryId ?? null,
      updated_at: entry.updated_at,
      created_at: entry.created_at,
    }));
    categories = demoCategories();
  } else {
    const [profile, supabase] = await Promise.all([getCurrentProfile(), createClient()]);
    const [entriesResult, categoriesResult] = await measureServerTask("entries-data", Promise.all([
      supabase.from("time_entries").select("id,clock_in,clock_out,source,note,edit_reason,category_id,updated_at,created_at").gte("clock_in", startsAt).lt("clock_in", endsAt).is("deleted_at", null).order("clock_in", { ascending: false }),
      supabase.from("work_categories").select("*").order("sort_order").order("created_at"),
    ]));
    requireSuccessfulQueries("entries", [entriesResult, categoriesResult]);
    entries = entriesResult.data;
    error = entriesResult.error;
    categories = (categoriesResult.data ?? []).map((category) => ({ id: category.id, name: category.name, isActive: category.is_active, ...readCategoryStyle(category) }));
    timezone = profile.timezone;
  }

  const categoryTones = new Map(categories.map((category, index) => [category.id, categoryTone(category, index)]));
  const categoryNames = new Map(categories.map((category) => [category.id, categoryLabel(category)]));
  const { days, totalMinutes, openEntries } = summarizeEntriesByDay(entries ?? [], timezone);
  const previousMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);
  const monthLabel = new Intl.DateTimeFormat("he-IL", { month: "long", year: "numeric", timeZone: "Asia/Jerusalem" }).format(new Date(`${month}-15T12:00:00Z`));
  const today = israelToday();

  return (
    <EntryEditorProvider categories={categories} timezone={timezone}>
      <div className="mx-auto grid w-full max-w-3xl gap-4 sm:gap-5">
        <header className="app-page-header flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1>{he.entries.title}</h1>
            <p id="entries-month-title" className="muted text-sm">{monthLabel}</p>
          </div>
          <div className="flex items-center gap-2">
            <nav className="month-nav" aria-label={he.entries.selectedMonth}>
              <Link href={`/app/entries?month=${previousMonth}`} aria-label={he.entries.previousMonth}><ChevronRight aria-hidden size={20} /></Link>
              {nextMonth <= currentMonth
                ? <Link href={`/app/entries?month=${nextMonth}`} aria-label={he.entries.nextMonth}><ChevronLeft aria-hidden size={20} /></Link>
                : <button type="button" disabled aria-label={he.entries.noFutureMonths}><ChevronLeft aria-hidden size={20} /></button>}
            </nav>
            <EntryEditorTrigger ariaLabel={he.entries.add} className="entries-add button-primary"><Plus aria-hidden size={22} /><span className="entries-add-label">{he.entries.add}</span></EntryEditorTrigger>
          </div>
        </header>

        <section className="grid grid-cols-3 gap-2 sm:gap-3" aria-label={he.entries.monthSummary}>
          <div className="stat-tile tone-1"><p className="stat-tile-label">{he.entries.monthWorked}</p><p className="stat-tile-value metric-value text-start"><CountUp value={totalMinutes} /></p></div>
          <div className="stat-tile tone-5"><p className="stat-tile-label">{he.entries.reportingDays}</p><p className="stat-tile-value metric-value text-start"><CountUp value={days.length} kind="plain" /></p></div>
          <div className="stat-tile tone-2"><p className="stat-tile-label">{he.entries.entriesCount}</p><p className="stat-tile-value metric-value text-start"><CountUp value={entries?.length ?? 0} kind="plain" /></p></div>
        </section>

        <details className="no-print rounded-2xl px-4 py-1 shadow-[var(--shadow-soft)]">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-[var(--primary-hover)]">{he.entries.chooseMonth}</summary>
          <form className="flex flex-wrap items-end gap-3 pb-3">
            <label className="field min-w-48 flex-1 sm:max-w-60" htmlFor="entries-month"><span>{he.entries.chooseMonth}</span><input id="entries-month" name="month" type="month" max={currentMonth} defaultValue={month} className="input" /></label>
            <button className="button-secondary">{he.entries.showMonth}</button>
            {month !== currentMonth && <Link className="button-secondary" href="/app/entries">{he.entries.currentMonth}</Link>}
          </form>
        </details>

        {openEntries > 0 && <section role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-[20px] bg-[var(--warning-soft)] p-4"><div><h2 className="font-bold text-[var(--warning)]">{he.entries.openEntryTitle}</h2><p className="text-sm text-[var(--text-secondary)]">{he.entries.openEntryDescription}</p></div><StopActiveEntryButton /></section>}

        {error ? (
          <section className="card p-8 text-center"><p className="font-bold text-[var(--error)]">{he.errors.dataLoadTitle}</p><Link className="button-secondary mt-4" href="/app/entries">{he.common.retry}</Link></section>
        ) : days.length ? (
          <section className="grid gap-5" aria-labelledby="entries-list-title">
            <h2 id="entries-list-title" className="sr-only">{he.entries.dailyList}</h2>
            {days.map((day, dayIndex) => (
              <article className="history-day" key={day.date} aria-label={formatLocalDate(day.entries[0].clock_in, { dateStyle: "full" })}>
                <header className="history-day-head">
                  <h3 className="font-semibold">{day.date === today ? `${he.dashboard.today} · ` : ""}{formatLocalDate(day.entries[0].clock_in, { dateStyle: undefined, weekday: "long", day: "numeric", month: "numeric" })}</h3>
                  <span className="flex items-center gap-1">
                    <b className="metric-value text-[var(--text-primary)]">{formatMinutes(day.minutes)}</b>
                    {day.date <= today && <EntryEditorTrigger initialDate={day.date} ariaLabel={`${he.entries.addForDay} ${day.date}`} className="grid size-11 place-items-center rounded-[14px] text-[var(--primary)] hover:bg-[var(--primary-soft)]" />}
                  </span>
                </header>
                {day.entries.map((entry, entryIndex) => {
                  const editable = editableEntry(entry, timezone);
                  const minutes = entry.clock_out ? Math.max(0, Math.round((new Date(entry.clock_out).getTime() - new Date(entry.clock_in).getTime()) / 60_000)) : null;
                  const tone = entry.category_id ? categoryTones.get(entry.category_id) ?? 0 : 0;
                  const name = entry.category_id ? categoryNames.get(entry.category_id) ?? he.categories.archived : he.entries.noCategory;
                  const body = <>
                    <span className="history-entry-bar" aria-hidden />
                    <span className="min-w-0 flex-1 text-start">
                      <b className="block truncate">{name}</b>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[var(--text-secondary)]">
                        <span className="metric-value">{formatTime(entry.clock_in)} – {entry.clock_out ? formatTime(entry.clock_out) : he.entries.open}</span>
                        {entry.source === "manual" && <span className="history-chip">{he.entries.manual}</span>}
                        {entry.updated_at !== entry.created_at && <span className="history-chip">{he.entries.edited}</span>}
                      </span>
                      {entry.note && <span className="mt-0.5 flex min-w-0 items-center gap-1 text-xs text-[var(--text-secondary)]"><FilePenLine aria-hidden size={13} /><span className="truncate">{entry.note}</span></span>}
                    </span>
                    <b className={`metric-value shrink-0 ${minutes === null ? "text-[var(--success)]" : ""}`}>{minutes === null ? he.entries.active : formatMinutes(minutes)}</b>
                    {editable && <Pencil aria-hidden size={16} className="shrink-0 text-[var(--status-future)]" />}
                  </>;
                  const style = { animationDelay: `${Math.min(dayIndex * 2 + entryIndex, 12) * 35}ms` };
                  return editable
                    ? <SwipeRow key={entry.id} entryId={entry.id}><EntryEditorTrigger entry={editable} ariaLabel={`${he.entries.edit} ${formatTime(entry.clock_in)}`} className={`history-entry tone-${tone} w-full border-0 text-[var(--text-primary)] transition-transform active:scale-[.98]`} style={style}>{body}</EntryEditorTrigger></SwipeRow>
                    : <div key={entry.id} className={`history-entry is-open tone-${tone}`} style={style}>{body}</div>;
                })}
              </article>
            ))}
          </section>
        ) : (
          <section className="card p-10 text-center"><CalendarClock className="mx-auto text-[var(--primary)]" size={40} aria-hidden /><h2 className="mt-4 text-xl font-bold">{he.entries.empty}</h2><p className="muted mt-1">{he.entries.emptyDescription}</p></section>
        )}
      </div>
    </EntryEditorProvider>
  );
}
