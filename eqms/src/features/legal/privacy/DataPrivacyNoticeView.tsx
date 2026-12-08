import React from "react";
import { AlertTriangle, ChevronDown, Info, List } from "lucide-react";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { AuthLanguageSwitch } from "@/components/auth/AuthLanguageSwitch";
import { tr, useLanguage } from "@/i18n";
import type { NoticeContent } from "@/features/legal/privacy/noticeContent";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";


/** The text of the notice in the language of the screen; each language is its own file, loaded only when it is shown. */
const loaders: Record<string, () => Promise<{ default: NoticeContent }>> = {
  en: () => import("@/features/legal/privacy/dataPrivacyNotice.en.json") as Promise<{ default: NoticeContent }>,
  vi: () => import("@/features/legal/privacy/dataPrivacyNotice.vi.json") as Promise<{ default: NoticeContent }>,
};

const HEADER_OFFSET = 88;

/**
 * Moves to a section and puts its id in the address, so the address can be shared. The page scrolls in its own box (the styles of the application
 * keep the window itself from scrolling), so the position is measured in that box.
 */
function goTo(box: HTMLElement | null, id: string, smooth = true) {
  const target = document.getElementById(id);
  if (!box || !target) return;
  const top = target.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - HEADER_OFFSET;
  box.scrollTo?.({ top, behavior: smooth && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ? "smooth" : "auto" });
  if (window.location.hash !== `#${id}`) window.history.replaceState(null, "", `#${id}`);
}

/**
 * The Data Privacy Notice as a page of its own: no sign-in, no menu of the application. It opens in a new tab from the sign-in screen and from
 * Personal Information. A table of contents at the side lists the sections; choosing one scrolls to it, and the section being read is marked.
 */
