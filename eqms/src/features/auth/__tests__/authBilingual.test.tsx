import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { OtpInput } from "@/components/ui/otp-input";
import { setCatalogLanguage } from "@/i18n/catalog";
import { localizeAuthMessage } from "@/lib/auth/authErrors";

afterEach(cleanup);

describe("authentication screens in both languages", () => {
  it("names each box of a code in the language of the screen", () => {
    render(<OtpInput value="" onChange={() => undefined} />);
    expect(screen.getByLabelText("Digit 1 of 6")).toBeTruthy();
    cleanup();
    setCatalogLanguage("vi");
    render(<OtpInput value="" onChange={() => undefined} />);
    expect(screen.getByLabelText("Chữ số 6 trên 6")).toBeTruthy();
  });

  it("translates the too-short password message of the forced change", () => {
    setCatalogLanguage("vi");
    expect(localizeAuthMessage("Password must be at least 12 characters long")).toBe("Mật khẩu phải có ít nhất 12 ký tự");
  });
});
