import React from "react";
import { useAuthUi } from "@/features/auth/useAuthUi";
import { localizeAuthMessage } from "@/lib/auth/authErrors";

interface AuthFieldProps {
  htmlFor: string;
  label: string;
  required?: boolean;
  error?: string;
  children: React.ReactNode;
}

export const AuthField: React.FC<AuthFieldProps> = ({ htmlFor, label, required, error, children }) => {
  const ui = useAuthUi();
  const errorId = error ? `${htmlFor}-error` : undefined;

  return (
    <div className={ui.fieldBlock}>
      <label htmlFor={htmlFor} className="block text-sm font-medium text-slate-900 sm:text-sm capitalize">
        {label} {required && <span className="text-red-600" aria-hidden="true">*</span>}
      </label>
      {children}
      {error && (
        <p id={errorId} className="mt-1.5 text-xs font-medium text-red-600" role="alert">
          {localizeAuthMessage(error)}
        </p>
      )}
    </div>
  );
};
