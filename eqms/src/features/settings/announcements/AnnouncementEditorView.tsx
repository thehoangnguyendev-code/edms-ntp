import { navigateBack } from "@/lib/navigation/backNavigation";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useFormDirty } from "@/hooks/useFormDirty";
import React, { useEffect, useId, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button/Button";
import { PageHeader } from "@/components/ui/page/PageHeader";
import { FormSection } from "@/components/ui/form/FormSection";
import { cn } from "@/components/ui/utils";
import { Select } from "@/components/ui/select/Select";
import { Switch } from "@/components/ui/switch/Switch";
import { DateTimePicker } from "@/components/ui/datetime-picker/DateTimePicker";
import {
  AnnouncementDialogContent,
  AnnouncementModal,
  type AnnouncementSeverity,
} from "@/components/ui/announcement-modal";
import { SectionLoading } from "@/components/ui/loading/Loading";
import { TabNav } from "@/components/ui/tabs/TabNav";
import { AlertModal } from "@/components/ui/modal/AlertModal";
import { Copy } from "lucide-react";
import { WarningBanner } from "@/components/ui/banner/WarningBanner";
import { useToast } from "@/components/ui/toast/Toast";
import { announcementApi } from "@/api/announcements";
import { getApiErrorMessage } from "@/utils/apiError";
import { ROUTES } from "@/config/routes";
import {
  systemAnnouncementCreate,
  systemAnnouncementEdit,
} from "@/components/ui/breadcrumb/breadcrumbs/settings";
import {
  defaultFormValues,
  fromPickerValue,
  toPickerValue,
  validateAnnouncementForm,
  type AnnouncementFormErrors,
  type AnnouncementFormValues,
} from "./announcementForm";
import { MESSAGE_MAX, TITLE_MAX } from "@/types/announcements.types";
import { IconEye, IconSpeakerphone } from "@tabler/icons-react";
import { displayDateTime } from "@/utils/format";
import { tr } from "@/i18n";
import { useDenyAccess } from "@/components/ui/document-state/PageAccess";

/** The label, control and hint/error used by the other forms: 12/14px label, 14px control, 12px hint. */
const CONTROL =
  "w-full rounded-lg border px-3 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-1";
const controlTone = (invalid: boolean) =>
  invalid
    ? "border-red-300 focus:border-red-500 focus:ring-red-500"
    : "border-slate-200 focus:border-emerald-500 focus:ring-emerald-500";

const Field: React.FC<{
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => React.ReactNode;
}> = ({ label, required, error, hint, children }) => {
  const id = useId();
  const noteId = error || hint ? `${id}-note` : undefined;
  return (
    <div>
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-slate-700 sm:text-sm capitalize"
      >
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>
      {children({
        id,
        "aria-describedby": noteId,
        ...(error ? { "aria-invalid": true } : {}),
      })}
      {error ? (
        <p id={noteId} className="mt-1 text-2xs text-red-600 sm:text-xs">
          {error}
        </p>
      ) : (
        hint && (
          <p id={noteId} className="mt-1.5 text-xs text-slate-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
};

const SEVERITY_OPTIONS: { label: string; value: AnnouncementSeverity }[] = [
  { get label() { return tr("Information"); }, value: "INFO" },
  { label: "Warning", value: "WARNING" },
  { label: "Critical", value: "CRITICAL" },
];

/**
 * Create or edit a system announcement. The preview on the right is the same banner users see after signing in, with its
 * Close button, and follows what is typed.
 */
export const AnnouncementEditorView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  return <AnnouncementEditor key={id} id={id} />;
};

const AnnouncementEditor = ({ id }: { id?: string }) => {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const creating = !id;
  const [values, setValues] = useState<AnnouncementFormValues>(() =>
    defaultFormValues(),
  );
  const [version, setVersion] = useState<number | undefined>();
  const [number, setNumber] = useState("");
  const [errors, setErrors] = useState<AnnouncementFormErrors>({});
  const [loading, setLoading] = useState(!creating);
  const denyAccess = useDenyAccess();
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  // The wording being edited and shown in the preview: English, or the Vietnamese wording kept beside it
  const [language, setLanguage] = useState<"en" | "vi">("en");
  const [confirmCopy, setConfirmCopy] = useState(false);
  const [savedVi, setSavedVi] = useState({ title: "", message: "" });

  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    setLoading(true);
    announcementApi
      .get(id)
      .then((a) => {
        if (!alive) return;
        setValues({
          title: a.title,
          message: a.message,
          titleVi: a.titleVi ?? "",
          messageVi: a.messageVi ?? "",
          severity: a.severity,
          startsAt: toPickerValue(a.startsAt),
          endsAt: toPickerValue(a.endsAt),
          enabled: a.enabled,
        });
        setSavedVi({ title: a.titleVi ?? "", message: a.messageVi ?? "" });
        setVersion(a.version);
        setNumber(a.announcementNumber ?? "");
      })
      .catch((error) => {
        if (alive && !denyAccess(error))
          setLoadError(
            getApiErrorMessage(error, "Unable to load this announcement."),
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [id]);

  const set = <K extends keyof AnnouncementFormValues>(
    key: K,
    value: AnnouncementFormValues[K],
  ) => {
    setValues((previous) => ({ ...previous, [key]: value }));
    setErrors((previous) => ({ ...previous, [key]: undefined }));
  };

  // Back and the breadcrumb ask first when there is a change that was not saved (also the sidebar and a reload); the move after a successful Save is not a leave.
  const { isDirty } = useFormDirty(values, !loading);
  const { go, modal: leaveModal } = useLeaveGuard(isDirty, creating ? tr("New Announcement") : tr("Edit Announcement"), "the list");
  const back = () => navigateBack(go, null, ROUTES.SETTINGS.ANNOUNCEMENTS);
  const breadcrumbs = useMemo(
    () =>
      creating
        ? systemAnnouncementCreate(go)
        : systemAnnouncementEdit(go),
    [creating, go],
  );

  const save = async () => {
    const found = validateAnnouncementForm(values, creating);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      // show the tab that holds the mistake
      if ((found.titleVi || found.messageVi) && !(found.title || found.message)) setLanguage("vi");
      else if (found.title || found.message) setLanguage("en");
      return;
    }
    const start = fromPickerValue(values.startsAt);
    const end = fromPickerValue(values.endsAt);
    if (!start || !end) return;
    const payload = {
      title: values.title.trim(),
      message: values.message.trim(),
      titleVi: values.titleVi.trim(),
      messageVi: values.messageVi.trim(),
      severity: values.severity,
      startsAt: start.toISOString(),
      endsAt: end.toISOString(),
      enabled: values.enabled,
      version,
    };
    setSaving(true);
    try {
      if (id) await announcementApi.update(id, payload);
      else await announcementApi.create(payload);
      showToast({
        type: "success",
        title: tr("Announcement saved"),
        message: values.enabled ? tr("Users see it during its display period.") : tr("It is saved switched off, so users do not see it."),
      });
      navigate(ROUTES.SETTINGS.ANNOUNCEMENTS);
    } catch (error) {
      const conflict =
        (error as { response?: { status?: number } })?.response?.status === 409;
      showToast({
        type: "error",
        title: tr("Unable to save"),
        message: conflict
          ? tr("Someone else changed this announcement. Reload it and make your change again.")
          : getApiErrorMessage(error, "The announcement could not be saved."),
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <SectionLoading text="Loading announcement…" />;
  if (loadError) {
    return (
      <div className="space-y-4">
        <PageHeader title={tr("Edit Announcement")} breadcrumbItems={breadcrumbs} />
        <WarningBanner variant="error" description={loadError} />
      </div>
    );
  }

  const vi = language === "vi";
  const titleKey = vi ? "titleVi" : "title";
  const messageKey = vi ? "messageVi" : "message";
  // In the Vietnamese tab the preview is what a person who chose Vietnamese reads; without Vietnamese wording that is the English wording
  const shownTitle = vi && values.titleVi.trim() ? values.titleVi : values.title;
  const shownMessage = vi && values.messageVi.trim() ? values.messageVi : values.message;
  const previewTitle = shownTitle.trim() || "Title of the announcement";
  const previewMessage = shownMessage.trim() || "The message appears here.";
  const viDirty = values.titleVi !== savedVi.title || values.messageVi !== savedVi.message;
  const languageTabs = (
    <TabNav
      tabs={[
        { id: "en", label: "English" },
        { id: "vi", label: "Tiếng Việt", dot: viDirty, dotLabel: tr("Unsaved changes") },
      ]}
      activeTab={language}
      onChange={(next) => setLanguage(next as "en" | "vi")}
      variant="pill"
      ariaLabel={tr("Wording language")}
      className="w-56"
    />
  );
  const copyEnglish = () => {
    setValues((previous) => ({ ...previous, titleVi: previous.title, messageVi: previous.message }));
    setErrors((previous) => ({ ...previous, titleVi: undefined, messageVi: undefined }));
    setConfirmCopy(false);
  };
  const start = fromPickerValue(values.startsAt);
  const end = fromPickerValue(values.endsAt);
  const period =
    start && end
      ? `Shown from ${displayDateTime(start)} until ${displayDateTime(end)}${values.enabled ? "" : " (switched off)"}.`
      : undefined;

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <PageHeader
        title={creating ? tr("New Announcement") : tr("Edit Announcement")}
        breadcrumbItems={breadcrumbs}
        actions={
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="outline-emerald"
              onClick={back}
              disabled={saving}
            >
              {tr("Cancel")}
            </Button>
            <Button
              size="sm"
              variant="outline-emerald"
              onClick={save}
              disabled={saving}
              className="whitespace-nowrap"
            >
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-2">
        <div className="min-w-0 self-start">
          <FormSection
            title={tr("Announcement Information")}
            icon={<IconSpeakerphone className="h-4 w-4" />}
            headerRight={languageTabs}
          >
            <div className="space-y-4">
              {number && (
                <p className="text-xs text-slate-500">
                  {tr("Announcement Number:")} <span className="font-mono text-slate-700">{number}</span>
                </p>
              )}
              {vi && (
                <div className="space-y-2">
                  {!values.titleVi.trim() && !values.messageVi.trim() && (
                    <p role="status" className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                      {tr("No Vietnamese wording yet: everybody reads the English wording.")}
                    </p>
                  )}
                  <Button size="sm" variant="outline" className="gap-1.5" onClick={() => (values.titleVi.trim() || values.messageVi.trim() ? setConfirmCopy(true) : copyEnglish())}>
                    <Copy className="h-4 w-4" />
                    {tr("Copy from English")}
                  </Button>
                </div>
              )}
              <Field
                label={tr("Title")}
                required={!vi}
                error={vi ? errors.titleVi : errors.title}
                hint={`${values[titleKey].length}/${TITLE_MAX}`}
              >
                {(props) => (
                  <input
                    {...props}
                    type="text"
                    value={values[titleKey]}
                    maxLength={TITLE_MAX}
                    onChange={(event) => set(titleKey, event.target.value)}
                    placeholder={vi ? "Bảo trì hệ thống tối nay" : tr("Planned maintenance tonight")}
                    className={cn(CONTROL, "h-9", controlTone(vi ? !!errors.titleVi : !!errors.title))}
                  />
                )}
              </Field>
              <Field
                label={tr("Message")}
                required={!vi}
                error={vi ? errors.messageVi : errors.message}
                hint={`${values[messageKey].length}/${MESSAGE_MAX}. Plain text; line breaks are kept.`}
              >
                {(props) => (
                  <textarea
                    {...props}
                    rows={6}
                    maxLength={MESSAGE_MAX}
                    value={values[messageKey]}
                    onChange={(event) => set(messageKey, event.target.value)}
                    placeholder={vi ? "Hệ thống sẽ ngừng hoạt động từ 22:00 đến 23:30. Vui lòng lưu công việc trước đó." : tr("The system will be unavailable from 22:00 to 23:30. Please save your work before then.")}
                    className={cn(
                      CONTROL,
                      "resize-none py-2",
                      controlTone(vi ? !!errors.messageVi : !!errors.message),
                    )}
                  />
                )}
              </Field>
              <Select
                label={tr("Severity")}
                value={values.severity}
                onChange={(value: AnnouncementSeverity) =>
                  set("severity", value)
                }
                options={SEVERITY_OPTIONS}
              />
              <div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <DateTimePicker
                    label={tr("Starts")}
                    showTime
                    value={values.startsAt}
                    onChange={(value) => set("startsAt", value)}
                    error={errors.startsAt}
                  />
                  <DateTimePicker
                    label={tr("Ends")}
                    showTime
                    value={values.endsAt}
                    onChange={(value) => set("endsAt", value)}
                    error={errors.endsAt}
                  />
                </div>
                <p className="mt-1.5 text-xs text-slate-500">
                  {tr("Times are in your browser's time zone.")}
                </p>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <div className="min-w-0">
                  <span className="text-xs font-medium text-slate-700 sm:text-sm">
                    {tr("Switched on")}
                  </span>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {tr("When turned off, notifications are saved but not displayed to the user.")}
                  </p>
                </div>
                <Switch
                  size="sm"
                  checked={values.enabled}
                  onChange={(enabled) => set("enabled", enabled)}
                />
              </div>
            </div>
          </FormSection>
        </div>

        <div className="min-w-0 self-start">
          <FormSection
            title={tr("Preview")}
            icon={<IconEye className="h-4 w-4" />}
          >
            <div
              data-testid="announcement-preview"
              className="rounded-xl bg-slate-100 p-4 sm:p-6"
            >
              <AnnouncementDialogContent
                className="mx-auto max-w-md"
                title={previewTitle}
                message={previewMessage}
                severity={values.severity}
                footnote={period}
                onClose={() => undefined}
              />
            </div>
            <div className="mt-4 flex justify-end">
              <Button
                size="sm"
                variant="outline-emerald"
                onClick={() => setPreviewOpen(true)}
              >
                {tr("Preview full screen")}
              </Button>
            </div>
          </FormSection>
        </div>
      </div>
      <AnnouncementModal
        open={previewOpen}
        title={previewTitle}
        message={previewMessage}
        severity={values.severity}
        footnote={period}
        onClose={() => setPreviewOpen(false)}
      />
      <AlertModal isOpen={confirmCopy} onClose={() => setConfirmCopy(false)} onConfirm={copyEnglish} type="warning" showCancel
        title={tr("Replace the Vietnamese text?")} description={tr("The fields are filled with the English wording again. What you typed in them is replaced; nothing is saved yet.")}
        confirmText={tr("Replace")} cancelText={tr("Cancel")} />
      {leaveModal}
    </div>
  );
};
