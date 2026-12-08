import React, { useState, useCallback, useEffect } from "react";
import { Eye, EyeOff, ShieldCheck, ShieldAlert } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button/Button";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { cn } from "@/components/ui/utils";
import { resetViewportZoom, blurActiveInput } from "@/utils/viewport";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { AUTH_UI } from "./auth-ui";
import { useAuthUi } from "./useAuthUi";
import { AuthField, AuthLayout, AuthBackLink, AuthTopBackButton } from "./components";
import { IconArrowBigUpFilled } from "@tabler/icons-react";
import { usePasswordPolicy } from "@/hooks/usePasswordPolicy";
import { evaluatePasswordPolicy, passwordReuseNote } from "@/utils/passwordPolicyRules";
import { tr } from "@/i18n";
import { authApi, type AccountStatus } from "@/api/auth";
import { localizeAuthMessage } from "@/lib/auth/authErrors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

// ============================================================================
// CONSTANTS & CONFIGURATION
// ============================================================================

const ERROR_MESSAGES = {
  NEW_PASSWORD_REQUIRED: "New password is required",
  PASSWORDS_MUST_MATCH: "Passwords do not match",
  STRENGTH_REQUIREMENTS: "Password does not meet security requirements",
} as const;

// ============================================================================
// TYPES
// ============================================================================

