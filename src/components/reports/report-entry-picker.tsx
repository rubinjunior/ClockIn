"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Clock3, Pencil, X } from "lucide-react";
import { EntryEditorTrigger } from "@/components/entries/entry-editor";
import type { EditableEntry } from "@/components/entries/entry-form";
import { he } from "@/lib/i18n/he";

export type ReportEditableEntry = {
  id: string;
  startTime: string;
  endTime: string;
  duration: string;
  category: string;
  note: string;
  editable: EditableEntry;
};

export function ReportEntryPicker({ entries, dateLabel }: { entries: ReportEditableEntry[]; dateLabel: string }) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (open && dialogRef.current && !dialogRef.current.open) dialogRef.current.showModal();
  }, [open]);

  if (!entries.length) return null;
  if (entries.length === 1) {
    return <EntryEditorTrigger entry={entries[0].editable} ariaLabel={`${he.report.editEntry} ${entries[0].startTime}`} />;
  }

  return (
    <>
      <button type="button" aria-label={`${he.report.chooseEntryToEdit} ${dateLabel}`} className="grid size-11 place-items-center rounded-full bg-[var(--primary-soft)] text-[var(--primary)]" onClick={() => setOpen(true)}>
        <Pencil aria-hidden size={17} />
      </button>
      {open && (
        <dialog ref={dialogRef} onClose={() => setOpen(false)} aria-labelledby={titleId} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto rounded-[28px] border-0 bg-white p-0 shadow-2xl backdrop:bg-black/50">
          <div className="grid gap-5 p-5 sm:p-7">
            <header className="flex items-start justify-between gap-4">
              <div>
                <h2 id={titleId} className="text-2xl font-extrabold">{he.report.chooseEntryToEdit}</h2>
                <p className="muted mt-1 text-sm">{dateLabel} · {entries.length} {he.entries.multipleEntries}</p>
              </div>
              <button type="button" aria-label={he.common.close} className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--background)]" onClick={() => dialogRef.current?.close()}><X aria-hidden /></button>
            </header>
            <div className="grid gap-3 sm:grid-cols-2">
              {entries.map((entry, index) => (
                <article key={entry.id} className="rounded-3xl border border-[var(--border-soft)] bg-[var(--background)]/60 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="rounded-full bg-[var(--primary-soft)] px-3 py-1 text-xs font-bold text-[var(--primary)]">{he.entries.singleEntry} {index + 1}</span>
                    <span className="metric-value inline-flex items-center gap-1.5 font-bold" dir="ltr"><Clock3 aria-hidden size={16} />{entry.startTime}–{entry.endTime}</span>
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div><dt className="muted text-xs">{he.entries.duration}</dt><dd className="metric-value mt-1 font-bold" dir="ltr">{entry.duration}</dd></div>
                    <div><dt className="muted text-xs">{he.entries.category}</dt><dd className="mt-1 font-bold">{entry.category}</dd></div>
                  </dl>
                  {entry.note && <p className="muted mt-3 line-clamp-2 text-sm">{entry.note}</p>}
                  <div className="mt-4 flex justify-end">
                    <EntryEditorTrigger entry={entry.editable} ariaLabel={`${he.report.editEntry} ${entry.startTime}`} showLabel labelOverride={he.entries.edit} variant="secondary" onBeforeOpen={() => { dialogRef.current?.close(); setOpen(false); }} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
