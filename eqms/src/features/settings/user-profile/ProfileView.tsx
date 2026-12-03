import { useViewState } from "@/hooks/useViewState";
import { useLeaveGuard } from '@/hooks/useLeaveGuard';
import React, { useState, useEffect, useMemo } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ROUTES } from '@/app/routes.constants';
import { Button } from '@/components/ui/button/Button';
import { TabNav } from '@/components/ui/tabs/TabNav';
import { cn } from '@/components/ui/utils';
import { useToast } from '@/components/ui/toast';
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { PageHeader } from '@/components/ui/page/PageHeader';
import { personalInformation } from '@/components/ui/breadcrumb/breadcrumbs/settings';
import { resolveConfiguredNavigationLabel } from '@/app/navigation';
import { useBranding } from '@/components/branding/BrandLogo';
import { navigateBack } from '@/app/navigation/backNavigation';
import { AccountInfoTab } from "./AccountInfoTab";
import { PasswordTab } from "./PasswordTab";
import { EmailConfirmModal } from "./EmailConfirmModal";
import { usePasswordPolicy } from '@/features/auth/usePasswordPolicy';
import { evaluatePasswordPolicy } from '@/features/auth/passwordPolicyRules';
import { authApi } from '@/services/api/auth';
import { getApiErrorMessage } from '@/utils/apiError';
import { useAuth } from '@/contexts/AuthContext';
import { isAvatarFileWithinLimit, isSupportedAvatarFile, readFileAsDataUrl } from '@/utils/avatar';
import { tr, getCatalogLanguage } from "@/i18n";

/** Fixed, so the tab bar is handed the same list on every keystroke. */
const PROFILE_TABS = [
    { id: 'account', label: 'Account' },
    { id: 'password', label: 'Password' },
];

