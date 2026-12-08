import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ setupMFA: vi.fn(), enableMFA: vi.fn(), getCurrentUser: vi.fn() }));
vi.mock("@/api/auth", () => ({ authApi: api }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ updateUser: vi.fn() }) }));
vi.mock("@/components/branding/BrandLogo", async (importOriginal) => ({ ...(await importOriginal<object>()), BrandLogo: () => <span>logo</span> }));

import { MfaSetupView } from "@/features/auth/MfaSetupView";

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

beforeEach(() => Object.values(api).forEach((fn) => fn.mockReset()));

// the step changes with an exit animation first, so the boxes appear a moment later
const typeCode = async (code: string) => {
  await screen.findByLabelText("Digit 1 of 6", {}, { timeout: 3000 });
  code.split("").forEach((digit, i) => fireEvent.change(screen.getByLabelText(`Digit ${i + 1} of 6`), { target: { value: digit } }));
};

describe("multi-factor setup (DEC-SEC-2026-12-03-04)", () => {
  it("a wrong e-mail code says why and keeps the person on the screen to try again", async () => {
    api.setupMFA.mockResolvedValue({ secret: null, qrCodeUrl: null, method: "email" });
    api.enableMFA.mockRejectedValueOnce({ message: "Request failed with status code 400", response: { status: 400, data: { error: { code: "BAD_REQUEST", message: "Invalid verification code" } } } });
    render(<MemoryRouter><MfaSetupView email="dco.test1@example.local" /></MemoryRouter>);

    fireEvent.click(screen.getByText("Email Authentication"));
    await waitFor(() => expect(api.setupMFA).toHaveBeenCalledWith("email"));
    await typeCode("000000");
    fireEvent.click(screen.getByRole("button", { name: "Verify & Finalize" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid verification code");
    expect(screen.queryByText(/status code/)).toBeNull();
    expect((screen.getByLabelText("Digit 1 of 6") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("Verify Email")).toBeTruthy();
  });

  it("the right code finishes the setup", async () => {
    api.setupMFA.mockResolvedValue({ secret: "ABC", qrCodeUrl: "otpauth://totp/EQMS:dco.test1?secret=ABC", method: "app" });
    api.enableMFA.mockResolvedValue(undefined);
    api.getCurrentUser.mockResolvedValue({ id: "1", mfaEnabled: true });
    render(<MemoryRouter><MfaSetupView email="dco.test1@example.local" /></MemoryRouter>);

    fireEvent.click(screen.getByText("Authenticator App"));
    await waitFor(() => expect(api.setupMFA).toHaveBeenCalledWith("app"));
    await typeCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Verify & Finalize" }));

    expect(await screen.findByText("Account Secured")).toBeTruthy();
    expect(api.enableMFA).toHaveBeenCalledWith({ otp: "123456", method: "app" });
  });

  it("says that it is working while the code is being checked", async () => {
    api.setupMFA.mockResolvedValue({ secret: "ABC", qrCodeUrl: "otpauth://totp/EQMS:dco.test1?secret=ABC", method: "app" });
    api.enableMFA.mockReturnValue(new Promise(() => undefined));
    render(<MemoryRouter><MfaSetupView email="dco.test1@example.local" /></MemoryRouter>);

    fireEvent.click(screen.getByText("Authenticator App"));
    await typeCode("123456");
    fireEvent.click(screen.getByRole("button", { name: "Verify & Finalize" }));

    expect(await screen.findByText("Verifying...")).toBeTruthy();
    expect((screen.getByLabelText("Digit 1 of 6") as HTMLInputElement).disabled).toBe(true);
  });
});
