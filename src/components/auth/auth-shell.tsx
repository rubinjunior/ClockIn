import { Logo } from "@/components/shared/logo";
export function AuthShell({ title, description, children, wide = false }: { title: string; description: string; children: React.ReactNode; wide?: boolean }) {
  return <main id="main-content" className="min-h-dvh grid place-items-center p-4 sm:p-8"><div className={`w-full ${wide ? "max-w-md lg:max-w-4xl" : "max-w-md"}`}><div className="mb-7 text-center"><Logo /><h1 className="mt-6 text-3xl font-bold">{title}</h1><p className="muted mt-2">{description}</p></div><section className="card p-5 sm:p-8">{children}</section><p className="muted mt-5 text-center text-sm">המידע שלך נשאר פרטי ונגיש רק לך</p></div></main>;
}
