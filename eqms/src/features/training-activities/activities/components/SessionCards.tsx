import type { ReactNode } from "react";
import { CalendarDays, CalendarPlus, FileText, MapPin, User, Users, Check, TriangleAlert, Pencil, Copy, Trash2 } from "lucide-react";
import { SuccessCheck } from "@/components/ui/success-check/SuccessCheck";
import { Badge } from "@/components/ui/badge/Badge";
import { getCatalogLanguage, tr, trFormat } from "@/i18n";
import { useBranding } from "@/components/branding/BrandLogo";
import { ASSESSMENT_COLOR, DELIVERY_COLOR, METHOD_COLOR } from "@/utils/labels/trainingLabels";

/** What a session card shows. The New screen fills it from the drafts, the other screens from the sessions of the activity. */
export interface SessionCardData {
  key: string;
  no: number;
  topics: string[];
  mode?: string | null;
  /** The codes the API sends, which choose the colour of each badge. */
  modeCode?: string | null;
  assessmentCode?: string | null;
  deliveryCode?: string | null;
  assessment?: string | null;
  trainer?: string | null;
  date?: string | null;
  place?: string | null;
  /** Online platform and link, shown as one line. */
  online?: string | null;
  delivery?: string | null;
  heldOn?: string | null;
  /** Postponed, cancelled. */
  status?: { label: string; color: "slate" | "amber" | "red" } | null;
  afterDue?: boolean;
  people?: number | null;
  /** What the session has of its content; left out where the content is not known yet. */
  content?: { materials: number; materialsNeeded: boolean; materialsOk: boolean; assessmentNeeded: boolean; assessmentOk: boolean; assessmentLabel?: string | null; assessmentWord: string } | null;
  /** What the check of the trainer says (the screen of an existing activity). */
  note?: ReactNode;
  /** The buttons that apply to the session. */
  actions?: ReactNode;
}

const IconAction = ({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) => (
  <button type="button" aria-label={label} title={label} onClick={onClick} className="flex-shrink-0 rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100">{icon}</button>
);

/** The small buttons of a card: change, copy, repeat on other days, remove. */
export function SessionCardTools({ onEdit, onCopy, onRepeat, onRemove }: { onEdit?: () => void; onCopy?: () => void; onRepeat?: () => void; onRemove?: () => void }) {
  return (
    <div className="flex items-center">
      {onEdit && <IconAction icon={<Pencil className="h-4 w-4" />} label={tr("Edit session")} onClick={onEdit} />}
      {onCopy && <IconAction icon={<Copy className="h-4 w-4" />} label={tr("Copy session")} onClick={onCopy} />}
      {onRepeat && <IconAction icon={<CalendarPlus className="h-4 w-4" />} label={tr("Repeat on other days")} onClick={onRepeat} />}
      {onRemove && <IconAction icon={<Trash2 className="h-4 w-4" />} label={tr("Remove session")} onClick={onRemove} />}
    </div>
  );
}

const Fact = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-xs text-slate-600"><span className="text-slate-400">{icon}</span>{children}</span>
);

const topicsOf = (s: SessionCardData) => (s.topics.length ? s.topics.join("; ") : "\u2014");

/** The three badges of a session: how it is taught, how it is tested, how it is delivered. */
function SessionBadges({ s }: { s: SessionCardData }) {
  if (!s.mode && !s.assessment && !s.delivery) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {s.mode && <Badge color={METHOD_COLOR[s.modeCode ?? ""] ?? "slate"}>{s.mode}</Badge>}
      {s.assessment && <Badge color={ASSESSMENT_COLOR[s.assessmentCode ?? ""] ?? "slate"}>{s.assessment}</Badge>}
      {s.delivery && <Badge color={DELIVERY_COLOR[s.deliveryCode ?? ""] ?? "slate"}>{s.delivery}</Badge>}
    </div>
  );
}

const textOfAssessment = (c: NonNullable<SessionCardData["content"]>) =>
  c.assessmentOk ? (c.assessmentLabel ? trFormat("{word}: {name}", { word: c.assessmentWord, name: c.assessmentLabel }) : c.assessmentWord) : trFormat("No {word} chosen yet", { word: c.assessmentWord.toLowerCase() });

