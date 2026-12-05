import { afterEach, describe, expect, it } from "vitest";
import { setCatalogLanguage } from "@/i18n";
import { errorOf, kindLabel, localStamp, modeLabel, restoredTo, statusText } from "@/features/backup-monitoring/labels";

const refusal = (data: unknown) => ({ response: { data } });

describe("backup monitoring labels", () => {
  afterEach(() => setCatalogLanguage("en"));

  it("shows the local times of the scripts as dd/MM/yyyy HH:mm:ss", () => {
    expect(localStamp("2026-12-04 21:13:43")).toBe("04/12/2026 21:13:43");
    expect(localStamp("2026-12-04T21:13:43")).toBe("04/12/2026 21:13:43");
    expect(localStamp(null)).toBe("—");
    expect(localStamp("not a time")).toBe("not a time");
  });

  it("names the point a restore went to", () => {
    expect(restoredTo("")).toBe("End of the backup");
    expect(restoredTo(null)).toBe("End of the backup");
    expect(restoredTo("end")).toBe("Latest on the NAS");
    expect(restoredTo("2026-12-04 21:00:00")).toBe("04/12/2026 21:00:00");
  });

  it("never shows a machine code: known codes get words, in the language of the person", () => {
    expect(statusText("PASSED_WITH_EXCEPTIONS")).toBe("Passed with Exceptions");
    expect(modeLabel("PRODUCTION")).toBe("Production Restore");
    expect(kindLabel("REPLICATE")).toBe("Copy to NAS2");
    setCatalogLanguage("vi");
    expect(statusText("PENDING_APPROVAL")).not.toBe("PENDING_APPROVAL");
    expect(modeLabel("REHEARSAL")).toBe("Diễn tập");
  });

  it("turns this module's refusal codes into sentences, whatever the shape of the error body", () => {
    // the shape of the backup monitoring endpoints
    expect(errorOf(refusal({ error: { code: "RESTORE_RECORD_ALREADY_DECIDED", message: "RESTORE_RECORD_ALREADY_DECIDED" } }), "x")).toBe(
      "This restore record has already been decided.",
    );
    // separation of duties is refused through the shared Forbidden answer, with the code as its message
    expect(errorOf(refusal({ error: { code: "FORBIDDEN", message: "RESTORE_RECORD_SELF_DECISION" } }), "x")).toBe(
      "You recorded this restore, so another person must decide on it.",
    );
    expect(errorOf(refusal({ error: { code: "SOMETHING_ELSE", message: "Plain words" } }), "fallback")).toBe("Plain words");
  });
});
