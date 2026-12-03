/**
 * A readable description of this device for the list of sign-in sessions ("Microsoft Edge 131 · Windows 11", "Google Chrome 131 · Android 14 · SM-S918B",
 * "Safari 17 · iPhone · iOS 17.5"). Chromium browsers give the precise platform version and the phone model through navigator.userAgentData (their
 * User-Agent string no longer does: Windows 11 still says "Windows NT 10.0"); the others are read from the User-Agent. The server receives it in the
 * X-Client-Device header and shows it only; it never decides access.
 */
const SEP = " · ";

interface UADataValues {
  platform?: string;
  platformVersion?: string;
  model?: string;
  fullVersionList?: { brand: string; version: string }[];
  brands?: { brand: string; version: string }[];
}
interface NavigatorUAData {
  brands?: { brand: string; version: string }[];
  platform?: string;
  getHighEntropyValues?: (hints: string[]) => Promise<UADataValues>;
}

let described: string | null = null;

function brandOf(list?: { brand: string; version: string }[]): string | null {
  if (!list) return null;
  let chromium: string | null = null;
  for (const { brand, version } of list) {
    const major = version.split(".")[0];
    if (/not.*brand/i.test(brand)) continue;
    if (brand === "Chromium") { chromium = `Chromium ${major}`; continue; }
    return `${brand} ${major}`;
  }
  return chromium;
}

export function platformName(platform: string, version?: string): string {
  if (!version) return platform;
  const [major, minor] = version.split(".");
  const n = Number(major);
  if (/^windows$/i.test(platform)) return n >= 13 ? "Windows 11" : n >= 1 ? "Windows 10" : "Windows";
  if (/^macos$/i.test(platform)) return `macOS ${minor && minor !== "0" ? `${major}.${minor}` : major}`;
  if (/^(android|chrome os|ios)$/i.test(platform)) return `${platform} ${major}`;
  return platform;
}

/** From the User-Agent alone (Safari, Firefox): browser and major version, platform and its version when the string still has it. */
export function describeUserAgent(ua: string): string {
  const browsers: [RegExp, string][] = [
    [/EdgA?\/(\d+)|EdgiOS\/(\d+)/, "Microsoft Edge"], [/OPR\/(\d+)/, "Opera"], [/CriOS\/(\d+)/, "Google Chrome"], [/FxiOS\/(\d+)/, "Mozilla Firefox"],
    [/Firefox\/(\d+)/, "Mozilla Firefox"], [/Chrome\/(\d+)/, "Google Chrome"], [/Version\/(\d+).*Safari\//, "Safari"],
  ];
  let browser = "";
  for (const [re, name] of browsers) {
    const m = ua.match(re);
    if (m) { browser = `${name} ${m[1] ?? m[2] ?? ""}`.trim(); break; }
  }
  let platform = "";
  const ios = ua.match(/(?:iPhone OS|CPU OS) (\d+)[_.](\d+)/);
  const android = ua.match(/Android (\d+)(?:; ([^;)]+))?/);
  if (/iPhone/.test(ua)) platform = `iPhone${ios ? `${SEP}iOS ${ios[1]}.${ios[2]}` : ""}`;
  else if (/iPad/.test(ua)) platform = `iPad${ios ? `${SEP}iPadOS ${ios[1]}.${ios[2]}` : ""}`;
  else if (android) platform = `Android ${android[1]}${android[2] && android[2].trim() !== "K" ? `${SEP}${android[2].trim()}` : ""}`;
  else if (/Windows/.test(ua)) platform = "Windows";
  else if (/Mac OS X|Macintosh/.test(ua)) platform = "macOS";
  else if (/CrOS/.test(ua)) platform = "Chrome OS";
  else if (/Linux/.test(ua)) platform = "Linux";
  return [browser, platform].filter(Boolean).join(SEP);
}

/** Reads the precise values once (they come back asynchronously); until then, and in browsers without them, the User-Agent is used. */
export async function learnThisDevice(nav: Navigator = navigator): Promise<string> {
  const fallback = describeUserAgent(nav.userAgent || "");
  const data = (nav as Navigator & { userAgentData?: NavigatorUAData }).userAgentData;
  if (!data?.getHighEntropyValues) {
    described = fallback || null;
    return fallback;
  }
  try {
    const v = await data.getHighEntropyValues(["platform", "platformVersion", "model", "fullVersionList"]);
    const parts = [brandOf(v.fullVersionList) ?? brandOf(data.brands), platformName(v.platform || data.platform || "", v.platformVersion), v.model || ""];
    described = parts.filter((p) => p && p.trim()).join(SEP) || fallback || null;
  } catch {
    described = fallback || null;
  }
  return described ?? "";
}

/** The value of the X-Client-Device header (URL-encoded: a header carries ASCII only), or null before anything is known. */
export function deviceHeader(): string | null {
  if (described === null && typeof navigator !== "undefined") described = describeUserAgent(navigator.userAgent || "") || null;
  return described ? encodeURIComponent(described.slice(0, 120)) : null;
}

// start reading as soon as the application loads, so the sign-in request already carries the precise value
if (typeof navigator !== "undefined") void learnThisDevice();
