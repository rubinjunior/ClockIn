"use client";

import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { Clock3, Pencil, Plus, Trash2, Wand2, X } from "lucide-react";
import { deleteEntry, saveEntry } from "@/actions/entry-actions";
import type { EditableEntry, EntryFormCategory } from "@/components/entries/entry-form";
import { he } from "@/lib/i18n/he";
import { categoryLabel, categoryTone } from "@/lib/categories/style";
import { formatMinutes } from "@/lib/formatting";

type EditorSelection = {
  entry?: EditableEntry;
  initialDate?: string;
};

type EditorContextValue = {
  open: (selection: EditorSelection) => void;
};

const EditorContext = createContext<EditorContextValue | null>(null);

export type ShiftDefaults = { start: string; end: string };
type WeekdayShifts = Partial<Record<number, ShiftDefaults>>;
const DEFAULT_SHIFT: ShiftDefaults = { start: "09:00", end: "17:00" };
const FRIDAY_SHIFT: ShiftDefaults = { start: "08:00", end: "13:00" };

/** The usual shift for a date: the schedule for that weekday, else Friday 08–13, else 09–17. */
function shiftForDate(date: string, shifts: WeekdayShifts) {
  const weekday = new Date(date + "T12:00:00Z").getUTCDay();
  const scheduled = shifts[weekday];
  if (scheduled) return { shift: scheduled, scheduled: true };
  return { shift: weekday === 5 ? FRIDAY_SHIFT : DEFAULT_SHIFT, scheduled: false };
}

export function EntryEditorProvider({
  categories,
  timezone,
  shifts = {},
  children,
}: {
  categories: EntryFormCategory[];
  timezone: string;
  /** Usual start/end times per weekday (0 = Sunday), used to prefill new shifts. */
  shifts?: WeekdayShifts;
  children: React.ReactNode;
}) {
  const [selection, setSelection] = useState<EditorSelection | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (selection && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [selection]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 4_000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <EditorContext.Provider value={{ open: setSelection }}>
      {children}
      {selection && (
        <EntryDialog
          key={selection.entry?.id ?? selection.initialDate}
          dialogRef={dialog}
          categories={categories}
          timezone={timezone}
          shifts={shifts}
          selection={selection}
          onClose={() => setSelection(null)}
          onResult={setNotice}
        />
      )}
      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`fixed inset-inline-4 bottom-24 z-50 mx-auto max-w-md rounded-2xl p-4 text-center text-sm font-bold shadow-xl md:bottom-6 ${notice.ok ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--error-soft)] text-[var(--error)]"}`}
        >
          {notice.message}
        </p>
      )}
    </EditorContext.Provider>
  );
}

