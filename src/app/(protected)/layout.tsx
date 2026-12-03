import { cookies } from "next/headers";
import { Navigation } from "@/components/app-shell/navigation";
import { LiveRefresh } from "@/components/app-shell/live-refresh";
import { OnlineStatus } from "@/components/app-shell/online-status";
import { Spotlight } from "@/components/app-shell/spotlight";
import { Gestures } from "@/components/app-shell/gestures";
import { isDemoMode } from "@/lib/demo";
import { getCurrentProfile } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";

async function getActiveClockIn(demoMode: boolean) {
  if (demoMode) return (await cookies()).get("clockin_demo_active")?.value ?? null;
  const supabase = await createClient();
  const { data } = await supabase.from("time_entries").select("clock_in").is("clock_out", null).is("deleted_at", null).order("clock_in", { ascending: false }).limit(1).maybeSingle();
  return data?.clock_in ?? null;
}

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const demoMode = isDemoMode();
  const [profile, activeClockIn] = await Promise.all([getCurrentProfile(), getActiveClockIn(demoMode)]);
  const displayName = profile.full_name || profile.username;

  return (
    <div className="min-h-dvh">
      <OnlineStatus />
      <LiveRefresh />
      <Spotlight />
      <Gestures />
      {demoMode && <div role="status" className="no-print bg-[var(--warning-soft)] px-4 py-2 text-center text-xs font-bold text-[var(--warning)]">מצב הדגמה · הנתונים זמניים ואינם נשמרים</div>}
      <Navigation username={displayName} activeClockIn={activeClockIn} />
      <main id="main-content" className="app-main mx-auto w-full max-w-7xl px-4 pb-32 pt-4 sm:px-6 sm:pt-6 lg:px-8 lg:pb-12 lg:pt-8">{children}</main>
    </div>
  );
}
