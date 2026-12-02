"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { CircleStop, Play, Plus } from "lucide-react";
import { setActiveCategory, startClock, stopClock } from "@/actions/clock-actions";
import { formatDuration, formatMinutes, formatTime } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";

export type ClockCategory = { id: string; name: string; tone: number };

const LAST_CATEGORY_KEY = "clockin:last-category";

export function LiveClockCard({
  activeClockIn,
  activeCategoryId = null,
  categories = [],
  workedMinutes = 0,
  expectedMinutes = 0,
}: {
  activeClockIn?: string | null;
  activeCategoryId?: string | null;
  categories?: ClockCategory[];
  workedMinutes?: number;
  expectedMinutes?: number;
}) {
  const [clockIn, setClockIn] = useState(activeClockIn ?? null);
  const [categoryId, setCategoryId] = useState<string | null>(activeClockIn ? activeCategoryId : null);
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

  // Before a shift starts, preselect the category used last time (or the first one).
  useEffect(() => {
    if (activeClockIn || categories.length === 0) return;
    const timer = window.setTimeout(() => {
      const remembered = window.localStorage.getItem(LAST_CATEGORY_KEY);
      setCategoryId((current) => current ?? (categories.some((item) => item.id === remembered) ? remembered : categories[0].id));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [activeClockIn, categories]);

  const elapsed = clockIn && now ? Math.max(0, Math.floor((now - new Date(clockIn).getTime()) / 1000)) : 0;
  const currentWorked = workedMinutes + Math.floor(elapsed / 60);
  const balance = currentWorked - expectedMinutes;
  const progress = expectedMinutes > 0 ? Math.min(100, Math.round((currentWorked / expectedMinutes) * 100)) : 0;
  const activeCategory = categories.find((item) => item.id === categoryId) ?? null;

  function remember(id: string | null) {
    if (id) window.localStorage.setItem(LAST_CATEGORY_KEY, id);
  }

  function toggle() {
    const previousClockIn = clockIn;
    const optimisticClockIn = previousClockIn ? null : new Date().toISOString();
    setClockIn(optimisticClockIn);
    setNow(Date.now());
    setFeedback(null);
    if (!previousClockIn) remember(categoryId);
    startTransition(async () => {
      const result = previousClockIn ? await stopClock() : await startClock(categoryId);
      setFeedback({ ok: result.ok, message: result.message });
      if (!result.ok) setClockIn(previousClockIn);
      else if (!previousClockIn) setClockIn(String(result.entry?.clock_in ?? optimisticClockIn));
    });
  }

  function choose(id: string) {
    if (id === categoryId) return;
    const previous = categoryId;
    setCategoryId(id);
    remember(id);
    if (!clockIn) return;
    setFeedback(null);
    startTransition(async () => {
      const result = await setActiveCategory(id);
      if (!result.ok) {
        setCategoryId(previous);
        setFeedback({ ok: false, message: result.message });
      }
    });
  }

  return <section className={`clock-hero ${clockIn ? "is-active" : "is-idle"}`} aria-labelledby="clock-title">
    <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-center lg:gap-10">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <h2 id="clock-title" className="flex items-center gap-2 font-semibold">
            <span className={clockIn ? "live-dot" : "idle-dot"} aria-hidden />
            {he.dashboard.title}
            <span className="clock-hero-soft font-normal">· {clockIn ? he.clock.active : he.clock.inactive}</span>
          </h2>
          {clockIn && <span className="clock-hero-soft">{he.clock.startedAt} <b className="metric-value">{formatTime(clockIn)}</b></span>}
        </div>
        <time className="clock-hero-time metric-value mt-2 block text-start" dateTime={clockIn ? `PT${elapsed}S` : undefined}>{formatDuration(elapsed)}</time>
        <dl className="clock-hero-metrics mt-3">
          <div><dt>{he.clock.today}</dt><dd className="metric-value">{formatMinutes(currentWorked)}</dd></div>
          <div><dt>{he.clock.expected}</dt><dd className="metric-value">{formatMinutes(expectedMinutes)}</dd></div>
          <div><dt>{he.clock.balance}</dt><dd className={`metric-value ${balance < 0 ? "is-negative" : "is-positive"}`}>{formatMinutes(balance)}</dd></div>
        </dl>
      </div>

      <div className="grid gap-3">
        {categories.length > 0 ? (
          <div>
            <p id="clock-category-label" className="clock-hero-soft mb-2 text-sm">{clockIn ? he.clock.categoryNow : he.clock.categoryPick}</p>
            <div className="category-chips" role="radiogroup" aria-labelledby="clock-category-label">
              {categories.map((category) => {
                const selected = category.id === categoryId;
                return <button
                  key={category.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`category-chip tone-${category.tone}`}
                  onClick={() => choose(category.id)}
                >
                  <span className="legend-swatch" aria-hidden />
                  {category.name}
                </button>;
              })}
            </div>
          </div>
        ) : (
          <Link href="/app/settings" className="clock-hero-soft inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"><Plus aria-hidden size={16} />{he.clock.addCategories}</Link>
        )}
        <button onClick={toggle} disabled={pending} className="hero-action">
          {pending ? <span className="spinner" aria-hidden /> : clockIn ? <CircleStop aria-hidden size={20} /> : <Play aria-hidden size={20} />}
          {pending ? he.clock.updating : clockIn ? he.clock.stop : he.clock.start}
          {!pending && !clockIn && activeCategory && <span className="hero-action-meta">· {activeCategory.name}</span>}
        </button>
        {feedback && <p role={feedback.ok ? "status" : "alert"} className={`hero-feedback ${feedback.ok ? "is-ok" : "is-error"}`}>{feedback.message}</p>}
      </div>
    </div>
    {expectedMinutes > 0 && <span className="clock-hero-bar" role="progressbar" aria-label={he.clock.todayWorked} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${progress}%` }} /></span>}
  </section>;
}
