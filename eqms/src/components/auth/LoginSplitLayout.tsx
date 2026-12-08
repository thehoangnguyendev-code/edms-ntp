import React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useNavigationType } from "react-router-dom";
import { BrandLogo, useBranding } from "@/components/branding/BrandLogo";
import { LoginCarousel } from "@/components/auth/LoginCarousel";
import { AuthLanguageSwitch } from "@/components/auth/AuthLanguageSwitch";
import type { LoginCarouselConfig, SlideVideoSource } from "@/api/branding";
import { tr } from "@/i18n";
import { ROUTES } from "@/config/routes";
import { localizeAuthMessage } from "@/lib/auth/authErrors";

/**
 * The "Split" sign-in screen fills the whole window: the form on one half and a product panel on the other
 * (hidden below lg), the panel inset 16px from the window edge. The Classic screen is AuthLayout.
 * The blue is the colour of this design, not the green of the app, so it is kept here as literals.
 */
const PANEL_RADIUS = "rounded-[18px]";

export const SPLIT_UI = {
  left: "flex min-w-0 flex-col px-6 py-8 sm:px-10 lg:px-[45px]",
  title: "text-center text-2xl font-semibold leading-tight tracking-tight text-[#111111] sm:text-3xl sm:font-bold lg:text-4xl",
  subtitle: "mt-3 text-center text-sm leading-6 sm:leading-7 text-[#6b7280]",
  label: "mb-2 block text-sm font-medium capitalize text-[#111111]",
  // auth-input: one font size whether typed, saved-login preview or filled (globals.css).
  input:
    "auth-input h-[46px] w-full rounded-[10px] border border-[#e4e4e7] bg-white px-3.5 text-base text-[#111111] md:text-sm shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-colors placeholder:text-[#9ca3af] hover:border-[#c7c7d1] focus:border-emerald-700 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 disabled:opacity-60",
  inputError: "border-red-300 hover:border-red-300 focus:border-red-500 focus:ring-red-500/20",
  link: "text-sm font-medium text-emerald-800 transition-colors hover:text-emerald-950 focus:outline-none focus-visible:underline",
  button:
    "mt-7 h-[46px] w-full rounded-[10px] bg-emerald-900 text-sm font-medium text-white sm:text-base transition-colors hover:bg-emerald-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700/40 focus-visible:ring-offset-2 disabled:opacity-60",
  footer: "mt-8 flex items-center justify-between gap-4 text-xs text-[#8a8f98] sm:text-sm",
  eye: "absolute inset-y-0 right-1.5 my-auto flex size-10 items-center justify-center rounded-lg text-[#9ca3af] transition-colors hover:text-[#6b7280] focus:outline-none focus:text-[#374151]",
} as const;

/**
 * The two frames the administrator can choose for the Split screen (Configuration, Sign-in): FULL fills the whole window, the picture panel inset 16px;
 * CARD is the first design, a rounded card on a grey page whose corners are concentric with the panel (18 + 22 = 40).
 */
export const SPLIT_FRAME = {
  FULL: {
    page: "relative isolate min-h-dvh w-full bg-white",
    card: "relative w-full",
    grid: "grid min-h-dvh w-full grid-cols-1 lg:grid-cols-2",
    left: "",
    corner: "",
    form: "py-8",
    panel: "lg:sticky lg:top-0 lg:h-dvh lg:py-4",
    panelLeft: "lg:pl-4",
    panelRight: "lg:pr-4",
  },
  CARD: {
    page: "relative isolate flex min-h-dvh w-full items-center justify-center bg-[#eceef2] p-0 sm:p-6 lg:p-[60px]",
    card: "relative w-full max-w-[1354px] overflow-hidden bg-white sm:rounded-[40px] sm:shadow-[0_0_0_1px_rgba(15,23,42,0.04),0_18px_50px_rgba(15,23,42,0.08)]",
    grid: "grid min-h-dvh w-full grid-cols-1 sm:min-h-[640px] lg:min-h-[max(800px,calc(100dvh-120px))] lg:grid-cols-2",
    left: "sm:py-10 lg:py-[45px]",
    corner: "sm:top-10 lg:top-[45px]",
    form: "py-16",
    panel: "lg:py-[22px]",
    panelLeft: "lg:pl-[22px]",
    panelRight: "lg:pr-[22px]",
  },
} as const;

