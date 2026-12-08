import { describe, expect, it } from "vitest";
import { buildChangeSummary } from "@/components/audit-trail/utils/recordSummary";
import type { AuditTrailRecord } from "@/types/auditTrail.types";
import { listItems, orderByDifference } from "../changeRows";

describe("listItems", () => {
  it("splits permission codes", () => {
    expect(listItems("Permissions", "audit.view, audit.export")).toEqual(["audit.view", "audit.export"]);
  });
  it("splits a server list, which is written with semicolons", () => {
    expect(listItems("Recipients", "Nguyen Van A; Tran, Thi B")).toEqual(["Nguyen Van A", "Tran, Thi B"]);
  });
  it("splits names under a list field", () => {
    expect(listItems("Recipients › Added", "Nguyen Van A, Tran Thi B")).toHaveLength(2);
  });
  it("leaves a sentence with commas as text", () => {
    expect(listItems("Description", "Stored cold, dry, away from light, and labelled")).toBeNull();
  });
  it("puts what differs first", () => {
    expect(orderByDifference(["a", "b", "c"], ["a", "c"])[0]).toEqual({ item: "b", differs: true });
  });
});

describe("history tab summary of a list", () => {
  const record = (changes: { field: string; oldValue: string | null; newValue: string | null }[]) => ({ changes }) as unknown as AuditTrailRecord;
  it("shows one line for each added and removed item", () => {
    expect(buildChangeSummary(record([{ field: "Permissions", oldValue: "a.view, b.view", newValue: "a.view, c.view" }]))).toBe("Permissions:\n+ c.view\n− b.view");
  });
  it("keeps a sentence as old and new", () => {
    expect(buildChangeSummary(record([{ field: "Description", oldValue: "first", newValue: "second" }]))).toBe("Description: first → second");
  });
});
