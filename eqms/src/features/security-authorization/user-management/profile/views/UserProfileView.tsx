import { useViewState } from "@/hooks/useViewState";
import React, { useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { User as UserIcon, Briefcase, GraduationCap, ShieldCheck, AlertTriangle, Camera, ChevronDown, SquareX, RotateCcw, LockOpen } from "lucide-react";
import { IconBan, IconBrandTelegram, IconLayoutGrid, IconLockOpen, IconMailUp, IconReload, IconRestore } from "@tabler/icons-react";
import { ROUTES } from "@/config/routes";
import { Button } from "@/components/ui/button/Button";
import { cn } from "@/components/ui/utils";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { Badge } from "@/components/ui/badge/Badge";
import { Avatar } from "@/components/ui/avatar";
import { PortalDropdownMenu } from "@/components/ui/dropdown";
import { FormModal } from "@/components/ui/modal/FormModal";
import { useToast } from "@/components/ui/toast";
import { usePortalDropdown } from "@/hooks/usePortalDropdown";
import { userProfile as userProfileBreadcrumb } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { ResetPasswordModal } from "@/features/security-authorization/user-management/profile/components/ResetPasswordModal";
import { ResetMfaModal } from "@/features/security-authorization/user-management/profile/components/ResetMfaModal";
import { passwordUserTokens } from "@/features/security-authorization/user-management/profile/components/passwordUserTokens";
import { UnlockAccountModal } from "@/features/security-authorization/user-management/profile/components/UnlockAccountModal";
import { UserProfileSummary } from "@/features/security-authorization/user-management/profile/components/UserProfileSummary";
import { AUDIT_PROFILE_TAB, ProfileTabLayout, profileTabItems } from "@/features/security-authorization/user-management/profile/components/ProfileTabLayout";
import { usePermissions } from "@/hooks/usePermissions";
import type { ProfileTabId } from "@/features/security-authorization/user-management/profile/components/ProfileTabLayout";
import { SuspendModal } from "@/features/security-authorization/user-management/profile/components/SuspendModal";
import { TerminateModal } from "@/features/security-authorization/user-management/profile/components/TerminateModal";
import { PersonalTab } from "@/features/security-authorization/user-management/profile/tabs/PersonalTab";
import { EmploymentTab } from "@/features/security-authorization/user-management/profile/tabs/EmploymentTab";
import { QualificationsTab } from "@/features/security-authorization/user-management/profile/tabs/QualificationsTab";
import { AccountStatusTab } from "@/features/security-authorization/user-management/profile/tabs/AccountStatusTab";
import { SecurityAuthorizationTab } from "@/features/security-authorization/user-management/profile/tabs/SecurityAuthorizationTab";
import type { User } from "@/types/userManagement.types";
import { formatDate } from "@/utils/format";
import { useUserProfile } from "@/features/security-authorization/user-management/profile/hooks/useUserProfile";
import { navigateBack } from "@/lib/navigation/backNavigation";
import { settingsApi } from "@/api/settings";
import type { UserActionCapabilitiesResponse } from "@/api/settings";
import { subscribeNotificationRealtime } from "@/lib/realtime/notificationRealtime";
import { AvatarCropModal } from "@/components/ui/avatar/AvatarCropModal";
import { isAvatarFileWithinLimit, isSupportedAvatarFile } from "@/utils/avatar";
import { tr } from "@/i18n";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";

type MainTab = ProfileTabId;

/** `renderAuditTrail` draws the Audit Trail tab; src/app passes the Audit Trail screen in so this feature does not import it. */
type ProfileProps = { renderAuditTrail?: (userId: string) => React.ReactNode };

export const UserProfileView: React.FC<ProfileProps> = ({ renderAuditTrail }) => {
  const { userId } = useParams<{ userId: string }>();
  // Keep drafts, dialogs and pending actions scoped to a single account.
  return <ProfileContent key={userId} userId={userId} renderAuditTrail={renderAuditTrail} />;
};

const ProfileContent = ({ userId, renderAuditTrail }: ProfileProps & { userId?: string }) => {
  const navigate = useNavigate();
  const location = useLocation();

  const {
    user,
    draft,
    isEditingProfile,
    isDraftDirty,
    changedFields,
    certifications,
    draftDepartments,
    managerOptions,
    yearsOfService,
    startEdit,
    saveAll,
    cancelEdit,
    resetEdit,
    updateField,
    updateMfaRequiredByAdmin,
    updateSeniorManagement,
    saveCert,
    deleteCert,
    suspendUser,
    terminateUser,
    reinstateUser,
    setUser,
    educationList,
    saveEdu,
    deleteEdu,
    lookupPositions,
    businessUnitOptions,
    languageOptions,
    avatarPreview,
    isAvatarSaving,
    handleAvatarChange,
    fieldErrors,
    isLoading,
  } = useUserProfile(userId);

  const [resetPasswordModal, setResetPasswordModal] = useState(false);
  const [resetMfaModal, setResetMfaModal] = useState(false);
  const [suspendModal, setSuspendModal] = useState(false);
  const [terminateModal, setTerminateModal] = useState(false);
  const [reinstateModal, setReinstateModal] = useState(false);
  const [unlockModal, setUnlockModal] = useState(false);
  const [isNavigating, setIsNavigating] = useState(false);
  const [activeTab, setActiveTab] = useViewState<MainTab>("UserProfileView.activeTab", "personal");
  const [capabilities, setCapabilities] = useState<UserActionCapabilitiesResponse | null>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [isAvatarCropOpen, setIsAvatarCropOpen] = useState(false);
  const [avatarImageToCrop, setAvatarImageToCrop] = useState("");
  const { showToast } = useToast();

  const capabilityRequest = useRef(0);
  const loadCapabilities = React.useCallback(async () => {
    if (!userId) return;
    const request = ++capabilityRequest.current;
    try {
      const response = await settingsApi.getUserCapabilities(userId);
      if (request === capabilityRequest.current) {
        setCapabilities(response.userId === userId ? response : null);
      }
    } catch {
      if (request === capabilityRequest.current) setCapabilities(null);
    }
  }, [userId]);

  React.useEffect(() => {
    void loadCapabilities();
    return () => { capabilityRequest.current++; };
  }, [loadCapabilities]);

  const canPerform = (action: string) => Boolean(capabilities?.actions?.[action]?.allowed);

  const handleBack = () => {
    setIsNavigating(true);
    setTimeout(() => navigateBack(navigate, location.state, ROUTES.SETTINGS.USERS), 600);
  };

  const handleConfirmSuspend = async (reason: string, suspendedUntil: string, signatureToken: string, suspensionKind?: "LONG_LEAVE" | "OTHER") => {
    await suspendUser(reason, suspendedUntil, signatureToken, suspensionKind);
    await loadCapabilities();
    setSuspendModal(false);
  };

  const handleConfirmTerminate = async (reason: string, terminationDate: string, signatureToken: string) => {
    await terminateUser(reason, terminationDate, signatureToken);
    await loadCapabilities();
    setTerminateModal(false);
  };

  const handleConfirmReinstate = async () => {
    await reinstateUser();
    await loadCapabilities();
    setReinstateModal(false);
  };

  const handleUnlockSuccess = (updated: User) => {
    setUser(updated);
    void loadCapabilities();
    setUnlockModal(false);
  };

  const { hasPermissionAlias } = usePermissions();
  // The user's whole history is the Audit Trail screen of the menu, so it needs the same permission.
  const canSeeAudit = hasPermissionAlias("audittrail.module.view");
  // The tab that holds a field changed in the edit that is not saved yet carries the amber dot.
  const TAB_FIELDS: Partial<Record<ProfileTabId, ReadonlyArray<keyof User>>> = {
    personal: ["address", "dateOfBirth", "email", "employeeCode", "fullName", "gender", "idNumber", "language", "nationality", "phone", "username"],
    employment: ["businessUnit", "department", "employmentType", "managerName", "position", "seniorManagement", "startDate"],
    qualifications: ["areaOfExpertise", "previousEmployer", "professionalLevel", "yearsOfExperience"],
    security: ["mfaRequiredByAdmin"],
  };
  const tabs = [...profileTabItems((id) => (isEditingProfile && TAB_FIELDS[id] && changedFields(TAB_FIELDS[id]!) ? { dot: true, dotLabel: tr("Not saved yet") } : {})), ...(canSeeAudit ? [{ id: AUDIT_PROFILE_TAB.id, label: AUDIT_PROFILE_TAB.label, icon: AUDIT_PROFILE_TAB.icon }] : [])];

  const handleAvatarClick = () => {
    if (!canPerform("edit")) return;
    avatarInputRef.current?.click();
  };

  const handleAvatarFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!isSupportedAvatarFile(file)) {
      showToast({
        type: "error",
        title: tr("Invalid Avatar"),
        message: tr("Only .png or .jpg files are accepted."),
      });
      return;
    }
    if (!isAvatarFileWithinLimit(file)) {
      showToast({
        type: "error",
        title: tr("Invalid Avatar"),
        message: tr("File size exceeds 5MB limit."),
      });
      return;
    }

    setAvatarImageToCrop(URL.createObjectURL(file));
    setIsAvatarCropOpen(true);
  };

  const closeAvatarCrop = () => {
    if (avatarImageToCrop) URL.revokeObjectURL(avatarImageToCrop);
    setAvatarImageToCrop("");
    setIsAvatarCropOpen(false);
  };

  const handleAvatarCropComplete = (croppedBlob: Blob) => {
    if (avatarImageToCrop) URL.revokeObjectURL(avatarImageToCrop);
    setAvatarImageToCrop("");
    setIsAvatarCropOpen(false);
    void handleAvatarChange(new File([croppedBlob], "avatar.jpg", { type: "image/jpeg" }));
  };

  if (isLoading) return <FullPageLoading text="Loading..." />;
  if (!userId || user.id !== userId) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p role="alert">{tr("Unable to load user profile.")}</p>
        <Button onClick={handleBack} variant="outline-emerald" size="sm" disabled={isNavigating}>{tr("Back")}</Button>
      </div>
    );
  }

  const avatarNode = (
    <div className="group relative h-16 w-16 shrink-0 overflow-hidden rounded-full shadow-md">
      <Avatar name={user.fullName} src={avatarPreview} tone="solid" className="h-16 w-16 text-xl" />
      <button
        type="button"
        onClick={handleAvatarClick}
        disabled={!canPerform("edit") || isAvatarSaving}
        className="absolute inset-0 flex items-center justify-center rounded-full bg-black/0 transition-colors hover:bg-black/20 disabled:cursor-not-allowed"
        aria-label={tr("Change avatar")}
      >
        <Camera className="h-4.5 w-4.5 text-white opacity-0 transition-opacity group-hover:opacity-100" />
      </button>
      <input
        ref={avatarInputRef}
        type="file"
        accept=".png,.jpg,.jpeg"
        className="hidden"
        onChange={handleAvatarFileChange}
      />
    </div>
  );

  return (
    <div className="flex w-full flex-1 flex-col gap-4 md:gap-6">
      <PageHeader
        title={tr("User Profile")}
        breadcrumbItems={userProfileBreadcrumb(navigate, user.fullName)}
        actions={
          <>
            <Button onClick={handleBack} variant="outline-emerald" size="sm" className="gap-2 whitespace-nowrap">{tr("Back")}</Button>
            {/* One Edit/Save/Cancel/Reset for the whole page -- covers every plain field across
                Personal Information, Professional Qualifications, and the MFA requirement
                checkbox in one draft/save cycle. Access Profiles and Education/Certifications
                are deliberately excluded (their own instant-action UI, see useUserProfile). */}
            {canPerform("edit") && (
              isEditingProfile ? (
                <>
                  <Button variant="outline-emerald" size="sm" onClick={resetEdit} disabled={!isDraftDirty} className="whitespace-nowrap">{tr("Reset")}</Button>
                  <Button variant="outline-emerald" size="sm" onClick={cancelEdit} className="whitespace-nowrap">{tr("Cancel")}</Button>
                  <Button variant="outline-emerald" size="sm" onClick={saveAll} className="whitespace-nowrap">{tr("Save")}</Button>
                </>
              ) : (
                <Button variant="outline-emerald" size="sm" onClick={startEdit} className="whitespace-nowrap">{tr("Edit Profile")}</Button>
              )
            )}
          </>
        }
      />

      {/* Alert banners -- deliberately outside the hero identity card below, so a warning never
          shares a background with the avatar/name block it isn't about. */}
      {user.accountLocked && (
        <WarningBanner variant="error" className="flex items-start justify-between gap-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-rose-600" />
            <div>
              <p className="font-semibold text-rose-700">{tr("Account Locked")}</p>
              <p className="mt-0.5 text-rose-600">
                {tr("Login is locked out after too many failed login attempts.")}
              </p>
            </div>
          </div>
          {canPerform("unlock") && (
            <Button size="sm" variant="outline-emerald" onClick={() => setUnlockModal(true)} className="gap-1.5 whitespace-nowrap flex-shrink-0">
              <IconLockOpen className="h-3.5 w-3.5" />
              {tr("Unlock Account")}
            </Button>
          )}
        </WarningBanner>
      )}
      {(user.status === "Suspended" || user.status === "Terminated") && (
        <div className={cn(
          "flex items-start justify-between gap-2.5 rounded-xl border px-4 py-3 text-xs",
          user.status === "Suspended"
            ? "bg-amber-50 border-amber-200"
            : "bg-rose-50 border-rose-200"
        )}>
          <div className="flex items-start gap-2.5">
            <AlertTriangle className={cn("h-4 w-4 mt-0.5 shrink-0", user.status === "Suspended" ? "text-amber-600" : "text-rose-600")} />
            <div>
              <p className={cn("font-semibold", user.status === "Suspended" ? "text-amber-700" : "text-rose-700")}>
                {user.status === "Suspended" ? tr("Account Suspended") : tr("Employee Terminated")}
              </p>
              <p className={cn("mt-0.5", user.status === "Suspended" ? "text-amber-600" : "text-rose-600")}>
                {user.status === "Suspended"
                  ? `Reason: ${user.suspendReason || "—"} · ${user.suspendedUntil ? `Until: ${formatDate(user.suspendedUntil)}` : "Indefinite"}`
                  : `Reason: ${user.terminationReason || "—"} · Date: ${user.terminationDate ? formatDate(user.terminationDate) : "—"}`}
              </p>
            </div>
          </div>
          {user.status === "Suspended" && canPerform("reinstate") && (
            <Button size="sm" variant="outline-emerald" onClick={() => setReinstateModal(true)} className="gap-1.5 whitespace-nowrap shrink-0">
              <IconReload className="h-3.5 w-3.5" />
              {tr("Reinstate")}
            </Button>
          )}
        </div>
      )}

      <ProfileTabLayout
        summary={<UserProfileSummary user={user} avatar={avatarNode} />}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        panelBadge={isEditingProfile ? <Badge color="emerald" size="sm">{tr("Editing")}</Badge> : undefined}
      >
          {activeTab === "audit" && canSeeAudit && renderAuditTrail?.(user.id)}
          {activeTab === "personal" && (
            <PersonalTab
              user={user}
              draft={draft}
              isEditing={isEditingProfile}
              languageOptions={languageOptions}
              onDraftChange={updateField}
              fieldErrors={fieldErrors}
            />
          )}
          {activeTab === "employment" && (
            <EmploymentTab
              user={user}
              draft={draft}
              isEditing={isEditingProfile}
              draftDepartments={draftDepartments}
              businessUnitOptions={businessUnitOptions}
              managerOptions={managerOptions}
              positionOptions={lookupPositions}
              yearsOfService={yearsOfService}
              onDraftChange={updateField}
              onSeniorChange={updateSeniorManagement}
              fieldErrors={fieldErrors}
            />
          )}
          {activeTab === "qualifications" && (
            <QualificationsTab
              user={user}
              draft={draft}
              isEditing={isEditingProfile}
              fieldErrors={fieldErrors}
              certifications={certifications}
              educationList={educationList}
              canEdit={canPerform("edit")}
              onDraftChange={updateField}
              onCertSave={saveCert}
              onCertDelete={deleteCert}
              onEduSave={saveEdu}
              onEduDelete={deleteEdu}
            />
          )}
          {activeTab === "account" && (
            <AccountStatusTab
              user={user}
              canResetPassword={canPerform("resetPassword")}
              canSuspend={canPerform("suspend")}
              canTerminate={canPerform("terminate")}
              canReinstate={canPerform("reinstate")}
              canUnlock={canPerform("unlock")}
              canResetMfa={canPerform("resetMfa")}
              onResetMfa={() => setResetMfaModal(true)}
              onResetPassword={() => setResetPasswordModal(true)}
              onSuspend={() => setSuspendModal(true)}
              onTerminate={() => setTerminateModal(true)}
              onReinstate={() => setReinstateModal(true)}
              onUnlock={() => setUnlockModal(true)}
            />
          )}
          {activeTab === "security" && (
            <SecurityAuthorizationTab
              user={user}
              canEdit={canPerform("edit")}
              mfaRequiredByAdmin={Boolean(draft.mfaRequiredByAdmin)}
              isEditingProfile={isEditingProfile}
              onMfaRequiredByAdminChange={updateMfaRequiredByAdmin}
            />
          )}
      </ProfileTabLayout>

      <ResetMfaModal
        isOpen={resetMfaModal}
        onClose={() => setResetMfaModal(false)}
        userId={user.id}
        userName={user.fullName}
        onSuccess={() => void loadCapabilities()}
      />

      <ResetPasswordModal
        isOpen={resetPasswordModal}
        onClose={() => setResetPasswordModal(false)}
        userId={user.id}
        userName={user.fullName}
        userTokens={passwordUserTokens(user)}
      />

      <SuspendModal
        isOpen={suspendModal}
        onClose={() => setSuspendModal(false)}
        onConfirm={handleConfirmSuspend}
        userName={user.fullName}
      />

      <TerminateModal
        isOpen={terminateModal}
        onClose={() => setTerminateModal(false)}
        onConfirm={handleConfirmTerminate}
        userName={user.fullName}
      />

      <AlertModal
        isOpen={reinstateModal}
        onClose={() => setReinstateModal(false)}
        onConfirm={handleConfirmReinstate}
        type="confirm"
        title={tr("Reinstate User")}
        description={`Are you sure you want to reinstate ${user.fullName}? Their account will be set to Active and they will regain full access.`}
        confirmText={tr("Yes, Reinstate")}
        cancelText="Cancel"
        showCancel
      />

      <UnlockAccountModal
        isOpen={unlockModal}
        onClose={() => setUnlockModal(false)}
        userId={user.id}
        userName={user.fullName}
        userEmail={user.email}
        onSuccess={handleUnlockSuccess}
      />

      <AvatarCropModal
        imageSrc={avatarImageToCrop}
        isOpen={isAvatarCropOpen}
        onClose={closeAvatarCrop}
        onCropComplete={handleAvatarCropComplete}
      />

      {isNavigating && <FullPageLoading text="Loading..." />}
    </div>
  );
};
