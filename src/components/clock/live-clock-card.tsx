"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { PartyPopper, Play, Plus, Square, X } from "lucide-react";
import { setActiveCategory, startClock, stopClock } from "@/actions/clock-actions";
import { formatMinutes, formatTime } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";
import { categoryLabel } from "@/lib/categories/style";
import { CountUp } from "@/components/shared/count-up";

export type ClockCategory = { id: string; name: string; tone: number; icon?: string | null };

const LAST_CATEGORY_KEY = "clockin:last-category";

type ShiftSummary = { shiftMinutes: number; todayMinutes: number; expectedMinutes: number; category: string | null; metTarget: boolean };

/** Short haptic tap on phones that support it (Android); silently ignored elsewhere. */
function buzz(pattern: number | number[]) {
  if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate(pattern);
}
const RING_RADIUS = 44;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export function LiveClockCard({
  activeClockIn,
  activeCategoryId = null,
  categories = [],
  workedMinutes = 0,
  expectedMinutes = 0,
  shiftEndsAt = null,
}: {
  activeClockIn?: string | null;
  activeCategoryId?: string | null;
  categories?: ClockCategory[];
  workedMinutes?: number;
  expectedMinutes?: number;
  /** Scheduled end of today's shift; before it, today's target can't make the balance negative. */
  shiftEndsAt?: string | null;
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
  const shiftEnded = expectedMinutes > 0 && shiftEndsAt != null && now != null && now >= new Date(shiftEndsAt).getTime();
  const showRemaining = !shiftEnded && currentWorked < expectedMinutes;
  const balance = currentWorked - expectedMinutes;
  const ratio = expectedMinutes > 0 ? Math.min(1, currentWorked / expectedMinutes) : 0;
  const done = expectedMinutes > 0 && currentWorked >= expectedMinutes;
  const activeCategory = categories.find((item) => item.id === categoryId) ?? null;
  const seconds = String(elapsed % 60).padStart(2, "0");
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const summaryRef = useRef<HTMLDialogElement>(null);
  const wasDone = useRef<boolean | null>(null);

  // Reaching today's target during a live shift gets a short light burst and a buzz.
  useEffect(() => {
    if (now == null) return;
    const previous = wasDone.current;
    wasDone.current = done;
    if (previous === false && done && clockIn) {
      const start = window.setTimeout(() => setCelebrating(true), 0);
      buzz([30, 60, 30]);
      const stop = window.setTimeout(() => setCelebrating(false), 1800);
      return () => { window.clearTimeout(start); window.clearTimeout(stop); };
    }
  }, [done, clockIn, now]);

  useEffect(() => {
    if (summary && summaryRef.current && !summaryRef.current.open) summaryRef.current.showModal();
  }, [summary]);

  function remember(id: string | null) {
    if (id) window.localStorage.setItem(LAST_CATEGORY_KEY, id);
  }

  function toggle() {
    const previousClockIn = clockIn;
    const optimisticClockIn = previousClockIn ? null : new Date().toISOString();
    setClockIn(optimisticClockIn);
    setFeedback(null);
    if (!previousClockIn) remember(categoryId);
    buzz(previousClockIn ? [20, 40, 20] : 20);
    const finished: ShiftSummary | null = previousClockIn ? {
      shiftMinutes: Math.floor(elapsed / 60),
      todayMinutes: currentWorked,
      expectedMinutes,
      category: activeCategory ? categoryLabel(activeCategory) : null,
      metTarget: expectedMinutes > 0 && currentWorked >= expectedMinutes,
    } : null;
    startTransition(async () => {
      const result = previousClockIn ? await stopClock() : await startClock(categoryId);
      if (!result.ok) {
        setFeedback({ ok: false, message: result.message });
        setClockIn(previousClockIn);
      } else if (finished) {
        setSummary(finished);
      } else {
        setFeedback({ ok: true, message: result.message });
        setClockIn(String(result.entry?.clock_in ?? optimisticClockIn));
      }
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

  const ringLabel = expectedMinutes > 0 ? `${he.clock.ofTarget} ${formatMinutes(expectedMinutes)} ${he.clock.todayTarget}` : he.clock.noTarget;

  return <section className="card clock-hero" aria-labelledby="clock-title">
    <h2 id="clock-title" className="sr-only">{he.dashboard.title}</h2>
    <p className={`clock-status ${clockIn ? "is-active" : "is-idle"}`}>
      <span className={clockIn ? "live-dot" : "idle-dot"} aria-hidden />
      {clockIn ? he.clock.active : he.clock.inactive}
      {clockIn && activeCategory && <span>· {categoryLabel(activeCategory)}</span>}
    </p>

    <div className={`clock-ring${done ? " is-done" : ""}${clockIn ? " is-live" : ""}${celebrating ? " is-celebrating" : ""}`}>
      {celebrating && <span className="burst" aria-hidden>{Array.from({ length: 10 }, (_, index) => <i key={index} style={{ ["--a" as string]: `${index * 36}deg` }} />)}</span>}
      <svg viewBox="0 0 100 100" aria-hidden>
        <circle className="clock-ring-track" cx="50" cy="50" r={RING_RADIUS} fill="none" strokeWidth="9" />
        {ratio > 0 && <circle className="clock-ring-value" cx="50" cy="50" r={RING_RADIUS} fill="none" strokeWidth="9" strokeLinecap="round" strokeDasharray={RING_LENGTH} strokeDashoffset={RING_LENGTH * (1 - ratio)} style={{ ["--ring-full" as string]: RING_LENGTH }} />}
        {clockIn && <g className="clock-ring-orbit"><circle cx={50 + RING_RADIUS} cy="50" r="3.2" /></g>}
      </svg>
      <div className="clock-ring-center">
        <p className="clock-ring-time metric-value" aria-label={`${he.clock.todayWorked} ${formatMinutes(currentWorked)}`}>
          {formatMinutes(currentWorked)}{clockIn && <small aria-hidden>:{seconds}</small>}
        </p>
        <p className="clock-ring-label">{done ? he.clock.targetDone : ringLabel}</p>
      </div>
    </div>

    <dl className="clock-metrics">
      <div><dt>{he.clock.clockedInAt}</dt><dd className="metric-value">{clockIn ? formatTime(clockIn) : "—"}</dd></div>
      <div><dt>{he.clock.shift}</dt><dd className="metric-value">{clockIn ? formatMinutes(Math.floor(elapsed / 60)) : "—"}</dd></div>
      {showRemaining
        ? <div><dt>{he.clock.remaining}</dt><dd className="metric-value">{formatMinutes(expectedMinutes - currentWorked)}</dd></div>
        : <div><dt>{he.clock.balance}</dt><dd className={`metric-value ${balance < 0 ? "is-negative" : "is-positive"}`}>{balance > 0 ? "+" : ""}{formatMinutes(balance)}</dd></div>}
    </dl>

    {categories.length > 0 ? (
      <div className="grid w-full gap-2">
        <p id="clock-category-label" className="muted text-sm">{clockIn ? he.clock.categoryNow : he.clock.categoryPick}</p>
        <div className="category-chips" role="radiogroup" aria-labelledby="clock-category-label">
          {categories.map((category) => (
            <button key={category.id} type="button" role="radio" aria-checked={category.id === categoryId} className={`category-chip tone-${category.tone}`} onClick={() => choose(category.id)}>
              <span className="legend-swatch" aria-hidden />
              {categoryLabel(category)}
            </button>
          ))}
        </div>
      </div>
    ) : (
      <Link href="/app/settings" className="section-link"><Plus aria-hidden size={16} />{he.clock.addCategories}</Link>
    )}

    <button onClick={toggle} disabled={pending} className={`hero-action ${clockIn ? "is-stop" : "is-start"}`}>
      {pending ? <span className="spinner" aria-hidden /> : clockIn ? <Square aria-hidden size={18} fill="currentColor" /> : <Play aria-hidden size={20} fill="currentColor" />}
      {pending ? he.clock.updating : clockIn ? he.clock.stop : he.clock.start}
      {!pending && !clockIn && activeCategory && <span className="hero-action-meta">· {categoryLabel(activeCategory)}</span>}
    </button>
    {feedback && <p role={feedback.ok ? "status" : "alert"} className={`hero-feedback ${feedback.ok ? "is-ok" : "is-error"}`}>{feedback.message}</p>}
    {summary && <ShiftSummaryDialog dialogRef={summaryRef} summary={summary} onClose={() => setSummary(null)} />}
  </section>;
}

function ShiftSummaryDialog({ dialogRef, summary, onClose }: { dialogRef: React.RefObject<HTMLDialogElement | null>; summary: ShiftSummary; onClose: () => void }) {
  const balance = summary.todayMinutes - summary.expectedMinutes;
  const ratio = summary.expectedMinutes > 0 ? Math.min(1, summary.todayMinutes / summary.expectedMinutes) : 1;
  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby="shift-summary-title" className="sheet">
      <span className="sheet-grab" aria-hidden />
      <div className="sheet-body text-center">
        <div className="flex justify-end"><button type="button" aria-label={he.common.close} className="sheet-close" onClick={() => dialogRef.current?.close()}><X aria-hidden size={20} /></button></div>
        <div className={`summary-badge${summary.metTarget ? " is-met" : ""}`} aria-hidden>
          {summary.metTarget && <span className="burst is-static">{Array.from({ length: 10 }, (_, index) => <i key={index} style={{ ["--a" as string]: `${index * 36}deg` }} />)}</span>}
          <PartyPopper size={34} />
        </div>
        <div>
          <h2 id="shift-summary-title" className="text-xl font-bold">{summary.metTarget ? he.clock.summaryMet : he.clock.summarySaved}</h2>
          <p className="text-sm text-[var(--text-secondary)]">{summary.category ? `${summary.category} · ` : ""}{he.clock.summaryShift} <span className="metric-value font-semibold">{formatMinutes(summary.shiftMinutes)}</span></p>
        </div>
        <dl className="clock-metrics">
          <div><dt>{he.clock.today}</dt><dd className="metric-value"><CountUp value={summary.todayMinutes} /></dd></div>
          <div><dt>{he.clock.expected}</dt><dd className="metric-value">{formatMinutes(summary.expectedMinutes)}</dd></div>
          <div><dt>{balance >= 0 ? he.clock.balance : he.clock.remaining}</dt><dd className={`metric-value ${balance >= 0 ? "is-positive" : ""}`}>{balance > 0 ? "+" : ""}{formatMinutes(balance >= 0 ? balance : -balance)}</dd></div>
        </dl>
        <span className={`progress-track${ratio >= 1 ? " is-done" : ""}`} aria-hidden><span style={{ width: `${ratio * 100}%` }} /></span>
        <button type="button" className="button-primary min-h-[52px] text-base" onClick={() => dialogRef.current?.close()}>{he.clock.summaryClose}</button>
      </div>
    </dialog>
  );
}
