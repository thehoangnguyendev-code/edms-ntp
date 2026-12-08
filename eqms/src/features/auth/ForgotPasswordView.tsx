import React, { useState, useCallback } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button/Button";
import { ButtonLoading } from "@/components/ui/loading/Loading";
import { cn } from "@/components/ui/utils";
import { resetViewportZoom, blurActiveInput } from "@/utils/viewport";
import { isValidEmail } from "@/utils/validation";
import { BrandLogo } from "@/components/branding/BrandLogo";
import { useAuthUi } from "./useAuthUi";
import { AuthBackLink, AuthField, AuthLayout, AuthTopBackButton } from "./components";
import { tr } from "@/i18n";
import { authErrorEnglish, localizeAuthMessage } from "@/lib/auth/authErrors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

// ============================================================================
// CONSTANTS & CONFIGURATION
// ============================================================================

const ERROR_MESSAGES = {
  IDENTIFIER_REQUIRED: "Email or username is required",
  REASON_REQUIRED: "Please provide a reason for the password reset request",
  INVALID_EMAIL_FORMAT: "Please enter a valid email address",
} as const;

// Nobody resets their own password (DEC-SEC-2026-12-03-06): the request goes to the administrator, who resets it; the new sign-in details arrive by e-mail.
const SUCCESS_MESSAGE = "Your request was sent to the administrator. Once your password is reset, your new sign-in details will be sent to your registered e-mail address.";

// ============================================================================
// TYPES
// ============================================================================

interface ForgotPasswordViewProps {
  onBackToLogin?: () => void;
  onRequestSubmit?: (identifier: string, reason: string) => Promise<void> | void;
}

interface FormData {
  identifier: string;
  reason: string;
}

interface FormErrors {
  identifier: string;
  reason: string;
}

// ============================================================================
// VALIDATION HELPERS
// ============================================================================

/**
 * Validates forgot password form data
 * @param data - Form data to validate
 * @returns Object containing validation errors (empty strings if no errors)
 */
const validateForm = (data: FormData): FormErrors => {
  const errors: FormErrors = {
    identifier: "",
    reason: "",
  };

  if (!data.identifier.trim()) {
    errors.identifier = ERROR_MESSAGES.IDENTIFIER_REQUIRED;
  } else if (data.identifier.includes("@") && !isValidEmail(data.identifier)) {
    errors.identifier = ERROR_MESSAGES.INVALID_EMAIL_FORMAT;
  }

  if (!data.reason.trim()) {
    errors.reason = ERROR_MESSAGES.REASON_REQUIRED;
  }

  return errors;
};

/**
 * Checks if form has any validation errors
 * @param errors - Form errors object
 * @returns true if form is valid (no errors)
 */
const isFormValid = (errors: FormErrors): boolean => {
  return !errors.identifier && !errors.reason;
};

// ============================================================================
// MAIN COMPONENT
// ============================================================================

/**
 * ForgotPasswordView Component
 * Password reset request form - initiates self-service reset via email link
 * 
 * @component
 * @example
 * ```tsx
 * <ForgotPasswordView 
 *   onBackToLogin={() => navigate('/login')}
 *   onRequestSubmit={(identifier, reason) => console.log('Request sent')}
 * />
 * ```
 */
