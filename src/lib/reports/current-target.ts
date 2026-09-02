import { formatInTimeZone } from "date-fns-tz";

function clockMinutes(value: string) {
  const match = /^(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function elapsedCurrentDayTarget({
  date,
  now,
  timezone,
  startTime,
  targetMinutes,
}: {
  date: string;
  now: Date;
  timezone: string;
  startTime: string | null;
  targetMinutes: number;
}) {
  const target = Math.max(0, Math.round(targetMinutes));
  if (target === 0 || !startTime) return target;

  const localDate = formatInTimeZone(now, timezone, "yyyy-MM-dd");
  if (localDate < date) return 0;
  if (localDate > date) return target;

  const start = clockMinutes(startTime);
  const current = clockMinutes(formatInTimeZone(now, timezone, "HH:mm"));
  if (start == null || current == null) return target;
  return Math.min(target, Math.max(0, current - start));
}
