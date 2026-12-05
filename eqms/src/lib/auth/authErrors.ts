import { getCatalogLanguage, tr } from "@/i18n";

/**
 * The errors of the sign-in screens, as sentences a person understands, in English and Vietnamese (owner, 2026-12-03, DEC-UI-2026-12-03-02).
 * Never a code ("MAINTENANCE_MODE"), never "Request failed with status code 401".
 *
 * Two steps: {@link authErrorEnglish} gives the English sentence (the screens decide what kind of error it is from it, for example the title
 * "Account Locked"), and {@link localizeAuthMessage} puts it in the language of the screen, including the sentences that carry a number.
 */

type ErrorLike = {
  message?: string;
  code?: string;
  response?: { status?: number; headers?: Record<string, unknown>; data?: unknown };
};

/** Machine codes and HTTP states the server or the browser can answer with, as English sentences. */
const CODE_SENTENCES: Record<string, string> = {
  RATE_LIMITED: "Too many attempts. Please wait a few minutes and try again.",
  MAINTENANCE_MODE: "The system is under maintenance. Please try again later.",
  SESSION_REVOKED: "Your session has been signed out. Please sign in again.",
  SESSION_REVOKED_CONCURRENT_LIMIT: "This session has ended because the account was signed in on another device.",
  PASSWORD_EXPIRED: "Your password has expired. Please change your password.",
  ACCOUNT_LOCKED: "Your account is locked. Please contact an administrator.",
  ACCOUNT_SUSPENDED: "Your account is suspended. Please contact your administrator.",
  ACCOUNT_TERMINATED: "Your account is no longer active. Please contact your administrator.",
  ACCOUNT_INACTIVE: "Your account is not active. Please contact your administrator.",
  ACCOUNT_PENDING: "Your account is not active yet. Please contact your administrator.",
  NETWORK: "Cannot reach the server. Check your connection and try again.",
  SERVER: "Something went wrong on the server. Please try again in a moment.",
  FORBIDDEN: "You are not allowed to do this.",
};

/** Server sentences that only name an internal state; said in the words of the screen. */
const PLAIN_WORDS: Record<string, string> = {
  "MFA challenge expired": "The sign-in step has expired. Please sign in again.",
  "MFA challenge not found or expired": "The sign-in step has expired. Please sign in again.",
  "Refresh token expired or revoked": "Your session has ended. Please sign in again.",
  "Refresh token is invalid": "Your session has ended. Please sign in again.",
  "Refresh token is missing": "Your session has ended. Please sign in again.",
  "Session expired": "Your session has ended. Please sign in again.",
  "Session revoked": "Your session has been signed out. Please sign in again.",
  "Session not found": "Your session has ended. Please sign in again.",
  "Account is locked. Please contact administrator.": "Your account is locked. Please contact an administrator.",
  "System is under maintenance. Please try again later.": "The system is under maintenance. Please try again later.",
  "Authenticator app is not configured": "No authenticator app is set up for this account. Choose another method.",
};

const isCode = (text: string) => /^[A-Z][A-Z0-9_]{2,}$/.test(text.trim());
const isTransportText = (text: string) => /^(Request failed with status code|Network Error|timeout of|Failed to fetch)/i.test(text.trim());

function serverMessage(data: unknown): { message?: string; code?: string } {
  if (!data || typeof data !== "object") return {};
  const d = data as { message?: string; code?: string; error?: { message?: string; code?: string; details?: Array<{ message?: string }> }; details?: Array<{ message?: string }> };
  return {
    message: d.error?.message || d.message || d.error?.details?.[0]?.message || d.details?.[0]?.message,
    code: d.error?.code || d.code,
  };
}

/** The English sentence of an error (an exception of the API, an Error, or a message already in hand); never a code. */
export function authErrorEnglish(error: unknown, fallback: string): string {
  if (typeof error === "string") return englishOf(error, undefined, undefined, fallback);
  if (!error || typeof error !== "object") return fallback;
  const e = error as ErrorLike;
  const status = e.response?.status;
  if (!e.response && (e.code === "ERR_NETWORK" || /Network Error|Failed to fetch/i.test(e.message ?? ""))) return CODE_SENTENCES.NETWORK;
  if (status === 429) {
    const after = Number(e.response?.headers?.["retry-after"]);
    if (Number.isFinite(after) && after > 0) {
      const minutes = Math.max(1, Math.ceil(after / 60));
      return minutes === 1 ? "Too many attempts. Please wait 1 minute and try again." : `Too many attempts. Please wait ${minutes} minutes and try again.`;
    }
    return CODE_SENTENCES.RATE_LIMITED;
  }
  const { message, code } = serverMessage(e.response?.data);
  return englishOf(message ?? (e.response ? undefined : e.message), code, status, fallback);
}

function englishOf(message: string | undefined, code: string | undefined, status: number | undefined, fallback: string): string {
  const text = message?.trim() ?? "";
  if (text && !isCode(text) && !isTransportText(text)) return PLAIN_WORDS[text] ?? text;
  const key = (text && isCode(text) ? text : code) ?? "";
  if (CODE_SENTENCES[key]) return CODE_SENTENCES[key];
  if (status === 503) return CODE_SENTENCES.MAINTENANCE_MODE;
  if (status === 403) return CODE_SENTENCES.FORBIDDEN;
  if (status !== undefined && status >= 500) return CODE_SENTENCES.SERVER;
  return fallback;
}

/** Sentences with a number: the English pattern and its Vietnamese wording ({1}, {2} are the numbers or words caught). */
const PATTERNS: Array<{ en: RegExp; vi: string }> = [
  { en: /^Password is incorrect\. You have (\d+) login attempts? remaining before your account is locked\.$/, vi: "Mật khẩu không đúng. Bạn còn {1} lần thử trước khi tài khoản bị khoá." },
  { en: /^Verification code is incorrect\. You have (\d+) login attempts? remaining before your account is locked\.$/, vi: "Mã xác minh không đúng. Bạn còn {1} lần thử trước khi tài khoản bị khoá." },
  { en: /^Password is incorrect\. You have (\d+) signing attempts? remaining before your account is locked\.$/, vi: "Mật khẩu không đúng. Bạn còn {1} lần ký thử trước khi tài khoản bị khoá." },
  { en: /^Too many attempts\. Please wait (\d+) minutes? and try again\.$/, vi: "Thử quá nhiều lần. Vui lòng chờ {1} phút rồi thử lại." },
  { en: /^Password must be at least (\d+) characters long$/, vi: "Mật khẩu phải có ít nhất {1} ký tự" },
  { en: /^Password must contain at least (\d+) different characters$/, vi: "Mật khẩu phải có ít nhất {1} ký tự khác nhau" },
  { en: /^Password must not repeat the same character more than (\d+) times in a row$/, vi: "Mật khẩu không được lặp lại một ký tự quá {1} lần liên tiếp" },
  { en: /^You cannot reuse any of your last (\d+) passwords$/, vi: "Bạn không được dùng lại {1} mật khẩu gần nhất" },
];

/** The sentence in the language of the screen: the catalogue first, then the sentences with a number. */
export function localizeAuthMessage(english: string): string {
  const translated = tr(english);
  if (translated !== english || getCatalogLanguage() !== "vi") return translated;
  for (const { en, vi } of PATTERNS) {
    const found = english.match(en);
    if (found) return found.slice(1).reduce((text, value, i) => text.split(`{${i + 1}}`).join(value), vi);
  }
  return english;
}

/** The error as a sentence in the language of the screen. */
export function authErrorMessage(error: unknown, fallback: string): string {
  return localizeAuthMessage(authErrorEnglish(error, fallback));
}
