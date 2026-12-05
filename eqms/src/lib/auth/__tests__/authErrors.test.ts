import { afterEach, describe, expect, it } from "vitest";
import { setCatalogLanguage } from "@/i18n";
import { authErrorEnglish, authErrorMessage, localizeAuthMessage } from "@/lib/auth/authErrors";

const api = (status: number, data: unknown, headers: Record<string, unknown> = {}) => ({ message: `Request failed with status code ${status}`, response: { status, data, headers } });

afterEach(() => setCatalogLanguage("en"));

describe("errors of the sign-in screens are sentences, never codes (DEC-UI-2026-12-03-02)", () => {
  it("turns codes, transport texts and bare statuses into sentences", () => {
    expect(authErrorEnglish(api(503, { error: { code: "MAINTENANCE_MODE", message: "MAINTENANCE_MODE" } }), "x")).toBe("The system is under maintenance. Please try again later.");
    expect(authErrorEnglish(api(429, { code: "RATE_LIMITED", message: "Too many requests. Please try again later." }, { "retry-after": "540" }), "x")).toBe("Too many attempts. Please wait 9 minutes and try again.");
    expect(authErrorEnglish({ message: "Network Error", code: "ERR_NETWORK" }, "x")).toBe("Cannot reach the server. Check your connection and try again.");
    expect(authErrorEnglish(api(500, {}), "x")).toBe("Something went wrong on the server. Please try again in a moment.");
    expect(authErrorEnglish(api(401, { error: { code: "UNAUTHORIZED" } }), "Unable to sign in. Please try again.")).toBe("Unable to sign in. Please try again.");
    expect(authErrorEnglish(api(400, { error: { message: "MFA challenge expired" } }), "x")).toBe("The sign-in step has expired. Please sign in again.");
    expect(authErrorEnglish("SESSION_REVOKED", "x")).toBe("Your session has been signed out. Please sign in again.");
  });

  it("keeps the server's sentence in English, for the screen to choose its title", () => {
    expect(authErrorEnglish(api(401, { error: { message: "Account is locked. Please contact administrator." } }), "x")).toBe("Your account is locked. Please contact an administrator.");
    expect(authErrorEnglish(api(401, { error: { message: "Username or email not found" } }), "x")).toBe("Username or email not found");
  });

  it("says every sentence in Vietnamese, also the ones with a number", () => {
    setCatalogLanguage("vi");
    expect(localizeAuthMessage("Password is incorrect. You have 3 login attempts remaining before your account is locked.")).toBe("Mật khẩu không đúng. Bạn còn 3 lần thử trước khi tài khoản bị khoá.");
    expect(localizeAuthMessage("Verification code is incorrect. You have 1 login attempt remaining before your account is locked.")).toBe("Mã xác minh không đúng. Bạn còn 1 lần thử trước khi tài khoản bị khoá.");
    expect(localizeAuthMessage("You cannot reuse any of your last 5 passwords")).toBe("Bạn không được dùng lại 5 mật khẩu gần nhất");
    expect(authErrorMessage(api(503, { error: { code: "MAINTENANCE_MODE", message: "MAINTENANCE_MODE" } }), "x")).toBe("Hệ thống đang bảo trì. Vui lòng thử lại sau.");
    expect(authErrorMessage(api(401, { error: { message: "Username or email not found" } }), "x")).toBe("Không tìm thấy tên đăng nhập hoặc email");
    expect(authErrorMessage(api(429, {}, { "retry-after": "60" }), "x")).toBe("Thử quá nhiều lần. Vui lòng chờ 1 phút rồi thử lại.");
  });
});
