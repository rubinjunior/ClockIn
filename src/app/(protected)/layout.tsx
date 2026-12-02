import { Navigation } from "@/components/app-shell/navigation";
import { LiveRefresh } from "@/components/app-shell/live-refresh";
import { OnlineStatus } from "@/components/app-shell/online-status";
import { DebugOverlay } from "@/components/debug/debug-overlay";
import { canViewDebug } from "@/lib/auth/roles";
import { isDemoMode } from "@/lib/demo";
import { getCurrentProfile } from "@/lib/supabase/profile";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const demoMode = isDemoMode();
  const profile = await getCurrentProfile();
  const debugEnabled = demoMode || canViewDebug(profile.role);
  const displayName = profile.full_name || profile.username;

  return (
    <div className="min-h-dvh">
      <OnlineStatus />
      <LiveRefresh />
      {demoMode && <div role="status" className="no-print fixed inset-x-0 top-0 z-30 bg-[var(--warning-soft)] px-4 py-2 text-center text-xs font-bold text-[var(--warning)]">מצב הדגמה · הנתונים זמניים ואינם נשמרים</div>}
      <Navigation username={displayName} />
      <div className="lg:ps-60">
        <main id="main-content" className="app-main mx-auto w-full max-w-7xl px-4 pb-28 pt-5 sm:px-6 sm:pt-8 lg:px-8 lg:pb-10 lg:pt-7">{children}</main>
      </div>
      <DebugOverlay enabled={debugEnabled} />
    </div>
  );
}
