"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Clock3, FileChartColumn, ListChecks, QrCode, Settings, type LucideIcon } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { he } from "@/lib/i18n/he";

function NavPending() {
  const { pending } = useLinkStatus();
  return <span className={`nav-pending${pending ? " is-pending" : ""}`} aria-hidden><i /><i /><i /></span>;
}

type NavItem = { href: string; label: string; icon: LucideIcon };

const mainItems: NavItem[] = [
  { href: "/app", label: he.nav.home, icon: Clock3 },
  { href: "/app/entries", label: he.nav.entries, icon: ListChecks },
  { href: "/app/report", label: he.nav.report, icon: FileChartColumn },
];
const accountItems: NavItem[] = [
  { href: "/app/link", label: he.nav.linkDevice, icon: QrCode },
  { href: "/app/settings", label: he.nav.settings, icon: Settings },
];
const mobileItems = [...mainItems, accountItems[1]];

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === href : pathname.startsWith(href);
}

export function Navigation({ username }: { username: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const warm = (href: string) => router.prefetch(href);
  const link = ({ href, label, icon: Icon }: NavItem) => {
    const active = isActive(pathname, href);
    return (
      <Link key={href} href={href} prefetch aria-current={active ? "page" : undefined} className="app-sidebar-link" onPointerEnter={() => warm(href)} onFocus={() => warm(href)}>
        <Icon aria-hidden size={20} strokeWidth={active ? 2.2 : 1.8} />
        <span>{label}</span>
        <NavPending />
      </Link>
    );
  };

  return (
    <>
      <nav aria-label={he.nav.mainLabel} className="app-bottom-nav no-print lg:hidden">
        {mobileItems.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link key={href} href={href} prefetch aria-current={active ? "page" : undefined} className="app-bottom-nav-link" onPointerEnter={() => warm(href)} onFocus={() => warm(href)}>
              <span className="app-bottom-nav-icon"><Icon aria-hidden size={22} strokeWidth={active ? 2.2 : 1.8} /></span>
              <span>{label}</span>
              <NavPending />
            </Link>
          );
        })}
      </nav>

      <aside className="app-sidebar no-print">
        <Link href="/app" aria-label={he.nav.brandHome} className="app-sidebar-brand"><Logo /></Link>
        <nav aria-label={he.nav.mainLabel}>
          <p className="app-sidebar-group">{he.nav.groupMain}</p>
          <div className="app-sidebar-nav">{mainItems.map(link)}</div>
          <p className="app-sidebar-group">{he.nav.groupAccount}</p>
          <div className="app-sidebar-nav">{accountItems.map(link)}</div>
        </nav>
        <div className="app-sidebar-user"><span className="avatar" aria-hidden>{username.trim().charAt(0) || "?"}</span><span>{username}</span></div>
      </aside>
    </>
  );
}
