import { formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";

export type TimelineSegment = { id: string; startMinute: number; endMinute: number; tone: number; live: boolean };
export type TimelineLegendItem = { name: string; tone: number; minutes: number };

/** One day as a horizontal strip, colored by category. Purely visual; the legend carries the numbers. */
export function DayTimeline({ segments, legend, nowMinute, firstClockIn }: { segments: TimelineSegment[]; legend: TimelineLegendItem[]; nowMinute: number; firstClockIn: string | null }) {
  const earliest = Math.min(6 * 60, ...segments.map((segment) => segment.startMinute));
  const latest = Math.max(22 * 60, ...segments.map((segment) => segment.endMinute));
  const rangeStart = Math.floor(earliest / 60) * 60;
  const rangeEnd = Math.min(24 * 60, Math.ceil(latest / 60) * 60);
  const span = Math.max(60, rangeEnd - rangeStart);
  const position = (minute: number) => ((minute - rangeStart) / span) * 100;
  const step = Math.max(2, Math.round(span / 60 / 4));
  const ticks: number[] = [];
  for (let hour = rangeStart / 60; hour <= rangeEnd / 60; hour += step) ticks.push(hour);

  return <section className="card p-4 sm:p-5" aria-labelledby="day-timeline-title">
    <div className="section-head">
      <h2 id="day-timeline-title" className="section-title">{he.dashboard.dayTimeline}</h2>
      {firstClockIn && <span className="text-sm font-semibold text-[var(--primary-hover)]">{he.clock.clockedInAt} <span className="metric-value">{firstClockIn}</span></span>}
    </div>
    <div className="day-timeline" aria-hidden>
      {segments.map((segment, index) => <span
        key={segment.id}
        className={`day-timeline-seg tone-${segment.tone}${segment.live ? " is-live" : ""}`}
        style={{ left: `${position(segment.startMinute)}%`, width: `${Math.max(0.8, position(segment.endMinute) - position(segment.startMinute))}%`, animationDelay: `${index * 70}ms` }}
      />)}
      {nowMinute >= rangeStart && nowMinute <= rangeEnd && <span className="day-timeline-now" style={{ left: `${position(nowMinute)}%` }} />}
    </div>
    <div className="day-timeline-axis" aria-hidden>{ticks.map((hour) => <span key={hour}>{String(hour).padStart(2, "0")}</span>)}</div>
    {legend.length > 0
      ? <ul className="day-legend">{legend.map((item) => <li key={item.name}><span className={`tone-${item.tone}`}><i className="legend-swatch" aria-hidden />{item.name} <b className="metric-value">{formatMinutes(item.minutes)}</b></span></li>)}</ul>
      : <p className="muted mt-3 text-sm">{he.dashboard.dayEmpty}</p>}
  </section>;
}
