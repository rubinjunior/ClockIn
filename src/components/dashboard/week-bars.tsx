import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";

export type WeekBarDay = { date: string; short: string; name: string; isToday: boolean; targetMinutes: number; parts: Array<{ tone: number; minutes: number }> };

/** Seven stacked bars (one per day, split by category) against a dashed daily target. */
export function WeekBars({ days, workedMinutes, expectedMinutes }: { days: WeekBarDay[]; workedMinutes: number; expectedMinutes: number }) {
  const totals = days.map((day) => day.parts.reduce((sum, part) => sum + part.minutes, 0));
  const scale = Math.max(60, ...totals, ...days.map((day) => day.targetMinutes)) * 1.12;

  return <section className="card p-4 sm:p-5" aria-labelledby="week-bars-title">
    <div className="section-head">
      <h2 id="week-bars-title" className="section-title">{he.dashboard.weekTotal}</h2>
      <span className="text-sm font-semibold text-[var(--primary-hover)]"><span className="metric-value">{formatMinutes(workedMinutes)}</span>{expectedMinutes > 0 && <> {he.dashboard.outOf} <span className="metric-value">{formatMinutes(expectedMinutes)}</span></>}</span>
    </div>
    <div className="week-bars" role="list" aria-label={he.dashboard.weekChart}>
      {days.map((day, index) => {
        const total = totals[index];
        return <div key={day.date} role="listitem" className={`week-bar${day.isToday ? " is-today" : ""}`} aria-label={`${day.name}: ${formatMinutes(total)}${day.targetMinutes ? ` ${he.dashboard.outOf} ${formatMinutes(day.targetMinutes)}` : ""}`}>
          <span className="week-bar-value metric-value" aria-hidden>{total > 0 ? formatMinutes(total) : ""}</span>
          <span className="week-bar-track" aria-hidden>
            {day.targetMinutes > 0 && <i className="week-bar-target" style={{ bottom: `${(day.targetMinutes / scale) * 100}%` }} />}
            {day.parts.map((part, partIndex) => <span key={partIndex} className={`tone-${part.tone}`} style={{ height: `${(part.minutes / scale) * 100}%`, animationDelay: `${index * 50}ms` }} />)}
          </span>
          <span className="week-bar-day" aria-hidden>{day.short}</span>
        </div>;
      })}
    </div>
    <Link href="/app/entries" className="section-link mt-1">{he.dashboard.allEntries}<ChevronLeft aria-hidden size={16} /></Link>
  </section>;
}
