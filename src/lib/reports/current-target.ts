import { formatInTimeZone } from "date-fns-tz";

function clockMinutes(value: string) {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * How much of today's target counts toward the balance right now.
 * Today never pushes the balance below zero while the shift is still open:
 * until the scheduled end (start + target) only the minutes already worked are
 * expected, so the day nets to zero or better. After the end the full target counts.
 */
export function elapsedCurrentDayTarget({
  date,
  now,
  timezone,
  startTime,
  targetMinutes,
  workedMinutes = 0,
}: {
  date: string;
  now: Date;
  timezone: string;
  startTime: string | null;
  targetMinutes: number;
  workedMinutes?: number;
}) {
  const target = Math.max(0, Math.round(targetMinutes));
  if (target === 0) return 0;

  const localDate = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  if (localDate < date) return 0;
  if (localDate > date) return target;

  const worked = Math.min(target, Math.max(0, Math.round(workedMinutes)));
  const end = shiftEndMinute(startTime, target);
  const current = clockMinutes(formatInTimeZone(now, timezone, "HH:mm"));
  if (end == null || current == null || current < end) return worked;
  return target;
}

/** Minute of the day when the scheduled shift ends, or null when no start time is known. */
export function shiftEndMinute(startTime: string | null, targetMinutes: number) {
  const start = startTime ? clockMinutes(startTime) : null;
  return start == null ? null : start + Math.max(0, Math.round(targetMinutes));
}

/** Usual shift as HH:mm strings for prefilling manual entries, or undefined when there's no schedule. */
export function shiftDefaults(startTime: string | null, targetMinutes: number) {
  const end = shiftEndMinute(startTime, targetMinutes);
  if (!startTime || end == null || targetMinutes <= 0 || end >= 24 * 60) return undefined;
  return { start: startTime.slice(0, 5), end: `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}` };
}

export type WeekdayShifts = Partial<Record<number, { start: string; end: string }>>;

/** Usual shift per weekday (0 = Sunday), taken from dates that have a schedule. */
export function weekdayShifts(days: Array<{ date: string; startTime: string | null; targetMinutes: number }>): WeekdayShifts {
  const shifts: WeekdayShifts = {};
  for (const day of days) {
    const weekday = new Date(day.date + "T12:00:00Z").getUTCDay();
    if (shifts[weekday]) continue;
    const shift = shiftDefaults(day.startTime, day.targetMinutes);
    if (shift) shifts[weekday] = shift;
  }
  return shifts;
}
