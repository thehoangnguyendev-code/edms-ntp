import { config } from "@/config";
import { toInternalPath, toPublicPath } from "@/lib/navigation/publicPaths";

export interface PublicIdentifier { uuid: string; publicId: string }
export type IdentifierLookup = (identifiers: string[]) => Promise<PublicIdentifier[]>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// At least one digit distinguishes a generated code from ordinary route words.
const CODE = /^(?=.*[0-9])[0-9A-Za-z]{12}$/;
const ID_QUERY = /^(?:id|.*Id|folder|category|parent)$/i;
const TOKEN_QUERY = /(?:token|signature|secret|password|nonce|challenge)/i;
const NESTED_QUERY = /^(?:from|returnTo|workspaceReturnPath)$/;
// These route parameters are business codes, revision numbers or capability
// tokens, not UUID entity keys. Never interpret a coincidentally matching code.
export const isOpaquePublicPath = (pathname: string) => /^\/(?:documents\/knowledge\/link|report\/(?:templates|template-management)|settings\/(?:users\/access-explorer|report-types|report-configuration|notifications\/events|administration\/training\/annex))\//i.test(pathname);

/** A URL representation cache, never a cache of permissions or domain records. */
export class PublicIdentifiers {
  private readonly byUuid = new Map<string, string>();
  private readonly byPublic = new Map<string, string>();
  private readonly missingUntil = new Map<string, number>();
  private readonly pending = new Map<string, Promise<void>>();

  constructor(private readonly lookup: IdentifierLookup, private readonly origin: string) {}

