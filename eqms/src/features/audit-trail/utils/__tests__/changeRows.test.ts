import { describe, expect, it } from "vitest";
import { expandChange, formatAuditField, isIdentifierChange, isTechnicalField, valueFieldOfAction } from "@/features/audit-trail/utils/changeRows";

describe("changeRows", () => {
  it("tells what happened to a value: set, changed or cleared", () => {
    expect(expandChange({ field: "Department", oldValue: "Not specified", newValue: "QA" })[0].kind).toBe("set");
    expect(expandChange({ field: "Department", oldValue: "QA", newValue: "QC" })[0].kind).toBe("changed");
    expect(expandChange({ field: "Department", oldValue: "QA", newValue: "-" })[0].kind).toBe("cleared");
    expect(expandChange({ field: "Department", oldValue: "-", newValue: "null" })).toEqual([]);
  });

  it("splits a setting into the values that really changed", () => {
    const rows = expandChange({
      field: "Documents Configuration",
      oldValue: '{"pdfPreview":{"defaultZoom":"actual-size","showSearch":true},"x":1}',
      newValue: '{"pdfPreview":{"defaultZoom":"fit-width","showSearch":true},"x":1,"y":2}',
    });
    expect(rows.map((row) => [row.field, row.oldValue, row.newValue, row.kind])).toEqual([
      ["Documents Configuration › PDF Preview › Default Zoom", "actual-size", "fit-width", "changed"],
      ["Documents Configuration › Y", null, "2", "set"],
    ]);
    expect(rows[0].valueField).toBe("Default Zoom");
  });

  it("gives no row for a value saved as it was", () => {
    expect(expandChange({ field: "Prefix", oldValue: "SRP", newValue: "SRP" })).toEqual([]);
  });

  it("gives no row when a setting was saved without a change", () => {
    expect(expandChange({ field: "Old Style", oldValue: '{"bold":true}', newValue: '{"bold":true}' })).toEqual([]);
  });

  it("shows a list as what was added and what was removed", () => {
    const rows = expandChange({ field: "Meaning Codes", oldValue: "[APPROVED, CANCELLED]", newValue: "[APPROVED, REVIEWED]" });
    expect(rows.map((row) => [row.field, row.oldValue, row.newValue])).toEqual([
      ["Meaning Codes › Added", null, "REVIEWED"],
      ["Meaning Codes › Removed", "CANCELLED", null],
    ]);
  });

  it("keeps file internals out of the changes", () => {
    for (const field of ["Source File Checksum", "sourceFileChecksum", "Malware Scan", "Server Detected Content Type", "Docx Ooxml Validation", "Preview File Path", "Storage Edit Url", "SharePoint Edit Link"]) {
      expect(isTechnicalField(field), field).toBe(true);
    }
    for (const field of ["File Name", "File Size", "Status", "Department", "Document Number"]) {
      expect(isTechnicalField(field), field).toBe(false);
    }
  });

  it("hides a change that holds only internal identifiers", () => {
    expect(isIdentifierChange({ oldValue: null, newValue: "c9712b43-a5c2-4417-b367-7a926acebb40" })).toBe(true);
    expect(isIdentifierChange({ oldValue: "c9712b43-a5c2-4417-b367-7a926acebb40", newValue: "bc838aa4-08c6-48ba-8010-9165c7c9605e" })).toBe(true);
    expect(isIdentifierChange({ oldValue: null, newValue: "QA" })).toBe(false);
    expect(isIdentifierChange({ oldValue: null, newValue: null })).toBe(false);
  });

  it("turns a machine name into words and leaves a name written in words as it was written", () => {
    expect(formatAuditField("fileSizeBytes")).toBe("File Size");
    expect(formatAuditField("General.systemLogo")).toBe("General System Logo");
    expect(formatAuditField("Reason for Export")).toBe("Reason for Export");
    expect(formatAuditField("Co-Author(s)")).toBe("Co-Author(s)");
    expect(formatAuditField("Paragraph 2 (removed: Câu ghi chú thử không còn cần)")).toBe("Paragraph 2 (removed: Câu ghi chú thử không còn cần)");
    expect(formatAuditField("Is Active")).toBe("Active");
  });

  it("names the value an older record wrote as a Status", () => {
    expect(valueFieldOfAction("TRAINING_ASSESSMENT_CHOSEN")).toBe("Assessment");
    expect(valueFieldOfAction("training session postponed")).toBe("Session Date");
    expect(valueFieldOfAction("SOMETHING_ELSE")).toBe("Value");
  });
});
