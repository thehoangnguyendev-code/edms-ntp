import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const branding = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/branding/BrandLogo", () => ({
  BrandLogo: () => <img alt="logo" />,
  useBranding: () => branding.value,
}));
vi.mock("@/components/branding/AuthVideoBackground", () => ({ AuthVideoBackground: () => null }));
vi.mock("@/components/branding/loginLogoTransition", () => ({ captureLoginLogo: () => null, startLoginLogoTransition: vi.fn() }));
vi.mock("@/components/ui/loading/Loading", () => ({
  FullPageLoading: () => <div data-testid="page-overlay" />,
  ButtonLoading: ({ text }: { text: string }) => <span>{text}</span>,
}));

import { LoginView } from "@/features/auth/LoginView";

beforeEach(() => {
  window.matchMedia = ((query: string) => ({
    matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => cleanup());

const renderLogin = (onLogin = vi.fn().mockResolvedValue({ success: false, error: "Invalid username or password." })) => {
  render(<MemoryRouter><LoginView onLogin={onLogin} /></MemoryRouter>);
  return onLogin;
};

it("shows the split sign-in screen when the administrator chose SPLIT, and signing in still goes through onLogin", async () => {
  branding.value = { loginLayout: "SPLIT", systemFooterLeft: "© {year} Example. All rights reserved.", systemFooterRight: "" };
  const onLogin = renderLogin();

  expect(screen.getByRole("heading", { name: "Sign In To Your Account" })).toBeTruthy();
  expect(document.querySelector('[data-login-layout="SPLIT"]')).toBeTruthy();
  expect(screen.getByText(`© ${new Date().getFullYear()} Example. All rights reserved.`)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Forgot password" })).toBeTruthy();

  fireEvent.change(screen.getByLabelText("Email or Username"), { target: { value: "admin" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

  await waitFor(() => expect(onLogin).toHaveBeenCalledWith("admin", "secret1"));
});

it("keeps the classic screen when nothing was chosen or the value is unknown", () => {
  for (const loginLayout of [undefined, "CLASSIC", "something-else"]) {
    branding.value = { loginLayout };
    const { unmount } = render(<MemoryRouter><LoginView onLogin={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Sign In To Your Account" })).toBeTruthy();
    expect(document.querySelector('[data-login-layout="SPLIT"]')).toBeNull();
    unmount();
  }
});

it("shows the field error under the field in the split screen", async () => {
  branding.value = { loginLayout: "SPLIT" };
  renderLogin();

  fireEvent.click(screen.getByRole("button", { name: "Sign In" }));

  expect(await screen.findByText("Username or email is required")).toBeTruthy();
  expect(screen.getByText("Password is required")).toBeTruthy();
});

it.each(["SPLIT", "CLASSIC"])("while the server is checking, the %s button says so, the form is locked, and a slow answer gets a line", async (loginLayout) => {
  vi.useFakeTimers();
  try {
    branding.value = { loginLayout };
    renderLogin(vi.fn(() => new Promise<never>(() => undefined)));
    fireEvent.change(screen.getByLabelText("Email or Username"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "secret1" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sign In" })); });

    const button = screen.getByRole("button", { name: "Checking..." }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect((screen.getByLabelText("Password") as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByTestId("page-overlay")).toBeNull();
    expect(screen.queryByText("The system is still working, please wait.")).toBeNull();

    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(screen.getByText("The system is still working, please wait.")).toBeTruthy();
  } finally {
    vi.useRealTimers();
  }
});