  /** mapPath turns the path between its internal and its public form (publicPaths.ts); identifiers are matched on the internal form. */
  private visit(href: string, convert: (identifier: string) => string, depth = 0, mapPath?: (path: string) => string): string {
    if (depth > 3) return href;
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) {
      const url = new URL(href, this.origin);
      if (url.origin !== this.origin || !/^https?:$/.test(url.protocol)) return href;
      return url.origin + this.visit(url.pathname + url.search + url.hash, convert, depth + 1, mapPath);
    }
    const hashAt = href.indexOf("#");
    const hash = hashAt < 0 ? "" : href.slice(hashAt);
    const beforeHash = hashAt < 0 ? href : href.slice(0, hashAt);
    const queryAt = beforeHash.indexOf("?");
    const shownPath = queryAt < 0 ? beforeHash : beforeHash.slice(0, queryAt);
    const query = queryAt < 0 ? "" : beforeHash.slice(queryAt + 1);
    const pathname = toInternalPath(shownPath);
    const nextInternal = isOpaquePublicPath(pathname) ? pathname : pathname.split("/").map(segment => {
      try { const decoded = decodeURIComponent(segment); return UUID.test(decoded) || CODE.test(decoded) ? convert(decoded) : segment; }
      catch { return segment; }
    }).join("/");
    const nextPath = mapPath ? mapPath(nextInternal) : nextInternal === pathname ? shownPath : nextInternal;
    if (!query) return nextPath + (queryAt < 0 ? "" : "?") + hash;
    // Keep untouched query bytes exactly (signed values, +, order, duplicates).
    const nextQuery = query.split("&").map(part => {
      const at = part.indexOf("=");
      if (at < 0) return part;
      try {
        const key = decodeURIComponent(part.slice(0, at).replace(/\+/g, " "));
        const value = decodeURIComponent(part.slice(at + 1).replace(/\+/g, " "));
        let next = value;
        if (!TOKEN_QUERY.test(key) && ID_QUERY.test(key) && (UUID.test(value) || CODE.test(value))) next = convert(value);
        else if (NESTED_QUERY.test(key) && value.startsWith("/") && !value.startsWith("//")) next = this.visit(value, convert, depth + 1, mapPath);
        return next === value ? part : part.slice(0, at + 1) + encodeURIComponent(next);
      } catch { return part; }
    }).join("&");
    return nextPath + "?" + nextQuery + hash;
  }

  publicHref(href: string): string {
    return this.visit(href, id => UUID.test(id) ? this.byUuid.get(id.toLowerCase()) ?? id : id, 0, toPublicPath);
  }

  internalHref(href: string): string {
    return this.visit(href, id => this.byPublic.get(id) ?? id, 0, path => path);
  }

  isPrepared(href: string): boolean {
    let ready = true;
    this.visit(href, id => {
      const key = UUID.test(id) ? id.toLowerCase() : id;
      if (!this.byUuid.has(key) && !this.byPublic.has(key) && (this.missingUntil.get(key) ?? 0) < Date.now()) ready = false;
      return id;
    });
    return ready;
  }

  historySnapshot(href: string): PublicIdentifier[] {
    const pairs = new Map<string, string>();
    this.visit(href, id => {
      const uuid = UUID.test(id) ? id.toLowerCase() : this.byPublic.get(id);
      const publicId = uuid && this.byUuid.get(uuid);
      if (uuid && publicId) pairs.set(uuid, publicId);
      return id;
    });
    return [...pairs].map(([uuid, publicId]) => ({ uuid, publicId }));
  }

  restoreHistorySnapshot(value: unknown): void {
    // Browser history is untrusted client metadata, just like the URL itself.
    // Restoring aliases never changes server authorization or domain records.
    if (!Array.isArray(value) || value.length > 64) return;
    for (const row of value) {
      if (!row || typeof row.uuid !== "string" || typeof row.publicId !== "string" || !UUID.test(row.uuid) || !CODE.test(row.publicId)) continue;
      const uuid = row.uuid.toLowerCase();
      if ((this.byUuid.has(uuid) && this.byUuid.get(uuid) !== row.publicId) || (this.byPublic.has(row.publicId) && this.byPublic.get(row.publicId) !== uuid)) continue;
      this.byUuid.set(uuid, row.publicId);
      this.byPublic.set(row.publicId, uuid);
    }
  }

  async prepare(href: string): Promise<void> {
    const missing = new Set<string>();
    this.visit(href, id => {
      const key = UUID.test(id) ? id.toLowerCase() : id;
      if (!this.byUuid.has(key) && !this.byPublic.has(key) && (this.missingUntil.get(key) ?? 0) < Date.now()) missing.add(key);
      return id;
    });
    const pending = new Set<Promise<void>>();
    const fresh: string[] = [];
    for (const id of missing) {
      const existing = this.pending.get(id);
      if (existing) pending.add(existing);
      else fresh.push(id);
    }
    for (let offset = 0; offset < fresh.length; offset += 64) {
      const batch = fresh.slice(offset, offset + 64);
      const work = Promise.resolve().then(() => this.lookup(batch)).then(rows => {
        for (const row of rows) {
          if (!UUID.test(row.uuid) || !CODE.test(row.publicId)) throw new Error("Invalid public identifier response");
          const uuid = row.uuid.toLowerCase();
          if ((this.byUuid.has(uuid) && this.byUuid.get(uuid) !== row.publicId) || (this.byPublic.has(row.publicId) && this.byPublic.get(row.publicId) !== uuid)) throw new Error("Conflicting public identifier response");
          this.byUuid.set(uuid, row.publicId);
          this.byPublic.set(row.publicId, uuid);
        }
        if (this.missingUntil.size > 512) this.missingUntil.clear();
        for (const id of batch) if (!this.byUuid.has(id) && !this.byPublic.has(id)) this.missingUntil.set(id, Date.now() + 30_000);
      }).finally(() => { for (const id of batch) this.pending.delete(id); });
      for (const id of batch) this.pending.set(id, work);
      pending.add(work);
    }
    await Promise.all(pending);
  }
}

export const lookupPublicIdentifiers: IdentifierLookup = async identifiers => {
  const response = await fetch(`${config.api.baseURL}/public-identifiers/resolve`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifiers }), credentials: "omit", cache: "no-store",
    signal: AbortSignal.timeout(config.api.timeout),
  });
  if (!response.ok) throw new Error("Unable to resolve this page address. Please try again.");
  return response.json();
};

export const publicIdentifiers = new PublicIdentifiers(lookupPublicIdentifiers, typeof window === "undefined" ? "http://localhost" : window.location.origin);
export const publicBrowserHref = (href: string) => publicIdentifiers.publicHref(href);
