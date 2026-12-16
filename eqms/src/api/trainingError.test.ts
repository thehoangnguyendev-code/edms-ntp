import { describe, expect, it } from "vitest";
import { trainingCodeText, trainingError } from "./trainingActivities";

const refusal = (code: string) => ({ response: { status: 409, data: { error: { message: `409 CONFLICT "${code}"` } } } });

describe("trainingError", () => {
  it("reads the whole code, not a shorter code inside it", () => {
    expect(trainingError(refusal("TRAINING_ATTENDANCE_ALREADY_SENT"))).toBe(trainingCodeText("TRAINING_ATTENDANCE_ALREADY_SENT"));
    expect(trainingError(refusal("TRAINING_PAPER_STATUS_INVALID"))).toBe(trainingCodeText("TRAINING_PAPER_STATUS_INVALID"));
    expect(trainingError(refusal("TRAINING_ATTENDANCE_ALREADY_SENT"))).not.toBe(trainingCodeText("TRAINING_ATTENDANCE_ALREADY"));
  });
});
