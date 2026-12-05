import { describe, expect, it } from "vitest";
import { NAV_CONFIG } from "@/config/menu";
import type { NavItem } from "@/types/app";
import { ROUTES } from "@/config/routes";
import { PATH_ALIASES, toInternalPath, toPublicPath } from "@/lib/navigation/publicPaths";
import { PublicIdentifiers } from "@/lib/navigation/publicIdentifiers";

const menuPaths = (items: NavItem[]): string[] => items.flatMap((item) => [...(item.path ? [item.path] : []), ...menuPaths(item.children ?? [])]);

describe("public paths follow the menu", () => {
  const paths = menuPaths(NAV_CONFIG).map((path) => path.split("?")[0]);

  it("every menu entry goes to its public address and back unchanged", () => {
    for (const path of paths) expect(toInternalPath(toPublicPath(path)), path).toBe(path);
  });

  it("no two menu entries share a public address", () => {
    const shown = paths.map(toPublicPath);
    expect(new Set(shown).size).toBe(new Set(paths).size);
  });

  it("the public address starts with the top menu of the entry", () => {
    expect(toPublicPath(ROUTES.SETTINGS.CONFIGURATION_GENERAL)).toBe("/system-administration/configuration/general");
    expect(toPublicPath(ROUTES.DOCUMENTS.ADMIN.DOCUMENT_TYPES)).toBe("/system-administration/document-administration/document-types");
    expect(toPublicPath(ROUTES.SECURITY.USERS)).toBe("/security-authorization/user-administration/users");
    expect(toPublicPath(ROUTES.SECURITY.SOD)).toBe("/security-authorization/advanced/segregation-of-duties");
    expect(toPublicPath(ROUTES.SECURITY.SOD_VIOLATION_REVIEW)).toBe("/security-authorization/sod-violation-review");
    expect(toPublicPath(ROUTES.TRAINING.MATRIX)).toBe("/training-management/training-programme/matrix");
    expect(toPublicPath(ROUTES.AUDIT_TRAIL)).toBe("/audit-trail/all-records");
  });

  it("detail pages keep their parameters below the new prefix", () => {
    expect(toPublicPath("/documents/revisions/abc/publishing")).toBe("/document-control/revisions/abc/publishing");
    expect(toPublicPath("/documents/abc")).toBe("/document-control/documents/abc");
    expect(toPublicPath("/settings/users/profile/abc")).toBe("/security-authorization/user-administration/users/profile/abc");
    expect(toInternalPath("/document-control/documents/abc")).toBe("/documents/abc");
  });

  it("an old address is still understood and is not changed by the reverse step", () => {
    for (const [internal] of PATH_ALIASES) expect(toInternalPath(internal), internal).toBe(internal);
  });

  it("the public form is stable when applied twice", () => {
    for (const path of paths) expect(toPublicPath(toPublicPath(path)), path).toBe(toPublicPath(path));
  });

  it("the browser address uses the public path with public ids, and the router gets the internal path", () => {
    const ids = new PublicIdentifiers(async () => [], "http://localhost");
    expect(ids.publicHref("/settings/configuration/general?tab=a#x")).toBe("/system-administration/configuration/general?tab=a#x");
    expect(ids.internalHref("/system-administration/configuration/general?tab=a")).toBe("/settings/configuration/general?tab=a");
    expect(ids.internalHref("http://localhost/reports/library/SOP-REPORT-1")).toBe("http://localhost/report/templates/SOP-REPORT-1");
    expect(ids.internalHref("/settings/configuration/general")).toBe("/settings/configuration/general");
  });
});
