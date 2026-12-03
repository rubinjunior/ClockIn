import type { TimeEntry } from "@/types/domain";
import { fromZonedTime } from "date-fns-tz";
import { israelToday } from "@/lib/time/israel";

export const DEMO_USER = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "demo@clockin.local",
  user_metadata: { username: "נועה לדוגמה" },
};

export function isDemoMode() {
  return process.env.NODE_ENV !== "production" && process.env.DEMO_MODE === "true";
}

export function demoEntries(): Array<TimeEntry & { edit_reason: string | null; updated_at: string; created_at: string }> {
  const today = israelToday();
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return demoWeekEntries(date.toISOString().slice(0, 10), today).reverse().map((entry) => ({
    id: entry.id, clockIn: entry.clock_in, clockOut: entry.clock_out, source: "clock" as const, note: entry.note, categoryId: entry.category_id,
    edit_reason: null, updated_at: entry.clock_in, created_at: entry.clock_in,
  }));
}

export function demoReportRows(month: string) {
  const first = new Date(`${month}-01T12:00:00Z`);
  const next = new Date(first); next.setUTCMonth(next.getUTCMonth() + 1);
  const today = israelToday();
  const workedByDate = new Map<string, number>();
  for (const entry of demoEntries()) {
    if (!entry.clockOut) continue;
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date(entry.clockIn));
    workedByDate.set(date, (workedByDate.get(date) ?? 0) + Math.round((new Date(entry.clockOut).getTime() - new Date(entry.clockIn).getTime()) / 60_000));
  }
  const rows = [];
  for (const day = new Date(first); day < next; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    const workday = day.getUTCDay() <= 4;
    const future = date > today;
    const expectedMinutes = workday ? 510 : 0;
    const workedMinutes = workedByDate.get(date) ?? 0;
    const finalBalanceMinutes = future ? 0 : workedMinutes - expectedMinutes;
    rows.push({ date, expectedMinutes, workedMinutes, creditedAbsenceMinutes: 0, manualAdjustmentMinutes: 0, finalBalanceMinutes, missingMinutes: future ? 0 : Math.max(0, -finalBalanceMinutes), overtimeMinutes: Math.max(0, finalBalanceMinutes), sessions: workedMinutes ? 1 : 0, future });
  }
  return rows;
}

export function demoCategories(): Array<{ id: string; name: string; isActive: boolean; color: number; icon: string }> {
  return [
    { id: "00000000-0000-4000-8000-0000000000c1", name: "פיתוח", isActive: true, color: 1, icon: "💻" },
    { id: "00000000-0000-4000-8000-0000000000c2", name: "פגישות", isActive: true, color: 2, icon: "🤝" },
    { id: "00000000-0000-4000-8000-0000000000c3", name: "תמיכה", isActive: true, color: 3, icon: "🎧" },
    { id: "00000000-0000-4000-8000-0000000000c4", name: "הדרכה", isActive: true, color: 4, icon: "🎓" },
  ];
}

export function demoWeekEntries(weekStart: string, today: string): Array<{ id: string; clock_in: string; clock_out: string | null; category_id: string | null; note: string | null }> {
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
    if (date > today) return [];
    const clockIn = fromZonedTime(`${date}T${from}:00`, "Asia/Jerusalem");
    const clockOut = fromZonedTime(`${date}T${to}:00`, "Asia/Jerusalem");
    if (clockOut.getTime() > Date.now()) return [];
    return [{ id: `demo-${index}`, clock_in: clockIn.toISOString(), clock_out: clockOut.toISOString(), category_id: category, note: null }];
  });
}
