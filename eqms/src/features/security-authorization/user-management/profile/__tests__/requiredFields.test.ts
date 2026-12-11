import { describe, expect, it } from "vitest";
import { totalRequired, countMissingRequired, tabsWithErrors } from "@/features/security-authorization/user-management/profile/requiredFields";
import type { NewUser } from "@/types/userManagement.types";

describe("countMissingRequired", () => {
  it("counts every required field of an empty form, tab by tab", () => {
    const missing = countMissingRequired({ employeeCode: "", fullName: "", username: "", email: "", accessProfileIds: [] });

    expect(missing).toEqual({ personal: 4, employment: 5, qualifications: 0, account: 1, security: 1 });
    expect(Object.values(missing).reduce((a, b) => a + b, 0)).toBe(totalRequired());
    expect(totalRequired()).toBe(11);
  });

  it("does not ask for an Access Profile from a user who may not assign one", () => {
    expect(countMissingRequired({ accessProfileIds: [] }, false).security).toBe(0);
    expect(totalRequired(false)).toBe(10);
  });

  it("does not count a field once it holds something, and ignores blanks made of spaces", () => {
    const missing = countMissingRequired({
      employeeCode: "NTP.0043", fullName: "   ", username: "thu.le", email: "thu@example.com",
      businessUnit: "Manufacturing", department: "QA", position: "", startDate: "2026-11-01", employmentType: "Full-time",
      status: "Active", accessProfileIds: ["p1"],
    } as Partial<NewUser>);

    expect(missing).toEqual({ personal: 1, employment: 1, qualifications: 0, account: 0, security: 0 });
  });
});

describe("tabsWithErrors", () => {
  it("lists the tabs that hold an error, in tab order, and skips cleared messages", () => {
    expect(tabsWithErrors({ status: "Account Status is required", fullName: "Full Name is required", position: "", department: "Department is required" }))
      .toEqual(["personal", "employment", "account"]);
  });

  it("ignores a field that belongs to no tab and returns nothing when there are no errors", () => {
    expect(tabsWithErrors({ somethingElse: "x" })).toEqual([]);
    expect(tabsWithErrors({})).toEqual([]);
  });
});
