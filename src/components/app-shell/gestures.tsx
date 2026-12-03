"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { he } from "@/lib/i18n/he";

const PULL_TRIGGER = 72;

/** Phone gestures for the whole app: drag a sheet down to close it, pull the page down to refresh. */
export function Gestures() {
  const router = useRouter();
  const [pull, setPull] = useState(0);
  const [refreshing, startTransition] = useTransition();
  const pullRef = useRef(0);

  // Drag-to-close for bottom sheets (touch only, phones only, from the top of the sheet).
  useEffect(() => {
    let drag: { dialog: HTMLDialogElement; startY: number; dy: number; startedAt: number } | null = null;
    const down = (event: PointerEvent) => {
      if (event.pointerType === "mouse" || window.innerWidth >= 640) return;
      const dialog = (event.target as Element | null)?.closest?.("dialog.sheet[open]") as HTMLDialogElement | null;
      if (!dialog || dialog.scrollTop > 0) return;
      if (event.clientY - dialog.getBoundingClientRect().top > 76) return;
      drag = { dialog, startY: event.clientY, dy: 0, startedAt: performance.now() };
    };
    const move = (event: PointerEvent) => {
      if (!drag) return;
      drag.dy = Math.max(0, event.clientY - drag.startY);
      if (drag.dy < 4) return;
      drag.dialog.style.transition = "none";
      drag.dialog.style.transform = `translateY(${drag.dy}px)`;
    };
    const up = () => {
      if (!drag) return;
      const { dialog, dy, startedAt } = drag;
      drag = null;
      const fast = dy / Math.max(1, performance.now() - startedAt) > 0.6;
      if (dy > 110 || (fast && dy > 40)) {
        dialog.style.transition = "transform .18s ease-in";
        dialog.style.transform = "translateY(100%)";
        window.setTimeout(() => {
          dialog.close();
          dialog.style.transform = "";
          dialog.style.transition = "";
        }, 170);
      } else {
        dialog.style.transition = "transform .3s cubic-bezier(.16,1,.3,1)";
        dialog.style.transform = "";
      }
    };
    document.addEventListener("pointerdown", down, { passive: true });
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerup", up, { passive: true });
    document.addEventListener("pointercancel", up, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
    };
  }, []);

  // Pull to refresh at the top of the page.
  useEffect(() => {
    let startY: number | null = null;
    const set = (value: number) => {
      pullRef.current = value;
      setPull(value);
    };
    const start = (event: TouchEvent) => {
      if (window.scrollY > 0 || document.querySelector("dialog[open]") || event.touches.length > 1) return;
      startY = event.touches[0].clientY;
    };
    const move = (event: TouchEvent) => {
      if (startY == null) return;
      const dy = event.touches[0].clientY - startY;
      if (dy <= 0 || window.scrollY > 0) {
        startY = null;
        set(0);
        return;
      }
      set(Math.min(110, dy * 0.5));
    };
    const end = () => {
      if (startY == null) return;
      startY = null;
      if (pullRef.current >= PULL_TRIGGER) {
        if ("vibrate" in navigator) navigator.vibrate(15);
        startTransition(() => router.refresh());
      }
      set(0);
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchmove", move, { passive: true });
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", end, { passive: true });
    return () => {
      document.removeEventListener("touchstart", start);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end);
      document.removeEventListener("touchcancel", end);
    };
  }, [router]);

  const visible = refreshing || pull > 6;
  const progress = refreshing ? 1 : Math.min(1, pull / PULL_TRIGGER);
  return (
    <div className="pull-indicator no-print" data-visible={visible || undefined} style={{ transform: `translate(-50%, ${refreshing ? 56 : pull * 0.8}px)`, opacity: visible ? Math.max(0.3, progress) : 0 }} role={refreshing ? "status" : undefined} aria-label={refreshing ? he.common.loading : undefined}>
      <RotateCw aria-hidden size={20} className={refreshing ? "animate-spin" : ""} style={refreshing ? undefined : { transform: `rotate(${progress * 270}deg)` }} />
    </div>
  );
}
