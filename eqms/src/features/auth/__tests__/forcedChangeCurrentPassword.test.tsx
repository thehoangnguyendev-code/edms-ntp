import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getAccountStatus: vi.fn() }));
vi.mock("@/api/auth", () => ({ authApi: api }));
vi.mock("@/hooks/usePasswordPolicy", () => ({
  usePasswordPolicy: () => ({ passwordMinLength: 8, requireUppercase: false, requireLowercase: false, requireNumbers: false, requireSpecialChars: false }),
}));

import { ForcePasswordChangeView } from "@/features/auth/ForcePasswordChangeView";

const status = (reason: string, first: boolean) => ({ passwordChangeReason: reason, currentPasswordRequired: first, emailVerified: false, emailVerifiedAt: null, emailVerificationSentAt: null });

describe("the password change required at sign-in (DEC-SEC-2026-12-03-02)", () => {
  beforeEach(() => api.getAccountStatus.mockReset());

  it("asks the current password at the first sign-in of a new account", async () => {
    api.getAccountStatus.mockResolvedValue(status("FIRST_LOGIN", true));
    render(<MemoryRouter><ForcePasswordChangeView onSubmit={vi.fn()} /></MemoryRouter>);
    expect(await screen.findByText("Create Your Password")).toBeTruthy();
    expect(screen.getByPlaceholderText("Enter Current Password")).toBeTruthy();
  });

  it("does not ask it after a reset by the administrator, and sends none", async () => {
    api.getAccountStatus.mockResolvedValue(status("ADMIN_RESET", false));
    const onSubmit = vi.fn().mockResolvedValue({ success: true });
    render(<MemoryRouter><ForcePasswordChangeView onSubmit={onSubmit} /></MemoryRouter>);
    expect(await screen.findByText("Reset Your Password")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Enter Current Password")).toBeNull();

    fireEvent.change(document.getElementById("new-password")!, { target: { value: "Abcdefgh1!" } });
    fireEvent.change(document.getElementById("confirm-new-password")!, { target: { value: "Abcdefgh1!" } });
    fireEvent.submit(document.getElementById("change-password-form")!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ currentPassword: "", newPassword: "Abcdefgh1!", confirmPassword: "Abcdefgh1!" }));
  });
});
