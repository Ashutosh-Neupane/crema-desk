"use client";

/**
 * Crema's sign-in: what Crema is on one side (hidden on small screens), the form on the other. Signs in against the
 * site's own users (app/api/auth/login → Frappe login), so every account and permission is the site's.
 */
import CremaMark from "@/components/CremaMark";
import { useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Command, Eye, EyeOff, Loader2, Sparkles, Workflow } from "lucide-react";
import { useAuth } from "@/lib/frappe/auth";
import { loginTarget } from "@/lib/navigation/loginRedirect";

const noopSubscribe = () => () => {};

const POINTS = [
  { icon: Workflow, title: "Everything you already use", text: "Every form, list, report and approval your team works with, with nothing to move." },
  { icon: Command, title: "Built for the keyboard", text: "⌘K opens any order, invoice, list or report by name. ⌘S saves." },
  { icon: Sparkles, title: "Claude, when you want it", text: "Connect Claude and ask about the page you're on." },
];

function Brand({ className = "" }: { className?: string }) {
  return (
    <div className={`flex items-center gap-2.5 ${className}`}>
      <CremaMark className="h-9 w-9 shrink-0 drop-shadow-sm" />
      <span className="text-xl font-semibold tracking-tight">Crema</span>
    </div>
  );
}

function AboutPanel() {
  return (
    // espresso and its crema: the panel keeps its own colours in light and dark
    <section aria-label="About Crema" className="relative hidden overflow-hidden bg-gradient-to-br from-stone-950 via-stone-900 to-[#2a1a0e] p-12 text-stone-100 lg:flex lg:flex-col">
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 -left-40 h-[30rem] w-[30rem] rounded-full bg-amber-500/20 blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -right-32 -bottom-48 h-[32rem] w-[32rem] rounded-full bg-orange-700/20 blur-3xl" />
      <Brand className="relative" />
      <div className="relative mt-auto max-w-md">
        {/* colour set inline: the global heading colour would otherwise win over a utility class */}
        <h2 className="text-3xl leading-tight font-semibold tracking-tight" style={{ color: "#fafaf9" }}>
          Your business, at the <span style={{ color: "#fcd34d" }}>speed you work.</span>
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-stone-400">Crema is a faster, calmer way into the system your business already runs on.</p>
        <ul className="mt-10 space-y-6">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-400/10 ring-1 ring-amber-300/20">
                <Icon className="h-4 w-4 text-amber-300" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-sm font-medium">{title}</span>
                <span className="mt-0.5 block text-sm text-stone-400">{text}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative mt-12 text-xs text-stone-400">Runs on your own site · your data stays there</p>
    </section>
  );
}

/** Frappe answers a wrong user or password with 401 "Invalid login credentials": say it plainly */
function signInError(message?: string): string {
  if (!message || /401|invalid login|incorrect|not found/i.test(message)) return "That email, username or password isn't right.";
  if (/429|too many/i.test(message)) return "Too many attempts. Wait a minute and try again.";
  return message;
}

const RESET_METHOD = "/api/frappe/api/method/frappe.core.doctype.user.user.reset_password";

/**
 * "Forgot password?": Frappe's own reset (user.py reset_password), which emails a link to the site's
 * /update-password page. Its answer is the same whether or not the account exists, and so is this one.
 */
