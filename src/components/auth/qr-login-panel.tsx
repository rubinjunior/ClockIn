"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleCheckBig, RefreshCw } from "lucide-react";
import { he } from "@/lib/i18n/he";

type Session = { svg: string; matchCode: string; expiresAt: string };
type Phase = "loading" | "ready" | "expired" | "rejected" | "approved" | "failed";

const MAX_AUTO_REFRESH = 5;

export function QrLoginPanel() {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const refreshes = useRef(0);

  const start = useCallback(async () => {
    setPhase("loading");
    try {
      const response = await fetch("/api/device-login/start", { method: "POST", cache: "no-store" });
      if (!response.ok) throw new Error("start_failed");
      const data = (await response.json()) as Session;
      setSession(data);
      setPhase("ready");
    } catch {
      setPhase("failed");
    }
  }, []);

  useEffect(() => {
    // Only desktop-sized screens show this panel; avoid creating codes on phones.
    if (!window.matchMedia("(min-width: 1024px)").matches) return;
    const initial = window.setTimeout(() => void start(), 0);
    return () => window.clearTimeout(initial);
  }, [start]);

  useEffect(() => {
    if (phase !== "ready" || !session) return;
    let stopped = false;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((new Date(session.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const countdown = window.setInterval(tick, 1000);
    const poll = window.setInterval(async () => {
      if (document.hidden || stopped) return;
      const response = await fetch("/api/device-login/status", { cache: "no-store" }).catch(() => null);
      if (!response || stopped) return;
      const { status } = (await response.json().catch(() => ({ status: "pending" }))) as { status: string };
      if (status === "approved") {
        stopped = true;
        setPhase("approved");
        router.replace("/app");
        router.refresh();
      } else if (status === "rejected") {
        stopped = true;
        setPhase("rejected");
      } else if (status === "expired" || status === "invalid") {
        stopped = true;
        if (refreshes.current < MAX_AUTO_REFRESH) {
          refreshes.current += 1;
          void start();
        } else {
          setPhase("expired");
        }
      }
    }, 2000);
    return () => {
      stopped = true;
      window.clearInterval(countdown);
      window.clearInterval(poll);
    };
  }, [phase, session, start, router]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");
  const message = phase === "expired" ? he.deviceLogin.expired : phase === "rejected" ? he.deviceLogin.rejected : phase === "failed" ? he.deviceLogin.failed : null;

  return (
    <section className="grid gap-5" aria-labelledby="qr-login-title">
      <div>
        <h2 id="qr-login-title" className="text-xl font-bold">{he.deviceLogin.scanTitle}</h2>
        <p className="muted mt-1 text-sm leading-6">{he.deviceLogin.scanDescription}</p>
      </div>
      <div className="qr-frame" aria-busy={phase === "loading"}>
        {phase === "approved" ? (
          <p role="status" className="grid justify-items-center gap-2 text-center font-semibold text-[var(--success)]"><CircleCheckBig aria-hidden size={40} />{he.deviceLogin.approved}</p>
        ) : phase === "ready" && session ? (
          <div role="img" aria-label={he.deviceLogin.qrAlt} className="w-full" dangerouslySetInnerHTML={{ __html: session.svg }} />
        ) : message ? (
          <div className="grid justify-items-center gap-3 p-2 text-center">
            <p role="alert" className="text-sm">{message}</p>
            <button type="button" className="button-secondary whitespace-nowrap" onClick={() => { refreshes.current = 0; void start(); }}><RefreshCw aria-hidden size={18} />{he.deviceLogin.refresh}</button>
          </div>
        ) : (
          <span className="loading-dots" aria-label={he.deviceLogin.loading}><i /><i /><i /></span>
        )}
      </div>
      {phase === "ready" && session && <>
        <ol className="grid gap-2.5 text-sm">
          {[he.deviceLogin.step1, he.deviceLogin.step2, he.deviceLogin.step3].map((step, index) => <li key={step} className="flex items-center gap-3"><b className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--primary-soft)] text-xs text-[var(--primary)]">{index + 1}</b>{step}</li>)}
        </ol>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="muted mb-1 text-xs">{he.deviceLogin.matchLabel}</p><span className="match-code">{session.matchCode}</span></div>
          <p className="muted text-xs">{he.deviceLogin.expiresIn} <span className="metric-value">{minutes}:{seconds}</span></p>
        </div>
      </>}
    </section>
  );
}
