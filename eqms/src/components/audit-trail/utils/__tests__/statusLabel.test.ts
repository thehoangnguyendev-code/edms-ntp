import { describe, expect, it } from "vitest";
import { formatWorkflowStatusLabel, isStatusValue } from "@/components/audit-trail/utils/statusLabel";

describe("formatWorkflowStatusLabel", () => {
  it("uses the words of the screen of the kind of record", () => {
    expect(formatWorkflowStatusLabel("RESERVED", "TRAINING_ACTIVITY")).toBe("Pending Document Approval");
    expect(formatWorkflowStatusLabel("CANCELLED", "TRAINING_ACTIVITY")).toBe("Closed - Cancelled");
    expect(formatWorkflowStatusLabel("PENDING_RECEIVER", "TRAINING_JOB_ASSIGNMENT")).toBe("Pending Employee Acceptance");
    expect(formatWorkflowStatusLabel("ACTIVE", "REPORT_DEFINITION")).toBe("Effective");
  });
  it("shows an older report template revision status as the state of the screen", () => {
    expect(formatWorkflowStatusLabel("APPROVED_REV1", "REPORT_DEFINITION")).toBe("Effective");
    expect(formatWorkflowStatusLabel("EFFECTIVE_REV2", "REPORT_DEFINITION")).toBe("Effective");
    expect(formatWorkflowStatusLabel("DRAFT_REV3", "REPORT_DEFINITION")).toBe("Draft");
    expect(formatWorkflowStatusLabel("DISCARDED", "REPORT_DEFINITION")).toBe("Closed - Cancelled");
    expect(formatWorkflowStatusLabel("INACTIVE", "REPORT_DEFINITION")).toBe("Inactive");
    expect(formatWorkflowStatusLabel("APPROVED", "TRAINING_REQUIREMENT")).toBe("Effective");
  });
  it("keeps the common words for any other record", () => {
    expect(formatWorkflowStatusLabel("PENDING_REVIEW", "TRAINING_MATRIX")).toBe("Pending Review");
    expect(formatWorkflowStatusLabel("ACTIVE", "SESSION")).toBe("Active");
    expect(formatWorkflowStatusLabel("PENDING_RECEIVER")).toBe("Pending Receiver");
  });
});

describe("isStatusValue", () => {
  it("rejects what is not a status", () => {
    for (const value of ["APD.0024/7b4074dc/1/P14", "TRN/QA/26-077", "2026-11-02", "TAS-{SEQ:4}", "APD.0117 1.0.5", "ba80f1e499e7fd609f440569bfe1fe", "eform=true, paper=true", "TAS-0002 v1", "APD.0117 E51-TOKENS", "S1"]) expect(isStatusValue(value)).toBe(false);
  });
  it("accepts a status", () => {
    for (const value of ["PENDING_APPROVAL", "Closed - Cancelled", "In Progress", "MFA reset", "APPROVED_REV1", "", null]) expect(isStatusValue(value)).toBe(true);
  });
  it("keeps an acronym in capitals", () => {
    expect(formatWorkflowStatusLabel("MFA enrolled", "USER")).toBe("MFA enrolled");
    expect(formatWorkflowStatusLabel("Not verified", "USER")).toBe("Not verified");
    expect(formatWorkflowStatusLabel("unread", "NOTIFICATION")).toBe("Unread");
    expect(formatWorkflowStatusLabel("NOT_INVITED", "USER")).toBe("Not Invited");
    expect(formatWorkflowStatusLabel("QUY TRÌNH Sản xuất", "USER")).toBe("QUY TRÌNH Sản xuất");
  });
});
