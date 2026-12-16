import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ user: { mfaEnabled: false, mfaSetupRequired: true } as Record<string, unknown>, updateUser: vi.fn() }));
const api = vi.hoisted(() => ({ setupMFA: vi.fn(), enableMFA: vi.fn(), disableMFA: vi.fn(), updateMfaSettings: vi.fn(), getCurrentUser: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("@/api/auth", () => ({ authApi: api }));
vi.mock("qrcode.react", () => ({ QRCodeSVG: ({ value }: { value: string }) => <svg data-testid="qr" data-value={value} /> }));

import { SecuritySettingsTab } from "@/features/preferences/components/SecuritySettingsTab";

beforeEach(() => {
  auth.user = { mfaEnabled: false, mfaSetupRequired: true };
  api.setupMFA.mockReset().mockResolvedValue({ secret: "ABCDEFGHIJKLMNOP", qrCodeUrl: "otpauth://totp/x" });
});
afterEach(cleanup);

it("sends pending preferences with disable and never saves them separately after rejection", async () => {
  auth.user = { mfaEnabled: true };
  api.disableMFA.mockReset().mockRejectedValueOnce(new Error("Password verification failed"));
  api.updateMfaSettings.mockClear();
  let save!: () => Promise<void>;
  render(<SecuritySettingsTab onRegisterSaveHandler={handler => { if (handler) save = handler; }} />);
  fireEvent.click(screen.getAllByRole("switch")[1]);
  fireEvent.click(screen.getByText("Disable Authenticator App"));
  fireEvent.change(await screen.findByPlaceholderText("Enter password"), { target: { value: "invalid" } });
  fireEvent.click(screen.getByText("Disable"));
  await act(async () => { await expect(save()).rejects.toThrow("Password verification failed"); });
  expect(api.disableMFA).toHaveBeenCalledWith({ password: "invalid", settings: { mfaRememberDeviceEnabled: false } });
  expect(api.updateMfaSettings).not.toHaveBeenCalled();
});

it("combines enrollment and preferences in one request", async () => {
  api.updateMfaSettings.mockClear();
  api.getCurrentUser.mockResolvedValue({ mfaEnabled: true, mfaRememberDeviceEnabled: false });
  let save!: () => Promise<void>;
  const { container } = render(<SecuritySettingsTab onRegisterSaveHandler={handler => { if (handler) save = handler; }} />);
  fireEvent.click(screen.getAllByRole("switch")[1]);
  await act(async () => { fireEvent.click(screen.getByText("Setup Authenticator App")); });
  container.querySelectorAll('input[inputmode="numeric"]').forEach((input, index) => {
    fireEvent.change(input, { target: { value: String(index + 1) } });
  });
  fireEvent.click(screen.getByText("Confirm and Enable"));
  await act(async () => { await save(); });
  expect(api.enableMFA).toHaveBeenCalledWith({ method: "app", otp: "123456", settings: { mfaRememberDeviceEnabled: false } });
  expect(api.updateMfaSettings).not.toHaveBeenCalled();
});

it("uses the existing settings endpoint for preferences alone", async () => {
  api.updateMfaSettings.mockClear();
  api.getCurrentUser.mockResolvedValue({ mfaEnabled: false, mfaRememberDeviceEnabled: false });
  let save!: () => Promise<void>;
  render(<SecuritySettingsTab onRegisterSaveHandler={handler => { if (handler) save = handler; }} />);
  fireEvent.click(screen.getAllByRole("switch")[1]);
  await act(async () => { await save(); });
  expect(api.updateMfaSettings).toHaveBeenCalledWith({ mfaRememberDeviceEnabled: false });
});

it("keeps the confirmed password until Save and asks again after a rejection", async () => {
  auth.user = { mfaEnabled: true, mfaSetupRequired: false };
  api.disableMFA.mockReset().mockRejectedValueOnce(new Error("Password verification failed")).mockResolvedValueOnce(undefined);
  api.getCurrentUser.mockResolvedValue({ mfaEnabled: false });
  let save: (() => Promise<void>) | null = null;
  render(<SecuritySettingsTab onRegisterSaveHandler={handler => { save = handler; }} />);
  fireEvent.click(screen.getByText("Disable Authenticator App"));
  const confirm = async (password: string) => {
    fireEvent.change(await screen.findByPlaceholderText("Enter password"), { target: { value: password } });
    fireEvent.click(screen.getByText("Disable"));
  };
  await confirm("first");
  expect(api.disableMFA).not.toHaveBeenCalled();
  await act(async () => { await expect(save!()).rejects.toThrow("Password verification failed"); });
  expect(api.disableMFA).toHaveBeenCalledWith({ password: "first" });
  expect((await screen.findByPlaceholderText("Enter password") as HTMLInputElement).value).toBe("");
  await confirm("second");
  await act(async () => { await save!(); });
  expect(api.disableMFA).toHaveBeenLastCalledWith({ password: "second" });
  expect(screen.getByText("Not enabled")).toBeTruthy();
});

it("shows the policy notice and a status badge, then lays the setup out as two numbered steps", async () => {
  const dirty = vi.fn();
  render(<SecuritySettingsTab onDirtyChange={dirty} />);

  expect(screen.getByText("2FA Policy: Required")).toBeTruthy();
  expect(screen.getByText("Not enabled")).toBeTruthy();
  expect(screen.queryByText("Refresh Setup")).toBeNull();

  await act(async () => { fireEvent.click(screen.getByText("Setup Authenticator App")); });

  expect(screen.getByTestId("qr").getAttribute("data-value")).toBe("otpauth://totp/x");
  // the key reads in blocks of four, the copy button still copies it whole
  expect(screen.getByText("ABCD EFGH IJKL MNOP")).toBeTruthy();
  expect(screen.getByLabelText("Copy Secret Key")).toBeTruthy();
  expect(screen.getByText("Scan QR with Google Authenticator, Microsoft Authenticator, or Authy.")).toBeTruthy();
  expect(screen.getByText("Enter the 6-digit code to complete setup.")).toBeTruthy();
  expect(screen.getByText("Refresh Setup")).toBeTruthy();
  expect((screen.getByText("Confirm and Enable").closest("button") as HTMLButtonElement).disabled).toBe(true);
  expect(dirty).not.toHaveBeenLastCalledWith(true);
});
