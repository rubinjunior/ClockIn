function ClockMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" className="size-full drop-shadow-[0_0_12px_rgba(70,220,255,.35)]" fill="none">
      <defs>
        <linearGradient id="clockin-mark" x1="7" y1="5" x2="34" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#45DCF2" />
          <stop offset=".52" stopColor="#A66BFF" />
          <stop offset="1" stopColor="#FF4FCB" />
        </linearGradient>
      </defs>
      <circle cx="20" cy="20" r="18" fill="rgba(255,255,255,.10)" stroke="rgba(255,255,255,.30)" />
      <path d="M29.1 8.7a14 14 0 1 0 .1 22.6" stroke="url(#clockin-mark)" strokeWidth="3.25" strokeLinecap="round" />
      <path d="M20 11.8v8.7l6.1 3.65" stroke="url(#clockin-mark)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="20" cy="20.5" r="2.15" fill="url(#clockin-mark)" />
      <path d="M11.5 10.2c4.2-4.1 10.6-5.2 16-2.7" stroke="white" strokeOpacity=".72" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="clockin-logo inline-flex items-center gap-2.5 text-[var(--primary)]">
      <span className="size-10 shrink-0" aria-hidden="true"><ClockMark /></span>
      {!compact && <span className="text-[1.18rem] font-extrabold leading-none tracking-[-0.035em]" dir="ltr">Clock<span className="text-[var(--accent)]">In</span></span>}
    </span>
  );
}
