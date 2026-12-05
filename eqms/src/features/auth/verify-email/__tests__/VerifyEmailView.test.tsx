import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ verifyEmail: vi.fn() }));
vi.mock("@/api/auth", () => ({ authApi: api }));
vi.mock("@/components/branding/BrandLogo", () => ({ BrandLogo: () => <span>logo</span> }));
vi.mock("@/components/auth/AuthLanguageSwitch", () => ({ AuthLanguageSwitch: () => <span>languages</span> }));

import { VerifyEmailView } from "@/features/auth/verify-email/VerifyEmailView";

const open = (token: string) => render(<MemoryRouter initialEntries={[`/verify-email?token=${token}`]}><VerifyEmailView /></MemoryRouter>);

describe("the page of the verification e-mail (a page of its own)", () => {
  it("sends the link once, says the address is verified and names it", async () => {
    api.verifyEmail.mockReset().mockResolvedValue({ email: "person@example.local" });
    open("abc123");
    expect(await screen.findByText("E-mail Address Verified")).toBeTruthy();
    expect(screen.getByText("person@example.local")).toBeTruthy();
    expect(api.verifyEmail).toHaveBeenCalledTimes(1);
    expect(api.verifyEmail).toHaveBeenCalledWith("abc123");
    expect(screen.getByRole("link", { name: /Open EQMS/ }).getAttribute("href")).toBe("/login");
  });

  it("says why a link cannot be used and what to do", async () => {
    api.verifyEmail.mockReset().mockRejectedValue({ response: { data: { error: { code: "BAD_REQUEST", message: "The verification link is not valid or has expired" } } } });
    open("used");
    expect(await screen.findByText("Verification Link Unavailable")).toBeTruthy();
    expect(screen.getByRole("alert")).toHaveTextContent("The verification link is not valid or has expired");
    expect(screen.getByText("The link is valid for 24 hours only.")).toBeTruthy();
    // one way on: Personal Information needs a sign-in too
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/login"]);
  });

  it("does not call the server without a link", () => {
    api.verifyEmail.mockReset();
    render(<MemoryRouter initialEntries={["/verify-email"]}><VerifyEmailView /></MemoryRouter>);
    expect(screen.getByText("Verification Link Unavailable")).toBeTruthy();
    expect(api.verifyEmail).not.toHaveBeenCalled();
  });
});
