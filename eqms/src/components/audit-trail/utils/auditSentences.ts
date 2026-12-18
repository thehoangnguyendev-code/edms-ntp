import { tr, trFormat } from "@/i18n";

/**
 * Sentences the system writes into the audit trail. Only the fixed words are translated; codes, names, e-mail
 * addresses, numbers and anything a person typed (a reason, a comment) are shown exactly as stored.
 */
const PATTERNS: Array<[RegExp, string, (m: RegExpMatchArray) => Record<string, string>]> = [
  [/^Email notification "(.+)" sent to (.+)$/s, 'Email notification "{event}" sent to {to}', (m) => ({ event: m[1], to: m[2] })],
  [/^Superseded by published revision (.+)$/s, "Superseded by published revision {rev}", (m) => ({ rev: m[1] })],
  [/^Viewed revision preview (.+)$/s, "Viewed revision preview {rev}", (m) => ({ rev: m[1] })],
  [/^First session held on (.+)$/s, "First session held on {date}", (m) => ({ date: m[1] })],
  [/^Electronic signature applied: (.+)$/s, "Electronic signature applied: {id}", (m) => ({ id: m[1] })],
];

/** A system sentence in the language of the screen; the part after " | " is a list of key=value pairs and stays as it is. */
export const trAuditText = (text: string): string => {
  if (!text) return text;
  const bar = text.indexOf(" | ");
  if (bar > 0) return `${trAuditText(text.slice(0, bar))} | ${text.slice(bar + 3)}`;
  const exact = tr(text);
  if (exact !== text) return exact;
  for (const [pattern, english, values] of PATTERNS) {
    const m = text.match(pattern);
    if (m) return trFormat(english, values(m));
  }
  return text;
};

/** Each line of a change summary: the lines that are plain system sentences are translated, "Field: a → b" lines are left. */
export const trAuditLines = (text: string): string => text.split("\n").map((line) => (line.includes(" → ") || line.includes(": ") ? line : trAuditText(line))).join("\n");
