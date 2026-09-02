"use client";

import { useCallback, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";

const FOCUS_REFRESH_COOLDOWN_MS = 15_000;
const TIME_SENSITIVE_REFRESH_INTERVAL_MS = 60_000;

function isEditing() {
  if (document.querySelector("dialog[open]")) return true;
  const active = document.activeElement;
  return active instanceof HTMLInputElement
    || active instanceof HTMLSelectElement
    || active instanceof HTMLTextAreaElement
    || active instanceof HTMLElement && active.isContentEditable;
}

export function LiveRefresh() {
  const router = useRouter();
  const lastRefreshAt = useRef(0);
  const [, startTransition] = useTransition();

  const refresh = useCallback((ignoreCooldown = false) => {
    if (document.visibilityState === "hidden" || !navigator.onLine || isEditing()) return;
    const now = Date.now();
    if (!ignoreCooldown && now - lastRefreshAt.current < FOCUS_REFRESH_COOLDOWN_MS) return;
    lastRefreshAt.current = now;
    startTransition(() => router.refresh());
  }, [router]);

  useEffect(() => {
    lastRefreshAt.current = Date.now();
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onOnline = () => refresh(true);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => refresh(true), TIME_SENSITIVE_REFRESH_INTERVAL_MS);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
  }, [refresh]);

  return null;
}
