"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { Palmtree, Pencil, Plus, X } from "lucide-react";
import { EntryEditorTrigger } from "@/components/entries/entry-editor";
import type { EditableEntry } from "@/components/entries/entry-form";
import { useVacationDialog, type ReportVacation } from "@/components/reports/report-day-action";
import { formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";

export type DaySheetEntry = { id: string; start: string; end: string; minutes: number; category: string; tone: number; note: string | null; editable: EditableEntry };
export type DaySheetData = {
  date: string;
  statusLabel: string;
  expectedMinutes: number;
  workedMinutes: number;
  balanceMinutes: number;
  showBalance: boolean;
  entries: DaySheetEntry[];
  allowTimeEntry: boolean;
  vacation?: ReportVacation;
  hasOtherLeave: boolean;
};

const SheetContext = createContext<{ open: (day: DaySheetData) => void } | null>(null);

/** One place for everything about a day: its shifts, adding a shift and vacation. */
export function ReportDaySheetProvider({ children }: { children: React.ReactNode }) {
  const [day, setDay] = useState<DaySheetData | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const openVacation = useVacationDialog();

  useEffect(() => {
    if (day && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [day]);

  function close() {
    dialog.current?.close();
  }

  const dateLabel = day ? new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" }).format(new Date(day.date + "T12:00:00Z")) : "";
  const vacationBlocked = day ? (day.expectedMinutes <= 0 && !day.vacation) || day.hasOtherLeave : true;

  return (
    <SheetContext.Provider value={{ open: setDay }}>
      {children}
      {day && (
        <dialog ref={dialog} aria-labelledby={titleId} onClose={() => setDay(null)} className="sheet is-side">
          <span className="sheet-grab" aria-hidden />
          <div className="sheet-body">
            <header className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id={titleId} className="text-xl font-bold">{dateLabel}</h2>
                <p className="text-sm text-[var(--text-secondary)]">{day.statusLabel}</p>
              </div>
              <button type="button" aria-label={he.common.close} className="sheet-close" onClick={close}><X aria-hidden size={20} /></button>
            </header>

            <dl className="clock-metrics">
              <div><dt>{he.report.worked}</dt><dd className="metric-value">{formatMinutes(day.workedMinutes)}</dd></div>
              <div><dt>{he.report.dailyStandard}</dt><dd className="metric-value">{formatMinutes(day.expectedMinutes)}</dd></div>
              <div><dt>{he.report.difference}</dt><dd className={`metric-value ${day.showBalance ? (day.balanceMinutes < 0 ? "is-negative" : "is-positive") : ""}`}>{day.showBalance ? `${day.balanceMinutes > 0 ? "+" : ""}${formatMinutes(day.balanceMinutes)}` : "—"}</dd></div>
            </dl>

            {day.entries.length > 0
              ? <ul className="grid gap-2" aria-label={he.report.dayShifts}>
                  {day.entries.map((entry) => <li key={entry.id}>
                    <EntryEditorTrigger entry={entry.editable} ariaLabel={`${he.report.editEntry} ${entry.start}`} className={`session-row tone-${entry.tone}`} onBeforeOpen={close}>
                      <span className="history-entry-bar self-stretch" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{entry.category}</b>
                        <span className="metric-value text-sm text-[var(--text-secondary)]">{entry.start} – {entry.end}</span>
                        {entry.note && <span className="block truncate text-xs text-[var(--text-secondary)]">{entry.note}</span>}
                      </span>
                      <b className="metric-value shrink-0">{formatMinutes(entry.minutes)}</b>
                      <Pencil aria-hidden size={16} className="shrink-0 text-[var(--status-future)]" />
                    </EntryEditorTrigger>
                  </li>)}
                </ul>
              : <p className="rounded-2xl bg-[var(--background)] p-4 text-center text-sm text-[var(--text-secondary)]">{he.report.noEntries}</p>}

            <div className="grid gap-2">
              <EntryEditorTrigger initialDate={day.date} ariaLabel={`${he.report.addShift} ${day.date}`} className="button-primary min-h-[52px] w-full text-base" disabled={!day.allowTimeEntry} onBeforeOpen={close}>
                <Plus aria-hidden size={20} />{he.report.addShift}
              </EntryEditorTrigger>
              {!day.allowTimeEntry && <p className="muted text-xs">{he.report.futureWorkBlocked}</p>}
              <button type="button" className="button-secondary min-h-[52px] w-full !bg-[var(--warning-soft)] !text-[var(--warning)]" disabled={vacationBlocked} onClick={() => { close(); openVacation({ date: day.date, expectedMinutes: day.expectedMinutes, workedMinutes: day.workedMinutes, allowTimeEntry: day.allowTimeEntry, vacation: day.vacation, hasOtherLeave: day.hasOtherLeave }); }}>
                <Palmtree aria-hidden size={20} />{day.vacation ? he.report.editVacationDay : he.report.addVacationDay}
              </button>
              {day.expectedMinutes <= 0 && !day.vacation && <p className="muted text-xs">{he.report.noVacationNeeded}</p>}
              {day.hasOtherLeave && <p className="muted text-xs">{he.report.otherLeaveExists}</p>}
            </div>
          </div>
        </dialog>
      )}
    </SheetContext.Provider>
  );
}

export function ReportDayButton({ day, className, children, ...rest }: { day: DaySheetData; className: string; children: React.ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "className" | "children">) {
  const context = useContext(SheetContext);
  if (!context) throw new Error("report_day_sheet_provider_missing");
  return <button type="button" className={className} onClick={() => context.open(day)} {...rest}>{children}</button>;
}
