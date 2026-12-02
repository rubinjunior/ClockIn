import Link from "next/link";
import { CircleCheckBig, CircleX, MonitorSmartphone, QrCode, TimerOff } from "lucide-react";
import { approveDeviceLogin, rejectDeviceLogin } from "@/actions/device-login-actions";
import { createAdminClient, describeAgent, formatMatchCode, hashSecret, isExpired, type DeviceLoginRequest } from "@/lib/auth/device-login";
import { formatTime } from "@/lib/formatting";
import { he } from "@/lib/i18n/he";
import { isDemoMode } from "@/lib/demo";

export const metadata = { title: he.deviceLogin.pageTitle };
export const dynamic = "force-dynamic";

type Search = Promise<{ t?: string; result?: string }>;

const results = {
  approved: { icon: CircleCheckBig, text: he.deviceLogin.resultApproved, tone: "text-[var(--success)] bg-[var(--success-soft)]" },
  rejected: { icon: CircleX, text: he.deviceLogin.resultRejected, tone: "text-[var(--text-secondary)] bg-[var(--surface-muted)]" },
  expired: { icon: TimerOff, text: he.deviceLogin.resultExpired, tone: "text-[var(--warning)] bg-[var(--warning-soft)]" },
  invalid: { icon: CircleX, text: he.deviceLogin.resultInvalid, tone: "text-[var(--error)] bg-[var(--error-soft)]" },
} as const;

async function loadRequest(token: string | undefined) {
  if (!token || !/^[A-Za-z0-9_-]{40,64}$/.test(token) || isDemoMode()) return { state: "invalid" as const };
  const db = createAdminClient();
  if (!db) return { state: "invalid" as const };
  const { data } = await db.from("device_login_requests").select("*").eq("token_hash", hashSecret(token)).maybeSingle<DeviceLoginRequest>();
  if (!data) return { state: "invalid" as const };
  if (data.status !== "pending") return { state: "invalid" as const };
  if (isExpired(data)) return { state: "expired" as const };
  return { state: "pending" as const, request: data };
}

function ResultCard({ kind }: { kind: keyof typeof results }) {
  const { icon: Icon, text, tone } = results[kind];
  return <section className="card mx-auto grid max-w-md justify-items-center gap-4 p-6 text-center">
    <span className={`grid size-16 place-items-center rounded-2xl ${tone}`}><Icon aria-hidden size={30} /></span>
    <p role="status" className="text-lg font-semibold">{text}</p>
    <Link href="/app" className="button-secondary w-full">{he.deviceLogin.backHome}</Link>
  </section>;
}

export default async function LinkDevicePage({ searchParams }: { searchParams: Search }) {
  const { t, result } = await searchParams;

  if (result && result in results) {
    return <div className="grid gap-5"><Header /><ResultCard kind={result as keyof typeof results} /></div>;
  }

  if (t) {
    const loaded = await loadRequest(t);
    if (loaded.state !== "pending") return <div className="grid gap-5"><Header /><ResultCard kind={loaded.state} /></div>;
    const request = loaded.request;
    return <div className="grid gap-5">
      <Header />
      <section className="card mx-auto grid w-full max-w-md gap-4 p-6 text-center" aria-labelledby="approve-title">
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]"><MonitorSmartphone aria-hidden size={30} /></span>
        <div><h2 id="approve-title" className="text-xl font-bold">{he.deviceLogin.approveTitle}</h2><p className="muted mt-1 text-sm">{he.deviceLogin.approveDescription}</p></div>
        <dl className="grid gap-2 rounded-2xl bg-[var(--surface-muted)] p-4 text-sm">
          <div className="flex justify-between gap-3"><dt className="muted">{he.deviceLogin.device}</dt><dd className="font-medium" dir="ltr">{describeAgent(request.requester_agent)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="muted">{he.deviceLogin.requestedAt}</dt><dd className="metric-value font-medium">{formatTime(request.created_at)}</dd></div>
        </dl>
        <div><p className="muted mb-2 text-sm">{he.deviceLogin.compare}</p><span className="match-code">{formatMatchCode(request.match_code)}</span></div>
        <form action={approveDeviceLogin}><input type="hidden" name="token" value={t} /><button className="button-primary w-full">{he.deviceLogin.approve}</button></form>
        <form action={rejectDeviceLogin}><input type="hidden" name="token" value={t} /><button className="button-secondary w-full !bg-[var(--surface-muted)] !text-[var(--text-secondary)]">{he.deviceLogin.reject}</button></form>
      </section>
    </div>;
  }

  return <div className="grid gap-5">
    <Header />
    <section className="card max-w-xl p-6" aria-labelledby="how-title">
      <div className="mb-4 flex items-center gap-3"><span className="grid size-11 place-items-center rounded-2xl bg-[var(--primary-soft)] text-[var(--primary)]"><QrCode aria-hidden size={22} /></span><h2 id="how-title" className="text-lg font-semibold">{he.deviceLogin.howTitle}</h2></div>
      <ol className="grid gap-3">
        {[he.deviceLogin.how1, he.deviceLogin.how2, he.deviceLogin.how3].map((step, index) => <li key={step} className="flex items-center gap-3"><b className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--primary-soft)] text-sm text-[var(--primary)]">{index + 1}</b>{step}</li>)}
      </ol>
    </section>
  </div>;
}

function Header() {
  return <header className="app-page-header"><h1>{he.deviceLogin.pageTitle}</h1><p className="muted text-sm">{he.deviceLogin.pageSubtitle}</p></header>;
}
