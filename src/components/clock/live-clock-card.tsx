"use client";

import { useEffect, useState, useTransition } from "react";
import { CircleStop, Play } from "lucide-react";
import { startClock, stopClock } from "@/actions/clock-actions";
import { formatDuration, formatMinutes, formatTime } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";

export function LiveClockCard({ activeClockIn, workedMinutes = 0, expectedMinutes = 0 }: { activeClockIn?: string | null; workedMinutes?: number; expectedMinutes?: number }) {
  const [clockIn, setClockIn] = useState(activeClockIn ?? null);
  const [now, setNow] = useState<number | null>(null);
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    const sync = () => setNow(Date.now());
    const initial = window.setTimeout(sync, 0);
    const timer = window.setInterval(sync, clockIn ? 1000 : 60_000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [clockIn]);

  const elapsed = clockIn && now ? Math.max(0, Math.floor((now - new Date(clockIn).getTime()) / 1000)) : 0;
  const currentWorked = workedMinutes + Math.floor(elapsed / 60);
  const balance = currentWorked - expectedMinutes;

  function toggle() {
    const previousClockIn = clockIn;
    const optimisticClockIn = previousClockIn ? null : new Date().toISOString();
    setClockIn(optimisticClockIn);
    setNow(Date.now());
    setFeedback(null);
    startTransition(async () => {
      const result = previousClockIn ? await stopClock() : await startClock();
      setFeedback({ ok: result.ok, message: result.message });
      if (!result.ok) setClockIn(previousClockIn);
      else if (!previousClockIn) setClockIn(String(result.entry?.clock_in ?? optimisticClockIn));
    });
  }

  const progress = expectedMinutes > 0 ? Math.min(100, Math.round((currentWorked / expectedMinutes) * 100)) : 0;

  return <section className={`clock-hero ${clockIn ? "is-active" : "is-idle"}`} aria-labelledby="clock-title">
    <div className="grid gap-4 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-center lg:gap-8">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <h2 id="clock-title" className="flex items-center gap-2 font-semibold">
            <span className={clockIn ? "live-dot" : "size-2 rounded-full bg-[var(--line)]"} aria-hidden />
            {he.dashboard.title}
            <span className={clockIn ? "font-normal opacity-90" : "muted font-normal"}>· {clockIn ? he.clock.active : he.clock.inactive}</span>
          </h2>
          {clockIn && <span className="opacity-90">{he.clock.startedAt} <b className="metric-value">{formatTime(clockIn)}</b></span>}
        </div>
        <time className={`clock-hero-time metric-value mt-2 block text-start ${clockIn ? "" : "text-[#c3c8dc]"}`} dateTime={clockIn ? `PT${elapsed}S` : undefined}>{formatDuration(elapsed)}</time>
        <dl className={`mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm ${clockIn ? "opacity-95" : "muted"}`}>
          <div className="flex gap-1.5"><dt>{he.clock.today}</dt><dd className="metric-value font-semibold">{formatMinutes(currentWorked)}</dd></div>
          <div className="flex gap-1.5"><dt>{he.clock.expected}</dt><dd className="metric-value font-semibold">{formatMinutes(expectedMinutes)}</dd></div>
          <div className="flex gap-1.5"><dt>{he.clock.balance}</dt><dd className={`metric-value font-semibold ${!clockIn ? (balance < 0 ? "text-[var(--error)]" : "text-[var(--success)]") : ""}`}>{formatMinutes(balance)}</dd></div>
        </dl>
      </div>
      <div>
        <button onClick={toggle} disabled={pending} className="hero-action">
          {pending ? <span className="spinner" aria-hidden /> : clockIn ? <CircleStop aria-hidden size={20} /> : <Play aria-hidden size={20} />}
          {pending ? he.clock.updating : clockIn ? he.clock.stop : he.clock.start}
        </button>
        {feedback && <p role={feedback.ok ? "status" : "alert"} className={`mt-2 rounded-xl px-3 py-2 text-center text-sm font-semibold ${feedback.ok ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--error-soft)] text-[var(--error)]"}`}>{feedback.message}</p>}
      </div>
    </div>
    {expectedMinutes > 0 && <span className={`stat-card-bar ${clockIn ? "tone-1" : "tone-0"}`} style={clockIn ? undefined : { background: "var(--surface-muted)" }} role="progressbar" aria-label={he.clock.todayWorked} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%`, background: clockIn ? undefined : "var(--primary)" }} /></span>}
  </section>;
}

