import React, { useEffect, useId, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { ButtonLoading } from "@/components/ui/loading/Loading";
import { useLanguage, tr } from "@/i18n";
import { ModalExitMarker } from "@/components/ui/modal/ModalExit";

export type AlertModalType = "success" | "error" | "warning" | "info" | "confirm";

interface AlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  title: string;
  description?: React.ReactNode;
  type?: AlertModalType;
  confirmText?: string;
  cancelText?: string;
  isLoading?: boolean;
  /** Keeps the confirm button off until something that must be acknowledged first (for example a checkbox in `description`) is done. Cancel is never blocked. */
  confirmDisabled?: boolean;
  showCancel?: boolean;
}

export const AlertModal: React.FC<AlertModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  type = "info",
  confirmText,
  cancelText = 'Cancel',
  isLoading = false,
  confirmDisabled = false,
  showCancel,
}) => {
  const { tLabel } = useLanguage();
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();

  // Every way of closing asks this: a request in flight must not be dismissed by Escape, the backdrop or the X.
  const requestClose = useCallback(() => {
    if (!isLoading) onClose();
  }, [isLoading, onClose]);

  // Focus trap & keyboard handling
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      requestClose();
      return;
    }

    if (e.key === 'Tab' && modalRef.current) {
      const focusableEls = modalRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      if (focusableEls.length === 0) return;
      const first = focusableEls[0];
      const last = focusableEls[focusableEls.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else {
        if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
  }, [requestClose]);

  useEffect(() => {
    if (!isOpen) return;

    // Save current focus
    previousFocusRef.current = document.activeElement as HTMLElement;

    // Focus first focusable element in modal
    requestAnimationFrame(() => {
      if (modalRef.current) {
        const firstFocusable = modalRef.current.querySelector<HTMLElement>(
          '[data-modal-cancel], [data-modal-primary], button:not([disabled]), [href], input:not([disabled])'
        );
        firstFocusable?.focus();
      }
    });

    // Add keyboard listener
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      // Restore focus
      previousFocusRef.current?.focus();
    };
  }, [isOpen, handleKeyDown]);



  const config = {
    success: {
      defaultConfirmText: "OK",
    },
    error: {
      defaultConfirmText: "Close",
    },
    warning: {
      defaultConfirmText: "Confirm",
    },
    info: {
      defaultConfirmText: "OK",
    },
    confirm: {
      defaultConfirmText: "Confirm",
    },
  };

  const currentConfig = config[type];

  // Determine if we should show the cancel button
  // If showCancel is explicitly provided, use it.
  // Otherwise, show it for 'confirm' and 'warning' types.
  const shouldShowCancel =
    showCancel !== undefined
      ? showCancel
      : type === "confirm" || type === "warning";

  const finalConfirmText = tLabel(confirmText || currentConfig.defaultConfirmText);

  // Custom button styles based on type
  const getConfirmButtonClass = () => {
    if (type === "error")
      return "bg-red-600 hover:bg-red-700 focus-visible:ring-red-500";
    if (type === "warning")
      return "bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500";
    return "";
  };

  return createPortal(
    <AnimatePresence mode="wait">
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-hidden"
          style={{
            // iOS Safari safe area support
            paddingTop: 'max(1rem, env(safe-area-inset-top, 1rem))',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 1rem))',
            paddingLeft: 'max(1rem, env(safe-area-inset-left, 1rem))',
            paddingRight: 'max(1rem, env(safe-area-inset-right, 1rem))',
          }}
        ><ModalExitMarker />
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            onClick={requestClose}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
          />

          {/* Modal content */}
          <motion.div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descriptionId : undefined}
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{
              type: "spring",
              damping: 25,
              stiffness: 350,
              duration: 0.3
            }}
            className="bg-white/95 backdrop-blur-md rounded-xl w-full max-w-md border border-slate-200 overflow-hidden relative z-10"
            style={{
              // Ensure modal doesn't exceed viewport on mobile
              maxHeight: 'calc(100dvh - 2rem)',
            }}
          >
            <div className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-2">
                  <h3
                    id={titleId}
                    className="text-sm md:text-base lg:text-lg font-semibold text-slate-900"
                  >
                    {tLabel(title)}
                  </h3>
                  {description && (
                    <div
                      id={descriptionId}
                      className="text-sm text-slate-600 leading-relaxed"
                    >
                      {description}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  className="flex-shrink-0 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                  aria-label={tr("Close dialog")}
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>
            </div>

            <div className="px-5 sm:px-6 py-3 sm:py-4 bg-slate-50/50 border-t border-slate-200 flex justify-end gap-2 sm:gap-3">
              {shouldShowCancel && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={requestClose}
                  disabled={isLoading}
                  data-modal-cancel
                >
                  {tLabel(cancelText)}
                </Button>
              )}

              <Button
                size="sm"
                onClick={onConfirm || requestClose}
                className={getConfirmButtonClass()}
                disabled={isLoading || confirmDisabled}
                data-modal-primary
              >
                {isLoading ? (
                  <ButtonLoading
                    text="Processing..."
                    light
                  />
                ) : (
                  finalConfirmText
                )}
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
};
