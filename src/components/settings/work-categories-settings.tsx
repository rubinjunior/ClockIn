"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Archive, Check, Palette, Plus, Tags } from "lucide-react";
import { archiveWorkCategory, saveCategoryStyle, saveWorkCategory, type CategoryActionState } from "@/actions/category-actions";
import { CATEGORY_COLORS, CATEGORY_ICONS, categoryTone } from "@/lib/categories/style";
import { he } from "@/lib/i18n/he";

const initialState: CategoryActionState = {};
type CategoryRow = { id: string; name: string; is_active: boolean; color?: number | null; icon?: string | null };

export function WorkCategoriesSettings({ categories, autoOpen }: { categories: CategoryRow[]; autoOpen: boolean }) {
  const [state, action, pending] = useActionState(saveWorkCategory, initialState);
  const inputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!autoOpen) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [autoOpen]);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state.ok]);

  const active = categories.filter((category) => category.is_active);

  return (
    <div id="work-categories" className="scroll-mt-6 border-t border-[var(--border-soft)] pt-4">
      <div className="mb-3 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]"><Tags aria-hidden size={20} /></span>
        <div><h3 className="font-extrabold">{he.categories.title}</h3><p className="muted text-sm">{he.categories.description}</p></div>
      </div>
      <p className="muted mb-3 text-sm">{he.categories.countedOnce}</p>
      {active.length ? (
        <ul className="mb-4 grid gap-2" aria-label={he.categories.active}>
          {active.map((category) => <CategoryItem key={category.id} category={category} tone={categoryTone(category, categories.indexOf(category))} />)}
        </ul>
      ) : <p className="muted mb-4 rounded-2xl bg-[var(--background)] p-4 text-sm">{he.categories.empty}</p>}
      <details open={autoOpen} className="rounded-2xl border border-[var(--border-soft)] p-3">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-bold text-[var(--primary)]"><Plus aria-hidden size={18} />{he.categories.add}</summary>
        <form ref={formRef} action={action} className="mt-3 grid gap-3">
          <div className="field">
            <label htmlFor="category-name">{he.categories.newName}</label>
            <input ref={inputRef} id="category-name" className="input" name="name" maxLength={40} placeholder={he.categories.example} required />
          </div>
          {state.message && <p role={state.ok ? "status" : "alert"} className={"rounded-xl p-3 text-sm " + (state.ok ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--error-soft)] text-[var(--error)]")}>{state.message}</p>}
          <button className="button-primary" disabled={pending}>{pending ? he.entries.saving : he.categories.save}</button>
        </form>
      </details>
    </div>
  );
}

function CategoryItem({ category, tone }: { category: CategoryRow; tone: number }) {
  const [open, setOpen] = useState(false);
  const [color, setColor] = useState(tone);
  const [icon, setIcon] = useState(category.icon ?? "");
  const [state, action, pending] = useActionState(saveCategoryStyle, initialState);
  const [archiving, startArchive] = useTransition();

  function archive() {
    const data = new FormData();
    data.set("id", category.id);
    startArchive(() => archiveWorkCategory(data));
  }

  return (
    <li className={`rounded-2xl bg-[var(--background)] tone-${color}`}>
      <div className="flex min-h-14 items-center gap-3 px-3 py-2">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl text-lg" style={{ background: "var(--soft)", boxShadow: "inset 0 0 0 2px var(--fill)" }} aria-hidden>{icon || <i className="legend-swatch" />}</span>
        <span className="min-w-0 flex-1 truncate font-bold">{category.name}</span>
        <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="grid size-11 place-items-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--primary-soft)] hover:text-[var(--primary)]" aria-label={`${he.categories.customize}: ${category.name}`}>
          <Palette aria-hidden size={18} />
        </button>
        <button type="button" disabled={archiving} onClick={archive} className="grid size-11 place-items-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--error-soft)] hover:text-[var(--error)]" aria-label={he.categories.archive + ": " + category.name}>
          <Archive aria-hidden size={18} />
        </button>
      </div>
      {open && (
        <form action={action} className="grid gap-3 border-t border-[var(--line)] p-3 animate-[rise-in_.3s_var(--ease-spring)_both]">
          <input type="hidden" name="id" value={category.id} />
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold text-[var(--text-secondary)]">{he.categories.color}</legend>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLORS.map((value) => (
                <label key={value} className={`tone-${value} relative grid size-11 cursor-pointer place-items-center rounded-full transition-transform active:scale-90`} style={{ background: "var(--fill)", boxShadow: color === value ? "0 0 0 3px #fff, 0 0 0 5px var(--fill)" : undefined }}>
                  <input type="radio" name="color" value={value} checked={color === value} onChange={() => setColor(value)} className="sr-only" aria-label={`${he.categories.colorName} ${value}`} />
                  {color === value && <Check aria-hidden size={18} className="text-white" strokeWidth={3} />}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-semibold text-[var(--text-secondary)]">{he.categories.icon}</legend>
            <div className="grid grid-cols-6 gap-2 sm:grid-cols-9">
              <label className="relative grid size-11 cursor-pointer place-items-center rounded-xl bg-white text-xs font-semibold text-[var(--text-secondary)]" style={{ boxShadow: icon === "" ? "inset 0 0 0 2px var(--fill)" : "inset 0 0 0 1px var(--line)" }}>
                <input type="radio" name="icon" value="" checked={icon === ""} onChange={() => setIcon("")} className="sr-only" aria-label={he.categories.noIcon} />—
              </label>
              {CATEGORY_ICONS.map((value) => (
                <label key={value} className="relative grid size-11 cursor-pointer place-items-center rounded-xl bg-white text-xl transition-transform active:scale-90" style={{ boxShadow: icon === value ? "inset 0 0 0 2px var(--fill), 0 6px 14px -8px var(--fill)" : "inset 0 0 0 1px var(--line)" }}>
                  <input type="radio" name="icon" value={value} checked={icon === value} onChange={() => setIcon(value)} className="sr-only" aria-label={value} />
                  <span aria-hidden>{value}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {state.message && <p role={state.ok ? "status" : "alert"} className={"rounded-xl p-3 text-sm " + (state.ok ? "bg-[var(--success-soft)] text-[var(--success)]" : "bg-[var(--error-soft)] text-[var(--error)]")}>{state.message}</p>}
          <button className="button-primary" disabled={pending}>{pending ? he.entries.saving : he.categories.saveStyle}</button>
        </form>
      )}
    </li>
  );
}
