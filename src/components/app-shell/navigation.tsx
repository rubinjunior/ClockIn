"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ChartColumn, Clock3, ListChecks, UserRound, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { formatMinutes } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";

function NavPending() {
  const { pending } = useLinkStatus();
  return <span className={`nav-pending${pending ? " is-pending" : ""}`} aria-hidden><i /><i /><i /></span>;
}

type NavItem = { href: string; label: string; icon: LucideIcon; match?: string[] };

const items: NavItem[] = [
  { href: "/app", label: he.nav.home, icon: Clock3 },
  { href: "/app/entries", label: he.nav.entries, icon: ListChecks },
  { href: "/app/report", label: he.nav.report, icon: ChartColumn },
  { href: "/app/settings", label: he.nav.settings, icon: UserRound, match: ["/app/settings", "/app/link"] },
];

function isActive(pathname: string, item: NavItem) {
  if (item.href === "/app") return pathname === "/app";
  return (item.match ?? [item.href]).some((prefix) => pathname.startsWith(prefix));
}

/** Minute-resolution shift length for the top bar. No per-second updates outside the clock itself. */
function LiveShift({ clockIn }: { clockIn: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const sync = () => setNow(Date.now());
    const first = window.setTimeout(sync, 0);
    const timer = window.setInterval(sync, 30_000);
    return () => { window.clearTimeout(first); window.clearInterval(timer); };
  }, []);
  const minutes = now ? Math.max(0, Math.floor((now - new Date(clockIn).getTime()) / 60_000)) : 0;
  return <Link href="/app" className="topbar-live" aria-label={`${he.nav.liveShift} ${formatMinutes(minutes)}`}>
    <span className="live-dot" aria-hidden />
    {he.nav.liveShift}
    <span className="metric-value">{formatMinutes(minutes)}</span>
  </Link>;
}

export function Navigation({ username, activeClockIn = null }: { username: string; activeClockIn?: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const warm = (href: string) => router.prefetch(href);

  return (
    <>
      <header className="app-topbar no-print">
        <div className="app-topbar-inner">
          <Link href="/app" aria-label={he.nav.brandHome} className="inline-flex min-h-11 items-center"><Logo /></Link>
          <nav aria-label={he.nav.mainLabel} className="app-topbar-nav">
            {items.map((item) => {
              const active = isActive(pathname, item);
              const Icon = item.icon;
              return <Link key={item.href} href={item.href} prefetch aria-current={active ? "page" : undefined} className="app-topbar-link" onPointerEnter={() => warm(item.href)} onFocus={() => warm(item.href)}>
                <Icon aria-hidden size={18} strokeWidth={active ? 2.3 : 2} />
                {item.label}
                <NavPending />
              </Link>;
            })}
          </nav>
          <span className="flex-1" />
          {activeClockIn && <LiveShift clockIn={activeClockIn} />}
          <span className="avatar" title={username} aria-hidden>{username.trim().charAt(0) || "?"}</span>
        </div>
      </header>

      <nav aria-label={he.nav.mainLabel} className="app-bottom-nav no-print lg:hidden">
        {items.map((item) => {
          const active = isActive(pathname, item);
          const Icon = item.icon;
          return (
            <Link key={item.href} href={item.href} prefetch aria-current={active ? "page" : undefined} className="app-bottom-nav-link" onPointerEnter={() => warm(item.href)} onFocus={() => warm(item.href)}>
              <span className="app-bottom-nav-icon"><Icon aria-hidden size={22} strokeWidth={active ? 2.3 : 1.9} /></span>
              <span>{item.label}</span>
              {item.href === "/app" && activeClockIn && !active && <span className="live-badge" aria-hidden />}
              <NavPending />
            </Link>
          );
        })}
      </nav>
    </>
  );
}
