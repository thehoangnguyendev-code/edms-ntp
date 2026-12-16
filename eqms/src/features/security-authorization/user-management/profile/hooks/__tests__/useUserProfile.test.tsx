import { renderHook, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { useUserProfile } from "../useUserProfile";

const mocks = vi.hoisted(() => ({ profile: vi.fn(), toast: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: null, updateUser: vi.fn() }) }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ showToast: mocks.toast }) }));
vi.mock("@/api/dictionary", () => ({
  dictionaryApi: Object.fromEntries(["getBusinessUnits", "getDepartments", "getPositions", "getLanguages"]
    .map(key => [key, vi.fn().mockResolvedValue([])])),
}));
vi.mock("@/api/settings", () => ({
  settingsApi: {
    getUserById: mocks.profile,
    getUserManagerOptions: vi.fn().mockResolvedValue([]),
    getUserEducation: async (id: string) => [{ id }],
    getUserCertifications: async (id: string) => [{ id }],
  },
}));

it("clears the prior user and ignores supporting records when the next profile fails, then recovers", async () => {
  mocks.profile.mockResolvedValueOnce({ id: "u1", fullName: "First user", avatar: "first.png" })
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ id: "u3", fullName: "Third user" });
  const { result, rerender } = renderHook((id: string) => useUserProfile(id), {
    initialProps: "u1", wrapper: MemoryRouter,
  });
  await waitFor(() => expect(result.current.educationList[0]?.id).toBe("u1"));
  expect(result.current.user.id).toBe("u1");
  rerender("u2");
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledTimes(1));
  expect(result.current.isLoading).toBe(false);
  expect(result.current.user.id).toBe("");
  expect(result.current.draft.id).toBe("");
  expect(result.current.avatarPreview).toBe("");
  expect(result.current.educationList).toEqual([]);
  expect(result.current.certifications).toEqual([]);
  rerender("u3");
  await waitFor(() => expect(result.current.certifications[0]?.id).toBe("u3"));
  expect(result.current.user.id).toBe("u3");
  expect(result.current.educationList[0]?.id).toBe("u3");
});
