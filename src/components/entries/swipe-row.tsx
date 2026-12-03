"use client";

import { useRef, useState, useTransition } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { deleteEntry } from "@/actions/entry-actions";
import { he } from "@/lib/i18n/he";

const ACTIONS_WIDTH = 128;

/** History row that slides aside (touch swipe) to reveal edit and delete. Tapping the row still edits. */
export function SwipeRow({ entryId, children }: { entryId: string; children: React.ReactNode }) {
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const gesture = useRef<{ x: number; y: number; base: number; mode: "idle" | "swipe" | "scroll" } | null>(null);
  const swiped = useRef(false);
  const content = useRef<HTMLDivElement>(null);
  const open = offset > 0;

  function remove() {
    if (!window.confirm(he.entries.deleteConfirm)) return;
    startTransition(async () => {
      await deleteEntry(entryId, he.entries.defaultDeleteReason);
    });
  }

  return (
    <div className="swipe-row">
      <div className="swipe-actions" aria-hidden={!open}>
        <button type="button" tabIndex={open ? 0 : -1} className="swipe-action is-edit" onClick={() => { setOffset(0); content.current?.querySelector<HTMLButtonElement>("button")?.click(); }}><Pencil aria-hidden size={18} />{he.common.edit}</button>
        <button type="button" tabIndex={open ? 0 : -1} className="swipe-action is-delete" disabled={pending} onClick={remove}><Trash2 aria-hidden size={18} />{he.common.delete}</button>
      </div>
      <div
        ref={content}
        className="swipe-content"
        style={{ transform: `translateX(${offset}px)`, transition: dragging ? "none" : undefined }}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse") return;
          gesture.current = { x: event.clientX, y: event.clientY, base: offset, mode: "idle" };
          swiped.current = false;
        }}
        onPointerMove={(event) => {
          const current = gesture.current;
          if (!current) return;
          const dx = event.clientX - current.x;
          const dy = event.clientY - current.y;
          if (current.mode === "idle") {
            if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) current.mode = "scroll";
            else if (Math.abs(dx) > 10) {
              current.mode = "swipe";
              setDragging(true);
              try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* synthetic or already released pointer */ }
            }
          }
          if (current.mode === "swipe") {
            swiped.current = true;
            setOffset(Math.max(0, Math.min(ACTIONS_WIDTH + 24, current.base + dx)));
          }
        }}
        onPointerUp={() => {
          if (gesture.current?.mode === "swipe") setOffset((value) => (value > ACTIONS_WIDTH / 2 ? ACTIONS_WIDTH : 0));
          gesture.current = null;
          setDragging(false);
        }}
        onPointerCancel={() => {
          gesture.current = null;
          setDragging(false);
          setOffset((value) => (value > ACTIONS_WIDTH / 2 ? ACTIONS_WIDTH : 0));
        }}
        onClickCapture={(event) => {
          // A swipe (or tapping an open row) shouldn't also open the editor.
          if (swiped.current || open) {
            event.preventDefault();
            event.stopPropagation();
            swiped.current = false;
            if (open) setOffset(0);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