/** What the session has: people, materials, test. One line, the foot of the rail card. */
function ReadinessLine({ s }: { s: SessionCardData }) {
  const c = s.content;
  if (!c && s.people == null) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-100 pt-3 text-xs">
      {s.people != null && <Fact icon={<Users className="h-3.5 w-3.5" />}>{trFormat("{count} people", { count: s.people })}</Fact>}
      {c?.materialsNeeded && (
        <span className={`inline-flex items-center gap-1.5 ${c.materialsOk ? "text-slate-600" : "text-amber-700"}`}>
          <FileText className={`h-3.5 w-3.5 ${c.materialsOk ? "text-slate-400" : "text-amber-600"}`} />
          {c.materialsOk ? trFormat("{count} material(s)", { count: c.materials }) : tr("No material yet")}
        </span>
      )}
      {c?.assessmentNeeded && (
        <span className={`inline-flex items-center gap-1.5 ${c.assessmentOk ? "text-slate-600" : "text-amber-700"}`}>
          {c.assessmentOk ? <SuccessCheck className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />}
          {textOfAssessment(c)}
        </span>
      )}
    </div>
  );
}

const CARD = "rounded-xl border border-slate-200 bg-white transition-colors hover:border-emerald-300 hover:bg-emerald-50/40";

/** A: the number of the session on a rail at the left, the facts in a small grid, the readiness in the foot. */
function RailCard({ s, tools }: { s: SessionCardData; tools?: ReactNode }) {
  const state = s.status?.color === "red" ? "red" : s.status?.color === "amber" ? "amber" : s.heldOn ? "done" : "open";
  const rail = { red: "border-red-100 bg-red-50 text-red-700", amber: "border-amber-100 bg-amber-50 text-amber-700", done: "border-emerald-100 bg-emerald-50 text-emerald-700", open: "border-slate-100 bg-slate-50 text-slate-500" }[state];
  const caption = s.status?.label ?? (s.heldOn ? tr("Conducted") : "");
  const facts: [string, string][] = [
    [tr("Date"), s.date ?? ""], [tr("Venue"), s.place || s.online || ""], [tr("Trainer"), s.trainer ?? ""], [tr("Conducted on"), s.heldOn ?? ""],
  ];
  const shown = facts.filter(([, v]) => v);
  return (
    <section aria-label={`${tr("Session")} ${s.no}`} className={`${CARD} flex overflow-hidden`}>
      <div className={`flex w-[4.5rem] flex-none flex-col items-center gap-1 border-r px-1 pt-3.5 ${rail}`}>
        <span className="text-xl font-bold leading-none">{s.no}</span>
        {caption && <span className="max-w-full break-words text-center text-2xs leading-tight">{caption}</span>}
      </div>
      <div className="min-w-0 flex-1 p-3 md:p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-slate-900">{topicsOf(s)}</h3>
            {s.afterDue && <div className="mt-1"><Badge color="amber">{tr("After the due date")}</Badge></div>}
          </div>
          {tools}
        </div>
        {shown.length > 0 && (
          <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2">
            {shown.map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-2xs text-slate-400">{label}</dt>
                <dd className="break-words text-sm text-slate-800">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {(s.mode || s.assessment || s.delivery) && <div className="mt-2.5"><SessionBadges s={s} /></div>}
        {s.note && <div className="mt-2">{s.note}</div>}
        <ReadinessLine s={s} />
        {s.actions && <div className="mt-3 flex flex-wrap gap-2">{s.actions}</div>}
      </div>
    </section>
  );
}

const EN_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const VI_MONTHS = ["Th1", "Th2", "Th3", "Th4", "Th5", "Th6", "Th7", "Th8", "Th9", "Th10", "Th11", "Th12"];

/** "24/11/2026" (the way the screens show a date) as the parts of a small calendar; null when the text is not in that form. */
function calendarOf(date?: string | null) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(date ?? "");
  if (!m) return null;
  const index = Number(m[2]) - 1;
  const month = (getCatalogLanguage() === "vi" ? VI_MONTHS : EN_MONTHS)[index] ?? m[2];
  return { day: m[1], month, year: m[3] };
}

type Step = { key: string; icon: ReactNode; text: string; state: "done" | "todo" };

/** The bar of the calendar card: what the session has, step by step; a step still missing is amber. */
function stepsOf(s: SessionCardData): Step[] {
  const c = s.content;
  const out: Step[] = [];
  if (s.heldOn) out.push({ key: "held", icon: <Check className="h-3.5 w-3.5" />, text: tr("Conducted"), state: "done" });
  if (s.people != null) out.push({ key: "people", icon: <Users className="h-3.5 w-3.5" />, text: trFormat("{count} people", { count: s.people }), state: s.people > 0 ? "done" : "todo" });
  if (c?.materialsNeeded) out.push({ key: "materials", icon: <FileText className="h-3.5 w-3.5" />, text: c.materialsOk ? trFormat("{count} material(s)", { count: c.materials }) : tr("No material yet"), state: c.materialsOk ? "done" : "todo" });
  if (c?.assessmentNeeded) out.push({ key: "test", icon: c.assessmentOk ? <Check className="h-3.5 w-3.5" /> : <TriangleAlert className="h-3.5 w-3.5" />, text: textOfAssessment(c), state: c.assessmentOk ? "done" : "todo" });
  return out;
}

/** D: a small calendar for the day, the topic and the trainer, and a bar of what the session has. */
function CalendarCard({ s, tools }: { s: SessionCardData; tools?: ReactNode }) {
  const cal = calendarOf(s.date);
  const steps = stepsOf(s);
  const place = s.place || s.online;
  const initials = (s.trainer ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <section aria-label={`${tr("Session")} ${s.no}`} className={`${CARD} flex gap-3 p-3 md:gap-4 md:p-4`}>
      {cal ? (
        <div className="w-14 flex-none self-start overflow-hidden rounded-lg border border-slate-200 text-center" aria-hidden="true">
          <span className="block bg-emerald-600 py-0.5 text-2xs uppercase text-white">{cal.month}</span>
          <span className="block pt-1 text-xl font-bold leading-tight text-slate-900">{cal.day}</span>
          <span className="block pb-1 text-2xs text-slate-400">{cal.year}</span>
        </div>
      ) : s.date ? (
        <Fact icon={<CalendarDays className="h-3.5 w-3.5" />}>{s.date}</Fact>
      ) : null}
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
            <span className="font-medium text-slate-700">{tr("Session")} {s.no}</span>
            {s.status && <Badge color={s.status.color}>{s.status.label}</Badge>}
            {s.afterDue && <Badge color="amber">{tr("After the due date")}</Badge>}
            {place && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-slate-400" />{place}</span>}
            {s.heldOn && !cal && <span>{trFormat("Conducted on {date}", { date: s.heldOn })}</span>}
          </div>
          <div className="flex flex-none items-center gap-1">
            {s.trainer && (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-slate-200 text-2xs text-slate-600" aria-hidden="true">{initials || <User className="h-3 w-3" />}</span>
                {s.trainer}
              </span>
            )}
            {tools}
          </div>
        </div>
        <h3 className="mt-1 break-words text-sm font-semibold text-slate-900">{topicsOf(s)}</h3>
        {(s.mode || s.assessment || s.delivery) && <div className="mt-2"><SessionBadges s={s} /></div>}
        {s.note && <div className="mt-2">{s.note}</div>}
        {steps.length > 0 && (
          <div className="mt-3 flex flex-wrap overflow-hidden rounded-lg border border-slate-200 text-xs">
            {steps.map((st) => (
              <span key={st.key} className={`inline-flex min-w-0 flex-auto items-start gap-1.5 border-r border-slate-200 px-2.5 py-1.5 last:border-r-0 ${st.state === "done" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                <span className="mt-0.5 flex-none">{st.icon}</span><span className="min-w-0 break-words">{st.text}</span>
              </span>
            ))}
          </div>
        )}
        {s.actions && <div className="mt-3 flex flex-wrap gap-2">{s.actions}</div>}
      </div>
    </section>
  );
}

/**
 * The sessions of an activity as cards, two to a row. The administrator chooses the look in Configuration > General > Module Display: a small calendar with a bar of what the session has
 * (default), or the number of the session on a rail with its facts. The same cards are on the New screen and on the screen that edits the activity, so a person sees one thing in both.
 * The row folds to one card by the width of the page, not of the window.
 */
export function SessionCards({ sessions, tools }: { sessions: SessionCardData[]; tools?: (session: SessionCardData) => ReactNode }) {
  const { sessionCardLayout } = useBranding();
  const Card = sessionCardLayout === "RAIL" ? RailCard : CalendarCard;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,30rem),1fr))] gap-3">
      {sessions.map((s) => <Card key={s.key} s={s} tools={tools?.(s)} />)}
    </div>
  );
}