export const SplitField: React.FC<{ htmlFor: string; label: string; error?: string; children: React.ReactNode }> = ({ htmlFor, label, error, children }) => (
  <div>
    <label htmlFor={htmlFor} className={SPLIT_UI.label}>{label}</label>
    {children}
    {error && <p id={`${htmlFor}-error`} className="mt-1.5 text-xs font-medium text-red-600" role="alert">{localizeAuthMessage(error)}</p>}
  </div>
);

/** A small white card of the preview. */
const Tile: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = "", children }) => (
  <div className={`rounded-[7px] bg-white p-2 shadow-[0_1px_2px_rgba(15,23,42,0.06)] ${className}`}>{children}</div>
);

const ROWS: Array<[string, string, string, "Effective" | "In review" | "Draft"]> = [
  ["#SOP-0412", "Cleaning of tablet press", "13 Nov 2026", "Effective"],
  ["#SOP-0398", "Gowning procedure, Grade C", "12 Nov 2026", "In review"],
  ["#WI-0127", "Balance daily check", "12 Nov 2026", "Effective"],
  ["#SOP-0377", "Deviation handling", "10 Nov 2026", "Draft"],
  ["#POL-0016", "Data integrity policy", "09 Nov 2026", "Effective"],
  ["#SOP-0361", "Change control", "08 Nov 2026", "In review"],
  ["#WI-0119", "Sampling of raw materials", "07 Nov 2026", "Effective"],
  ["#SOP-0344", "Equipment calibration", "06 Nov 2026", "Effective"],
  ["#FRM-0208", "Training attendance sheet", "05 Nov 2026", "Draft"],
  ["#SOP-0329", "Out-of-specification results", "04 Nov 2026", "Effective"],
  ["#WI-0104", "Line clearance", "03 Nov 2026", "In review"],
  ["#SOP-0312", "Complaint handling", "02 Nov 2026", "Effective"],
];
const BADGE = { Effective: "bg-[#e8f7ee] text-[#16a34a]", "In review": "bg-[#fff6dd] text-[#d9a400]", Draft: "bg-[#fdeaea] text-[#e5484d]" } as const;