interface ForcePasswordChangeViewProps {
  onSubmit?: (data: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<{ success: boolean; error?: string }>;
  onBackToLogin?: () => void;
  username?: string;
  /** Stable account identifier for the browser password manager; never submitted by this view. */
  loginIdentifier?: string;
  passwordChangeReason?: 'FIRST_LOGIN' | 'ADMIN_RESET' | 'PASSWORD_EXPIRED' | 'SECURITY_INCIDENT' | 'LEGACY_REQUIRED' | null;
}

interface FormData {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface FormErrors {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

// ============================================================================
// VALIDATION HELPERS
// ============================================================================

const checkPasswordStrength = (password: string, policy: ReturnType<typeof usePasswordPolicy>) =>
  evaluatePasswordPolicy(password, policy);

// ============================================================================
// MAIN COMPONENT
// ============================================================================

export const ForcePasswordChangeView: React.FC<ForcePasswordChangeViewProps> = ({
  onSubmit,
  onBackToLogin,
  username = "User",
  loginIdentifier = "",
  passwordChangeReason,
}) => {
  const ui = useAuthUi();
  const passwordPolicy = usePasswordPolicy();
  // ========================================================================
  // STATE
  // ========================================================================

  const [formData, setFormData] = useState<FormData>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false,
  });
  const [errors, setErrors] = useState<FormErrors>({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isPasswordUpdated, setIsPasswordUpdated] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [isCapsLockOn, setIsCapsLockOn] = useState(false);
  const [focusedField, setFocusedField] = useState<"new" | "confirm" | null>(null);
  const reduceMotion = useReducedMotion();

  // The server says why the change is required and whether the current password is asked: only at the first sign-in of a new account
  // (DEC-SEC-2026-12-03-02), not after a reset or an unlock by the administrator, nor for an expired password. Until it answers, the field is shown.
  const [accountStatus, setAccountStatus] = useState<AccountStatus | null>(null);
  useEffect(() => {
    let alive = true;
    authApi.getAccountStatus().then((status) => { if (alive) setAccountStatus(status); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  const changeReason = accountStatus?.passwordChangeReason ?? passwordChangeReason;
  const askCurrentPassword = accountStatus ? accountStatus.currentPasswordRequired : true;

  const strength = checkPasswordStrength(formData.newPassword, passwordPolicy);
  const reuseNote = passwordReuseNote(passwordPolicy);
  const continueDisabled =
    isLoading || !strength.isValid || formData.newPassword !== formData.confirmPassword || (askCurrentPassword && !formData.currentPassword);
  const passwordChangeContext = {
    FIRST_LOGIN: {
      title: tr("Create Your Password"),
              description: <>{tr("Hi")} <span className="font-semibold text-slate-700">{username}</span>{tr(", replace the temporary password issued for your new account.")}</>,
    },
    ADMIN_RESET: {
      title: tr("Reset Your Password"),
      description: tr("An administrator reset your password. Create a new personal password to continue."),
    },
    PASSWORD_EXPIRED: {
      title: tr("Password Update Required"),
      description: tr("Your password has expired under the organization’s security policy. Create a new password to continue."),
    },
    SECURITY_INCIDENT: {
      title: tr("Secure Your Account"),
      description: tr("A security event requires you to replace your password before continuing."),
    },
    LEGACY_REQUIRED: {
      title: tr("Password Update Required"),
      description: tr("Create a new password to continue securely."),
    },
  }[changeReason || 'LEGACY_REQUIRED'];

  // ========================================================================
  // EVENT HANDLERS
  // ========================================================================

  const handleInputChange = useCallback(
    (field: keyof FormData, value: string) => {
      setFormData((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => ({ ...prev, [field]: "" }));
      setSubmitError("");
    },
    []
  );

  const togglePasswordVisibility = (field: keyof typeof showPasswords) => {
    setShowPasswords(prev => ({ ...prev, [field]: !prev[field] }));
  };
  
  const handleCapsLockCheck = useCallback((e: React.KeyboardEvent) => {
    const capsLockState = e.getModifierState("CapsLock");
    setIsCapsLockOn(capsLockState);
  }, []);

  const validateForm = (): boolean => {
    const newErrors: FormErrors = {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    };

    if (askCurrentPassword && !formData.currentPassword) {
      newErrors.currentPassword = "Current password is required";
    }

    if (!formData.newPassword) {
      newErrors.newPassword = ERROR_MESSAGES.NEW_PASSWORD_REQUIRED;
    } else if (formData.newPassword.length < passwordPolicy.passwordMinLength) {
      newErrors.newPassword = `Password must be at least ${passwordPolicy.passwordMinLength} characters long`;
    } else if (!strength.isValid) {
      newErrors.newPassword = ERROR_MESSAGES.STRENGTH_REQUIREMENTS;
    }

    if (formData.confirmPassword !== formData.newPassword) {
      newErrors.confirmPassword = ERROR_MESSAGES.PASSWORDS_MUST_MATCH;
    }

    setErrors(newErrors);
    return !Object.values(newErrors).some(error => error !== "");
  };

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitError("");

      if (!validateForm()) return;

      setIsLoading(true);

      if (!onSubmit) {
        setIsLoading(false);
        setSubmitError("Submission handler not configured");
        return;
      }

      const result = await onSubmit({
        currentPassword: askCurrentPassword ? formData.currentPassword : "",
        newPassword: formData.newPassword,
        confirmPassword: formData.confirmPassword,
      });

      setIsLoading(false);

      if (result.success) {
        // Remove the password-change form before the parent transitions the SPA route.
        // This is required for browser password managers to recognize the confirmed update.
        setIsPasswordUpdated(true);
        blurActiveInput();
        resetViewportZoom();
        return;
      }

      setSubmitError(result.error || "Failed to update password. Please try again.");
    },
    [formData, onSubmit, strength, askCurrentPassword]
  );

  // ========================================================================
  // RENDER HELPERS
  // ========================================================================

  const PasswordIcon = ({ field }: { field: keyof typeof showPasswords }) => (
    <button
      type="button"
      onClick={() => togglePasswordVisibility(field)}
      className={ui.eyeButton}
      aria-label={showPasswords[field] ? tr("Hide password") : tr("Show password")}
      tabIndex={-1}
    >
      {showPasswords[field] ? (
        <EyeOff className="h-4 w-4 sm:h-5 sm:w-5" />
      ) : (
        <Eye className="h-4 w-4 sm:h-5 sm:w-5" />
      )}
    </button>
  );

  // ========================================================================
  // RENDER
  // ========================================================================

  return (
    <>
      {isLoading && <FullPageLoading text="Updating credentials..." />}
      <AuthLayout
        left={
          <div className={ui.formColumn}>
            <AuthTopBackButton onClick={onBackToLogin} label={tr("Back to Sign In")} disabled={isLoading} />
            <div className={ui.brand}>
              <BrandLogo className="h-8 w-auto object-contain sm:h-9" />
            </div>

            <div className={ui.headerArea}>
              <div className={ui.headingBlock}>
              <h1 className={ui.pageTitle}>{passwordChangeContext.title}</h1>
              <p className={ui.description}>
                  {passwordChangeContext.description}
              </p>
              </div>
            </div>

            {submitError && (
              <WarningBanner variant="error" className="mb-6" role="alert">
                <div className="flex gap-3">
                  <ShieldAlert className="h-5 w-5 text-red-600" />
                  <div>
                    <p className="text-sm font-semibold text-red-900">{tr("Security Update Failed")}</p>
                    <p className="mt-0.5 text-sm text-red-700">{localizeAuthMessage(submitError)}</p>
                  </div>
                </div>
              </WarningBanner>
            )}

            {/* `current-password` and `new-password` let Chrome offer to update the
                saved credential after this form's existing server-side change succeeds. */}
            {isPasswordUpdated ? (
              <WarningBanner variant="success" role="status">
                {tr("Password updated successfully. Opening your workspace…")}
              </WarningBanner>
            ) : (
            <form id="change-password-form" name="change-password-form" onSubmit={handleSubmit} className={ui.formStack} noValidate autoComplete="on">
              {/* This route is separate from login. Keep the account identifier in the form so
                  Chrome can associate the successful password change with the right credential. */}
              <input
                type="text"
                name="username"
                autoComplete="username"
                value={loginIdentifier}
                readOnly
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
              />

              {askCurrentPassword && (
              <AuthField htmlFor="current-password" label={tr("Current Password")} required={true} error={errors.currentPassword}>
                <div className="relative">
                  <input
                    id="current-password"
                    name="currentPassword"
                    type={showPasswords.current ? "text" : "password"}
                    autoComplete="current-password"
                    value={formData.currentPassword}
                    onChange={(e) => handleInputChange("currentPassword", e.target.value)}
                    className={cn(ui.inputBase, "pr-12", ui.inputFocus, errors.currentPassword ? ui.inputError : ui.inputDefault)}
                    disabled={isLoading}
                    placeholder={tr("Enter Current Password")}
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center pr-1 sm:pr-1.5">
                    <PasswordIcon field="current" />
                  </div>
                </div>
              </AuthField>
              )}

              <AuthField
                htmlFor="new-password"
                label={tr("New Password")}
                required={true}
                error={errors.newPassword}
              >
                <div className="relative">
                  <input
                    id="new-password"
                    name="newPassword"
                    type={showPasswords.new ? "text" : "password"}
                    autoComplete="new-password"
                    value={formData.newPassword}
                    onChange={(e) => handleInputChange("newPassword", e.target.value)}
                    className={cn(ui.inputBase, "pr-12", ui.inputFocus, errors.newPassword ? ui.inputError : ui.inputDefault)}
                    disabled={isLoading}
                    onKeyUp={handleCapsLockCheck}
                    onKeyDown={handleCapsLockCheck}
                    onFocus={() => setFocusedField("new")}
                    onBlur={() => setFocusedField(null)}
                    placeholder={tr("Enter New Password")}
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center pr-1 sm:pr-1.5">
                    {isCapsLockOn && focusedField === "new" && (
                      <div className="mr-2 rounded-md border border-emerald-100 bg-emerald-50 p-1" title={tr("Caps Lock is ON")}>
                        <IconArrowBigUpFilled className="h-4 w-4 text-emerald-700" />
                      </div>
                    )}
                    <PasswordIcon field="new" />
                  </div>
                </div>

                {/* Password Strength Indicator */}
                <div className="mt-3 space-y-2.5">
                  <div className="flex h-1.5 w-full gap-1.5 overflow-hidden rounded-full bg-slate-100">
                    {[...Array(strength.maxScore)].map((_, i) => (
                      <motion.div
                        key={i}
                        initial={false}
                        animate={{
                          backgroundColor: i < strength.score
                            ? strength.score / strength.maxScore <= 0.25 ? "#ef4444" // red-500
                              : strength.score / strength.maxScore <= 0.5 ? "#fb923c" // orange-400
                                : strength.score / strength.maxScore <= 0.75 ? "#facc15" // yellow-400
                                  : "#10b981" // emerald-500
                            : "#f1f5f9", // slate-100
                          scaleX: i < strength.score ? 1 : 0
                        }}
                        transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 25, delay: i * 0.05 }}
                        className="h-full flex-1 origin-left"
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 pt-0.5">
                    {strength.checks.map((check) => <StrengthCheck key={check.key} label={check.label} checked={check.met} />)}
                  </div>
                  {reuseNote && <p className="text-xs text-slate-500">{reuseNote}</p>}
                </div>
              </AuthField>

              <AuthField
                htmlFor="confirm-new-password"
                label={tr("Confirm New Password")}
                required={true}
                error={errors.confirmPassword}
              >
                <div className="relative">
                  <input
                    id="confirm-new-password"
                    name="confirmPassword"
                    type={showPasswords.confirm ? "text" : "password"}
                    autoComplete="new-password"
                    value={formData.confirmPassword}
                    onChange={(e) => handleInputChange("confirmPassword", e.target.value)}
                    className={cn(ui.inputBase, "pr-12", ui.inputFocus, errors.confirmPassword ? ui.inputError : ui.inputDefault)}
                    disabled={isLoading}
                    onKeyUp={handleCapsLockCheck}
                    onKeyDown={handleCapsLockCheck}
                    onFocus={() => setFocusedField("confirm")}
                    onBlur={() => setFocusedField(null)}
                    placeholder={tr("Confirm New Password")}
                  />
                  <div className="absolute inset-y-0 right-0 flex items-center pr-1 sm:pr-1.5">
                    {isCapsLockOn && focusedField === "confirm" && (
                      <div className="mr-2 rounded-md border border-emerald-100 bg-emerald-50 p-1" title={tr("Caps Lock is ON")}>
                        <IconArrowBigUpFilled className="h-4 w-4 text-emerald-700" />
                      </div>
                    )}
                    <PasswordIcon field="confirm" />
                  </div>
                </div>
                {formData.confirmPassword && formData.confirmPassword !== formData.newPassword && (
                  <motion.p
                    initial={reduceMotion ? false : { opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="mt-1.5 text-xs font-medium text-red-600"
                  >
                    {tr("Passwords do not match yet")}
                  </motion.p>
                )}
              </AuthField>

              <Button
                type="submit"
                className={cn(ui.submitButton, "mt-2")}
                disabled={continueDisabled}
                aria-describedby={continueDisabled && !isLoading ? "continue-hint" : undefined}
              >
                {tr("Continue")}
              </Button>
              {continueDisabled && !isLoading && (
                <p id="continue-hint" className={ui.hintText}>
                  {askCurrentPassword
                    ? tr("Enter your current password and meet every password rule to continue.")
                    : tr("Meet every password rule to continue.")}
                </p>
              )}

              <div className="hidden sm:block">
                <AuthBackLink onClick={onBackToLogin} label={tr("Back to Sign In")} disabled={isLoading} />
              </div>
            </form>
            )}
          </div>
        }
      />
    </>
  );
};

const StrengthCheck = ({ label, checked }: { label: string; checked: boolean }) => (
  <div className="flex items-center gap-2">
    <div className={cn(
      "flex h-3.5 w-3.5 items-center justify-center rounded-full border transition-colors",
      checked ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white"
    )}>
      {checked && <svg className="h-2 w-2" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={4}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
    </div>
    <span className={cn("font-medium transition-colors", AUTH_UI.hintText, checked && "text-slate-900")}>{label}</span>
  </div>
);
