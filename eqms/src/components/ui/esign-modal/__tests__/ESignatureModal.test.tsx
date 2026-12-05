import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ verify: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { username: "admin", fullName: "Admin User", employeeCode: "A1" } }) }));
vi.mock("@/api/auth", () => ({ authApi: { verifyESignature: mocks.verify } }));
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.verify.mockResolvedValue({ username: "admin", signatureToken: "signed", timestamp: "now" });
});
const fill = (username = "admin", password = "secret") => {
  fireEvent.change(screen.getByLabelText(/^Username/), { target: { value: username } });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } });
  fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: "Reviewed" } });
};

describe("Electronic signature credentials", () => {
  it.each([["", "secret"], ["   ", "secret"], ["admin", ""]])("rejects missing credentials (%s)", async (username, password) => {
    const confirm = vi.fn();
    render(<ESignatureModal isOpen onClose={vi.fn()} onConfirm={confirm} />);
    fill(username, password);
    fireEvent.click(screen.getByRole("button", { name: "Sign & Confirm" }));
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(screen.getByText(/is required to complete the electronic signature/)).toBeTruthy();
  });

  it("starts blank and sends both entered credentials before confirming", async () => {
    const confirm = vi.fn();
    render(<ESignatureModal isOpen onClose={vi.fn()} onConfirm={confirm} />);
    expect((screen.getByLabelText(/^Username/) as HTMLInputElement).value).toBe("");
    fill(" admin ", "secret");
    fireEvent.click(screen.getByRole("button", { name: "Sign & Confirm" }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ username: "admin", signatureToken: "signed", reason: "Reviewed" })));
    expect(mocks.verify).toHaveBeenCalledWith({ username: "admin", password: "secret" });
    expect((screen.getByLabelText(/^Username/) as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText(/^Password/) as HTMLInputElement).value).toBe("");
  });

  it("does not confirm when the server rejects another signing user", async () => {
    mocks.verify.mockRejectedValue(new Error("Electronic signature must belong to the current user"));
    const confirm = vi.fn();
    render(<ESignatureModal isOpen onClose={vi.fn()} onConfirm={confirm} />);
    fill("another-user");
    fireEvent.click(screen.getByRole("button", { name: "Sign & Confirm" }));
    await screen.findByText("Enter the username of the currently signed-in account.");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("tells the signer how many tries are left before the account is locked, in the server's own words", async () => {
    const message = "Password is incorrect. You have 2 signing attempts remaining before your account is locked.";
    mocks.verify.mockRejectedValue({ response: { data: { message } } });
    const confirm = vi.fn();
    render(<ESignatureModal isOpen onClose={vi.fn()} onConfirm={confirm} />);
    fill("admin", "wrong");
    fireEvent.click(screen.getByRole("button", { name: "Sign & Confirm" }));
    await screen.findByText(message);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("shows the lockout itself when the wrong password was the one that locked the account", async () => {
    const message = "Account is locked after too many failed signing attempts. Please contact an administrator.";
    mocks.verify.mockRejectedValue({ response: { data: { message } } });
    render(<ESignatureModal isOpen onClose={vi.fn()} onConfirm={vi.fn()} />);
    fill("admin", "wrong");
    fireEvent.click(screen.getByRole("button", { name: "Sign & Confirm" }));
    await screen.findByText(message);
  });

  it("clears credentials when closed and reopened", async () => {
    const props = { onClose: vi.fn(), onConfirm: vi.fn() };
    const view = render(<ESignatureModal isOpen {...props} />);
    fill();
    view.rerender(<ESignatureModal isOpen={false} {...props} />);
    view.rerender(<ESignatureModal isOpen {...props} />);
    await waitFor(() => expect((screen.getByLabelText(/^Username/) as HTMLInputElement).value).toBe(""));
    expect((screen.getByLabelText(/^Password/) as HTMLInputElement).value).toBe("");
  });
});