interface ProfileViewProps {
    onBack?: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({ onBack }) => {
    const navigate = useNavigate();
    const { user: authUser, updateUser: updateAuthUser } = useAuth();
    const { navigationLabelOverrides } = useBranding();
    const [activeTab, setActiveTab] = useViewState("ProfileView.activeTab", 'account');
    const { showToast } = useToast();
    const [avatarPreview, setAvatarPreview] = useState<string>('');
    const [originalAvatarPreview, setOriginalAvatarPreview] = useState<string>('');
    const [hasAvatarChanged, setHasAvatarChanged] = useState(false);
    const [isNavigating, setIsNavigating] = useState(false);
    const [isLoadingProfile, setIsLoadingProfile] = useState(true);

    // Password state
    const [passwordData, setPasswordData] = useState({
        newPassword: '',
        confirmPassword: '',
    });
    const [showPasswords, setShowPasswords] = useState({
        new: false,
        confirm: false,
    });
    const [passwordErrors, setPasswordErrors] = useState({
        newPassword: '',
        confirmPassword: '',
    });
    const [logoutAllSessions, setLogoutAllSessions] = useState(true);
    // A new e-mail is confirmed with the person's own username and password before anything is saved
    const [emailConfirm, setEmailConfirm] = useState({ open: false, error: '' });

    const [originalFormData, setOriginalFormData] = useState({
        fullName: '',
        username: '',
        employeeCode: '',
        position: '',
        department: '',
        businessUnit: '',
        employmentType: '',
        startDate: '',
        nationality: '',
        accessProfiles: '',
        email: '',
        phone: '',
    });

    const [formData, setFormData] = useState(originalFormData);
    const [passwordChangedAt, setPasswordChangedAt] = useState('');

    // Editing state for contact fields
    const [editingFields, setEditingFields] = useState({
        email: false,
        phone: false,
    });

    const hasProfileChanges =
        formData.email !== originalFormData.email ||
        formData.phone !== originalFormData.phone ||
        hasAvatarChanged;

    const hasPasswordChanges =
        passwordData.newPassword !== '' ||
        passwordData.confirmPassword !== '';

    // Check if there are any meaningful changes (profile diff or password)
    const hasChanges =
        hasProfileChanges || hasPasswordChanges;
    // Leaving with changes that were not saved asks first (Back, the breadcrumb, the sidebar, a reload).
    const { go, confirmLeave, modal: leaveModal } = useLeaveGuard(hasChanges, tr('Personal Information'), tr('the previous page'));

    // The verification of the saved e-mail address (DEC-SEC-2026-12-03-02); null while unknown, so nothing is claimed before the server answers
    const [emailStatus, setEmailStatus] = useState<{ verified: boolean; verifiedAt: string | null; sentAt: string | null } | null>(null);
    const [resendingVerification, setResendingVerification] = useState(false);
    const loadEmailStatus = async () => {
        try {
            const status = await authApi.getAccountStatus();
            setEmailStatus({ verified: status.emailVerified, verifiedAt: status.emailVerifiedAt, sentAt: status.emailVerificationSentAt });
        } catch {
            setEmailStatus(null);
        }
    };
    const handleResendVerification = async () => {
        setResendingVerification(true);
        try {
            await authApi.resendEmailVerification();
            showToast({ type: 'success', title: 'Success', message: tr('A verification e-mail was sent to {email}.').replace('{email}', originalFormData.email) });
            await loadEmailStatus();
        } catch (error) {
            showToast({ type: 'error', title: 'Error', message: getApiErrorMessage(error, 'The verification e-mail could not be sent.') });
        } finally {
            setResendingVerification(false);
        }
    };

    const loadProfile = async () => {
        try {
            setIsLoadingProfile(true);
            const user = await authApi.getCurrentUser();
            const data = {
                fullName: user.fullName || '',
                username: user.username || '',
                employeeCode: user.employeeCode || '',
                position: user.position || '',
                department: user.department || '',
                businessUnit: user.businessUnit || '',
                employmentType: user.employmentType || '',
                startDate: user.startDate || '',
                nationality: user.nationality || '',
                accessProfiles: (user.accessProfileNames && user.accessProfileNames.length > 0)
                    ? user.accessProfileNames.join(', ')
                    : tr('Unassigned'),
                email: user.email || '',
                phone: user.phone || '',
            };
            setOriginalFormData(data);
            setFormData(data);
            if (user.avatar) {
                setAvatarPreview(user.avatar);
                setOriginalAvatarPreview(user.avatar);
            } else {
                setAvatarPreview('');
                setOriginalAvatarPreview('');
            }
            if (user.passwordChangedAt) {
                setPasswordChangedAt(user.passwordChangedAt);
            }
            void loadEmailStatus();
        } catch (error) {
            showToast({ type: 'error', title: 'Error', message: 'Failed to load user profile.' });
        } finally {
            setIsLoadingProfile(false);
        }
    };

    useEffect(() => {
        loadProfile();
    }, []);

    const handleInputChange = (field: string, value: string) => {
        setFormData(prev => ({ ...prev, [field]: value }));
    };

    const handleAvatarChange = async (file: File) => {
        if (!isSupportedAvatarFile(file)) {
            showToast({ type: 'error', title: 'Error', message: tr('Only .png or .jpg files are accepted.') });
            return;
        }
        if (!isAvatarFileWithinLimit(file)) {
            showToast({ type: 'error', title: 'Error', message: tr('File size exceeds 5MB limit.') });
            return;
        }

        try {
            const dataUrl = await readFileAsDataUrl(file);
            setAvatarPreview(dataUrl);
            setHasAvatarChanged(true);
        } catch (error) {
            setAvatarPreview(originalAvatarPreview);
            setHasAvatarChanged(false);
            showToast({ type: 'error', title: 'Error', message: 'Failed to update avatar.' });
        }
    };

    const handleToggleEdit = (field: 'email' | 'phone') => {
        setEditingFields(prev => ({ ...prev, [field]: !prev[field] }));
    };

    const handlePasswordChange = (field: 'newPassword' | 'confirmPassword', value: string) => {
        setPasswordData(prev => ({ ...prev, [field]: value }));
        setPasswordErrors(prev => ({ ...prev, [field]: '' }));
    };

    const togglePasswordVisibility = (field: 'new' | 'confirm') => {
        setShowPasswords(prev => ({ ...prev, [field]: !prev[field] }));
    };

    const passwordPolicy = usePasswordPolicy();
    const passwordUserTokens = useMemo(
        () => [
            originalFormData.username,
            originalFormData.email.split('@')[0],
            ...originalFormData.fullName.split(/\s+/),
        ],
        [originalFormData.username, originalFormData.email, originalFormData.fullName],
    );

    // Built once per change of what they are made from, not on every keystroke: the header re-publishes its breadcrumbs whenever it is handed a new list.
    const breadcrumbItems = useMemo(() => personalInformation(go), [go]);
    const pageTitle = useMemo(() => {
        const base = tr(resolveConfiguredNavigationLabel('Personal Information', navigationLabelOverrides));
        const displayName = authUser?.fullName || authUser?.username;
        return displayName ? `${base} - ${displayName}` : base;
    }, [navigationLabelOverrides, authUser?.fullName, authUser?.username, getCatalogLanguage()]);

    const handleSubmit = async (credentials?: { username: string; password: string }) => {
        let hasError = false;
        const newErrors = {
            newPassword: '',
            confirmPassword: '',
        };

        // A new e-mail is checked here first; the server checks it again (format, not used by another account)
        if (formData.email !== originalFormData.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
            showToast({ type: 'error', title: 'Error', message: 'Enter a valid e-mail address' });
            return;
        }

        // If user is changing password, validate it
        if (hasPasswordChanges) {
            if (!passwordData.newPassword) {
                newErrors.newPassword = 'New password is required';
                hasError = true;
            } else {
                if (!evaluatePasswordPolicy(passwordData.newPassword, passwordPolicy, passwordUserTokens).isValid) {
                    newErrors.newPassword = 'Password does not meet all requirements';
                    hasError = true;
                }
            }

            if (!passwordData.confirmPassword) {
                newErrors.confirmPassword = 'Please confirm your new password';
                hasError = true;
            } else if (passwordData.newPassword !== passwordData.confirmPassword) {
                newErrors.confirmPassword = 'Passwords do not match';
                hasError = true;
            }

            setPasswordErrors(newErrors);
        }

        if (hasError) return;

        const emailChanged = formData.email !== originalFormData.email;
        if (emailChanged && !credentials) {
            setEmailConfirm({ open: true, error: '' });
            return;
        }

        try {
            setIsNavigating(true);

            const savePasswordChanges = async () => {
                if (!hasPasswordChanges) {
                    return;
                }

                await authApi.changePassword({
                    currentPassword: '',
                    newPassword: passwordData.newPassword,
                    confirmPassword: passwordData.confirmPassword,
                });

                if (logoutAllSessions) {
                    await authApi.revokeOtherSessions();
                }
            };

            const saveProfileChanges = async () => {
                if (!hasProfileChanges) {
                    return;
                }

                const profileUpdates: {
                    email?: string;
                    phone?: string;
                    avatar?: string;
                    username?: string;
                    password?: string;
                } = {};

                if (emailChanged && credentials) {
                    profileUpdates.email = formData.email;
                    profileUpdates.username = credentials.username;
                    profileUpdates.password = credentials.password;
                }
                if (formData.phone !== originalFormData.phone) {
                    profileUpdates.phone = formData.phone;
                }
                if (hasAvatarChanged) {
                    profileUpdates.avatar = avatarPreview;
                }

                const updated = await authApi.updateProfile(profileUpdates);

                if (updated.avatar !== undefined) {
                    setAvatarPreview(updated.avatar || '');
                    setOriginalAvatarPreview(updated.avatar || '');
                } else if (hasAvatarChanged) {
                    setOriginalAvatarPreview(avatarPreview);
                }

                if (authUser?.id === updated.id) {
                    updateAuthUser({ ...authUser, avatar: updated.avatar ?? avatarPreview });
                }
            };

            // The profile first: a refused e-mail confirmation then leaves the password as it was, so the person can simply try again
            await saveProfileChanges();
            await savePasswordChanges();
            setEmailConfirm({ open: false, error: '' });

            showToast({
                type: 'success',
                title: 'Success',
                message: emailChanged
                    ? tr('Changes saved. A verification e-mail was sent to {email}: press its button to verify the address.').replace('{email}', formData.email.trim())
                    : 'Changes saved successfully.',
            });
            
            await loadProfile();

            setPasswordData({
                newPassword: '',
                confirmPassword: '',
            });
            setHasAvatarChanged(false);
            setEditingFields({ email: false, phone: false });
        } catch (error) {
            console.error('Failed to save profile changes', error);
            if (credentials) {
                // Shown in the confirmation dialog, which stays open for another try
                setEmailConfirm({ open: true, error: getApiErrorMessage(error, 'Failed to save changes. Please try again.') });
                return;
            }
            // The server's own reason, for example "You cannot reuse any of your last 5 passwords", so the person knows what to change.
            showToast({ type: 'error', title: 'Error', message: getApiErrorMessage(error, 'Failed to save changes. Please try again.') });
        } finally {
            setIsNavigating(false);
        }
    };

    const handleCancel = () => {
        // Reset form data to original
        setFormData(originalFormData);
        // Reset editing states
        setEditingFields({ email: false, phone: false });
        // Reset password fields
        setPasswordData({ newPassword: '', confirmPassword: '' });
        setPasswordErrors({ newPassword: '', confirmPassword: '' });
        // Reset avatar
        setAvatarPreview(originalAvatarPreview);
        setHasAvatarChanged(false);
    };

    const handleBack = () => confirmLeave(() => {
        setIsNavigating(true);
        setTimeout(() => {
            if (onBack) {
                onBack();
            } else {
                navigateBack(navigate, null, ROUTES.DASHBOARD);
            }
            setIsNavigating(false);
        }, 600);
    });

    if (isLoadingProfile) {
        return <FullPageLoading text="Loading user profile..." />;
    }

    return (
        <div className="space-y-4 sm:space-y-6 w-full flex-1 flex flex-col">
            <PageHeader
                title={pageTitle}
                breadcrumbItems={breadcrumbItems}
                actions={
                    <div className="flex items-center gap-2 md:gap-3 flex-wrap">
                        <Button
                            onClick={handleBack}
                            variant="outline-emerald"
                            size="sm"
                            className="whitespace-nowrap flex items-center gap-1.5 md:gap-2 touch-manipulation"
                        >
                            {tr("Back")}
                        </Button>
                        <Button
                            size='sm'
                            onClick={() => handleSubmit()}
                            variant="outline-emerald"
                            disabled={!hasChanges}
                            className="whitespace-nowrap flex items-center gap-1.5 md:gap-2 touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {tr("Save")}
                        </Button>
                    </div>
                }
            />

            {/* Main Content Card */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
                {/* Tab Navigation */}
                <TabNav
                    tabs={PROFILE_TABS.map((item) => ({ ...item, dot: item.id === 'password' ? hasPasswordChanges : hasProfileChanges, dotLabel: tr("Not saved yet") }))}
                    activeTab={activeTab}
                    onChange={setActiveTab}
                />

                {/* Content */}
                <div className="p-4 md:p-5">
                    {activeTab === 'account' && (
                        <AccountInfoTab
                            formData={formData}
                            avatarPreview={avatarPreview}
                            editingFields={editingFields}
                            onInputChange={handleInputChange}
                            onAvatarChange={handleAvatarChange}
                            onToggleEdit={handleToggleEdit}
                            emailStatus={emailStatus}
                            onResendVerification={handleResendVerification}
                            resendingVerification={resendingVerification}
                        />
                    )}

                    {activeTab === 'password' && (
                        <PasswordTab
                            passwordData={passwordData}
                            showPasswords={showPasswords}
                            passwordErrors={passwordErrors}
                            logoutAllSessions={logoutAllSessions}
                            onPasswordChange={handlePasswordChange}
                            onTogglePasswordVisibility={togglePasswordVisibility}
                            onLogoutAllSessionsChange={setLogoutAllSessions}
                            passwordChangedAt={passwordChangedAt}
                            passwordPolicy={passwordPolicy}
                            userTokens={passwordUserTokens}
                            username={originalFormData.username}
                        />
                    )}
                </div>
            </div>

            {/* Action Buttons Footer - Detached from card */}
            <div className="flex items-center gap-2 md:gap-3 flex-wrap mt-2 sm:mt-4">
                <Button
                    size='sm'
                    variant="outline-emerald"
                    onClick={handleCancel}
                    className="whitespace-nowrap flex items-center gap-1.5 md:gap-2 touch-manipulation"
                >
                    {tr("Cancel")}
                </Button>
                <Button
                    size='sm'
                    onClick={() => handleSubmit()}
                    variant="outline-emerald"
                    disabled={!hasChanges}
                    className="whitespace-nowrap flex items-center gap-1.5 md:gap-2 touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    {tr("Save")}
                </Button>
            </div>
            <EmailConfirmModal
                isOpen={emailConfirm.open}
                newEmail={formData.email.trim()}
                isLoading={isNavigating}
                error={emailConfirm.error}
                onClose={() => setEmailConfirm({ open: false, error: '' })}
                onConfirm={(credentials) => void handleSubmit(credentials)}
            />
            {isNavigating && !emailConfirm.open && <FullPageLoading text="Loading..." />}
            {leaveModal}
        </div>
    );
};
