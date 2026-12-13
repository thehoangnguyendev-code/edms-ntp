import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MfaStatus, mfaMethodsOf } from "../MfaStatus";

describe("MfaStatus", () => {
  it("lists the methods that are on", () => {
    expect(mfaMethodsOf({ mfaEnabled: true, mfaEmailFallbackEnabled: false })).toEqual(["app"]);
    expect(mfaMethodsOf({ mfaEnabled: false, mfaEmailFallbackEnabled: true })).toEqual(["email"]);
    expect(mfaMethodsOf({ mfaEnabled: true, mfaEmailFallbackEnabled: true })).toEqual(["app", "email"]);
    expect(mfaMethodsOf({})).toEqual([]);
  });

  it("shows one badge per method", () => {
    render(<MfaStatus user={{ mfaEnabled: true, mfaEmailFallbackEnabled: true }} />);
    expect(screen.getByText("Authenticator App")).toBeInTheDocument();
    expect(screen.getByText("Email")).toBeInTheDocument();
  });

  it("says not enabled when neither method is on", () => {
    render(<MfaStatus user={{ mfaEnabled: false, mfaEmailFallbackEnabled: false }} />);
    expect(screen.getByText("Not enabled")).toBeInTheDocument();
  });

  it("marks an account where MFA is required but not set up", () => {
    render(<MfaStatus user={{ mfaEnabled: false, mfaEmailFallbackEnabled: true, mfaSetupRequired: true }} />);
    expect(screen.getByText("Required, not enrolled")).toBeInTheDocument();
    expect(screen.getByText("Email")).toBeInTheDocument();
  });
});
