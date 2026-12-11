import React, { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button/Button";
import { ButtonLoading } from "@/components/ui/loading/Loading";
import { SlowSignInNote } from "./components/SlowSignInNote";
import { Checkbox } from "@/components/ui/checkbox/Checkbox";
import { cn } from "@/components/ui/utils";
import { resetViewportZoom, blurActiveInput } from "@/utils/viewport";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { captureLoginLogo, startLoginLogoTransition } from "@/components/branding/loginLogoTransition";
import { captureSplitScreen, startSplitReveal, type SplitSnapshot } from "@/components/branding/loginSplitReveal";
import { IconMailOpened, IconQrcode, IconRefresh } from "@tabler/icons-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useAuthUi } from "./useAuthUi";
import { AuthBackLink, AuthLayout, AuthTopBackButton } from "./components";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { OtpInput } from "@/components/ui/otp-input";
import { tr, trFormat } from "@/i18n";
import { localizeAuthMessage } from "@/lib/auth/authErrors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

// ============================================================================
// CONSTANTS & CONFIGURATION
// ============================================================================

const OTP_LENGTH = 6;
const RESEND_COOLDOWN = 60; // 60 seconds

// ============================================================================
// TYPES
// ============================================================================

interface TwoFactorViewProps {
  onVerify?: (payload: {
    code: string;
    method: 'email' | 'app';
    rememberDevice: boolean;
  }) => Promise<{ success: boolean; error?: string; passwordChangeRequired?: boolean }>;
  onResend?: (method: 'email') => Promise<{ success: boolean; error?: string; cooldownSeconds?: number }>;
  onBackToLogin?: () => void;
  email?: string; // Masked email address
  username?: string;
  availableMethods?: Array<'email' | 'app'>;
  rememberDeviceAllowed?: boolean;
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export const TwoFactorView: React.FC<TwoFactorViewProps> = ({
  onVerify,
  onResend,
  onBackToLogin,
  email = "a***n@eqms.com",
  username = "Unknown User",
  availableMethods = ['email', 'app'],
  rememberDeviceAllowed = true,
}) => {
  const ui = useAuthUi();
  // ========================================================================
  // STATE
  // ========================================================================

  const [method, setMethod] = useState<'email' | 'app' | null>(null);
  const [otp, setOtp] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Helper to mask email for privacy
  const maskEmail = (emailStr: string) => {
    if (!emailStr || !emailStr.includes("@")) return emailStr;
    const [name, domain] = emailStr.split("@");
    if (name.length <= 2) return `${name}***@${domain}`;
    return `${name[0]}***${name[name.length - 1]}@${domain}`;
  };
  const [error, setError] = useState("");
  const [errorModalOpen, setErrorModalOpen] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);
  const [resendTimer, setResendTimer] = useState(RESEND_COOLDOWN);
  const [canResend, setCanResend] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const prefersReducedMotion = useReducedMotion();

  const swapTransition = prefersReducedMotion
    ? { duration: 0 }
    : { duration: 0.2, ease: "easeOut" as const };

  const otpRef = useRef<HTMLDivElement>(null);
  const emailMethodInitiatedRef = useRef(false);

  const requestEmailCode = useCallback(async () => {
    if (!onResend || isSendingEmail) {
      return;
    }

    setIsSendingEmail(true);
    setCanResend(false);
    setError("");

    try {
      const result = await onResend('email');
      if (!result.success) {
        setResendTimer(0);
        setCanResend(true);
        setError(result.error || 'Unable to send email verification code.');
        setErrorModalOpen(true);
        return;
      }

      setResendTimer(result.cooldownSeconds ?? RESEND_COOLDOWN);
    } catch {
      setResendTimer(0);
      setCanResend(true);
      setError('Unable to send email verification code. Please try again.');
      setErrorModalOpen(true);
    } finally {
      setIsSendingEmail(false);
    }
  }, [isSendingEmail, onResend]);

  // ========================================================================
  // EFFECTS
  // ========================================================================

  // Resend timer
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (resendTimer > 0) {
      interval = setInterval(() => {
        setResendTimer((prev) => prev - 1);
      }, 1000);
    } else {
      setCanResend(true);
    }
    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [resendTimer]);

  useEffect(() => {
    if (method !== 'email') {
      emailMethodInitiatedRef.current = false;
      return;
    }

    if (emailMethodInitiatedRef.current) {
      return;
    }

    emailMethodInitiatedRef.current = true;
    void requestEmailCode();
  }, [method, requestEmailCode]);

  // ========================================================================
  // EVENT HANDLERS
  // ========================================================================

  const handleResend = useCallback(async () => {
    if (!canResend || isSendingEmail) return;
    await requestEmailCode();
  }, [canResend, isSendingEmail, requestEmailCode]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const code = otp;

      if (code.length < OTP_LENGTH) {
        setError("Please enter all 6 digits");
        setErrorModalOpen(true);
        return;
      }

      if (!method) {
        setError("Please choose a verification method first");
        setErrorModalOpen(true);
        return;
      }

      if (!onVerify) {
        setError("Verification handler is not configured");
        return;
      }

      setIsLoading(true);
      setError("");

      // Submit the OTP to the backend for verification
      const logo = captureLoginLogo();
      let split: SplitSnapshot | null = null;
      const takeSplit = window.setTimeout(() => { split = captureSplitScreen(); }, 80);
      const result = await onVerify({
        code,
        method,
        rememberDevice,
      }).finally(() => window.clearTimeout(takeSplit));

      setIsLoading(false);

      if (result.success) {
        split ??= captureSplitScreen();
        if (split) startSplitReveal(split, tr("Sign-in successful"));
        else startLoginLogoTransition(logo);
        setIsSuccess(true);
        blurActiveInput();
        resetViewportZoom();
        return;
      }

      setError(result.error || "Invalid verification code. Please try again.");
      setErrorModalOpen(true);
      setOtp("");
      otpRef.current?.querySelector("input")?.focus();
    },
    [method, onVerify, otp, rememberDevice]
  );

  const emailMethodEnabled = availableMethods.includes('email');
  const appMethodEnabled = availableMethods.includes('app');

  // ========================================================================
  // RENDER
  // ========================================================================

  return (
    <>
      <AlertModal
        isOpen={errorModalOpen}
        onClose={() => setErrorModalOpen(false)}
        type="error"
        title={tr("Verification Failed")}
        description={localizeAuthMessage(error)}
        confirmText="Close"
      />

      <AuthLayout
        left={
          <div className={ui.formColumn}>
            <AuthTopBackButton onClick={onBackToLogin} label={tr("Back to Sign In")} disabled={isLoading} />
            <div className={ui.brand}>
              <div data-login-logo><BrandLogo className="h-8 w-auto object-contain sm:h-9" /></div>
            </div>

            <div className="flex flex-col justify-start">
              <AnimatePresence mode="wait" initial={false}>
                {!method ? (
                  <motion.div
                    key="selection"
                    initial={prefersReducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: 16 }}
                    transition={swapTransition}
                    className="space-y-6 sm:space-y-5"
                  >
                    <div className={ui.headerArea}>
                      <div className={ui.headingBlock}>
                        <h1 className={ui.pageTitle}>{tr("Verify Your Identity")}</h1>
                        <p className={ui.description}>
                          {tr("Select a verification method for account")} <span className="font-semibold text-slate-700">{username}</span>.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-4 sm:space-y-3">
                      <button
                        type="button"
                        onClick={() => setMethod("email")}
                        disabled={!emailMethodEnabled}
                        className={`group flex w-full items-center justify-between rounded-xl border border-slate-300 bg-white p-2.5 text-left transition-colors ${ui.choiceCard} sm:p-4`}
                      >
                        <div className="flex items-center gap-2 sm:gap-3">
                          <span className="text-slate-600">
                            <IconMailOpened size={26} stroke={1.5} className="h-[26px] w-[26px] sm:h-[30px] sm:w-[30px]" />
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-slate-900 sm:text-sm">{tr("Email Authentication")}</p>
                            <p className="text-xs text-slate-500">{trFormat("Receive the code at {email}", { email })}</p>
                          </div>
                        </div>
                        {!emailMethodEnabled && <span className="text-xs font-medium text-slate-400">{tr("Unavailable")}</span>}
                      </button>

                      <button
                        type="button"
                        onClick={() => setMethod("app")}
                        disabled={!appMethodEnabled}
                        className={`group flex w-full items-center justify-between rounded-xl border border-slate-300 bg-white p-2.5 text-left transition-colors ${ui.choiceCard} sm:p-4`}
                      >
                        <div className="flex items-center gap-2 sm:gap-3">
                          <span className="text-slate-600">
                            <IconQrcode size={26} stroke={1.5} className="h-[26px] w-[26px] sm:h-[30px] sm:w-[30px]" />
                          </span>
                          <div>
                            <p className="text-xs font-semibold text-slate-900 sm:text-sm">{tr("Authenticator App")}</p>
                            <p className="text-xs text-slate-500">{tr("Use code from your authenticator app")}</p>
                          </div>
                        </div>
                        {!appMethodEnabled && <span className="text-xs font-medium text-slate-400">{tr("Unavailable")}</span>}
                      </button>
                    </div>

                    <div className="hidden sm:block">
                      <AuthBackLink onClick={onBackToLogin} label={tr("Back to Sign In")} />
                    </div>
                  </motion.div>
                ) : (
                  <motion.form
                    key="otp-form"
                    initial={prefersReducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: -16 }}
                    transition={swapTransition}
                    onSubmit={handleSubmit}
                    className={`${ui.formStack} flex flex-col justify-start sm:justify-center`}
                  >
                    <div className={cn(ui.headerArea, "mb-1 sm:mb-1")}>
                      <div className={ui.headingBlock}>
                        <h1 className={ui.pageTitle}>{tr("Enter Verification Code")}</h1>
                        <p className={ui.description}>
                          {method === "email" ? (
                            <>
                              {tr("Enter the 6-digit code sent to")} <span className="font-semibold text-slate-700">{maskEmail(email)}</span>.
                            </>
                          ) : (
                            <>{tr("Enter the 6-digit code from your authenticator app.")}</>
                          )}
                        </p>
                      </div>
                    </div>

                    {error && (
                      <WarningBanner variant="error" role="alert" aria-live="assertive">
                        {localizeAuthMessage(error)}
                      </WarningBanner>
                    )}

                    {/* The code is checked only when the person presses "Verify Account": the input has no onComplete on purpose. */}
                    <div ref={otpRef} className="flex justify-center">
                      <OtpInput
                        length={OTP_LENGTH}
                        size="md"
                        value={otp}
                        onChange={(value) => { setOtp(value); setError(""); }}
                        status={isSuccess ? "success" : error ? "error" : "idle"}
                        disabled={isLoading}
                        autoFocus
                        aria-label={tr("Verification code")}
                        slotClassName={`max-[399px]:size-10 ${ui.otpRing}`}
                      />
                    </div>

                    {/* one block, so the empty note adds no gap to the form */}
                    <div>
                      <Button
                        type="submit"
                        data-sign-in=""
                        className={cn(ui.submitButton, "mt-4")}
                        disabled={isLoading || otp.length < OTP_LENGTH}
                      >
                        {isLoading ? <ButtonLoading text="Checking..." light /> : tr("Verify Account")}
                      </Button>
                      <SlowSignInNote busy={isLoading} />
                    </div>

                    <Checkbox
                      id="rememberDevice"
                      checked={rememberDevice}
                      onChange={setRememberDevice}
                      label={rememberDeviceAllowed ? tr("Remember this device for 8 hours") : tr("Remember this device disabled by policy")}
                      labelClassName="text-xs text-slate-600 sm:text-sm"
                      disabled={isLoading || !rememberDeviceAllowed}
                    />

                    <div className="flex flex-col items-start gap-2 pt-0.5 sm:gap-3 sm:pt-1">
                      {method === "email" && (
                        <button
                          type="button"
                          onClick={handleResend}
                          disabled={!canResend || isLoading || isSendingEmail}
                          className={cn(
                            "flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors sm:text-sm",
                            canResend && !isSendingEmail ? ui.accentLink : "cursor-not-allowed text-slate-500"
                          )}
                        >
                          <IconRefresh
                            size={16}
                            className={cn(isSendingEmail ? "animate-spin opacity-80" : "opacity-100")}
                            style={isSendingEmail ? { animationDuration: "1s" } : {}}
                          />
                          {isSendingEmail ? tr("Sending code...") : canResend ? tr("Resend Code") : trFormat("Resend in {seconds}s", { seconds: resendTimer })}
                        </button>
                      )}

                      <AuthBackLink
                        onClick={() => {
                          setMethod(null);
                          setOtp("");
                          setError("");
                        }}
                        label={tr("Change verification method")}
                        disabled={isLoading}
                      />
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </div>
          </div>
        }
      />
    </>
  );
};
