import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";
import { QrLoginPanel } from "@/components/auth/qr-login-panel";
import { he } from "@/lib/i18n/he";

export default function LoginPage() {
  return (
    <AuthShell title="טוב לראות אותך" description="נכנסים וממשיכים בדיוק מהמקום שבו עצרת" wide>
      <div className="grid gap-8 lg:grid-cols-2 lg:gap-10">
        <div className="hidden lg:block lg:border-e lg:border-[var(--line)] lg:pe-10"><QrLoginPanel /></div>
        <div className="grid content-start gap-5">
          <h2 className="hidden text-xl font-bold lg:block">{he.deviceLogin.emailTab}</h2>
          <LoginForm />
        </div>
      </div>
    </AuthShell>
  );
}
