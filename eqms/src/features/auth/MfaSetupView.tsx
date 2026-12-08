import React, { useEffect, useRef, useState } from "react";
import { IconCopy, IconCheck, IconMailOpened, IconQrcode, IconRefresh, IconShieldCheck, IconRosetteDiscountCheck, IconDeviceMobile } from "@tabler/icons-react";
import { Smartphone } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button/Button";
import { ButtonLoading, FullPageLoading } from "@/components/ui/loading/Loading";
import { OtpInput } from "@/components/ui/otp-input";
import { cn } from "@/components/ui/utils";
import { useAuthUi } from "./useAuthUi";
import { AuthBackLink, AuthLayout } from "./components";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { authApi } from "@/api/auth";
import { useAuth } from "@/contexts/AuthContext";
import { tr } from "@/i18n";
import { authErrorEnglish, localizeAuthMessage } from "@/lib/auth/authErrors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

type MfaMethod = "email" | "app";
type SetupStep = "selection" | "config" | "success";

interface MfaSetupViewProps {
  onComplete?: () => void;
  onBackToLogin?: () => void;
  email?: string;
}

export const MfaSetupView: React.FC<MfaSetupViewProps> = ({
  onComplete,
  onBackToLogin,
  email,
}) => {
  const ui = useAuthUi();
  const { updateUser } = useAuth();
  const [step, setStep] = useState<SetupStep>("selection");
  const [method, setMethod] = useState<MfaMethod | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [setupData, setSetupData] = useState<{ secret: string; qrCodeUrl: string; method: string } | null>(null);
  const [otp, setOtp] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  const codeRef = useRef<HTMLDivElement>(null);

  // No address on the account: a dash, never a made-up address.
  const maskEmail = (emailStr?: string) => {
    if (!emailStr || !emailStr.includes("@")) return emailStr || "—";
    const [name, domain] = emailStr.split("@");
    if (name.length <= 2) return `${name}***@${domain}`;
    return `${name[0]}***${name[name.length - 1]}@${domain}`;
  };

  // the first box of the code: once the step has arrived on screen, and again when the boxes can be used (after loading or a refused code)
  const focusCode = () => codeRef.current?.querySelector("input")?.focus();
  useEffect(() => {
    if (step !== "config" || isLoading) return;
    const timer = setTimeout(focusCode, 250);
    return () => clearTimeout(timer);
  }, [step, isLoading]);

  const handleMethodSelect = async (selectedMethod: MfaMethod) => {
    setMethod(selectedMethod);
    setError("");
    setOtp("");
    setStep("config");
    setIsLoading(true);
    try {
      const response = await authApi.setupMFA(selectedMethod);
      setSetupData({ ...response, method: selectedMethod });
    } catch (err) {
      // the reason the server gives (axios only says "Request failed with status code ...")
      setError(authErrorEnglish(err, "Unable to initialize MFA setup."));
    } finally {
      setIsLoading(false);
    }
  };

  const verifySetup = async () => {
    const code = otp;
    if (code.length < 6) {
      setError("Please enter the full 6-digit verification code.");
      return;
    }

    setIsLoading(true);
    setIsVerifying(true);
    setError("");
    try {
      await authApi.enableMFA({ otp: code, method: method ?? "app" });
      const updatedUser = await authApi.getCurrentUser();
      updateUser(updatedUser);
      setConfirmed(true);
      setStep("success");
    } catch (err) {
      // a wrong code keeps the person on this screen (the server answers 400, not 401)
      setError(authErrorEnglish(err, "Invalid verification code. Please try again."));
      setOtp("");
    } finally {
      setIsVerifying(false);
      setIsLoading(false);
    }
  };

  const handleCopyCode = async () => {
    const textToCopy = setupData?.secret || "";
    if (!textToCopy) return;

    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      const textArea = document.createElement("textarea");
      textArea.value = textToCopy;
      textArea.style.position = "fixed";
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const renderSelection = () => (
    <motion.div
      key="selection"
      initial={prefersReducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: -20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={prefersReducedMotion ? { opacity: 1, x: 0 } : { opacity: 0, x: 20 }}
      className="space-y-6"
    >
      <div className={ui.headerArea}>
        <div className={ui.headingBlock}>
          <h1 className={ui.pageTitle}>{tr("Multi-Factor Setup")}</h1>
          <p className={ui.description}>
            {tr("Choose how you would like to receive your secure login verification codes.")}
          </p>
        </div>
      </div>

      <div className="space-y-4 sm:space-y-3">
        <button
          type="button"
          onClick={() => handleMethodSelect("email")}
          className={`group flex w-full items-center justify-between rounded-xl border border-slate-300 bg-white p-2.5 text-left transition-colors ${ui.choiceCard} sm:p-4`}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-slate-600"><IconMailOpened size={26} stroke={1.5} /></span>
            <div>
              <p className="text-xs font-semibold text-slate-900 sm:text-sm">{tr("Email Authentication")}</p>
              <p className="text-xs text-slate-500">{tr("Receive codes at")} <span className="font-semibold text-slate-700">{email || "—"}</span></p>
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleMethodSelect("app")}
          className={`group flex w-full items-center justify-between rounded-xl border border-slate-300 bg-white p-2.5 text-left transition-colors ${ui.choiceCard} sm:p-4`}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-slate-600"><IconQrcode size={26} stroke={1.5} /></span>
            <div>
              <p className="text-xs font-semibold text-slate-900 sm:text-sm">{tr("Authenticator App")}</p>
              <p className="text-xs text-slate-500">{tr("Google Authenticator, Microsoft, Authy, etc.")}</p>
            </div>
          </div>
        </button>
      </div>

    </motion.div>
  );

  const renderConfig = () => (
    <motion.div
      key="config"
      initial={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 1.04 }}
      onAnimationComplete={focusCode}
      className="space-y-4 sm:space-y-6"
    >
      <div className={cn(ui.headerArea, "mb-1 sm:mb-1")}>
        <div className={ui.headingBlock}>
          <h1 className={ui.pageTitle}>{method === "app" ? tr("Scan QR Code") : tr("Verify Email")}</h1>
          <p className={ui.description}>
            {method === "app" ? (
              tr("Open your authenticator app and scan the code below.")
            ) : (
              <span className="sm:whitespace-nowrap">
                {tr("We've prepared a code for")} <span className="font-semibold text-slate-700">{maskEmail(email)}</span>.
              </span>
            )}
          </p>
        </div>
      </div>

      {method === "app" ? (
        <div className="flex flex-col items-center justify-center space-y-4 py-2">
          <div className="relative overflow-hidden rounded-2xl border-4 border-white bg-white transition-transform hover:scale-[1.02]">
            {setupData?.qrCodeUrl ? (
              <div className="flex h-36 w-36 items-center justify-center rounded-lg sm:h-48 sm:w-48">
                <QRCodeSVG value={setupData.qrCodeUrl} size={192} includeMargin />
              </div>
            ) : (
              <div className="flex h-36 w-36 items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400 sm:h-48 sm:w-48">
                {tr("Loading QR...")}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopyCode}
            className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200 transition-colors"
          >
            <code>{setupData?.secret || tr("Waiting for setup...")}</code>
            <span className="relative flex h-3.5 w-3.5 items-center justify-center">
              <AnimatePresence mode="wait" initial={false}>
                {copied ? <motion.span key="check" className="absolute text-emerald-600"><IconCheck size={14} /></motion.span> : <motion.span key="copy" className="absolute"><IconCopy size={14} /></motion.span>}
              </AnimatePresence>
            </span>
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center space-y-4 py-4">
          <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-inner">
            <IconMailOpened size={44} stroke={1.5} />
            <div className="absolute -right-1 -top-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white text-[10px] font-bold shadow-sm">
              OTP
            </div>
          </div>
          <div className="text-center max-w-xs">
            <p className="text-xs text-slate-500 leading-relaxed">
              {tr("Please check your inbox. We have sent a 6-digit verification code to your email address.")}
            </p>
          </div>
        </div>
      )}

      <div className="space-y-3">
        {error && (
          <WarningBanner variant="error" role="alert">
            {localizeAuthMessage(error)}
          </WarningBanner>
        )}

        <div ref={codeRef} className="flex justify-center">
          <OtpInput
            length={6}
            size="md"
            value={otp}
            onChange={(value) => { setOtp(value); setError(""); }}
            status={error && !isLoading ? "error" : "idle"}
            disabled={isLoading}
            aria-label={tr("Verification code")}
            slotClassName={`max-[399px]:size-10 ${ui.otpRing}`}
          />
        </div>
      </div>

      <Button className={cn(ui.submitButton, "mt-4")} onClick={verifySetup} disabled={isLoading || otp.length < 6} aria-busy={isVerifying}>
        {isVerifying ? <ButtonLoading text="Verifying..." light /> : tr("Verify & Finalize")}
      </Button>

      <div className="flex flex-col items-start gap-2 pt-0.5 sm:gap-3 sm:pt-1">
        {method === "email" && (
          <button
            type="button"
            onClick={async () => {
              await handleMethodSelect("email");
            }}
            disabled={isLoading}
            className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-700 hover:text-emerald-900"
          >
            <IconRefresh size={16} className={cn(isLoading && !isVerifying && "animate-spin")} /> {isLoading && !isVerifying ? tr("Sending code...") : tr("Resend Code")}
          </button>
        )}

        <AuthBackLink
          onClick={() => {
            setStep("selection");
            setSetupData(null);
            setMethod(null);
            setError("");
          }}
          label={tr("Change verification method")}
          disabled={isLoading}
        />
      </div>

      {onBackToLogin && (
        <AuthBackLink
          onClick={onBackToLogin}
          label={tr("Back to Sign In")}
          disabled={isLoading}
        />
      )}
    </motion.div>
  );

  const renderSuccess = () => (
    <motion.div
      key="success"
      initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center space-y-8 py-4 text-center"
    >
      <div className="relative">
        <div className="relative flex h-24 w-24 items-center justify-center rounded-full bg-emerald-500 text-white">
          <IconRosetteDiscountCheck  size={70} />
        </div>
      </div>

      <div className="space-y-3">
        <h1 className={ui.pageTitleStrong}>{tr("Account Secured")}</h1>
        <p className="max-w-xs text-sm leading-6 text-slate-500 sm:text-sm sm:leading-7">
          {tr("Two-factor authentication has been successfully enabled.")}
        </p>
      </div>

      <div className="w-full space-y-4">
        <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-4 text-left">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-emerald-500 p-2 text-white">
              <IconDeviceMobile  size={20} />
            </div>
            <div>
              <p className="text-xs font-semibold uppercase text-emerald-800">{tr("Primary Method")}</p>
              <p className="text-sm font-semibold text-emerald-900">
                {method === "app" ? tr("Authenticator Application") : `Email: ${email || "—"}`}
              </p>
            </div>
          </div>
        </div>

        <Button className={cn("w-full py-6 text-lg", ui.submitButton)} onClick={onComplete}>
          {tr("Continue to System")}
        </Button>
      </div>
    </motion.div>
  );

  return (
    <>
      {(isLoading && step !== "config") && <FullPageLoading text="Finalizing security setup..." />}
      <AuthLayout
        left={
          <div className={ui.formColumn}>
            <div className={ui.brand}>
              <BrandLogo className="h-8 w-auto object-contain sm:h-9" />
            </div>

            <div className="flex flex-col justify-start">
              <AnimatePresence mode="wait">
                {step === "selection" && renderSelection()}
                {step === "config" && renderConfig()}
                {step === "success" && renderSuccess()}
              </AnimatePresence>
            </div>
          </div>
        }
      />
    </>
  );
};
