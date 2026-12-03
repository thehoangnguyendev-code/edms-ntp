import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, Clock, Link2Off, LogIn, MailCheck, MailX, RefreshCw, UserRound } from "lucide-react";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { AuthLanguageSwitch } from "@/features/auth/components/AuthLanguageSwitch";
import { ROUTES } from "@/app/routes.constants";
import { authApi } from "@/services/api/auth";
import { getApiErrorMessage } from "@/utils/apiError";
import { tr } from "@/i18n";

type State = { kind: "checking" } | { kind: "verified"; email: string } | { kind: "failed"; reason: string };

const INVALID = "The verification link is not valid or has expired";

/**
 * The page the button of the verification e-mail opens (DEC-SEC-2026-12-03-02): a page of its own, outside the application and the sign-in screens,
 * that works signed in or not (the secret of the link is the proof). The link is used once, so it is sent once even when the page is drawn twice.
 */
export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() || "";
  const [state, setState] = useState<State>(token ? { kind: "checking" } : { kind: "failed", reason: INVALID });
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    authApi
      .verifyEmail(token)
      .then((result) => setState({ kind: "verified", email: result?.email ?? "" }))
      .catch((failure) => setState({ kind: "failed", reason: getApiErrorMessage(failure, INVALID) }));
  }, [token]);

  return (
    // the styles of the application keep the window from scrolling: the page scrolls in its own box
    <div className="relative h-dvh overflow-y-auto bg-slate-50 font-sans text-slate-800">
      {/* a soft wash of the brand colour behind the card */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-gradient-to-b from-emerald-100/70 via-emerald-50/40 to-transparent" />

      <header className="relative z-10 border-b border-slate-200/70 bg-white/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <BrandLogo className="h-8 w-auto shrink-0 object-contain" />
            <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
            <span className="hidden truncate text-sm font-semibold text-slate-800 sm:block">{tr("E-mail verification")}</span>
          </div>
          <AuthLanguageSwitch />
        </div>
      </header>

      <main className="relative z-10 flex min-h-[calc(100dvh-4rem)] items-center justify-center px-4 py-10 sm:px-6">
        <div className="w-full max-w-lg">
          {state.kind === "checking" && <Checking />}
          {state.kind === "verified" && <Verified email={state.email} />}
          {state.kind === "failed" && <Failed reason={state.reason} />}
          <p className="mt-6 text-center text-xs text-slate-500">{tr("Need help? Contact the administrator of your EQMS account.")}</p>
        </div>
      </main>
    </div>
  );
};

const Card: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const reduce = useReducedMotion();
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-[0_24px_60px_-30px_rgba(15,23,42,0.25)] sm:p-10"
    >
      {children}
    </motion.section>
  );
};

/** The round badge at the top of the card; it pops in once. */
const Badge: React.FC<{ tone: "emerald" | "amber"; children: React.ReactNode }> = ({ tone, children }) => {
  const reduce = useReducedMotion();
  const ring = tone === "emerald" ? "bg-emerald-50 ring-emerald-100 text-emerald-600" : "bg-amber-50 ring-amber-100 text-amber-600";
  return (
    <motion.div
      initial={reduce ? false : { scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: "spring", stiffness: 320, damping: 20, delay: 0.1 }}
      className={`mx-auto mb-6 grid h-20 w-20 place-items-center rounded-full ring-8 ${ring}`}
      aria-hidden="true"
    >
      {children}
    </motion.div>
  );
};

const Checking: React.FC = () => (
  <Card>
    <div className="mx-auto mb-6 grid h-20 w-20 place-items-center rounded-full bg-emerald-50 ring-8 ring-emerald-100/60" aria-hidden="true">
      <RefreshCw className="h-8 w-8 animate-spin text-emerald-600 motion-reduce:animate-none" />
    </div>
    <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">{tr("Verifying your e-mail address...")}</h1>
    <p className="mt-2 text-sm text-slate-500" role="status">{tr("This takes a moment. Keep this page open.")}</p>
  </Card>
);

const Verified: React.FC<{ email: string }> = ({ email }) => (
  <Card>
    <Badge tone="emerald"><MailCheck className="h-9 w-9" /></Badge>
    <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance sm:text-3xl">{tr("E-mail Address Verified")}</h1>
    <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-slate-600 text-pretty" role="status">
      {tr("Your e-mail address is verified. EQMS sends your notifications, sign-in codes and password reset links to it.")}
    </p>

    {email && (
      <div className="mx-auto mt-6 flex max-w-sm items-center gap-3 rounded-2xl border border-emerald-100 bg-emerald-50/60 px-4 py-3 text-left">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white text-emerald-600 ring-1 ring-emerald-100"><Check className="h-4 w-4" /></span>
        <span className="min-w-0">
          <span className="block text-xs font-medium text-emerald-700">{tr("Verified address")}</span>
          <span className="block truncate text-sm font-semibold text-slate-900" title={email}>{email}</span>
        </span>
      </div>
    )}

    <Link
      to={ROUTES.LOGIN}
      className="mt-8 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/30 sm:w-auto sm:min-w-56"
    >
      {tr("Open EQMS")}
      <ArrowRight className="h-4 w-4" />
    </Link>
  </Card>
);

const REASONS: { icon: React.ElementType; text: string }[] = [
  { icon: Link2Off, text: "The link was already used, or a newer verification e-mail was sent after it." },
  { icon: Clock, text: "The link is valid for 24 hours only." },
  { icon: MailX, text: "The e-mail address of the account was changed after the link was sent." },
];

const Failed: React.FC<{ reason: string }> = ({ reason }) => (
  <Card>
    <Badge tone="amber"><MailX className="h-9 w-9" /></Badge>
    <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance sm:text-3xl">{tr("Verification Link Unavailable")}</h1>
    <p className="mx-auto mt-3 max-w-sm text-sm leading-6 text-slate-600 text-pretty" role="alert">{tr(reason)}</p>

    <div className="mt-7 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-left sm:p-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{tr("Why this happens")}</p>
      <ul className="mt-3 space-y-2.5">
        {REASONS.map(({ icon: Icon, text }) => (
          <li key={text} className="flex items-start gap-3 text-sm text-slate-700">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <span className="text-pretty">{tr(text)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-slate-200 pt-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{tr("What to do")}</p>
        <p className="mt-2 text-sm leading-6 text-slate-700 text-pretty">
          {tr("Sign in, open Personal Information and press Send again next to your e-mail address. Then use the button of the newest e-mail only.")}
        </p>
      </div>
    </div>

    <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-center">
      <Link
        to={ROUTES.LOGIN}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/20"
      >
        <LogIn className="h-4 w-4" />
        {tr("Sign In")}
      </Link>
      <Link
        to={ROUTES.PROFILE}
        className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/30"
      >
        <UserRound className="h-4 w-4" />
        {tr("Open Personal Information")}
      </Link>
    </div>
  </Card>
);

export default VerifyEmailPage;