/** A picture of the product, not live data: every number is an example. */
const DashboardPreview: React.FC = () => (
  <div aria-hidden="true" className="relative h-[381px] w-[451px] select-none">
    <div className="absolute inset-0 overflow-hidden rounded-[10px] bg-[#f3f4f8] p-[10px] shadow-[0_8px_30px_rgba(0,0,0,0.18)]">
      <div className="grid grid-cols-[84px_1fr_1fr] gap-[8px]">
        <div className="rounded-[7px] bg-[#6a56f6] p-2 text-white">
          <p className="text-[6px] opacity-80">{tr("Effective documents")}</p>
          <p className="mt-2 text-[15px] font-semibold leading-none">1,284</p>
          <p className="mt-2 inline-block rounded bg-white/20 px-1 text-[5px]">{tr("↑ 7% from last month")}</p>
        </div>
        <Tile>
          <p className="text-[6px] font-medium text-slate-700">{tr("Training compliance")}</p>
          <p className="mt-1 text-[11px] font-semibold text-slate-900">94%</p>
          <svg viewBox="0 0 100 34" className="mt-1 h-[26px] w-full"><defs><linearGradient id="lg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#6a56f6" stopOpacity=".25" /><stop offset="1" stopColor="#6a56f6" stopOpacity="0" /></linearGradient></defs><path d="M0 26 C14 28 18 8 32 14 S52 30 64 16 S86 4 100 8 V34 H0Z" fill="url(#lg)" /><path d="M0 26 C14 28 18 8 32 14 S52 30 64 16 S86 4 100 8" fill="none" stroke="#6a56f6" strokeWidth="1.6" /></svg>
        </Tile>
        <Tile>
          <p className="text-[6px] font-medium text-slate-700">{tr("Open reviews")}</p>
          <div className="mt-1 flex items-end gap-[3px]">
            {[18, 26, 14, 30, 22, 34, 20].map((h, i) => <span key={i} className="w-[7px] rounded-full bg-[#d9d6fc]" style={{ height: h }} />)}
          </div>
        </Tile>
      </div>
      <div className="mt-[8px] grid grid-cols-[84px_1fr] gap-[8px]">
        <Tile>
          <p className="text-[6px] text-slate-500">{tr("Pending approvals")}</p>
          <p className="mt-1 text-[13px] font-semibold text-slate-900">38</p>
          <p className="mt-1 text-[5px] text-[#16a34a]">{tr("↑ 5% from last month")}</p>
        </Tile>
        <Tile className="py-2">
          <p className="mb-1 text-[7px] font-semibold text-slate-800">{tr("Recent documents")}</p>
          <div className="grid grid-cols-[52px_1fr_46px_40px] gap-x-2 border-b border-slate-100 pb-1 text-[5px] text-slate-400"><span>{tr("Number")}</span><span>{tr("Title")}</span><span>{tr("Date")}</span><span>{tr("Status")}</span></div>
          {ROWS.map(([id, title, date, status]) => (
            <div key={id} className="grid grid-cols-[52px_1fr_46px_40px] items-center gap-x-2 border-b border-slate-50 py-[3px] text-[5px] text-slate-600">
              <span>{id}</span><span className="truncate">{title}</span><span>{date}</span>
              <span className={`w-fit rounded px-1 py-px ${BADGE[status]}`}>{status}</span>
            </div>
          ))}
        </Tile>
      </div>
    </div>
    <div className="absolute -right-[52px] top-[58px] w-[188px] rounded-[10px] bg-white p-3 shadow-[0_10px_32px_rgba(0,0,0,0.2)]">
      <div className="flex items-start justify-between">
        <div><p className="text-[7px] font-semibold text-slate-800">{tr("Document status")}</p><p className="text-[5px] text-slate-400">{tr("Share of documents by state")}</p></div>
        <span className="rounded border border-slate-200 px-1.5 py-px text-[5px] text-slate-500">{tr("Monthly")}</span>
      </div>
      <svg viewBox="0 0 120 70" className="mx-auto mt-2 h-[70px] w-[120px]">
        <path d="M10 62 A50 50 0 0 1 42 16" fill="none" stroke="#4340f5" strokeWidth="13" strokeLinecap="round" />
        <path d="M52 12 A50 50 0 0 1 90 18" fill="none" stroke="#7c4dff" strokeWidth="13" strokeLinecap="round" />
        <path d="M98 26 A50 50 0 0 1 110 62" fill="none" stroke="#a78bfa" strokeWidth="13" strokeLinecap="round" />
        <text x="60" y="48" textAnchor="middle" fontSize="5" fill="#9ca3af">{tr("Total documents")}</text>
        <text x="60" y="60" textAnchor="middle" fontSize="9" fontWeight="600" fill="#111827">1,284</text>
      </svg>
      {[["#4340f5", "Effective", "1,031"], ["#7c4dff", "In review", "162"], ["#a78bfa", "Draft", "91"]].map(([color, name, n]) => (
        <div key={name} className="mt-1 flex items-center justify-between text-[5px] text-slate-600"><span className="flex items-center gap-1"><i className="inline-block size-[5px] rounded-full" style={{ background: color }} />{name}</span><span>{n}</span></div>
      ))}
    </div>
  </div>
);

export const SPLIT_HEADLINE = "Keep your quality processes under control.";
export const SPLIT_TAGLINE = "Sign in to access your eQMS and manage your quality.";

/**
 * The blue panel at the right of the Split screen: the slides the administrator configured, or, when there are none, the headline and a picture of the product.
 * The screen and the preview in Configuration draw the same panel, so what the administrator sees there is what the sign-in screen shows.
 */
export const SplitPanel: React.FC<{ carousel?: LoginCarouselConfig | null; headline?: string; tagline?: string; videoSource?: SlideVideoSource; rememberSlide?: boolean }> = ({ carousel, headline = SPLIT_HEADLINE, tagline = SPLIT_TAGLINE, videoSource, rememberSlide }) => {
  const slides = carousel?.slides?.filter((slide) => slide.image) ?? [];
  return (
        <div className={`relative h-full overflow-hidden ${PANEL_RADIUS} bg-[#4340f5]`}>
          {slides.length > 0 && carousel ? (
            <LoginCarousel carousel={{ ...carousel, slides }} videoSource={videoSource} rememberSlide={rememberSlide} />
          ) : (
          <>
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="absolute -top-10 left-[12%] h-[420px] w-[120px] rotate-12 rounded-[40px] bg-white/[0.04]" />
              <div className="absolute right-[6%] top-[8%] h-[380px] w-[200px] rounded-[48px] bg-black/[0.06]" />
              <div className="absolute -bottom-24 -left-16 h-[300px] w-[300px] rounded-full bg-black/[0.07]" />
              <div className="absolute bottom-[4%] right-[8%] h-[200px] w-[260px] rounded-[40px] border border-dashed border-white/15" />
            </div>
            {/* The preview keeps its size from 1440px; on narrower windows it shrinks (zoom) so the floating card is not cut by the panel. */}
            <div className="relative z-10 px-[40px] pt-[150px] xl:px-[48px] min-[1440px]:px-[75px] min-[1440px]:pt-[170px]">
              <h2 className="max-w-[470px] text-[28px] font-medium leading-[1.3] text-white xl:text-[32px] min-[1440px]:text-[36px]">{headline}</h2>
              <p className="mt-5 max-w-[470px] text-[15px] leading-6 text-white/85">{tagline}</p>
              <div className="mt-10 [zoom:.62] xl:[zoom:.8] min-[1440px]:[zoom:1]"><DashboardPreview /></div>
            </div>
          </>
          )}
        </div>
  );
};

