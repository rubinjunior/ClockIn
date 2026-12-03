"use client";

import { useLayoutEffect, useRef } from "react";
import { formatCurrency, formatMinutes } from "@/lib/formatting";

type Kind = "minutes" | "currency" | "plain";

function format(value: number, kind: Kind, signed: boolean) {
  const text = kind === "currency" ? formatCurrency(value) : kind === "plain" ? String(Math.round(value)) : formatMinutes(value);
  return `${signed && value > 0 ? "+" : ""}${text}`;
}

/**
 * Counts up to a number when it first appears. The server HTML already holds the final value,
 * so the animation only rewrites the text in place and never changes layout or hydration.
 */
export function CountUp({ value, kind = "minutes", signed = false, duration = 750 }: { value: number; kind?: Kind; signed?: boolean; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("reduce-motion");
    if (!node || reduced || value === 0) return;
    let frame = 0;
    const started = performance.now();
    const step = (time: number) => {
      const progress = Math.min(1, (time - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      node.textContent = format(progress >= 1 ? value : value * eased, kind, signed);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    node.textContent = format(0, kind, signed);
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      node.textContent = format(value, kind, signed);
    };
  }, [value, kind, signed, duration]);

  return <span ref={ref}>{format(value, kind, signed)}</span>;
}
