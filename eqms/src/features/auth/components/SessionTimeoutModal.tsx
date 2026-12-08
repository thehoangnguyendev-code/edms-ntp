import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence, MotionConfig, useReducedMotion } from "framer-motion";
import { OtpInput } from "@/components/ui/otp-input";
import { Eye, EyeOff } from "lucide-react";
import { IconArrowBigUpFilled } from "@tabler/icons-react";
import { Button } from "@/components/ui/button/Button";
import { ButtonLoading, FullPageLoading } from "@/components/ui/loading/Loading";
import { authApi, type AuthResponse, type LoginChallengeResponse, type MfaMethod } from "@/api/auth";
import { settingsApi } from "@/api/settings";
import { ROUTES } from "@/config/routes";
import { secureStorage } from "@/utils/security";
import { authTokenStore } from "@/lib/authTokenStore";

import { useAuth } from "@/contexts/AuthContext";
import { SECURITY_CONFIG_STORAGE_KEY } from "@/config/security";
import { tr, trPlural, getCatalogLanguage, trFormat } from "@/i18n";
import { authErrorEnglish, localizeAuthMessage } from "@/lib/auth/authErrors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

const SESSION_LOCKED_EVENT = "eqms:session-locked";
const SESSION_UNLOCKED_EVENT = "eqms:session-unlocked";
const DEFAULT_TIMEOUT_MINUTES = 30;
const OTP_LENGTH = 6;
const RESEND_COOLDOWN_SECONDS = 60;

const readTimeoutMinutes = (value: unknown) => {
  const minutes = Number(value);
  if (Number.isFinite(minutes) && minutes >= 1 && minutes <= 1440) {
    return minutes;
  }
  return DEFAULT_TIMEOUT_MINUTES;
};

/** Follows the height of what is inside, so a step of a different size does not make the dialog jump. */
const SmoothHeight: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  // "auto" until the browser can measure; where it cannot (no ResizeObserver) it simply stays "auto"
  const [height, setHeight] = useState<number | "auto">("auto");
  useEffect(() => {
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  const reduceMotion = useReducedMotion();
  // the small margin and padding keep the focus rings from being cut off
  return (
    <motion.div className="-m-1 overflow-hidden" initial={false} animate={{ height }} transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}>
      <div ref={setElement} className="p-1">{children}</div>
    </motion.div>
  );
};

interface SessionTimeoutModalProps {
  isAuthenticated: boolean;
  username?: string | null;
  logout: () => Promise<void>;
}