function ResetPassword({ initial, inputClass, onBack }: { initial: string; inputClass: string; onBack: () => void }) {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  // a second Enter while the first request is out would send a second email
  const sending = useRef(false);
  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const user = (e.currentTarget.elements.namedItem("reset-usr") as HTMLInputElement).value.trim();
    if (!user || sending.current) return;
    sending.current = true;
    setState("sending");
    try {
      const res = await fetch(RESET_METHOD, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ user }) });
      setState(res.ok ? "sent" : "failed");
    } catch {
      setState("failed");
    } finally {
      sending.current = false;
    }
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink-default)]">Reset your password</h1>
      <p className="mt-1.5 text-sm text-[var(--ink-muted)]">We&apos;ll email you a link to choose a new one.</p>
      {state === "sent" ? (
        <p role="status" className="mt-8 rounded-lg border border-[var(--outline-default)] bg-[var(--surface-raised)] px-3 py-3 text-sm text-[var(--ink-default)]">
          If that account exists, a reset link is on its way. Check your inbox, and your spam folder if it doesn&apos;t arrive in a few minutes.
        </p>
      ) : (
        <form className="mt-8 space-y-5" onSubmit={onSubmit}>
          <div>
            <label htmlFor="reset-usr" className="text-sm font-medium text-[var(--ink-default)]">
              Email
            </label>
            <input id="reset-usr" name="reset-usr" type="email" autoComplete="email" defaultValue={initial.includes("@") ? initial : ""} placeholder="you@company.com" className={inputClass} required autoFocus />
          </div>
          {state === "failed" && (
            <p role="alert" className="rounded-lg border border-[var(--status-danger-fg)]/30 bg-[var(--status-danger-bg)] px-3 py-2 text-sm text-[var(--status-danger-fg)]">
              The link couldn&apos;t be sent. Try again in a minute, or ask your administrator to reset it.
            </p>
          )}
          <button
            type="submit"
            disabled={state === "sending"}
            className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-3 text-sm font-medium text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {state === "sending" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {state === "sending" ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
      <button type="button" onClick={onBack} className="mt-6 text-sm font-medium text-[var(--ink-link,var(--accent))] underline-offset-2 hover:underline">
        Back to sign in
      </button>
    </>
  );
}

export function LoginClient() {
  const router = useRouter();
  const { login } = useAuth();

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  // the reset form, prefilled with what was typed in "Email or username"
  const [reset, setReset] = useState<string | null>(null);
  // Until hydration, a submit would be a native form submit that reloads the page
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    // uncontrolled inputs: text typed before hydration survives it
    const form = e.currentTarget as HTMLFormElement;
    const usr = (form.elements.namedItem("usr") as HTMLInputElement).value;
    const pwd = (form.elements.namedItem("pwd") as HTMLInputElement).value;
    try {
      await login(usr, pwd);
      // back to where the sign-in was asked for: a Crema screen, or a flow Frappe serves (Claude's OAuth consent)
      const to = loginTarget(new URLSearchParams(window.location.search), window.location.host);
      if (to.crema) router.push(to.path);
      else window.location.assign(to.path);
    } catch (err: unknown) {
      const e = err as { message?: string };
      setError(signInError(e?.message));
    } finally {
      setSubmitting(false);
    }
  }

  const input =
    "mt-1.5 h-10 w-full rounded-lg border border-[var(--outline-default)] bg-[var(--surface-raised)] px-3 text-sm text-[var(--ink-default)] outline-none transition-shadow placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:ring-3 focus:ring-[var(--accent)]/20";

  return (
    <main className="grid min-h-screen bg-[var(--surface-sunken)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <AboutPanel />
      <div className="flex items-center justify-center px-4 py-12 sm:px-8">
        <div className="w-full max-w-sm">
          <Brand className="mb-10 text-[var(--ink-default)] lg:hidden" />
          {reset !== null ? (
            <ResetPassword initial={reset} inputClass={input} onBack={() => setReset(null)} />
          ) : (
          <>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ink-default)]">Sign in</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-muted)]">Use your account on this site.</p>

          <form className="mt-8 space-y-5" onSubmit={onSubmit}>
            <div>
              <label htmlFor="login-usr" className="text-sm font-medium text-[var(--ink-default)]">
                Email or username
              </label>
              <input id="login-usr" name="usr" autoComplete="username" placeholder="you@company.com" className={input} required />
            </div>
            <div>
              <div className="flex items-baseline justify-between">
                <label htmlFor="login-pwd" className="text-sm font-medium text-[var(--ink-default)]">
                  Password
                </label>
                <button
                  type="button"
                  onClick={(e) => setReset((e.currentTarget.form?.elements.namedItem("usr") as HTMLInputElement | null)?.value ?? "")}
                  className="text-xs font-medium text-[var(--ink-link,var(--accent))] underline-offset-2 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input id="login-pwd" name="pwd" autoComplete="current-password" type={showPwd ? "text" : "password"} className={`${input} pr-10`} required />
                <button
                  type="button"
                  onClick={() => setShowPwd((s) => !s)}
                  aria-label={showPwd ? "Hide password" : "Show password"}
                  aria-pressed={showPwd}
                  className="absolute top-1/2 right-2 mt-[3px] -translate-y-1/2 rounded-md p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink-default)]"
                >
                  {showPwd ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            {error ? (
              <p role="alert" className="rounded-lg border border-[var(--status-danger-fg)]/30 bg-[var(--status-danger-bg)] px-3 py-2 text-sm text-[var(--status-danger-fg)]">
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={!hydrated || submitting}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-3 text-sm font-medium text-[var(--accent-fg)] shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {submitting ? "Signing in…" : "Sign in"}
            </button>
          </form>
          </>
          )}
        </div>
      </div>
    </main>
  );
}
