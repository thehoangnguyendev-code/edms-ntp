import { describe, expect, it } from "vitest";
import { deletedRecordId } from "@/lib/rowRemoval";

describe("deletedRecordId", () => {
  it("names the record a delete takes away", () => {
    expect(deletedRecordId("delete", "/dictionaries/departments/abc")).toBe("abc");
    expect(deletedRecordId("DELETE", "/settings/announcements/abc?version=2")).toBe("abc");
    expect(deletedRecordId("post", "/training/materials/abc/remove")).toBe("abc");
    expect(deletedRecordId("post", "/training/assessments/abc/delete")).toBe("abc");
  });

  it("names nothing for other requests, so no row moves", () => {
    expect(deletedRecordId("post", "/training/assessments/abc")).toBeNull();
    expect(deletedRecordId("put", "/departments/abc")).toBeNull();
    expect(deletedRecordId("get", "/departments/abc")).toBeNull();
    expect(deletedRecordId("delete", "/documents/abc/favorite")).toBe("favorite");
  });
});
