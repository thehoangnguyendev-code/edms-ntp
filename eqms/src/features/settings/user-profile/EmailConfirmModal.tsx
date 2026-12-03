import React, { useEffect, useId, useState } from 'react';
import { FormModal } from '@/components/ui/modal/FormModal';
import { cn } from '@/components/ui/utils';
import { tr } from '@/i18n';

interface EmailConfirmModalProps {
    isOpen: boolean;
    newEmail: string;
    isLoading: boolean;
    /** The server's reason when the last try was refused, for example "The username or password is not right". */
    error: string;
    onClose: () => void;
    onConfirm: (credentials: { username: string; password: string }) => void;
}

/**
 * A new e-mail address is confirmed by the person's own username and password (owner decision DEC-SEC-2026-12-03-01):
 * the e-mail receives the password reset link and the sign-in codes. The server checks both again.
 */
export const EmailConfirmModal: React.FC<EmailConfirmModalProps> = ({ isOpen, newEmail, isLoading, error, onClose, onConfirm }) => {
    const id = useId();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');

    // Nothing typed is kept once the dialog closes
    useEffect(() => {
        if (!isOpen) {
            setUsername('');
            setPassword('');
        }
    }, [isOpen]);

    const ready = username.trim() !== '' && password !== '';
    const submit = () => {
        if (ready && !isLoading) onConfirm({ username: username.trim(), password });
    };
    const inputClass = (invalid: boolean) => cn(
        'w-full h-9 px-3 py-1.5 border rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 text-sm',
        invalid ? 'border-red-400' : 'border-slate-200',
    );

    return (
        <FormModal
            isOpen={isOpen}
            onClose={onClose}
            onConfirm={submit}
            title="Confirm the new e-mail address"
            description={tr('Enter your username and password to change the e-mail address to {email}.').replace('{email}', newEmail)}
            confirmText="Confirm"
            confirmDisabled={!ready}
            isLoading={isLoading}
            size="md"
        >
            <form
                className="space-y-3"
                noValidate
                onSubmit={(event) => {
                    event.preventDefault();
                    submit();
                }}
            >
                <div className="space-y-1">
                    <label htmlFor={`${id}-username`} className="text-xs sm:text-sm font-medium text-slate-700">
                        {tr('Username')} <span className="text-red-500" aria-hidden="true">*</span>
                    </label>
                    <input
                        id={`${id}-username`}
                        name="username"
                        type="text"
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                        aria-invalid={Boolean(error)}
                        className={inputClass(Boolean(error))}
                        placeholder={tr('Enter your username')}
                    />
                </div>
                <div className="space-y-1">
                    <label htmlFor={`${id}-password`} className="text-xs sm:text-sm font-medium text-slate-700">
                        {tr('Password')} <span className="text-red-500" aria-hidden="true">*</span>
                    </label>
                    <input
                        id={`${id}-password`}
                        name="password"
                        type="password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete="current-password"
                        required
                        aria-invalid={Boolean(error)}
                        aria-describedby={error ? `${id}-error` : undefined}
                        className={inputClass(Boolean(error))}
                        placeholder={tr('Enter your password')}
                    />
                </div>
                {error && <p id={`${id}-error`} role="alert" className="text-xs text-red-600 leading-tight">{tr(error)}</p>}
                {/* Enter in either box confirms */}
                <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
            </form>
        </FormModal>
    );
};