export const SessionTimeoutModal: React.FC<SessionTimeoutModalProps> = ({
  isAuthenticated,
  username,
  logout,
}) => {
  const navigate = useNavigate();
  const { user, updateUser } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [timeoutMinutes, setTimeoutMinutes] = useState(DEFAULT_TIMEOUT_MINUTES);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [error, setError] = useState("");
  // Second step: the password was right and the account uses a second factor, so the session stays locked until the code is given.
  const [challenge, setChallenge] = useState<LoginChallengeResponse | null>(null);
  const [method, setMethod] = useState<MfaMethod | null>(null);
  const [code, setCode] = useState("");
  const [emailSent, setEmailSent] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  const codeRef = useRef<HTMLDivElement>(null);
  // a refused code is cleared: back to the first box once the boxes can be used again
  useEffect(() => {
    if (!isLoading && method && !code) codeRef.current?.querySelector("input")?.focus();
  }, [isLoading]);

  const timeoutLabel = useMemo(() => trPlural(timeoutMinutes, "{count} minute", "{count} minutes"), [timeoutMinutes, getCatalogLanguage()]);

  const loadSecurityConfig = async () => {
    try {
      const raw = localStorage.getItem(SECURITY_CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const val = Number(parsed?.security?.sessionTimeoutMinutes);
        if (Number.isFinite(val) && val >= 1 && val <= 1440) {
          setTimeoutMinutes(val);
          return;
        }
      }
    } catch {
      // ignore
    }

    try {
      const config = await settingsApi.getSecurityConfiguration();
      setTimeoutMinutes(readTimeoutMinutes(config.sessionTimeoutMinutes));
    } catch {
      setTimeoutMinutes(DEFAULT_TIMEOUT_MINUTES);
    }
  };

  useEffect(() => {
    void loadSecurityConfig();
  }, []);

  useEffect(() => {
    const handleLocked = () => {
      setChallenge(null);
      setMethod(null);
      setCode("");
      setEmailSent(false);
      setResendIn(0);
      setPassword("");
      setError("");
      setShowPassword(false);
      setIsCapsLockOn(false);
      setIsLoading(false);
      setIsLoggingOut(false);
      setIsOpen(true);
    };

    const handleUnlocked = () => {
      setChallenge(null);
      setMethod(null);
      setCode("");
      setEmailSent(false);
      setResendIn(0);
      setIsOpen(false);
      setPassword("");
      setError("");
      setShowPassword(false);
      setIsCapsLockOn(false);
      setIsLoading(false);
      setIsLoggingOut(false);
    };

    const handleConfigUpdated = () => {
      void loadSecurityConfig();
    };

    window.addEventListener(SESSION_LOCKED_EVENT, handleLocked);
    window.addEventListener(SESSION_UNLOCKED_EVENT, handleUnlocked);
    window.addEventListener("eqms:security-config-updated", handleConfigUpdated);

    return () => {
      window.removeEventListener(SESSION_LOCKED_EVENT, handleLocked);
      window.removeEventListener(SESSION_UNLOCKED_EVENT, handleUnlocked);
      window.removeEventListener("eqms:security-config-updated", handleConfigUpdated);
    };
  }, []);

  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const timer = window.setTimeout(() => setResendIn((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  // the English sentence (the locking check below reads it), shown in the language of the screen; never a code or "Request failed ..."
  const errorMessageOf = (err: unknown, fallback: string) => authErrorEnglish(err, fallback);

  /** The account was locked by the failed attempts: the session has ended on the server, so the person goes back to the sign-in page. */
  const leaveWhenLocked = (message: string) => {
    if (message.toLowerCase().includes("account is locked")) {
      window.setTimeout(redirectToLogin, 2500);
    }
  };

  const unlockWith = (response: AuthResponse) => {
    if (response?.accessToken) {
      authTokenStore.set(response.accessToken);
      secureStorage.setItem("authToken", response.accessToken);
    }
    if (response?.refreshToken) {
      secureStorage.setItem("refreshToken", response.refreshToken);
    }
    // Re-authentication issues a fresh session representation. Keep the
    // existing route/layout mounted and refresh the in-memory user context;
    // treating this as a new login would unnecessarily redirect to /login.
    if (response?.user) {
      updateUser(response.user);
    }
    window.dispatchEvent(new Event(SESSION_UNLOCKED_EVENT));
    setIsOpen(false);
    setPassword("");
    setChallenge(null);
    setMethod(null);
    setCode("");
    setError("");
    setShowPassword(false);
    setIsCapsLockOn(false);
  };

  const sendEmailCode = async (token: string) => {
    setError("");
    try {
      const result = await authApi.sendEmailOtp({ mfaToken: token });
      setEmailSent(true);
      setResendIn(result.cooldownSeconds ?? RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      setError(errorMessageOf(err, "The code could not be sent. Please try again."));
    }
  };

  const chooseMethod = (next: MfaMethod, token: string) => {
    setMethod(next);
    setCode("");
    setError("");
    if (next === "email") void sendEmailCode(token);
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!challenge || !method || code.length !== OTP_LENGTH) return;
    setIsLoading(true);
    setError("");
    try {
      unlockWith(await authApi.reauthenticateMfa({ mfaToken: challenge.mfaToken, otp: code, method }));
    } catch (err) {
      const message = errorMessageOf(err, "The verification code is incorrect. Please try again.");
      setCode("");
      setError(message);
      leaveWhenLocked(message);
    } finally {
      setIsLoading(false);
    }
  };

  const backToPassword = () => {
    setChallenge(null);
    setMethod(null);
    setCode("");
    setEmailSent(false);
    setResendIn(0);
    setPassword("");
    setError("");
  };

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      window.dispatchEvent(new Event(SESSION_UNLOCKED_EVENT));
      navigate(ROUTES.LOGIN, { replace: true });
    }
  };

  const redirectToLogin = () => {
    secureStorage.removeItem("authToken");
    secureStorage.removeItem("refreshToken");
    secureStorage.removeItem("user");
    authTokenStore.clear();
    secureStorage.removeItem("mfaToken");
    secureStorage.removeItem("trustedDeviceToken");
    window.dispatchEvent(new Event(SESSION_UNLOCKED_EVENT));
    navigate(ROUTES.LOGIN, { replace: true });
  };

  const handleCapsLockCheck = (event: React.KeyboardEvent<HTMLInputElement>) => {
    setIsCapsLockOn(event.getModifierState("CapsLock"));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError("Password is required");
      return;
    }

    setIsLoading(true);
    setError("");

    try {
      const response = await authApi.reauthenticate({ password });
      if ("mfaRequired" in response && response.mfaRequired) {
        // The password was right; the code is the second step. The password is not kept.
        setPassword("");
        setChallenge(response);
        const methods = response.availableMethods;
        if (methods.length === 1) chooseMethod(methods[0], response.mfaToken);
        return;
      }
      unlockWith(response as AuthResponse);
    } catch (err) {
      const httpStatus = typeof err === "object" && err && "response" in err
        ? (err as any).response?.status
        : undefined;
      const responseMessage = typeof err === "object" && err && "response" in err
        ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (err as any).response?.data?.message || (err as any).response?.data?.error?.message
        : undefined;
      const message = authErrorEnglish(err, "Incorrect password. Please try again.");

      // Keep the locked session modal open for invalid credentials so the user
      // can retry without losing the page they were working on. The server
      // records failed re-authentication attempts; Sign Out remains available
      // when the user explicitly wants to leave the session.
      const normalizedMessage = message.toLowerCase();
      const invalidCredentials =
        httpStatus === 401 ||
        httpStatus === 403 ||
        normalizedMessage.includes("incorrect password") ||
        normalizedMessage.includes("invalid password") ||
        normalizedMessage.includes("authentication failed");
      if (invalidCredentials) {
        setError(responseMessage || "Password is incorrect. Please try again.");
        leaveWhenLocked(responseMessage || "");
        return;
      }

      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isAuthenticated && !isOpen) {
    return null;
  }

  const modalContent = (
    <MotionConfig reducedMotion="user">
    <AnimatePresence>
      {isOpen && isAuthenticated && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 overflow-hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-slate-900/80 backdrop-blur-xl"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative w-full max-w-md overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-slate-900/5"
          >
            <div className="flex flex-col items-center border-b border-slate-100 p-5 text-center">
              <h2 className="text-md md:text-lg font-semibold text-slate-900">{tr("Session Expired")}</h2>
              <p className="mt-1 text-xs md:text-sm text-slate-500">
                {tr("Required to provide Auth information")}
              </p>
            </div>

            <form onSubmit={challenge ? handleVerifyCode : handleSubmit} className="p-4 md:p-5 pt-6">
              <div className="mb-6 rounded-lg bg-emerald-50 p-4">
                <p className="text-sm text-emerald-800">
                  {tr("Locked user:")} <span className="font-bold">{user?.fullName || user?.username || username || tr("Unknown")}</span>
                </p>
                <p className="text-xs text-emerald-700 mt-1">
                  {tr("Configured system timeout:")} <span className="font-semibold">{timeoutLabel}</span>
                </p>
              </div>

              {error && (
                <WarningBanner variant="error" className="mb-4">
                  {localizeAuthMessage(error)}
                </WarningBanner>
              )}

              <SmoothHeight>
              <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={challenge ? (method ? "code" : "method") : "password"}
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.15, ease: "easeOut" }}
              >
              {challenge ? (
                <div className="space-y-4" data-testid="reauth-code-step">
                  {!method ? (
                    <div className="space-y-2">
                      <p className="text-sm font-medium text-slate-700">{tr("Choose how to receive your verification code")}</p>
                      {challenge.availableMethods.map((option) => (
                        <Button key={option} type="button" variant="outline" className="w-full justify-start" onClick={() => chooseMethod(option, challenge.mfaToken)}>
                          {option === "app" ? tr("Authenticator app") : challenge.maskedEmail ? trFormat("Email code to {email}", { email: challenge.maskedEmail }) : tr("Email code")}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <div>
                      <p className="mb-2 text-sm font-medium text-slate-700 capitalize">
                        {tr("Verification code")}
                      </p>
                      <div ref={codeRef} className="flex justify-center">
                        <OtpInput
                          length={OTP_LENGTH}
                          size="md"
                          value={code}
                          onChange={(value) => { setCode(value); setError(""); }}
                          status={error && !isLoading ? "error" : "idle"}
                          disabled={isLoading}
                          autoFocus
                          aria-label={tr("Verification code")}
                          slotClassName="max-[399px]:size-10 focus-visible:ring-emerald-600/60"
                        />
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500">
                        {method === "app"
                          ? tr("Enter the 6-digit code from your authenticator app.")
                          : emailSent
                            ? challenge.maskedEmail
                              ? trFormat("A code was sent to {email}. It is valid for a few minutes.", { email: challenge.maskedEmail })
                              : tr("A code was sent. It is valid for a few minutes.")
                            : tr("Sending the code…")}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                        {method === "email" && (
                          <button type="button" className="font-medium text-emerald-700 disabled:text-slate-400" disabled={resendIn > 0} onClick={() => void sendEmailCode(challenge.mfaToken)}>
                            {resendIn > 0 ? trFormat("Send again in {seconds}s", { seconds: resendIn }) : tr("Send the code again")}
                          </button>
                        )}
                        {challenge.availableMethods.length > 1 && (
                          <button type="button" className="font-medium text-emerald-700" onClick={() => { setMethod(null); setCode(""); setError(""); }}>
                            {tr("Use another method")}
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-3 pt-2">
                    <Button type="button" variant="outline" className="flex-1" onClick={handleLogout} disabled={isLoading || isLoggingOut}>
                      {tr("Sign Out")}
                    </Button>
                    <Button type="submit" variant="default" className="flex-1" disabled={isLoading || !method || code.length !== OTP_LENGTH}>
                      {isLoading ? <ButtonLoading text="Verifying..." light /> : tr("Unlock")}
                    </Button>
                  </div>
                  <button type="button" className="w-full text-center text-xs font-medium text-slate-500 hover:text-slate-700" onClick={backToPassword} disabled={isLoading}>
                    {tr("Back to password")}
                  </button>
                </div>
              ) : (
              <div className="space-y-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-700 capitalize">
                    {tr("Password")}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError("");
                      }}
                      onKeyDown={handleCapsLockCheck}
                      onKeyUp={handleCapsLockCheck}
                      className="auth-input w-full rounded-xl border border-slate-300 px-3 py-3 pr-20 text-base outline-none md:text-sm transition-all focus:border-emerald-600 focus:ring-1 focus:ring-emerald-600"
                      placeholder={tr("Enter your password")}
                      autoFocus
                    />
                    <div className="absolute inset-y-0 right-0 flex items-center pr-1">
                      {isCapsLockOn && (
                        <div className="mr-2 rounded-md border border-emerald-100 bg-emerald-50 p-1" title={tr("Caps Lock is ON")}>
                          <IconArrowBigUpFilled className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowPassword((current) => !current)}
                        className="flex size-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-slate-600 focus:outline-none focus:text-slate-700"
                        aria-label={showPassword ? tr("Hide password") : tr("Show password")}
                        tabIndex={-1}
                      >
                        {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={handleLogout}
                    disabled={isLoading || isLoggingOut}
                  >
                    {tr("Sign Out")}
                  </Button>
                  <Button
                    type="submit"
                    variant="default"
                    className="flex-1"
                    disabled={isLoading || !password.trim()}
                  >
                    {isLoading ? <ButtonLoading text="Verifying..." light /> : tr("Unlock")}
                  </Button>
                </div>
              </div>
              )}
              </motion.div>
              </AnimatePresence>
              </SmoothHeight>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    </MotionConfig>
  );

  return (
    <>
      {isLoggingOut && <FullPageLoading text="Signing out..." />}
      {createPortal(modalContent, document.body)}
    </>
  );
};
