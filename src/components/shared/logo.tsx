function ClockMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" className="size-full" fill="none">
      <circle cx="16" cy="16" r="15" fill="#5B6CF9" />
      <circle cx="16" cy="16" r="15" fill="url(#clockin-mark-shine)" />
      <path d="M16 9.5V16l4.5 2.7" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <defs>
        <radialGradient id="clockin-mark-shine" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(11 9) rotate(50) scale(20)">
          <stop stopColor="#fff" stopOpacity=".35" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="clockin-logo inline-flex items-center gap-2.5">
      <span className="size-8 shrink-0" aria-hidden="true"><ClockMark /></span>
      {!compact && <span className="text-[1.25rem] font-bold leading-none tracking-[-0.02em]" dir="ltr">ClockIn</span>}
    </span>
  );
}
