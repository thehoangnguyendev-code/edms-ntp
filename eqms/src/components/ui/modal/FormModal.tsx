import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { NavigationGuardModal } from './NavigationGuardModal';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button/Button';
import { cn } from '@/components/ui/utils';
import { ButtonLoading } from '@/components/ui/loading/Loading';
import { useLanguage, tr } from "@/i18n";
import { ModalExitMarker } from "@/components/ui/modal/ModalExit";

export interface FormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  title?: string;
  description?: React.ReactNode;
  children?: React.ReactNode;
  confirmText?: React.ReactNode;
  cancelText?: React.ReactNode;
  isLoading?: boolean;
  confirmDisabled?: boolean;
  showCancel?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl';
  confirmVariant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  showFooter?: boolean;
  footerLeft?: React.ReactNode;
  /** Buttons placed in the footer, on the right, just before the cancel and confirm buttons. */
  footerExtra?: React.ReactNode;
  className?: string;
  /**
   * True while the form in the dialog holds changes that were not saved. Closing it by the X, the backdrop, Esc or Cancel then asks "Discard unsaved changes?" first.
   * The confirm button (Save) is not a close and is not asked. Leave it out for a dialog that is only a question or a confirmation.
   */
  dirty?: boolean;
}

const sizeToClass: Record<NonNullable<FormModalProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
  '2xl': 'max-w-3xl',
  '3xl': 'max-w-5xl',
};

export const FormModal: React.FC<FormModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  description,
  children,
  confirmText = 'Save',
  cancelText = 'Cancel',
  isLoading = false,
  confirmDisabled = false,
  showCancel = true,
  confirmVariant = 'default',
  showFooter = true,
  footerLeft,
  footerExtra,
  size = 'xl',
  className,
  dirty = false,
}) => {
  const { tLabel } = useLanguage();
  const displayTitle = typeof title === 'string' ? tLabel(title) : title;
  const displayConfirm = typeof confirmText === 'string' ? tLabel(confirmText) : confirmText;
  const displayCancel = typeof cancelText === 'string' ? tLabel(cancelText) : cancelText;
  const displayDescription = typeof description === 'string' ? tLabel(description) : description;
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descriptionId = useId();
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  // Every way of closing without saving goes through here.
  const requestClose = useCallback(() => {
    if (isLoading) return;
    if (dirty) setConfirmingDiscard(true);
    else onClose();
  }, [dirty, isLoading, onClose]);

  // A dialog that closes (after Save, or from outside) must not come back with the question still open.
  useEffect(() => {
    if (!isOpen) setConfirmingDiscard(false);
  }, [isOpen]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      // While the question is open it owns Esc and Tab.
      if (confirmingDiscard) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        requestClose();
        return;
      }

      if (e.key !== 'Tab' || !modalRef.current) {
        return;
      }

      const focusableEls = modalRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );

      if (focusableEls.length === 0) {
        return;
      }

      const first = focusableEls[0];
      const last = focusableEls[focusableEls.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
        return;
      }

      if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    },
    [confirmingDiscard, requestClose]
  );

  // Manage Keyboard Events
  useEffect(() => {
    if (!isOpen) return;
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleKeyDown]);

  // Manage Initial Focus and Restore Focus
  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement;

    const focusTimeout = setTimeout(() => {
      if (!modalRef.current) return;
      // Do not take focus back from a field the person has already moved to inside the dialog.
      if (modalRef.current.contains(document.activeElement)) return;

      const firstFocusable = modalRef.current.querySelector<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
      );
      firstFocusable?.focus();
    }, 100); // Small delay to ensure animation has started

    return () => {
      clearTimeout(focusTimeout);
      // Restore focus safely
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [isOpen]);

  const portalContent = createPortal(
    <AnimatePresence mode="wait">
      {isOpen && (
        <motion.div
          key="form-modal-wrapper"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 overflow-hidden"
          style={{
            paddingTop: `max(0.75rem, env(safe-area-inset-top))`,
            paddingBottom: `max(0.75rem, env(safe-area-inset-bottom))`,
            paddingLeft: `max(0.75rem, env(safe-area-inset-left))`,
            paddingRight: `max(0.75rem, env(safe-area-inset-right))`,
          }}
        ><ModalExitMarker />
          {/* Backdrop */}
          <motion.div
            key="form-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            onClick={requestClose}
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
          />

          {/* Modal Content */}
          <motion.div
            ref={modalRef}
            key="form-modal-content"
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : undefined}
            aria-describedby={description ? descriptionId : undefined}
            initial={{ opacity: 0, scale: 0.95, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{
              type: "spring",
              damping: 25,
              stiffness: 350,
              duration: 0.3
            }}
            className={cn(
              // a solid panel: a blur behind a panel that holds a PDF or OnlyOffice viewer makes the browser blur again at every frame of a scroll, and the scroll stutters
              'bg-white rounded-xl w-full border border-slate-200 overflow-hidden flex flex-col relative z-10',
              sizeToClass[size],
              className
            )}
            style={{ maxHeight: 'calc(100dvh - 2rem)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-6 py-2.5 sm:py-3 border-b border-slate-200 bg-white shrink-0">
              <div className="flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  {title && (
                    <h3 id={titleId} className="text-sm sm:text-base font-semibold text-slate-900 leading-tight truncate">{displayTitle}</h3>
                  )}
                </div>
                <button
                  type="button"
                  onClick={requestClose}
                  className="flex-shrink-0 p-1.5 rounded-lg hover:bg-slate-100 transition-colors"
                  aria-label={tr("Close")}
                >
                  <X className="h-4 w-4 text-slate-500" />
                </button>
              </div>
            </div>

            <div className="form-modal-body px-4 sm:px-6 py-4 sm:py-5 bg-white overflow-y-auto flex-1 min-h-0">
              {displayDescription && (
                <div id={descriptionId} className="mb-4 text-xs sm:text-sm text-slate-500 leading-relaxed">{displayDescription}</div>
              )}
              {children}
            </div>

            {showFooter && (
              <div className="px-4 sm:px-6 py-3 sm:py-4 bg-slate-50/50 border-t border-slate-200 flex justify-between items-center shrink-0">
                <div className="flex-1">
                  {footerLeft}
                </div>
                <div className="flex justify-end gap-2 sm:gap-3">
                  {footerExtra}
                  {showCancel && (
                    <Button size="sm" variant="outline" onClick={requestClose} disabled={isLoading}>
                      {displayCancel}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={confirmVariant}
                    onClick={onConfirm || requestClose}
                    disabled={isLoading || confirmDisabled}
                  >
                    {isLoading ? <ButtonLoading text={tLabel("Processing...")} light={confirmVariant === 'default' || confirmVariant === 'destructive'} /> : displayConfirm}
                  </Button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );

  return (
    <>
      {portalContent}
      {dirty && (
        <NavigationGuardModal
          isOpen={isOpen && confirmingDiscard}
          mode="discard"
          currentPageTitle={typeof title === 'string' ? tLabel(title) : title}
          onClose={() => setConfirmingDiscard(false)}
          onConfirm={() => {
            setConfirmingDiscard(false);
            onClose();
          }}
        />
      )}
    </>
  );
};
