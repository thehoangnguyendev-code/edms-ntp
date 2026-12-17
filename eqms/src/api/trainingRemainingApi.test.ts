import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", () => ({ default: { post, get: vi.fn() }, apiClient: { post, get: vi.fn() } }));

import { trainingActivitiesApi } from "./trainingActivities";

describe("TRAINING-REMAINING-2026-12-17 calls", () => {
  beforeEach(() => { post.mockReset(); post.mockResolvedValue({ data: {} }); });

  it("sends the remark of the Head of unit next to the signature when confirming a self-reading", async () => {
    await trainingActivitiesApi.verifySelfReading("a1", "token", "reason", "Read in full");
    expect(post).toHaveBeenCalledWith("/training/activities/a1/verify-self-reading", { signatureToken: "token", reason: "reason", remarks: "Read in full" });
  });

  it("records the announced absences of one session with one call and no body of its own", async () => {
    await trainingActivitiesApi.recordAnnouncedAbsences("s1");
    expect(post).toHaveBeenCalledWith("/training/sessions/s1/announced-absences", {});
  });
});