export const ForgotPasswordView: React.FC<ForgotPasswordViewProps> = ({
  onBackToLogin,
  onRequestSubmit
}) => {
  const ui = useAuthUi();
  const reduceMotion = useReducedMotion();
  // ========================================================================
  // STATE
  // ========================================================================

  const [formData, setFormData] = useState<FormData>({
    identifier: "",
    reason: "",
  });
  const [errors, setErrors] = useState<FormErrors>({
    identifier: "",
    reason: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [submitError, setSubmitError] = useState("");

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

  const handleBackToLogin = useCallback(() => {
    blurActiveInput();
    resetViewportZoom();

    if (onBackToLogin) {
      onBackToLogin();
    }
  }, [onBackToLogin]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setSubmitError("");

      // Validate form
      const validationErrors = validateForm(formData);
      setErrors(validationErrors);

      if (!isFormValid(validationErrors)) {
        return;
      }

      setIsLoading(true);

      try {
        if (onRequestSubmit) {
          await onRequestSubmit(formData.identifier, formData.reason);
        }
        setIsSuccess(true);
        blurActiveInput();
        resetViewportZoom();
      } catch (error) {
        setSubmitError(authErrorEnglish(error, "Unable to submit password reset request."));
      } finally {
        setIsLoading(false);
      }
    },
    [formData, onRequestSubmit]
  );

  // ========================================================================
  // RENDER
  // ========================================================================

  return (
    <AuthLayout
      left={
        <div className={ui.formColumn}>
          <AuthTopBackButton onClick={handleBackToLogin} label={tr("Back to Sign In")} disabled={isLoading} />
          <div className={ui.brand}>
            <BrandLogo className="h-8 w-auto object-contain sm:h-9" />
          </div>

          {isSuccess ? (
            <motion.div
              initial={reduceMotion ? false : { opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="space-y-6 sm:space-y-5"
              role="status"
              aria-live="polite"
            >
              <div className={ui.headerArea}>
                <div className={ui.headingBlock}>
                  <h1 className={ui.pageTitle}>{tr("Request Sent")}</h1>
                  <p className={ui.description}>{tr(SUCCESS_MESSAGE)}</p>
                </div>
              </div>

              <div className="space-y-3 pt-2 sm:space-y-3 sm:pt-2">
                <Button
                  onClick={handleBackToLogin}
                  size="default"
                  className={cn(ui.submitButton, "sm:h-12")}
                >
                  {tr("Back to Sign In")}
                </Button>

                <p className="text-xs text-slate-500">{tr("Click \"Back to Sign In\" to return to the login screen.")}</p>
              </div>
            </motion.div>
          ) : (
            <>
              <div className={ui.headerArea}>
                <div className={ui.headingBlock}>
                  <h1 className={ui.pageTitle}>{tr("Forgot Password")}</h1>
                  <p className={ui.description}>
                    {tr("Enter your username or e-mail and the reason. Your request goes to the administrator, who resets your password and e-mails you the new sign-in details.")}
                  </p>
                </div>
              </div>

              {submitError && (
                <WarningBanner variant="error" role="alert">
                  {localizeAuthMessage(submitError)}
                </WarningBanner>
              )}

              <form onSubmit={handleSubmit} className={ui.formStack} noValidate>

              <AuthField htmlFor="identifier" label={tr("Email or Username")} required error={errors.identifier}>
                <input
                  id="identifier"
                  name="identifier"
                  type="text"
                  autoComplete="email"
                  value={formData.identifier}
                  onChange={(e) => handleInputChange("identifier", e.target.value)}
                  className={cn(
                    ui.inputBase,
                    ui.inputFocus,
                    errors.identifier ? ui.inputError : ui.inputDefault
                  )}
                  placeholder={tr("Enter your email or username")}
                  disabled={isLoading}
                  aria-invalid={!!errors.identifier}
                  aria-describedby={errors.identifier ? "identifier-error" : undefined}
                />
              </AuthField>

              <AuthField htmlFor="reason" label={tr("Reason for Request")} required error={errors.reason}>
                <textarea
                  id="reason"
                  name="reason"
                  rows={4}
                  value={formData.reason}
                  onChange={(e) => handleInputChange("reason", e.target.value)}
                  className={cn(
                    "w-full resize-none rounded-xl border bg-white px-3 py-3 text-sm text-slate-700 transition-all sm:px-4 sm:py-3 sm:text-sm",
                    ui.inputFocus,
                    errors.reason ? ui.inputError : ui.inputDefault
                  )}
                  placeholder={tr("Provide a short reason for the reset request")}
                  disabled={isLoading}
                  aria-invalid={!!errors.reason}
                  aria-describedby={errors.reason ? "reason-error" : undefined}
                />
              </AuthField>

              <Button
                type="submit"
                size="default"
                className={ui.submitButton}
                disabled={isLoading}
                aria-busy={isLoading}
              >
                {isLoading ? <ButtonLoading text="Submitting Request..." light /> : tr("Send Request")}
              </Button>

              <div className="hidden sm:block">
                <AuthBackLink onClick={handleBackToLogin} label={tr("Back to Sign In")} disabled={isLoading} />
              </div>
            </form>
          </>
        )}
        </div>
      }
    />
  );
};
