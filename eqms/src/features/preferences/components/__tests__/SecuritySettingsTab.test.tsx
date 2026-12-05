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