/** Whether a Split screen was already shown in this tab: the first one plays the full entrance, the next ones (forgot password, code ...) only move the form. */
let splitEntered = false;
/** Set while the app is shown, so that the sign-in screen that follows it (sign-out, session ended) closes in from both sides. */
let appWasShown = false;
export const noteAppShown = () => { appWasShown = true; };
const CLOSE_IN = { duration: 0.9, ease: [0.22, 1, 0.36, 1] as const };
const EASE = [0.22, 1, 0.36, 1] as const;
const EXIT_EASE = [0.4, 0, 1, 1] as const;
/** Where a leaving sign-in screen goes (AnimatePresence custom, AppRoutes): back or forward, to another sign-in screen or into the app. */
type Leaving = { type?: string; toAuth?: boolean } | undefined;
/** The form leaves the way the next one comes from: forward it goes out to the left, back to the right. */
const FORM_VARIANTS = {
  leave: (to: Leaving) => ({ opacity: 0, x: to?.type === "POP" ? 28 : -28, transition: { duration: 0.22, ease: EXIT_EASE } }),
};

interface LoginSplitLayoutProps {
  /** The logo at the top-left; the brand logo when not given. The logo block of the screens on AuthLayout (class auth-brand) is hidden here. */
  logo?: React.ReactNode;
  children: React.ReactNode;
  footerLeft: string;
  footerRight?: string;
  headline?: string;
  tagline?: string;
}

/** True only for the first Split screen shown in this tab. */
function useFirstEntrance() {
  const [first] = React.useState(() => !splitEntered);
  React.useEffect(() => { splitEntered = true; }, []);
  return first;
}

/** Set inside a frame that stays while the sign-in screens change (AuthRoutesFrame): a screen then draws only its form. */
const SplitFrameContext = React.createContext<{ navigationType: string } | null>(null);

/**
 * The form of one screen. Moving between the sign-in screens keeps the frame and its panel still and slides only this: forward from the right,
 * back (browser Back) from the left.
 */
const SplitForm: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const reduced = useReducedMotion();
  const branding = useBranding();
  const panelLeft = branding.loginPanelSide === 'LEFT';
  const frame = SPLIT_FRAME[branding.loginSplitFrame === 'CARD' ? 'CARD' : 'FULL'];
  const ownNavigationType = useNavigationType();
  const navigationType = React.useContext(SplitFrameContext)?.navigationType ?? ownNavigationType;
  const firstEntrance = useFirstEntrance();
  const formFrom = (firstEntrance ? (panelLeft ? 1 : -1) * 40 : (navigationType === "POP" ? -1 : 1) * 28);
  return (
    <motion.div
      data-auth-form
      variants={FORM_VARIANTS}
      exit={reduced ? undefined : "leave"}
      initial={reduced ? false : { opacity: 0, x: formFrom }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: reduced ? 0 : firstEntrance ? 0.6 : 0.42, delay: reduced || !firstEntrance ? 0 : 0.12, ease: EASE }}
      className={`mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center ${frame.form}`}
    >
      {children}
    </motion.div>
  );
};