export function EntryEditorTrigger({
  entry,
  initialDate,
  ariaLabel,
  showLabel = false,
  labelOverride,
  disabled = false,
  onBeforeOpen,
  variant = "primary",
  className,
  children,
  style,
}: EditorSelection & {
  className?: string;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  ariaLabel: string;
  showLabel?: boolean;
  labelOverride?: string;
  disabled?: boolean;
  onBeforeOpen?: () => void;
  variant?: "primary" | "secondary";
}) {
  const context = useContext(EditorContext);
  if (!context) throw new Error("entry_editor_provider_missing");
  const label = entry ? he.entries.edit : he.entries.add;
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      className={className ?? (showLabel ? (variant === "secondary" ? "button-secondary" : "button-primary") : "grid size-11 place-items-center rounded-[14px] bg-[var(--primary-soft)] text-[var(--primary)]")}
      style={style}
      disabled={disabled}
      onClick={() => {
        onBeforeOpen?.();
        context.open({ entry, initialDate });
      }}
    >
      {children ?? <>
        {entry ? <Pencil aria-hidden size={showLabel ? 20 : 17} /> : <Plus aria-hidden size={showLabel ? 20 : 17} />}
        {showLabel && <span>{labelOverride ?? label}</span>}
      </>}
    </button>
  );
}
function EntryDialog({
  dialogRef,
  categories,
  timezone,
  shifts,
  selection,
  onClose,
  onResult,
}: {
  dialogRef: React.RefObject<HTMLDialogElement | null>;
  categories: EntryFormCategory[];
  timezone: string;
  shifts: WeekdayShifts;
  selection: EditorSelection;
  onClose: () => void;
  onResult: (result: { ok: boolean; message: string }) => void;
}) {
  const titleId = useId();
  const dateId = useId();
  const startId = useId();
  const endId = useId();
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const { entry, initialDate } = selection;
  const today = formatInTimeZone(new Date(), timezone, "yyyy-MM-dd");
  const [date, setDate] = useState(entry?.clockInLocal.slice(0, 10) ?? initialDate ?? today);
  const { shift, scheduled } = shiftForDate(date, shifts);
  const [start, setStart] = useState(entry?.clockInLocal.slice(11, 16) ?? shift.start);
  const [end, setEnd] = useState(entry?.clockOutLocal.slice(11, 16) ?? shift.end);
  const [timesTouched, setTimesTouched] = useState(Boolean(entry));

  function changeDate(next: string) {
    setDate(next);
    if (timesTouched || !next) return;
    // A new entry follows the usual hours of the chosen day until the times are edited.
    const nextShift = shiftForDate(next, shifts).shift;
    setStart(nextShift.start);
    setEnd(nextShift.end);
  }
  const [categoryId, setCategoryId] = useState(() => {
    if (entry) return entry.categoryId ?? "";
    // New entries start with the category used last on the clock.
    const remembered = window.localStorage.getItem("clockin:last-category");
    return categories.some((category) => category.id === remembered && category.isActive) ? remembered! : "";
  });
  const [editingDate, setEditingDate] = useState(false);
  const [showNote, setShowNote] = useState(Boolean(entry?.note));
  const [showReason, setShowReason] = useState(false);
  const range = useMemo(() => resolveRange(date, start, end, timezone), [date, start, end, timezone]);
  const futureDate = date > today;
  const invalid = !range || range.minutes <= 0 || range.minutes > 24 * 60 || futureDate;
  const dateLabel = date ? new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" }).format(new Date(date + "T12:00:00Z")) : "";
  const choices = categories.filter((category) => category.isActive || category.id === entry?.categoryId);

  function close() {
    dialogRef.current?.close();
  }

  function fillShift() {
    setStart(shift.start);
    setEnd(shift.end);
  }

  function fillUntilNow() {
    setDate(today);
    setTimesTouched(true);
    setEnd(formatInTimeZone(new Date(), timezone, "HH:mm"));
  }

  function submit(formData: FormData) {
    if (!range || invalid) return;
    formData.set("clockIn", range.clockIn.toISOString());
    formData.set("clockOut", range.clockOut.toISOString());
    formData.set("categoryId", categoryId);
    const reason = String(formData.get("reason") ?? "").trim();
    formData.set("reason", reason.length >= 3 ? reason : entry ? he.entries.defaultEditReason : he.entries.manual);
    startTransition(async () => {
      const result = await saveEntry(formData);
      setMessage(result.ok ? "" : result.message ?? "");
      onResult({ ok: result.ok, message: result.message ?? "" });
      if (result.ok) close();
    });
  }

  function remove() {
    if (!entry) return;
    if (!window.confirm(he.entries.deleteConfirm)) return;
    const field = dialogRef.current?.querySelector<HTMLInputElement>("input[name=reason]");
    const reason = field?.value.trim() ?? "";
    startTransition(async () => {
      const result = await deleteEntry(entry.id, reason.length >= 3 ? reason : he.entries.defaultDeleteReason);
      setMessage(result.ok ? "" : result.message);
      onResult({ ok: result.ok, message: result.message });
      if (result.ok) close();
    });
  }

  return (
    <dialog ref={dialogRef} onClose={onClose} aria-labelledby={titleId} className="sheet">
      <span className="sheet-grab" aria-hidden />
      <form action={submit} className="sheet-body">
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-xl font-bold">{entry ? he.entries.edit : he.entries.add}</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              {dateLabel}
              {!editingDate && <> · <button type="button" className="font-semibold text-[var(--primary-hover)] underline-offset-4 hover:underline" onClick={() => setEditingDate(true)}>{he.entries.changeDate}</button></>}
            </p>
          </div>
          <button type="button" aria-label={he.entries.closeDialog} className="sheet-close" onClick={close}><X aria-hidden size={20} /></button>
        </header>
        {entry && <input type="hidden" name="id" value={entry.id} />}
        {editingDate && <div className="field"><label htmlFor={dateId}>{he.entries.date}</label><input id={dateId} className="input" type="date" value={date} max={today} onChange={(event) => changeDate(event.target.value)} required /></div>}

        <div className="flex flex-wrap gap-2">
          <button type="button" className="quick-chip" onClick={fillShift}><Wand2 aria-hidden size={15} />{scheduled ? he.entries.bySchedule : he.entries.byDefault} <span className="metric-value">{shift.start}–{shift.end}</span></button>
          {date === today && <button type="button" className="quick-chip" onClick={fillUntilNow}><Clock3 aria-hidden size={15} />{he.entries.untilNow}</button>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="time-field"><label htmlFor={startId}>{he.entries.clockIn}</label><TimeInput id={startId} name="startTime" value={start} onChange={(value) => { setStart(value); setTimesTouched(true); }} /></div>
          <div className="time-field"><label htmlFor={endId}>{he.entries.clockOut}</label><TimeInput id={endId} name="endTime" value={end} onChange={(value) => { setEnd(value); setTimesTouched(true); }} invalid={invalid} /></div>
        </div>
        <div className={`duration-pill${invalid ? " is-invalid" : ""}`}>
          <span>{futureDate ? he.entries.noFutureShort : !range ? he.entries.selectTimes : range.minutes > 24 * 60 ? he.entries.invalidRange : range.overnight ? he.entries.endsNextDay : he.entries.duration}</span>
          <output className="metric-value" aria-live="polite">{range && !invalid ? formatMinutes(range.minutes) : "—"}</output>
        </div>

        {choices.length > 0 && <div className="grid gap-2">
          <p id={`${titleId}-category`} className="text-sm font-semibold text-[var(--text-secondary)]">{he.entries.category}</p>
          <div className="category-chips !justify-start" role="radiogroup" aria-labelledby={`${titleId}-category`}>
            {choices.map((category) => (
              <button key={category.id} type="button" role="radio" aria-checked={categoryId === category.id} className={`category-chip tone-${categoryTone(category, categories.indexOf(category))}`} onClick={() => setCategoryId(category.id)}>
                <span className="legend-swatch" aria-hidden />{categoryLabel(category)}
              </button>
            ))}
            <button type="button" role="radio" aria-checked={categoryId === ""} className="category-chip tone-0" onClick={() => setCategoryId("")}>{he.entries.noCategory}</button>
          </div>
        </div>}

        {showNote
          ? <div className="field"><label htmlFor={`${titleId}-note`}>{he.entries.note}</label><input id={`${titleId}-note`} className="input" name="note" defaultValue={entry?.note ?? ""} maxLength={500} /></div>
          : <button type="button" className="text-action justify-self-start" onClick={() => setShowNote(true)}><Plus aria-hidden size={16} />{he.entries.addNote}</button>}
        {entry && (showReason
          ? <div className="field"><label htmlFor={`${titleId}-reason`}>{he.entries.editReason} ({he.entries.optional})</label><input id={`${titleId}-reason`} className="input" name="reason" maxLength={250} /></div>
          : <button type="button" className="text-action -mt-2 justify-self-start" onClick={() => setShowReason(true)}><Plus aria-hidden size={16} />{he.entries.addReason}</button>)}

        {message && <p role="alert" className="rounded-xl bg-[var(--error-soft)] p-3 text-sm text-[var(--error)]">{message}</p>}
        <div className="flex gap-2">
          <button className="button-primary min-h-[52px] flex-1 text-base" disabled={pending || invalid}>{pending ? he.entries.saving : he.common.save}</button>
          {entry && <button type="button" aria-label={he.entries.delete} className="button-danger min-h-[52px] !px-4" disabled={pending} onClick={remove}><Trash2 aria-hidden size={19} /></button>}
        </div>
      </form>
    </dialog>
  );
}

/** 24-hour time field that formats while typing ("0830" → "08:30") and completes on blur ("8" → "08:00"). */
function TimeInput({ id, name, value, onChange, invalid = false }: { id: string; name: string; value: string; onChange: (value: string) => void; invalid?: boolean }) {
  return <input
    id={id}
    name={name}
    type="text"
    inputMode="numeric"
    autoComplete="off"
    placeholder="00:00"
    maxLength={5}
    value={value}
    aria-invalid={invalid || !isTime(value) || undefined}
    onFocus={(event) => event.target.select()}
    onChange={(event) => {
      const digits = event.target.value.replace(/\D/g, "").slice(0, 4);
      onChange(digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);
    }}
    onBlur={() => onChange(completeTime(value))}
    required
  />;
}

function isTime(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  return Boolean(match && Number(match[1]) < 24 && Number(match[2]) < 60);
}

function completeTime(value: string) {
  const digits = value.replace(/\D/g, "");
  if (!digits) return value;
  const [hours, minutes] = digits.length <= 2 ? [digits, "00"] : digits.length === 3 ? [digits.slice(0, 1), digits.slice(1)] : [digits.slice(0, 2), digits.slice(2, 4)];
  return `${hours.padStart(2, "0")}:${minutes.padEnd(2, "0")}`;
}

/** Builds the shift from one date and two times; an end before the start means the shift ends the next day. */
function resolveRange(date: string, start: string, end: string, timezone: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isTime(start) || !isTime(end)) return null;
  const overnight = end <= start;
  const endDate = overnight ? new Date(new Date(`${date}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10) : date;
  const clockIn = fromZonedTime(`${date}T${start.slice(0, 5)}:00`, timezone);
  const clockOut = fromZonedTime(`${endDate}T${end.slice(0, 5)}:00`, timezone);
  return { clockIn, clockOut, overnight, minutes: Math.round((clockOut.getTime() - clockIn.getTime()) / 60_000) };
}
