import Link from "next/link";
import { ChevronLeft, Plus } from "lucide-react";
import { formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";
import { buildReportAnalytics, type ReportWeek } from "@/lib/reports/analytics";
import { displayedWorkedMinutes } from "@/lib/reports/displayed-hours";

type ReportAnalytics = ReturnType<typeof buildReportAnalytics>;

export type CompositionItem = {
  key: string;
  label: string;
  minutes: number;
  days: number;
  href: string;
  /** 0–5 for work categories (stacked in the bar); undefined for extra views such as Friday or vacation. */
  tone?: number;
};

function reportHref(month: string, params: Record<string, string>) {
  return "?" + new URLSearchParams({ month, view: "list", ...params }).toString();
}

function weekState(week: ReportWeek) {
  if (week.status === "current") return { label: he.report.weekCurrent, className: "bg-[var(--primary-soft)] text-[var(--primary-hover)]" };
  if (week.status === "future") return { label: he.report.weekFuture, className: "bg-[var(--surface-muted)] text-[var(--text-secondary)]" };
  return { label: he.report.weekCompleted, className: "bg-[var(--success-soft)] text-[var(--success)]" };
}

export function ReportOverview({ analytics, month, composition, vacationMinutes }: { analytics: ReportAnalytics; month: string; composition: CompositionItem[]; vacationMinutes: number }) {
  const positive = analytics.balanceToDateMinutes >= 0;
  const displayedWork = displayedWorkedMinutes(analytics.workedToDateMinutes, vacationMinutes);
  const progressTarget = analytics.targetToDateMinutes || analytics.fullTargetMinutes;
  const ratio = progressTarget > 0 ? Math.min(1, (analytics.workedToDateMinutes + analytics.creditedToDateMinutes) / progressTarget) : 0;
  const categories = composition.filter((item) => item.tone !== undefined);
  const extras = composition.filter((item) => item.tone === undefined);
  const categoryTotal = categories.reduce((sum, item) => sum + item.minutes, 0);

  return (
    <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">
      <section className="card grid gap-4 p-5 sm:p-6 lg:col-span-2" aria-labelledby="report-dashboard-title">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 id="report-dashboard-title" className="text-sm font-semibold text-[var(--text-secondary)]">{he.report.worked}</h2>
            <p className="month-hero-value metric-value mt-1 text-start">{formatMinutes(displayedWork)}</p>
            {vacationMinutes > 0 && <p className="mt-1 text-xs text-[var(--vacation)]">({formatMinutes(vacationMinutes)} {he.report.vacationHoursIncluded})</p>}
          </div>
          <div className={`rounded-2xl px-4 py-2.5 text-end ${positive ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--warning-soft)] text-[var(--warning)]"}`}>
            <h3 className="text-xs font-semibold">{he.report.balanceToDate}</h3>
            <p className="metric-value text-xl font-bold">{positive && analytics.balanceToDateMinutes > 0 ? "+" : ""}{formatMinutes(analytics.balanceToDateMinutes)}</p>
          </div>
        </div>
        <div className="grid gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="muted"><span>{he.report.targetToDateLabel}</span> <b className="metric-value text-[var(--text-primary)]">{formatMinutes(analytics.targetToDateMinutes)}</b></span>
            <span className={`font-semibold ${positive ? "text-[var(--success)]" : "text-[var(--warning)]"}`}>{positive ? he.report.onTrack : he.report.behindTarget}</span>
          </div>
          <span className={`progress-track${ratio >= 1 ? " is-done" : ""}`} role="progressbar" aria-label={he.report.targetToDateLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)}><span style={{ width: `${ratio * 100}%` }} /></span>
        </div>
        <dl className="mini-metrics sm:grid-cols-4">
          <div><dt>{he.report.monthlyTarget}</dt><dd className="metric-value text-start">{formatMinutes(analytics.fullTargetMinutes)}</dd></div>
          <div><dt>{he.report.daysRemaining}</dt><dd className="text-start">{analytics.remainingWorkdays} <span className="text-xs font-medium text-[var(--text-secondary)]">{he.report.workdaysUnit}</span></dd></div>
          <div><dt>{he.report.dailyAverageNeeded}</dt><dd className="metric-value text-start">{analytics.remainingWorkdays > 0 ? formatMinutes(analytics.requiredDailyAverageMinutes) : "—"}</dd></div>
          <div><dt>{he.report.projectedBalance}</dt><dd className="metric-value text-start" title={analytics.projectedBalanceMinutes == null ? he.report.projectionUnavailable : undefined}>{analytics.projectedBalanceMinutes == null ? "—" : formatMinutes(analytics.projectedBalanceMinutes)}</dd></div>
        </dl>
      </section>

      <section className="card p-5 sm:p-6" aria-labelledby="composition-title">
        <div className="section-head">
          <h2 id="composition-title" className="section-title">{he.report.compositionTitle}</h2>
          <Link href="/app/settings?newCategory=1#work-categories" aria-label={he.report.addCategoryCard} className="grid size-11 place-items-center rounded-[14px] text-[var(--primary)] hover:bg-[var(--primary-soft)]"><Plus aria-hidden size={20} /></Link>
        </div>
        {categoryTotal > 0
          ? <span className="stack-bar mt-3" aria-hidden>{categories.map((item, index) => <span key={item.key} className={`tone-${item.tone}`} style={{ flexGrow: item.minutes, animationDelay: `${index * 60}ms` }} />)}</span>
          : <p className="muted mt-2 text-sm">{he.report.empty}</p>}
        <ul className="mt-3 grid gap-0.5">
          {[...categories, ...extras].map((item) => {
            const share = categoryTotal > 0 && item.tone !== undefined ? Math.round((item.minutes / categoryTotal) * 100) : null;
            return <li key={item.key}>
              <Link href={item.href} className={`legend-row tone-${item.tone ?? 0}`}>
                {item.tone !== undefined ? <i className="legend-swatch" aria-hidden /> : <i className="inline-block size-2.5 rounded-full border-2 border-[var(--f-none)]" aria-hidden />}
                <span className="min-w-0 truncate text-sm">{item.label}</span>
                <span className="muted text-xs">{item.days} {he.report.daysUnit}{share !== null ? ` · ${share}%` : ""}</span>
                <b className="metric-value text-sm">{formatMinutes(item.minutes)}</b>
              </Link>
            </li>;
          })}
        </ul>
      </section>

      <section className="card p-5 sm:p-6" aria-labelledby="weekly-summary-title">
        <h2 id="weekly-summary-title" className="section-title">{he.report.weeklySummary}</h2>
        <ul className="mt-3 grid gap-2">
          {analytics.weeks.map((week) => {
            const state = weekState(week);
            const presence = week.workedMinutes + week.creditedMinutes;
            const weekRatio = week.expectedMinutes > 0 ? Math.min(1, presence / week.expectedMinutes) : 0;
            return <li key={week.key}>
              <Link href={reportHref(month, { week: week.key })} className="grid gap-2 rounded-2xl bg-[var(--background)] p-3 transition-colors hover:bg-[var(--primary-soft)]">
                <span className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <b>{he.report.week} {week.number}</b>
                  <span className="flex items-center gap-2">
                    <span className="metric-value">{formatMinutes(presence)} / {formatMinutes(week.expectedMinutes)}</span>
                    <span className={`metric-value font-bold ${week.balanceMinutes < 0 ? "text-[var(--error)]" : "text-[var(--success)]"}`}>{formatMinutes(week.balanceMinutes)}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${state.className}`}>{state.label}</span>
                    <ChevronLeft aria-hidden size={16} className="text-[var(--status-future)]" />
                  </span>
                </span>
                <span className={`progress-track !h-2${weekRatio >= 1 ? " is-done" : ""}`} aria-hidden><span style={{ width: `${weekRatio * 100}%` }} /></span>
              </Link>
            </li>;
          })}
        </ul>
      </section>
    </div>
  );
}