const SplitFrame: React.FC<LoginSplitLayoutProps> = ({ logo, children, footerLeft, footerRight, headline = SPLIT_HEADLINE, tagline = SPLIT_TAGLINE }) => {
  const reduced = useReducedMotion();
  const branding = useBranding();
  const carousel = branding.loginCarousel;
  // the administrator may put the picture panel on the left; the form then takes the right
  const panelLeft = branding.loginPanelSide === 'LEFT';
  const frameName = branding.loginSplitFrame === 'CARD' ? 'CARD' : 'FULL';
  const frame = SPLIT_FRAME[frameName];
  // Entrance: the first time, the picture panel comes in from its own edge and the form from the other side, a moment later (SplitForm).
  const firstEntrance = useFirstEntrance();
  const [fromApp] = React.useState(() => appWasShown);
  React.useEffect(() => { appWasShown = false; }, []);
  const closingIn = fromApp && !reduced;
  const panelFrom = (panelLeft ? -1 : 1) * 56;
  return (
    <div className={`${frame.page} overflow-x-clip`} data-entering={closingIn ? "from-outside" : undefined} role="main" data-auth-layout data-login-layout="SPLIT" data-login-split-frame={frameName}>
      <motion.div
        data-auth-card
        initial={reduced || !firstEntrance ? false : { opacity: 0, y: frameName === "CARD" ? 16 : 0 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reduced ? 0 : 0.38, ease: EASE }}
        className={frame.card}
      >
        <div className={frame.grid}>
          <motion.div
            className={`${SPLIT_UI.left} ${frame.left} relative [&_.auth-brand]:hidden`}
            initial={closingIn ? { x: panelLeft ? "100%" : "-100%" } : false}
            animate={{ x: 0 }}
            transition={CLOSE_IN}
          >
            <AuthLanguageSwitch className={`absolute right-6 top-8 z-20 sm:right-10 lg:right-[45px] ${frame.corner}`} />
            {/* The logo row is the layout's own on every screen (the screens on AuthLayout hide theirs, class auth-brand), so it stays still while the form moves.
                mb-8 mirrors the mt-8 of the footer, so the form sits exactly in the middle. */}
            <div className="mb-8 flex items-center gap-3 text-slate-900">{logo ?? <BrandLogo className="h-8 w-auto object-contain sm:h-9" />}</div>
            {children}
            <div className={SPLIT_UI.footer}>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span>{footerLeft}</span><a href={ROUTES.PRIVACY_NOTICE} target="_blank" rel="noopener noreferrer" className="font-medium text-emerald-800 underline-offset-2 hover:text-emerald-950 hover:underline focus:outline-none focus-visible:underline">{tr("Data Privacy Notice")}</a></span>
              {footerRight ? <span className="text-right">{footerRight}</span> : null}
            </div>
          </motion.div>

          <div className={`relative hidden overflow-hidden lg:block ${frame.panel} ${panelLeft ? `lg:order-first ${frame.panelLeft}` : frame.panelRight}`} data-login-panel-side={panelLeft ? "LEFT" : "RIGHT"}>
            <motion.div
              className="h-full"
              // the panel stays for the next sign-in screen; into the app it leaves to its own edge with the form
              variants={{ leave: (to: Leaving) => (to?.toAuth === false ? { opacity: 0, x: panelFrom, transition: { duration: 0.3, ease: EXIT_EASE } } : { opacity: 1 }) }}
              exit={reduced ? undefined : "leave"}
              initial={closingIn ? { x: panelLeft ? "-104%" : "104%" } : reduced || !firstEntrance ? false : { opacity: 0, x: panelFrom, scale: 0.985 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              transition={closingIn ? CLOSE_IN : { duration: reduced ? 0 : 0.75, ease: EASE }}
            >
              <SplitPanel carousel={carousel} headline={headline} tagline={tagline} rememberSlide />
            </motion.div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};

/** The frame of the route above all sign-in screens: it stays mounted, so the slides go on while the forms change inside it. */
export const PersistentSplitFrame: React.FC<LoginSplitLayoutProps & { navigationType: string }> = ({ navigationType, ...frame }) => (
  <SplitFrameContext.Provider value={{ navigationType }}>
    <SplitFrame {...frame} />
  </SplitFrameContext.Provider>
);

/** One Split screen: its form, with the whole frame around it when no persistent frame holds it. */
export const LoginSplitLayout: React.FC<LoginSplitLayoutProps> = ({ children, ...frame }) => {
  const held = React.useContext(SplitFrameContext) !== null;
  const form = <SplitForm>{children}</SplitForm>;
  return held ? form : <SplitFrame {...frame}>{form}</SplitFrame>;
};
