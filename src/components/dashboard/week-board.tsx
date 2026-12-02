import { CalendarDays } from "lucide-react";
import { EntryEditorTrigger } from "@/components/entries/entry-editor";
import type { EditableEntry } from "@/components/entries/entry-form";
import { formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";

export type WeekBoardDay = { date: string; name: string; label: string; isToday: boolean; isOff: boolean };
export type WeekBoardBlock = {
  id: string;
  dayIndex: number;
  startMinute: number;
  endMinute: number;
  tone: number;
  title: string;
  live: boolean;
  editable?: EditableEntry;
};
export type WeekBoardLegendItem = { name: string; tone: number };

const HOUR_PX = 52;

function clock(minute: number) {
  const safe = Math.max(0, Math.min(24 * 60, Math.round(minute)));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function BlockContent({ block }: { block: WeekBoardBlock }) {
  const duration = block.endMinute - block.startMinute;
  return <>
    <b>{block.title}</b>
    <span className="metric-value text-start">{clock(block.startMinute)}–{block.live ? he.dashboard.now : clock(block.endMinute)}</span>
    {duration >= 90 && <span className="metric-value text-start opacity-90">{formatMinutes(duration)}</span>}
  </>;
}

export function WeekBoard({ days, blocks, nowMinute, legend }: { days: WeekBoardDay[]; blocks: WeekBoardBlock[]; nowMinute: number | null; legend: WeekBoardLegendItem[] }) {
  const starts = blocks.map((block) => block.startMinute);
  const ends = blocks.map((block) => block.endMinute);
  let firstHour = Math.min(8, ...starts.map((minute) => Math.floor(minute / 60)));
  let lastHour = Math.max(18, ...ends.map((minute) => Math.ceil(minute / 60)));
  firstHour = Math.max(0, firstHour);
  lastHour = Math.min(24, lastHour);
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, index) => firstHour + index);
  const top = (minute: number) => ((minute - firstHour * 60) / 60) * HOUR_PX;
  const todayIndex = days.findIndex((day) => day.isToday);
  const showNow = nowMinute != null && todayIndex >= 0 && nowMinute >= firstHour * 60 && nowMinute <= lastHour * 60;

  return (
    <section className="card week-board p-4 sm:p-5" aria-labelledby="week-board-title">
      <h2 id="week-board-title" className="sr-only">{he.dashboard.myWeek}</h2>

      {/* Desktop / tablet: time grid */}
      <div className="hidden sm:block">
        <div className="week-board-head" aria-hidden>
          <div />
          {days.map((day) => <div key={day.date} className={day.isToday ? "is-today" : undefined}><b>{day.name}</b><span className="metric-value">{day.label}</span></div>)}
        </div>
        <div className="week-board-grid" style={{ height: (lastHour - firstHour) * HOUR_PX }}>
          <div className="week-hours" aria-hidden>
            {hours.map((hour) => <span key={hour} className="metric-value" style={{ top: (hour - firstHour) * HOUR_PX }}>{clock(hour * 60)}</span>)}
          </div>
          {days.map((day, dayIndex) => (
            <div key={day.date} className={`week-col${day.isToday ? " is-today" : ""}${day.isOff ? " is-off" : ""}`}>
              {blocks.filter((block) => block.dayIndex === dayIndex).map((block) => {
                const style = { top: top(block.startMinute) + 2, height: Math.max(26, ((block.endMinute - block.startMinute) / 60) * HOUR_PX - 4), animationDelay: `${dayIndex * 45}ms` };
                const className = `week-block tone-${block.tone}${block.live ? " is-live" : ""}${block.tone === 0 ? " is-uncategorized" : ""}`;
                return <div key={block.id} className="contents">
                  {block.editable
                    ? <EntryEditorTrigger entry={block.editable} ariaLabel={`${he.entries.edit}: ${block.title} ${clock(block.startMinute)}–${clock(block.endMinute)}`} className={className} style={style}><BlockContent block={block} /></EntryEditorTrigger>
                    : <div className={className} style={style}><BlockContent block={block} /></div>}
                </div>;
              })}
            </div>
          ))}
          {showNow && <div className="week-now" style={{ top: top(nowMinute) }} aria-hidden />}
        </div>
      </div>

      {/* Mobile: agenda list */}
      <div className="grid gap-4 sm:hidden">
        {days.filter((_, index) => blocks.some((block) => block.dayIndex === index)).map((day) => {
          const dayIndex = days.indexOf(day);
          return <div key={day.date}>
            <p className={`mb-2 text-sm ${day.isToday ? "font-bold" : "muted font-medium"}`}>{day.isToday ? he.clock.today : day.name} · <span className="metric-value">{day.label}</span></p>
            <ul className="grid gap-2">
              {blocks.filter((block) => block.dayIndex === dayIndex).map((block) => {
                const content = <><span className={`legend-swatch tone-${block.tone}`} aria-hidden /><span className="min-w-0 flex-1 truncate font-medium">{block.title}</span><span className="metric-value text-sm">{clock(block.startMinute)}–{block.live ? he.dashboard.now : clock(block.endMinute)}</span></>;
                return <li key={block.id}>
                  {block.editable
                    ? <EntryEditorTrigger entry={block.editable} ariaLabel={`${he.entries.edit}: ${block.title}`} className="flex min-h-12 w-full items-center gap-3 rounded-xl bg-[var(--surface-muted)] px-3 text-start">{content}</EntryEditorTrigger>
                    : <div className="flex min-h-12 items-center gap-3 rounded-xl bg-[var(--surface-muted)] px-3">{content}</div>}
                </li>;
              })}
            </ul>
          </div>;
        })}
      </div>

      {blocks.length === 0 && <p className="muted mt-3 flex items-center justify-center gap-2 text-sm"><CalendarDays aria-hidden size={18} />{he.dashboard.noWeekEntries}</p>}

      {legend.length > 0 && <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]" aria-label={he.dashboard.legend}>
        {legend.map((item) => <li key={item.name} className="flex items-center gap-1.5"><span className={`legend-swatch tone-${item.tone}`} aria-hidden />{item.name}</li>)}
      </ul>}
    </section>
  );
}
