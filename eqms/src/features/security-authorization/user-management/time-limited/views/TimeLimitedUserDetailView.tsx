import { navigateBack } from "@/lib/navigation/backNavigation";
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CalendarClock, ShieldCheck, UserRound } from "lucide-react";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { FormSection } from "@/components/ui/form/FormSection";
import { Button } from "@/components/ui/button/Button";
import { Badge } from "@/components/ui/badge/Badge";
import { flagColor } from "@/utils/status";
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { usePermissions } from "@/hooks/usePermissions";
import { settingsApi } from "@/api/settings";
import { ROUTES } from "@/config/routes";
import { timeLimitedUserDetail } from "@/components/ui/breadcrumb/breadcrumbs.config";
import { formatDateTime } from "@/utils/format";
import { extractApiMessage } from "@/utils/dictionaries";
import type { TimeLimitedUserGrant } from "@/types/userManagement.types";
import { tr } from "@/i18n";
import { statusColor } from "@/components/ui/badge/statusColors";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

const WINDOW_STATE: Record<
  string,
  { label: string; color: "emerald" | "amber" | "slate" | "rose" }
> = {
  PENDING: { label: "Pending", color: "amber" },
  IN_WINDOW: { label: "Active", color: "emerald" },
  EXPIRED: { label: "Expired", color: "slate" },
  CANCELLED: { label: "Cancelled", color: "rose" },
};

const DetailField = ({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) => (
  <div>
    <p className="mb-1.5 text-xs font-medium text-slate-700 sm:text-sm">{label}</p>
    <div className="text-xs text-slate-700 sm:text-sm">{children}</div>
  </div>
);

/** Authoritative, full-page view of one time-limited grant. */
export const TimeLimitedUserDetailView: React.FC = () => {
  const { id = "" } = useParams<{ id: string }>();
  return <GrantDetails key={id} id={id} />;
};

const GrantDetails = ({ id }: { id: string }) => {
  const denyAccess = useDenyAccess();
  const navigate = useNavigate();
  const { hasPermissionAlias } = usePermissions();
  const [grant, setGrant] = useState<TimeLimitedUserGrant | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadGrant = useCallback(async () => {
    if (!id) {
      setError("The time-limited grant identifier is missing.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setGrant(await settingsApi.getTimeLimitedUserGrant(id));
    } catch (err) {
      if (denyAccess(err)) return;
      setError(
        extractApiMessage(
          err,
          "Unable to load this time-limited access grant.",
        ),
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadGrant();
  }, [loadGrant]);

  if (loading) return <FullPageLoading text="Loading time-limited user..." />;

  if (!grant) {
    return (
      <WarningBanner variant="warning" className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
        <p className="text-sm font-medium text-amber-800">
          {error ?? "Time-limited access grant not found."}
        </p>
        <Button
          size="sm"
          variant="outline"
          onClick={() => navigateBack(navigate, null, ROUTES.SECURITY.TIME_LIMITED_USERS)}
        >
          {tr("Back to Time-Limited Users")}
        </Button>
      </WarningBanner>
    );
  }

  const state = WINDOW_STATE[grant.windowState] ?? {
    label: grant.windowState,
    color: "slate" as const,
  };
  const canEdit =
    hasPermissionAlias("settings.user.edit") && grant.status === "ACTIVE";

  return (
    <div className="flex h-full flex-col gap-6">
      <PageHeader
        title={tr("Time-Limited User Details")}
        breadcrumbItems={timeLimitedUserDetail(navigate)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline-emerald"
              className="whitespace-nowrap"
              onClick={() => navigateBack(navigate, null, ROUTES.SECURITY.TIME_LIMITED_USERS)}
            >
              {tr("Back")}
            </Button>
            {canEdit && (
              <Button
                size="sm"
                variant="outline-emerald"
                className="whitespace-nowrap"
                onClick={() =>
                  navigate(ROUTES.SECURITY.TIME_LIMITED_USERS_EDIT(grant.id))
                }
              >
                {tr("Edit")}
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <FormSection
          title={tr("User Information")}
          description={tr("Identity information for the account receiving time-limited access.")}
          icon={<UserRound className="h-4 w-4" />}
          className="h-full"
          contentClassName="p-4 md:p-5"
        >
          <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
            <DetailField label={tr("Full Name")}>
              <span className="font-medium text-slate-900">{grant.fullName}</span>
            </DetailField>
            <DetailField label={tr("Username")}>{grant.username}</DetailField>
            <DetailField label={tr("Email")}>{grant.email}</DetailField>
            <DetailField label={tr("Employee ID")}>
              {grant.employeeCode || "—"}
            </DetailField>
          </div>
          <Button
            className="mt-5 whitespace-nowrap"
            size="sm"
            variant="outline-emerald"
            onClick={() => navigate(ROUTES.SETTINGS.USERS_PROFILE(grant.userId))}
          >
            {tr("View User Profile")}
          </Button>
        </FormSection>

        <FormSection
          title={tr("Access Window")}
          description={tr("The current period in which this user can sign in.")}
          icon={<CalendarClock className="h-4 w-4" />}
          className="h-full"
          contentClassName="p-4 md:p-5"
        >
          <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
            <DetailField label={tr("Start Date & Time")}>
              {formatDateTime(grant.startAt)}
            </DetailField>
            <DetailField label={tr("End Date & Time")}>
              {formatDateTime(grant.endAt)}
            </DetailField>
            <DetailField label={tr("Grant Status")}>
              <Badge
                size="sm"
                color={
                  statusColor(grant.status)
                }
              >
                {grant.status}
              </Badge>
            </DetailField>
            <DetailField label={tr("Access State")}>
              <Badge size="sm" color={state.color}>
                {state.label}
              </Badge>
            </DetailField>
            <DetailField label={tr("Notify on Expiry")}>
              <Badge
                size="sm"
                color={flagColor(grant.notifyEmailOnExpiry)}
              >
                {tr(grant.notifyEmailOnExpiry ? "Yes" : "No")}
              </Badge>
            </DetailField>
          </div>
          {grant.reason && (
            <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-700 sm:text-sm">
                {tr("Reason / Comment")}
              </p>
              <p className="mt-1 text-xs text-slate-700 sm:text-sm">{grant.reason}</p>
            </div>
          )}
        </FormSection>
      </div>

      <FormSection
        title={tr("Record History")}
        description={tr("Creation, notification and cancellation history for this grant.")}
        icon={<ShieldCheck className="h-4 w-4" />}
        contentClassName="p-4 md:p-5"
      >
        <div className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
          <DetailField label={tr("Created")}>
            {formatDateTime(grant.createdAt)}
            {grant.createdByName ? ` by ${grant.createdByName}` : ""}
          </DetailField>
          <DetailField label={tr("Expiry Notification")}>
            {grant.notifiedAt ? formatDateTime(grant.notifiedAt) : "Not sent"}
          </DetailField>
          {grant.cancelledAt && (
            <DetailField label={tr("Cancelled")}>
              {formatDateTime(grant.cancelledAt)}
              {grant.cancelledByName ? ` by ${grant.cancelledByName}` : ""}
              {grant.cancelReason ? ` — ${grant.cancelReason}` : ""}
            </DetailField>
          )}
        </div>
      </FormSection>
    </div>
  );
};
