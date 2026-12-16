import { navigateBack } from "@/lib/navigation/backNavigation";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CalendarClock, UserRound } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { FormSection } from "@/components/ui/form/FormSection";
import { Button } from "@/components/ui/button/Button";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { ESignatureModal } from "@/components/ui/esign-modal/ESignatureModal";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { useToast } from "@/components/ui/toast";
import { settingsApi } from "@/api/settings";
import { authApi } from "@/api/auth";
import { ROUTES } from "@/config/routes";
import { editTimeLimitedUser } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { extractApiMessage } from "@/utils/dictionaries";
import type { TimeLimitedUserGrant } from "@/types/userManagement.types";
import { TimeLimitedUserGrantFields } from "@/features/security-authorization/user-management/time-limited/components/TimeLimitedUserGrantFields";
import { toTimeLimitedUserIsoInstant, toTimeLimitedUserPickerDateTime } from "@/features/security-authorization/user-management/time-limited/utils/timeLimitedUserDate";
import { tr, trFormat } from "@/i18n";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

/** Full-page editor. The server re-evaluates the grant status/window after the signed update. */
export const TimeLimitedUserEditView: React.FC = () => {
  const { id = "" } = useParams<{ id: string }>();
  return <GrantEditor key={id} id={id} />;
};

const GrantEditor = ({ id }: { id: string }) => {
  const denyAccess = useDenyAccess();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [grant, setGrant] = useState<TimeLimitedUserGrant | null>(null);
  const [startDisplay, setStartDisplay] = useState("");
  const [endDisplay, setEndDisplay] = useState("");
  const [notifyEmailOnExpiry, setNotifyEmailOnExpiry] = useState(false);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [signOpen, setSignOpen] = useState(false);

  const loadGrant = useCallback(async () => {
    if (!id) { setLoadError("The time-limited grant identifier is missing."); setLoading(false); return; }
    setLoading(true);
    try {
      const data = await settingsApi.getTimeLimitedUserGrant(id);
      setGrant(data);
      setStartDisplay(toTimeLimitedUserPickerDateTime(data.startAt));
      setEndDisplay(toTimeLimitedUserPickerDateTime(data.endAt));
      setNotifyEmailOnExpiry(data.notifyEmailOnExpiry);
      setReason(data.reason ?? "");
      setLoadError(null);
    } catch (err) {
      if (denyAccess(err)) return;
      setLoadError(extractApiMessage(err, "Unable to load this time-limited access grant."));
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void loadGrant(); }, [loadGrant]);

  const startAt = toTimeLimitedUserIsoInstant(startDisplay);
  const endAt = toTimeLimitedUserIsoInstant(endDisplay);
  const isDirty = useMemo(() => !!grant && (startAt !== grant.startAt || endAt !== grant.endAt || notifyEmailOnExpiry !== grant.notifyEmailOnExpiry || reason.trim() !== (grant.reason ?? "")), [endAt, grant, notifyEmailOnExpiry, reason, startAt]);
  const canSave = Boolean(grant && grant.status === "ACTIVE" && startAt && endAt && startAt <= endAt && isDirty && !saving);
  // Leaving with a change that was not saved asks first (Cancel, the breadcrumb, the sidebar, a reload); the move after a successful Save is not a leave.
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, "Edit Time-Limited User", "the previous page");

  const confirmUpdate = async (signature: { username: string; password: string; reason: string }) => {
    // Keep a stable non-null snapshot through awaits; React state may change while the signature
    // verification request is in flight.
    const grantToUpdate = grant;
    if (!grantToUpdate || !canSave) return;
    setSaving(true);
    try {
      const verified = await authApi.verifyESignature({ username: signature.username, password: signature.password });
      await settingsApi.updateTimeLimitedUserGrant(grantToUpdate.id, {
        startAt,
        endAt,
        notifyEmailOnExpiry,
        reason: signature.reason || reason.trim() || undefined,
        signatureToken: verified.signatureToken,
      });
      showToast({ type: "success", title: tr("Access updated"), message: trFormat("The access period of {name} was changed.", { name: grantToUpdate.fullName }) });
      setSignOpen(false);
      navigate(ROUTES.SECURITY.TIME_LIMITED_USERS_DETAIL(grantToUpdate.id));
    } catch (err) {
      showToast({ type: "error", title: tr("Update Failed"), message: extractApiMessage(err, "Unable to update the time-limited access grant.") });
    } finally { setSaving(false); }
  };

  if (loading) return <FullPageLoading text="Loading time-limited user..." />;
  if (!grant || loadError) {
    return (
      <WarningBanner variant="warning" className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm font-medium text-amber-800">{loadError ?? "Time-limited access grant not found."}</p>
        <Button size="sm" variant="outline" onClick={() => navigateBack(navigate, null, ROUTES.SECURITY.TIME_LIMITED_USERS)}>{tr("Back to Time-Limited Users")}</Button>
      </WarningBanner>
    );
  }

  const detailUrl = ROUTES.SECURITY.TIME_LIMITED_USERS_DETAIL(grant.id);
  const editable = grant.status === "ACTIVE";
  return (
    <div className="flex h-full flex-col gap-6">
      <PageHeader
        title={tr("Edit Time-Limited User")}
        breadcrumbItems={editTimeLimitedUser(go, grant.id)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" onClick={() => go(detailUrl)}>{tr("Cancel")}</Button>
            <Button size="sm" variant="outline-emerald" className="whitespace-nowrap" disabled={!canSave} onClick={() => setSignOpen(true)}>{saving ? "Saving..." : "Save"}</Button>
          </div>
        }
      />

      {!editable && (
        <WarningBanner
          variant="warning"
          description={`Only an active grant can be edited. This grant is ${grant.status.toLowerCase()}.`}
        />
      )}

      <FormSection
        title={tr("User Information")}
        description={tr("The assigned account is read-only while editing its access window.")}
        icon={<UserRound className="h-4 w-4" />}
        contentClassName="p-4 md:p-5"
      >
        <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm">{tr("Full Name")}</p>
            <p className="text-xs font-medium text-slate-900 sm:text-sm">{grant.fullName}</p>
          </div>
          <div>
            <p className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm">{tr("Username")}</p>
            <p className="text-xs text-slate-700 sm:text-sm">{grant.username}</p>
          </div>
          <div>
            <p className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm">{tr("Email")}</p>
            <p className="break-words text-xs text-slate-700 sm:text-sm">{grant.email}</p>
          </div>
        </div>
      </FormSection>

      <FormSection
        title={tr("Access Window")}
        description={tr("Changes are applied after electronic-signature confirmation.")}
        icon={<CalendarClock className="h-4 w-4" />}
        contentClassName="p-4 md:p-5"
      >
        <TimeLimitedUserGrantFields
          startDisplay={startDisplay}
          endDisplay={endDisplay}
          notifyEmailOnExpiry={notifyEmailOnExpiry}
          reason={reason}
          onStartDisplayChange={setStartDisplay}
          onEndDisplayChange={setEndDisplay}
          onNotifyEmailOnExpiryChange={setNotifyEmailOnExpiry}
          onReasonChange={setReason}
          disabled={!editable || saving}
          reasonPlaceholder="Optional context for this change..."
        />
      </FormSection>

      <ESignatureModal
        isOpen={signOpen}
        onClose={() => setSignOpen(false)}
        onConfirm={confirmUpdate}
        actionTitle={`Update Time-Limited Access: ${grant.fullName}`}
        meaningDisplayName="Time-Limited User Grant Update"
        meaningCode="TIME_LIMITED_USER_GRANT"
      />
      {leaveModal}
    </div>
  );
};
