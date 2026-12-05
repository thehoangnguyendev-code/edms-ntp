import { describe, expect, it, vi } from "vitest";
import { ROUTES } from "@/config/routes";
import { PublicIdentifiers, isOpaquePublicPath } from "@/lib/navigation/publicIdentifiers";
// These tests are about identifiers; the menu-based public paths have their own test (publicPaths.test.ts).
vi.mock("@/lib/navigation/publicPaths", () => ({ toPublicPath: (path: string) => path, toInternalPath: (path: string) => path }));
const uuid = "9cf5e728-3d7d-4532-ae0a-234e422668fa";
const second = "117be1da-2308-4bba-9e2a-715c731344ba";
const code = "k7P2mQ9xR4vN";
const other = "0123456789aB";
const row = { uuid, publicId: code };
const make = () => {
  const lookup = vi.fn(async () => [row, { uuid: second, publicId: other }]);
  return { lookup, ids: new PublicIdentifiers(lookup, "https://eqms.example") };
};
describe("public browser identifier representation", () => {
  it("does not resolve ordinary static route words or token-shaped query identifiers", async () => {
    const { ids, lookup } = make();
    const path = `/training-management/requirements?tokenId=${uuid}&challengeId=${second}`;
    await ids.prepare(path);
    expect(lookup).not.toHaveBeenCalled();
    expect(ids.publicHref(path)).toBe(path);
  });
  it("round-trips every centralized route builder while keeping business UUID arguments internal", async () => {
    const { ids } = make();
    await ids.prepare(`/documents/${uuid}`);
    const builders: ((...args: string[]) => string)[] = [];
    const visit = (value: unknown) => {
      if (typeof value === "function") builders.push(value as (...args: string[]) => string);
      else if (value && typeof value === "object") Object.values(value).forEach(visit);
    };
    visit(ROUTES);
    expect(builders.length).toBeGreaterThan(30);
    for (const build of builders) {
      const internal = build(uuid, uuid, uuid, uuid);
      expect(ids.internalHref(ids.publicHref(internal))).toBe(internal);
      if (!isOpaquePublicPath(internal)) expect(ids.publicHref(internal).split(/[?#]/)[0]).not.toContain(uuid);
    }
  });

  it("encodes and decodes multiple path parameters and ID query values without touching tokens", async () => {
    const { ids } = make();
    const path = `/documents/revisions/${uuid}/snapshot-history/${second}/preview?folderId=${second}&token=${uuid}#token=${second}`;
    await ids.prepare(path);
    const encoded = ids.publicHref(path);
    expect(encoded).toBe(`/documents/revisions/${code}/snapshot-history/${other}/preview?folderId=${other}&token=${uuid}#token=${second}`);
    expect(ids.internalHref(encoded)).toBe(path);
  });
  it("preserves exact signed query bytes and duplicate unrelated parameters", async () => {
    const { ids } = make();
    await ids.prepare(`/documents/${uuid}`);
    const query = "?token=a%2fb+c&x=1&x=2&signature=UPPER%2Fcase#opaque";
    expect(ids.publicHref(`/documents/${uuid}${query}`)).toBe(`/documents/${code}${query}`);
  });
  it("leaves capability-sharing paths and external URLs intact", async () => {
    const { ids, lookup } = make();
    const capability = `/documents/knowledge/link/${uuid}`;
    await ids.prepare(capability);
    await ids.prepare(`https://external.example/documents/${uuid}`);
    expect(lookup).not.toHaveBeenCalled();
    expect(ids.publicHref(capability)).toBe(capability);
    expect(ids.publicHref(`https://external.example/documents/${uuid}`)).toBe(`https://external.example/documents/${uuid}`);
  });
  it("never mistakes business codes for an alias of a different record", async () => {
    const { ids } = make(); await ids.prepare(`/documents/${uuid}`);
    for (const base of ["/report/templates", "/report/template-management", "/settings/users/access-explorer", "/settings/report-types", "/settings/report-configuration", "/settings/notifications/events", "/settings/administration/training/annex"]) {
      for (const suffix of [code, uuid]) {
        const path = `${base}/${suffix}`;
        expect(ids.internalHref(path)).toBe(path);
        expect(ids.publicHref(path)).toBe(path);
      }
    }
  });
  it("retains relative navigation and translates nested return paths", async () => {
    const { ids } = make();
    await ids.prepare(`../${uuid}?from=${encodeURIComponent(`/documents/${second}?tab=Review&page=3`)}`);
    expect(ids.publicHref(`../${uuid}`)).toBe(`../${code}`);
    const path = `?returnTo=${encodeURIComponent(`/documents/${uuid}?page=3&tab=Review`)}`;
    expect(ids.internalHref(ids.publicHref(path))).toBe(path);
  });
  it("keeps codes case-sensitive and deduplicates concurrent lookups", async () => {
    const { ids, lookup } = make();
    await Promise.all([ids.prepare(`/documents/${uuid}`), ids.prepare(`/documents/${uuid}`)]);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(ids.internalHref(`/documents/${code.toUpperCase()}`)).toBe(`/documents/${code.toUpperCase()}`);
    await ids.prepare(`/documents/${code}`);
    expect(lookup).toHaveBeenCalledTimes(1);
  });
  it("unknown addresses allocate nothing, remain unchanged and are not repeatedly requested", async () => {
    const lookup = vi.fn(async () => []);
    const ids = new PublicIdentifiers(lookup, "https://eqms.example");
    await ids.prepare(`/documents/${uuid}`);
    await ids.prepare(`/documents/${uuid}`);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(ids.publicHref(`/documents/${uuid}`)).toBe(`/documents/${uuid}`);
  });
  it("retries transient failures and rejects conflicting mappings", async () => {
    const lookup = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([row]).mockResolvedValueOnce([{ uuid: second, publicId: code }]);
    const ids = new PublicIdentifiers(lookup, "https://eqms.example");
    await expect(ids.prepare(`/documents/${uuid}`)).rejects.toThrow("offline");
    await ids.prepare(`/documents/${uuid}`);
    await expect(ids.prepare(`/documents/${second}`)).rejects.toThrow("Conflicting");
  });
  it("restores bounded per-entry history metadata without overriding a trusted mapping", async () => {
    const { ids } = make(); await ids.prepare(`/documents/${uuid}`);
    const snapshot = ids.historySnapshot(`/documents/${code}`);
    const lookup = vi.fn(async () => []);
    const fresh = new PublicIdentifiers(lookup, "https://eqms.example");
    fresh.restoreHistorySnapshot(snapshot);
    expect(fresh.isPrepared(`/documents/${code}`)).toBe(true);
    expect(fresh.internalHref(`/documents/${code}`)).toBe(`/documents/${uuid}`);
    fresh.restoreHistorySnapshot([{ uuid: second, publicId: code }, null, { uuid: "invalid", publicId: code }]);
    expect(fresh.internalHref(`/documents/${code}`)).toBe(`/documents/${uuid}`);
    fresh.restoreHistorySnapshot(Array.from({ length: 65 }, () => ({ uuid: second, publicId: other })));
    expect(fresh.isPrepared(`/documents/${other}`)).toBe(false);
    expect(lookup).not.toHaveBeenCalled();
  });
  it("batches large address sets within the server limit", async () => {
    const lookup = vi.fn(async () => []);
    const ids = new PublicIdentifiers(lookup, "https://eqms.example");
    await ids.prepare("/" + Array.from({ length: 130 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`).join("/"));
    expect(lookup.mock.calls).toHaveLength(3);
    expect(lookup.mock.calls.every(call => (call as unknown as [string[]])[0].length <= 64)).toBe(true);
  });
});
