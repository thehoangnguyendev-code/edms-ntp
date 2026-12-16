import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Mail, Clock3, RefreshCw } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '@/components/ui/button/Button';
import { cn } from '@/components/ui/utils';
import { AlertModal } from '@/components/ui/modal/AlertModal';
import { Switch } from "@/components/ui/switch/Switch";
import { FormSection } from '@/components/ui/form/FormSection';
import { authApi, type MfaSettingsUpdate } from '@/api/auth';
import { useAuth } from '@/contexts/AuthContext';
import { OtpInput } from '@/components/ui/otp-input';
import { CopyButton } from '@/components/ui/button/CopyButton';
import { Badge } from '@/components/ui/badge/Badge';
import { WarningBanner } from '@/components/ui/banner/WarningBanner';
import { tr } from "@/i18n";

const OTP_LENGTH = 6;

interface SecuritySettingsTabProps {
  onRegisterSaveHandler?: ((handler: (() => Promise<void>) | null) => void);
  onDirtyChange?: (dirty: boolean) => void;
}

export const SecuritySettingsTab: React.FC<SecuritySettingsTabProps> = ({ onRegisterSaveHandler, onDirtyChange }) => {
  const { user, updateUser } = useAuth();

  const [persistedAppMfaEnabled, setPersistedAppMfaEnabled] = useState(user?.mfaEnabled || false);
  const [appMfaEnabled, setAppMfaEnabled] = useState(user?.mfaEnabled || false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [setupData, setSetupData] = useState<{ secret: string; qrCodeUrl: string } | null>(null);
  const [setupCode, setSetupCode] = useState('');
  const [setupError, setSetupError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableError, setDisableError] = useState('');


  const [persistedEmailFallbackEnabled, setPersistedEmailFallbackEnabled] = useState(user?.mfaEmailFallbackEnabled !== false);
  const [emailFallbackEnabled, setEmailFallbackEnabled] = useState(user?.mfaEmailFallbackEnabled !== false);
  const [persistedRememberDeviceEnabled, setPersistedRememberDeviceEnabled] = useState(user?.mfaRememberDeviceEnabled !== false);
  const [rememberDeviceEnabled, setRememberDeviceEnabled] = useState(user?.mfaRememberDeviceEnabled !== false);

  useEffect(() => {
    const nextAppEnabled = user?.mfaEnabled || false;
    const nextEmailFallbackEnabled = user?.mfaEmailFallbackEnabled !== false;
    const nextRememberDeviceEnabled = user?.mfaRememberDeviceEnabled !== false;

    setPersistedAppMfaEnabled(nextAppEnabled);
    setAppMfaEnabled(nextAppEnabled);
    setPersistedEmailFallbackEnabled(nextEmailFallbackEnabled);
    setEmailFallbackEnabled(nextEmailFallbackEnabled);
    setPersistedRememberDeviceEnabled(nextRememberDeviceEnabled);
    setRememberDeviceEnabled(nextRememberDeviceEnabled);

    setEnrollOpen(false);
    setSetupData(null);
    setSetupCode('');
    setSetupError('');
    setResetConfirmOpen(false);
    setDisablePassword('');
    setDisableError('');
  }, [user?.mfaEnabled]);

  useEffect(() => {
    setPersistedEmailFallbackEnabled(user?.mfaEmailFallbackEnabled !== false);
    setEmailFallbackEnabled(user?.mfaEmailFallbackEnabled !== false);
    setPersistedRememberDeviceEnabled(user?.mfaRememberDeviceEnabled !== false);
    setRememberDeviceEnabled(user?.mfaRememberDeviceEnabled !== false);
  }, [user?.mfaEmailFallbackEnabled, user?.mfaRememberDeviceEnabled]);

  const handleEmailFallbackToggle = () => {
    setEmailFallbackEnabled((prev) => !prev);
  };

  const handleRememberDeviceToggle = () => {
    setRememberDeviceEnabled((prev) => !prev);
  };

  const enrollmentUri = useMemo(() => {
    return setupData?.qrCodeUrl || '';
  }, [setupData]);

  const handleSetupCodeChange = (value: string) => {
    const numericOnly = value.replace(/\D/g, '').slice(0, OTP_LENGTH);
    setSetupCode(numericOnly);
    setSetupError('');
  };

  const handleSetupStart = async () => {
    setEnrollOpen(true);
    setSetupError('');
    setSetupCode('');
    setIsSaving(true);
    try {
      const data = await authApi.setupMFA();
      setSetupData(data);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : tr('Unable to initialize MFA setup.'));
    } finally {
      setIsSaving(false);
    }
  };

  const saveChanges = useCallback(async () => {
    const pendingAppChange = appMfaEnabled !== persistedAppMfaEnabled;
    const pendingEmailFallbackChange = emailFallbackEnabled !== persistedEmailFallbackEnabled;
    const pendingRememberDeviceChange = rememberDeviceEnabled !== persistedRememberDeviceEnabled;

    if (!pendingAppChange && !pendingEmailFallbackChange && !pendingRememberDeviceChange) {
      return;
    }

    setIsSaving(true);
    try {
      const settingsPayload: MfaSettingsUpdate = {};

      if (pendingEmailFallbackChange) {
        settingsPayload.mfaEmailFallbackEnabled = emailFallbackEnabled;
      }

      if (pendingRememberDeviceChange) {
        settingsPayload.mfaRememberDeviceEnabled = rememberDeviceEnabled;
      }

      if (pendingAppChange) {
        const combined = pendingEmailFallbackChange || pendingRememberDeviceChange ? { settings: settingsPayload } : {};
        if (appMfaEnabled) {
          if (setupCode.length < OTP_LENGTH || !setupData) {
            throw new Error('Complete authenticator setup before saving changes.');
          }
          await authApi.enableMFA({ otp: setupCode, method: 'app', ...combined });
        } else {
          if (!disablePassword.trim()) {
            throw new Error('Password is required to disable authenticator app.');
          }
          try {
            await authApi.disableMFA({ password: disablePassword, ...combined });
          } catch (error) {
            setAppMfaEnabled(persistedAppMfaEnabled);
            setResetConfirmOpen(true);
            throw error;
          } finally {
            setDisablePassword('');
          }
        }
      } else {
        await authApi.updateMfaSettings(settingsPayload);
      }

      const refreshedUser = await authApi.getCurrentUser();
      updateUser(refreshedUser);
      setPersistedAppMfaEnabled(refreshedUser.mfaEnabled || false);
      setPersistedEmailFallbackEnabled(refreshedUser.mfaEmailFallbackEnabled !== false);
      setPersistedRememberDeviceEnabled(refreshedUser.mfaRememberDeviceEnabled !== false);
      setAppMfaEnabled(refreshedUser.mfaEnabled || false);
      setEmailFallbackEnabled(refreshedUser.mfaEmailFallbackEnabled !== false);
      setRememberDeviceEnabled(refreshedUser.mfaRememberDeviceEnabled !== false);
      setSetupCode('');
      setSetupData(null);
      setDisablePassword('');
      setResetConfirmOpen(false);
      setEnrollOpen(false);
    } finally {
      setIsSaving(false);
    }
  }, [
    appMfaEnabled,
    disablePassword,
    emailFallbackEnabled,
    persistedAppMfaEnabled,
    persistedEmailFallbackEnabled,
    persistedRememberDeviceEnabled,
    rememberDeviceEnabled,
    setupCode,
    setupData,
    updateUser,
  ]);

  useEffect(() => {
    onRegisterSaveHandler?.(saveChanges);
    return () => {
      onRegisterSaveHandler?.(null);
    };
  }, [onRegisterSaveHandler, saveChanges]);

  const pendingChanges = useMemo(
    () =>
      appMfaEnabled !== persistedAppMfaEnabled ||
      emailFallbackEnabled !== persistedEmailFallbackEnabled ||
      rememberDeviceEnabled !== persistedRememberDeviceEnabled,
    [appMfaEnabled, persistedAppMfaEnabled, emailFallbackEnabled, persistedEmailFallbackEnabled, rememberDeviceEnabled, persistedRememberDeviceEnabled],
  );
  useEffect(() => {
    onDirtyChange?.(pendingChanges);
    return () => onDirtyChange?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingChanges, onDirtyChange]);

  const stageAppMfaEnabled = useCallback(() => {
    setAppMfaEnabled(true);
    setEnrollOpen(false);
    setDisableError('');
    setSetupError('');
  }, []);

  const stageAppMfaDisabled = useCallback(() => {
    setAppMfaEnabled(false);
    setResetConfirmOpen(false);
    // Save still needs the password. Clear it after the request or on cancellation.
    setDisableError('');
  }, []);

  useEffect(() => {
    if (appMfaEnabled) {
      // keep any staged setup information until save
    }
  }, [appMfaEnabled]);

  useEffect(() => {
    if (!appMfaEnabled) {
      setSetupError('');
    }
  }, [appMfaEnabled]);

  const handleEnableAppMfaDraft = () => {
    if (setupCode.length < OTP_LENGTH) {
      setSetupError('Please enter a valid 6-digit authenticator code.');
      return;
    }

    setSetupError('');
    stageAppMfaEnabled();
  };

  const handleDisableMfaDraft = () => {
    if (!disablePassword.trim()) {
      setDisableError('Password is required');
      return;
    }

    stageAppMfaDisabled();
  };

  const secretGroups = setupData?.secret ? setupData.secret.match(/.{1,4}/g)?.join(' ') ?? setupData.secret : '';

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
      {user?.mfaSetupRequired && (
        <WarningBanner
          variant="warning"
          title={tr("2FA Policy: Required")}
          description={tr("Multi-factor authentication is mandatory for all users. You must configure and enable a verification method before proceeding.")}
        />
      )}

      <FormSection
        title={tr("Authenticator App and Fallback")}
        icon={<ShieldCheck className="h-4 w-4" />}
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">{tr("App MFA status")}</p>
              <p className="mt-1 text-xs text-slate-500">
                {tr("Recommended primary method for secure and reliable verification.")}
              </p>
            </div>
            <Badge color={appMfaEnabled ? 'emerald' : 'slate'} className="shrink-0 whitespace-nowrap">
              {appMfaEnabled ? tr('Enabled') : tr('Not enabled')}
            </Badge>
          </div>

          {!appMfaEnabled ? (
            !enrollOpen ? (
              <div>
                <Button type="button" size="sm" onClick={handleSetupStart} disabled={isSaving}>
                  {tr('Setup Authenticator App')}
                </Button>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 p-4 md:p-5">
                <div className="flex flex-col gap-5 md:flex-row md:gap-6">
                  <div className="flex flex-col items-center gap-3 md:w-48 md:shrink-0">
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      {enrollmentUri ? (
                        <QRCodeSVG value={enrollmentUri} size={160} />
                      ) : (
                        <div className="h-40 w-40 bg-slate-100 animate-pulse rounded-lg flex items-center justify-center text-xs text-slate-400">
                          {tr("Loading QR...")}
                        </div>
                      )}
                    </div>
                    <Button type="button" size="sm" variant="outline-emerald" onClick={handleSetupStart} disabled={isSaving}>
                      <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
                      {tr('Refresh Setup')}
                    </Button>
                  </div>

                  <ol className="relative min-w-0 flex-1 space-y-6">
                    <span aria-hidden className="absolute left-3.5 top-7 bottom-7 w-px bg-slate-200" />
                    <li className="relative flex gap-3">
                      <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700 ring-4 ring-white">1</span>
                      <div className="min-w-0 flex-1 space-y-3 pt-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {tr("Scan QR with Google Authenticator, Microsoft Authenticator, or Authy.")}
                        </p>
                        {setupData?.secret && (
                          <div className="max-w-md space-y-1.5">
                            <p className="text-xs font-semibold text-slate-700">{tr("Secret Key (Manual Entry)")}</p>
                            <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-3 pr-1.5">
                              <code className="min-w-0 flex-1 break-all font-mono text-sm font-semibold tracking-wide text-slate-900 select-all">
                                {secretGroups}
                              </code>
                              <CopyButton value={setupData.secret} label={tr("Copy Secret Key")} className="shrink-0" />
                            </div>
                          </div>
                        )}
                      </div>
                    </li>
                    <li className="relative flex gap-3">
                      <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-semibold text-emerald-700 ring-4 ring-white">2</span>
                      <div className="min-w-0 flex-1 space-y-3 pt-1">
                        <p className="text-sm font-semibold text-slate-900">
                          {tr("Enter the 6-digit code to complete setup.")}
                        </p>
                        <div className="max-w-xs space-y-1.5">
                          <p id="setup-otp-label" className="text-xs font-semibold text-slate-700">{tr("Verification Code")}</p>
                          <OtpInput
                            id="setup-otp"
                            length={OTP_LENGTH}
                            size="sm"
                            value={setupCode}
                            onChange={handleSetupCodeChange}
                            status={setupError ? 'error' : 'idle'}
                            disabled={isSaving}
                            aria-labelledby="setup-otp-label"
                          />
                          {setupError && <p className="text-xs font-medium text-red-600">{setupError}</p>}
                        </div>
                        <Button type="button" size="sm" onClick={handleEnableAppMfaDraft} disabled={isSaving || setupCode.length < OTP_LENGTH}>
                          {tr("Confirm and Enable")}
                        </Button>
                      </div>
                    </li>
                  </ol>
                </div>
              </div>
            )
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline-emerald" onClick={() => setResetConfirmOpen(true)}>
                {tr("Disable Authenticator App")}
              </Button>
            </div>
          )}

          <div className="divide-y divide-slate-100 border-t border-slate-200">
            <div className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-9 w-9 shrink-0 rounded-lg bg-slate-100 flex items-center justify-center">
                  <Mail className="h-4 w-4 text-slate-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{tr("Email OTP fallback")}</p>
                  <p className="text-xs text-slate-500">{tr("Used when authenticator app is unavailable.")}</p>
                </div>
              </div>
              <Switch
                checked={emailFallbackEnabled}
                onChange={handleEmailFallbackToggle}
                disabled={isSaving}
              />
            </div>

            <div className="flex items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <div className="h-9 w-9 shrink-0 rounded-lg bg-slate-100 flex items-center justify-center">
                  <Clock3 className="h-4 w-4 text-slate-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{tr("Remember this device")}</p>
                  <p className="text-xs text-slate-500">{tr("Skip MFA on trusted device for 8 hours.")}</p>
                </div>
              </div>
              <Switch
                checked={rememberDeviceEnabled}
                onChange={() => handleRememberDeviceToggle()}
                disabled={isSaving}
              />
            </div>
          </div>
        </div>
      </FormSection>

      <AlertModal
        isOpen={resetConfirmOpen}
        onClose={() => {
          setResetConfirmOpen(false);
          setDisablePassword('');
          setDisableError('');
        }}
        onConfirm={handleDisableMfaDraft}
        type="warning"
        title={tr("Disable Authenticator App?")}
        isLoading={isSaving}
        description={
          <div className="space-y-3 mt-2">
            <p className="text-sm text-slate-600">
              {tr("This will remove your current authenticator app setup. You will need to re-enroll to use it for MFA. Your email OTP fallback will remain active.")}
            </p>
            <div className="space-y-1.5">
              <label htmlFor="disable-pwd" className="block text-xs font-semibold text-slate-700">
                {tr("Confirm your password to disable")}
              </label>
              <input
                id="disable-pwd"
                type="password"
                value={disablePassword}
                onChange={(e) => {
                  setDisablePassword(e.target.value);
                  setDisableError('');
                }}
                className={cn(
                  "w-full h-9 px-3 text-sm border bg-white rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500",
                  disableError ? "border-red-300" : "border-slate-300"
                )}
                placeholder={tr("Enter password")}
              />
              {disableError && <p className="text-xs font-medium text-red-600">{disableError}</p>}
            </div>
          </div>
        }
        confirmText="Disable"
        cancelText="Cancel"
      />
    </div>
  );
};