export const DataPrivacyNoticeView: React.FC = () => {
  const { language } = useLanguage();
  const [notice, setNotice] = React.useState<NoticeContent | null>(null);
  const [active, setActive] = React.useState<string>("");
  const [tocOpen, setTocOpen] = React.useState(false);
  const firstLoad = React.useRef(true);
  const box = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    let alive = true;
    (loaders[language] ?? loaders.en)().then((m) => { if (alive) setNotice(m.default); });
    return () => { alive = false; };
  }, [language]);

  React.useEffect(() => {
    if (notice) document.title = notice.title;
  }, [notice]);

  // an address with a section (#rights) opens on that section
  React.useEffect(() => {
    if (!notice || !firstLoad.current) return;
    firstLoad.current = false;
    const id = decodeURIComponent(window.location.hash.replace(/^#/, ""));
    if (id) requestAnimationFrame(() => goTo(box.current, id, false));
  }, [notice]);

  // the section being read: the last one whose title has passed under the header
  React.useEffect(() => {
    const scroller = box.current;
    if (!notice || !scroller) return undefined;
    const ids = ["intro", ...notice.sections.map((s) => s.id)];
    const onScroll = () => {
      const edge = scroller.getBoundingClientRect().top + HEADER_OFFSET + 24;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= edge) current = id;
      }
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) current = ids[ids.length - 1];
      setActive(current);
    };
    onScroll();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [notice]);

  // keep the marked entry of the table of contents in view, by scrolling only the list (scrollIntoView would also move the page and stop its scroll)
  React.useEffect(() => {
    document.querySelectorAll<HTMLElement>(`[data-toc-scroller] [data-toc-id="${active}"]`).forEach((el) => {
      const list = el.closest<HTMLElement>("[data-toc-scroller]");
      if (!list) return;
      const top = el.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
      if (top < list.scrollTop || top + el.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, top - list.clientHeight / 3);
    });
  }, [active]);

  if (!notice) {
    return <div className="flex min-h-dvh items-center justify-center bg-slate-50 text-sm text-slate-500">{tr("Loading")}</div>;
  }

  const entries = [{ id: "intro", title: notice.intro.title }, ...notice.sections.map((s) => ({ id: s.id, title: s.title }))];
  const toc = (onPick?: () => void) => (
    <ol className="space-y-0.5">
      {entries.map((entry, index) => (
        <li key={entry.id}>
          <a
            href={`#${entry.id}`}
            data-toc-id={entry.id}
            aria-current={active === entry.id ? "location" : undefined}
            onClick={(event) => { event.preventDefault(); goTo(box.current, entry.id); onPick?.(); }}
            className={`flex gap-2.5 rounded-lg px-3 py-2 text-[13px] leading-5 transition-colors ${active === entry.id ? "bg-emerald-50 font-semibold text-emerald-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}
          >
            <span className={`w-5 shrink-0 text-right ${active === entry.id ? "text-emerald-700" : "text-slate-400"}`}>{index === 0 ? "•" : index}</span>
            <span className="min-w-0">{entry.title}</span>
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <div ref={box} className="h-dvh overflow-y-auto bg-slate-50 font-sans text-slate-800" data-privacy-notice>
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <BrandLogo className="h-8 w-auto shrink-0 object-contain" />
            <span className="hidden h-6 w-px bg-slate-200 sm:block" aria-hidden="true" />
            <span className="hidden truncate text-sm font-semibold text-slate-800 sm:block">{notice.title}</span>
          </div>
          <AuthLanguageSwitch />
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-10 lg:py-10">
        <aside className="hidden lg:block" aria-label={tr("Contents")}>
          <nav data-toc-scroller className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pb-6 pr-1">
            <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{tr("Contents")}</p>
            {toc()}
          </nav>
        </aside>

        <main className="min-w-0">
          {/* on a narrow screen the table of contents opens from a button */}
          <div className="sticky top-16 z-20 -mx-4 mb-5 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden">
            <button
              type="button"
              onClick={() => setTocOpen((v) => !v)}
              aria-expanded={tocOpen}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700"
            >
              <span className="flex min-w-0 items-center gap-2"><List className="h-4 w-4 shrink-0 text-slate-500" /><span className="truncate">{entries.find((e) => e.id === active)?.title ?? tr("Contents")}</span></span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${tocOpen ? "rotate-180" : ""}`} />
            </button>
            {tocOpen && <div className="mt-2 max-h-[60dvh] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">{toc(() => setTocOpen(false))}</div>}
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">{notice.title}</h1>
          <section id="intro" className="mt-5 scroll-mt-24 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 sm:p-5">
            <div className="flex gap-3">
              <Info className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <div>
                <h2 className="text-base font-semibold text-emerald-900">{notice.intro.title}</h2>
                <p className="mt-1.5 text-sm leading-6 text-emerald-900/80">{notice.intro.description}</p>
              </div>
            </div>
          </section>

          <div className="mt-6 space-y-5">
            {notice.sections.map((section, index) => {
              return (
                <section key={section.id} id={section.id} className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby={`${section.id}-title`}>
                  {/* the number of the section only, in the font of the application (set by the Admin) */}
                  <h2 id={`${section.id}-title`} className="text-lg font-semibold text-slate-900">
                    <span className="mr-1.5 text-slate-400">{index + 1}.</span>{section.title}
                  </h2>
                  <div className="mt-4 space-y-3 text-[15px] leading-7 text-slate-600">
                    {section.paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
                    {section.bullets && (
                      <ul className="list-disc space-y-1.5 pl-5 marker:text-emerald-600">
                        {section.bullets.map((item, i) => <li key={i}>{item}</li>)}
                      </ul>
                    )}
                    {section.notice && (
                      <WarningBanner variant="warning" className="flex gap-3">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
                        <div>
                          <p className="text-sm font-semibold text-amber-900">{section.notice.title}</p>
                          <p className="mt-1 text-sm leading-6 text-amber-900/80">{section.notice.description}</p>
                        </div>
                      </WarningBanner>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
          <footer className="mt-10 border-t border-slate-200 pt-6 text-xs text-slate-500">© {new Date().getFullYear()} Ngoc Thien Pharma</footer>
        </main>
      </div>
    </div>
  );
};
