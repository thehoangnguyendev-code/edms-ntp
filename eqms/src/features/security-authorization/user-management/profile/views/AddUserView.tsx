import { useViewState } from "@/hooks/useViewState";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from"react-router-dom";
import { Button } from"@/components/ui/button/Button";
import { AlertModal } from"@/components/ui/modal/AlertModal";
import { NavigationGuardModal } from"@/components/ui/modal/NavigationGuardModal";
import { CredentialsModal } from "@/features/security-authorization/user-management/profile/components/CredentialsModal";
import { useToast } from"@/components/ui/toast";
import { NewUser } from"@/types/userManagement.types";
import { PageHeader } from"@/components/ui/page/PageHeader";
import { Progress } from "@/components/ui/progress";
import { addUser as addUserBreadcrumb } from"@/components/ui/breadcrumb/breadcrumbs.config";
import { FullPageLoading } from"@/components/ui/loading/Loading";
import { settingsApi, type AccessProfileResponse } from "@/api/settings";
import { dictionaryApi } from "@/api/dictionary";
import type { User, EducationItem, Certification } from "@/types/userManagement.types";
import { isFutureDateValue, isValidEmail, isValidPhone, normalizeDigitsOnly } from "@/features/security-authorization/user-management/profile/validation";
import { useSodAccessProfileCheck } from "@/features/security-authorization/shared/useSodAccessProfileCheck";
import { usePermissions } from "@/hooks/usePermissions";
import { PersonalTab } from "@/features/security-authorization/user-management/profile/tabs/PersonalTab";
import { EmploymentTab } from "@/features/security-authorization/user-management/profile/tabs/EmploymentTab";
import { QualificationsTab } from "@/features/security-authorization/user-management/profile/tabs/QualificationsTab";
import { AccountStatusTab } from "@/features/security-authorization/user-management/profile/tabs/AccountStatusTab";
import { SecurityAuthorizationTab } from "@/features/security-authorization/user-management/profile/tabs/SecurityAuthorizationTab";
import { ProfileTabLayout, profileTabItems } from "@/features/security-authorization/user-management/profile/components/ProfileTabLayout";
import type { ProfileTabId } from "@/features/security-authorization/user-management/profile/components/ProfileTabLayout";
import { totalRequired, countMissingRequired, tabsWithErrors } from "@/features/security-authorization/user-management/profile/requiredFields";
import { tr, trFormat, getCatalogLanguage } from "@/i18n";
import { ROUTES } from "@/config/routes";

type LookupOption = { label: string; value: string };
type DictionaryBusinessUnit = { name: string; isActive?: boolean };
type DictionaryDepartment = { name: string; businessUnit: string; isActive?: boolean; departmentHeadName?: string | null };
type DictionaryPosition = { name: string; businessUnit: string; department: string; isActive?: boolean; seniorManagement?: boolean };

const toLookupOptions = (items?: Array<{ label?: string | null; value?: string | null }>) =>
 Array.isArray(items)
  ? items
    .filter((item): item is { label: string; value: string } => Boolean(item?.label && item?.value))
    .map((item) => ({ raw: true, label: item.label, value: item.value }))
  : [];

const normalizeApiMessage = (error: unknown): { title: string; message: string } => {
 if (typeof error !== "object" || error === null) {
  return { title: tr("Create Failed"), message: tr("Unable to create user.") };
 }

 const candidate = error as {
  response?: {
   data?: {
    error?: { message?: string };
    message?: string;
   };
  };
  message?: string;
 };

 const message =
  candidate.response?.data?.error?.message ||
  candidate.response?.data?.message ||
  candidate.message ||
  "Unable to create user.";

 if (/employee id already exists/i.test(message)) {
  return { title: tr("Employee ID Exists"), message };
 }
 if (/username already exists/i.test(message)) {
  return { title: tr("Username Exists"), message };
 }
 if (/email already exists/i.test(message)) {
  return { title: tr("Email Exists"), message };
 }

 return { title: tr("Create Failed"), message };
};

const dedupeLookupOptions = (options: LookupOption[]) => {
 const seen = new Set<string>();
 return options.filter((option) => {
  const key = option.value.trim().toLowerCase();
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
 });
};

export const AddUserView: React.FC = () => {
 const navigate = useNavigate();
 const { showToast } = useToast();
 const { hasPermission } = usePermissions();
 const canAssignProfiles = hasPermission("security.access_profiles.assign");

 const [isLoading, setIsLoading] = useState(true);
 const [isSubmitting, setIsSubmitting] = useState(false);

  const [newUser, setNewUser] = useState<NewUser>({
    employeeCode: "",
    username: "",
    fullName: "",
    email: "",
    phone: "",
    accessProfileIds: [],
    businessUnit: "",
    department: "",
    status: "" as any,
    position: "",
    permissions: [],
    mfaRequiredByAdmin: false,
    seniorManagement: false,
  });
 const [isUsernameEdited, setIsUsernameEdited] = useState(false);
 const [activeTab, setActiveTab] = useViewState<ProfileTabId>("AddUserView.activeTab", "personal");

 // Education & Certifications -- same multi-entry table + Add/Edit/Delete UI as the Detail/Edit
 // screen's Training & Competency tab (QualificationsTab, reused directly below). The user
 // doesn't exist yet, so entries are held as a local draft list here and only persisted (via the
 // same settingsApi endpoints useUserProfile#saveEdu/saveCert use) right after the account
 // itself is created -- see handleSubmit. QualificationsTab owns its own Add/Edit/Delete modal
 // state internally; this view only needs to hold the resulting list + apply the edits.
 const [draftEducationList, setDraftEducationList] = useState<EducationItem[]>([]);
 const [draftCertifications, setDraftCertifications] = useState<Array<Certification & { _file?: File | null }>>([]);

 const [formErrors, setFormErrors] = useState<{ [key: string]: string }>({});
 const [showCancelModal, setShowCancelModal] = useState(false);
 const [showCredentialsModal, setShowCredentialsModal] = useState(false);
 const [generatedCredentials, setGeneratedCredentials] = useState({ id: "", username:"", password:"" });
 const [isRegeneratingPassword, setIsRegeneratingPassword] = useState(false);
 const [isNavigating, setIsNavigating] = useState(false);
 const [apiErrorModal, setApiErrorModal] = useState<{ isOpen: boolean; title: string; message: string }>({
  isOpen: false,
  title: "",
  message: "",
 });
 const [lookupAccessProfiles, setLookupAccessProfiles] = useState<LookupOption[]>([]);
 const [accessProfiles, setAccessProfiles] = useState<AccessProfileResponse[]>([]);
 const [lookupGenders, setLookupGenders] = useState<LookupOption[]>([]);
 const [lookupEmploymentTypes, setLookupEmploymentTypes] = useState<LookupOption[]>([]);
 const [lookupStatuses, setLookupStatuses] = useState<LookupOption[]>([]);
 const [lookupBusinessUnits, setLookupBusinessUnits] = useState<LookupOption[]>([]);
 const [lookupDepartments, setLookupDepartments] = useState<LookupOption[]>([]);
 const [lookupPositions, setLookupPositions] = useState<LookupOption[]>([]);
 const [lookupLanguages, setLookupLanguages] = useState<LookupOption[]>([]);
 // Direct Manager's default option list -- fetched via the dedicated lightweight
 // /settings/users/manager-options endpoint (same one the Edit flow already uses), not derived
 // from the list of users.
 const [managerLookupOptions, setManagerLookupOptions] = useState<LookupOption[]>([]);
 const [businessUnits, setBusinessUnits] = useState<DictionaryBusinessUnit[]>([]);
 const [departments, setDepartments] = useState<DictionaryDepartment[]>([]);
 const [positions, setPositions] = useState<DictionaryPosition[]>([]);


 const formDepartments = useMemo(() => {
  if (!newUser.businessUnit) return [];

  const dictionaryDepartmentsForUnit = departments
    .filter((dept) => dept.businessUnit === newUser.businessUnit && dept.isActive !== false)
    .map((dept) => dept.name);

  if (dictionaryDepartmentsForUnit.length > 0) return dictionaryDepartmentsForUnit;

  return lookupDepartments.map((dept) => dept.value);
 }, [newUser.businessUnit, departments, lookupDepartments]);

 const managerOptions = managerLookupOptions;

 const searchManagerOptions = useCallback(async (query: string) => {
  const usersPage = await settingsApi.getUsers({ page: 1, limit: 20, search: query });
  return usersPage.data
   .filter((u) => u.fullName && u.id)
   .map((u) => ({ label: u.employeeCode ? `${u.employeeCode} - ${u.fullName}` : u.fullName, value: u.fullName }));
 }, []);

 const positionOptions = useMemo(() => {
   const base = [{ label: tr("Select Position"), value: "" }];
   if (!newUser.businessUnit) return base;

   const filtered = positions
    .filter(
     (position) =>
      position.isActive !== false &&
      position.businessUnit === newUser.businessUnit &&
      (position.department || "") === (newUser.department || "")
    )
    .map((position) => ({ raw: true, label: position.name, value: position.name }));

   return filtered.length > 0 ? [...base, ...filtered] : base;
  }, [positions, newUser.businessUnit, newUser.department, getCatalogLanguage()]);

 useEffect(() => {
  const loadLookupOptions = async () => {
   try {
    const [filtersResult, accessProfilesResult, businessUnitsResult, departmentsResult, positionsResult, languagesResult, managerOptionsResult] = await Promise.allSettled([
     settingsApi.getUserFilters(),
     settingsApi.listAllAccessProfiles(),
     dictionaryApi.getBusinessUnits(),
     dictionaryApi.getDepartments(),
     dictionaryApi.getPositions(),
     dictionaryApi.getLanguages(),
     settingsApi.getUserManagerOptions(),
    ]);

    if (filtersResult.status === "fulfilled") {
     const filters = filtersResult.value;
     const roles = toLookupOptions(filters.roles);
     const genders = toLookupOptions(filters.genders);
     const employmentTypes = toLookupOptions(filters.employmentTypes);
     const statuses = toLookupOptions(filters.statuses);
     const businessUnitsLookup = toLookupOptions(filters.businessUnits);
     const departmentsLookup = toLookupOptions(filters.departments);
     const positionsLookup = toLookupOptions(filters.positions);

     setLookupAccessProfiles(roles);
     setLookupGenders(genders);
     setLookupEmploymentTypes(employmentTypes);
     setLookupStatuses(statuses);
     setLookupBusinessUnits(businessUnitsLookup);
     setLookupDepartments(departmentsLookup);
     setLookupPositions(positionsLookup);
    } else {
     showToast({
      type: "error",
      title: tr("Options not loaded"),
      message: tr("User lookup options could not be loaded. Please refresh before creating a user."),
     });
    }

    if (accessProfilesResult.status === "fulfilled") {
     const active = accessProfilesResult.value.filter((profile) => profile.active);
     const activeProfiles = active.map((profile) => ({ label: `${profile.name} (${profile.code})`, value: profile.id }));
     setLookupAccessProfiles(activeProfiles);
     setAccessProfiles(active);
    } else {
     showToast({
      type: "error",
      title: tr("Profiles not loaded"),
      message: tr("Access Profiles could not be loaded. Please refresh before creating a user."),
     });
    }

    if (businessUnitsResult.status === "fulfilled") {
     const businessUnitOptions = toLookupOptions(businessUnitsResult.value.map((item) => ({ raw: true, label: item.name, value: item.name })));
     if (businessUnitOptions.length > 0) {
      setLookupBusinessUnits((prev) => dedupeLookupOptions([...prev, ...businessUnitOptions]));
     }
     setBusinessUnits(
      businessUnitsResult.value
       .filter((item) => item.isActive !== false)
       .map((item) => ({ name: item.name, isActive: item.isActive }))
     );
    } else if (import.meta.env.DEV) {
     console.error("Failed to load business units", businessUnitsResult.reason);
    }

    if (departmentsResult.status === "fulfilled") {
     const departmentOptions = toLookupOptions(departmentsResult.value.map((item) => ({ raw: true, label: item.name, value: item.name })));
     if (departmentOptions.length > 0) {
      setLookupDepartments((prev) => dedupeLookupOptions([...prev, ...departmentOptions]));
     }
     setDepartments(
      departmentsResult.value
       .filter((item) => item.isActive !== false)
       .map((item) => ({ name: item.name, businessUnit: item.businessUnit, isActive: item.isActive, departmentHeadName: item.departmentHeadName }))
     );
    } else if (import.meta.env.DEV) {
     console.error("Failed to load departments", departmentsResult.reason);
    }

    if (positionsResult.status === "fulfilled") {
     const positionOptions = toLookupOptions(positionsResult.value.map((item) => ({ raw: true, label: item.name, value: item.name })));
     if (positionOptions.length > 0) {
      setLookupPositions((prev) => dedupeLookupOptions([...prev, ...positionOptions]));
     }
     setPositions(
      positionsResult.value
       .filter((item) => item.isActive !== false)
       .map((item) => ({
        name: item.name,
        businessUnit: item.businessUnit,
        department: item.department,
        isActive: item.isActive,
        seniorManagement: item.seniorManagement,
       }))
     );
    } else if (import.meta.env.DEV) {
     console.error("Failed to load positions", positionsResult.reason);
    }

    if (languagesResult.status === "fulfilled") {
      setLookupLanguages(dedupeLookupOptions(languagesResult.value));
    } else if (import.meta.env.DEV) {
     console.error("Failed to load languages", languagesResult.reason);
    }

    if (managerOptionsResult.status === "fulfilled") {
     setManagerLookupOptions(managerOptionsResult.value.map((m) => ({ raw: true, label: m.label, value: m.value })));
    } else if (import.meta.env.DEV) {
     console.error("Failed to load manager options", managerOptionsResult.reason);
    }

    if (businessUnitsResult.status !== "fulfilled") {
     setBusinessUnits([]);
    }
    if (departmentsResult.status !== "fulfilled") {
     setDepartments([]);
    }
    if (positionsResult.status !== "fulfilled") {
     setPositions([]);
    }
    if (languagesResult.status !== "fulfilled") {
     setLookupLanguages([]);
    }
   } finally {
    setIsLoading(false);
   }
  };

  // Dedicated lightweight endpoint -- avoids waiting on the heavy 1000-row getUsers() fetch
  // above (username/email de-dup still needs that full list, but the Employee ID suggestion
  // doesn't) so the field fills in immediately instead of lagging behind admin-list enrichment.
  const loadNextEmployeeCode = async () => {
   try {
    const nextCode = await settingsApi.getNextEmployeeCode();
    setNewUser((prev) => (prev.employeeCode.trim() ? prev : { ...prev, employeeCode: nextCode }));
   } catch (error) {
    if (import.meta.env.DEV) console.error("Failed to load next employee code", error);
   }
  };

  setIsLoading(true);
  void loadLookupOptions();
  void loadNextEmployeeCode();
 }, []);

// The username is suggested by the server from the full name (it knows every account, terminated ones too), so the screen never loads the list of users.
 useEffect(() => {
  if (isUsernameEdited) return;
  const name = newUser.fullName.trim();
  if (!name) return;
  let alive = true;
  const timer = window.setTimeout(() => {
   settingsApi
    .suggestUsername(name)
    .then((suggested) => {
     if (alive && suggested) setNewUser((prev) => (prev.fullName.trim() === name ? { ...prev, username: suggested } : prev));
    })
    .catch(() => undefined);
  }, 300);
  return () => {
   alive = false;
   window.clearTimeout(timer);
  };
 }, [newUser.fullName, isUsernameEdited]);
 const validateForm = (): boolean => {
 const errors: { [key: string]: string } = {};

 if (!newUser.employeeCode) {
 errors.employeeCode = "Employee ID is required";
 } else if (!/^NTP\.\d{4}$/.test(newUser.employeeCode)) {
 errors.employeeCode = "Employee ID must be 4 digits";
 }

 if (!newUser.fullName.trim()) {
 errors.fullName = "Full Name is required";
 }

 if (!newUser.username.trim()) {
 errors.username = "Username is required";
 }

 if (!newUser.email.trim()) {
  errors.email = "Email is required";
 } else if (!isValidEmail(newUser.email)) {
  errors.email = "Invalid email format";
 }

 if (newUser.phone && !isValidPhone(newUser.phone)) {
  errors.phone = "Phone number must contain 7-15 digits only";
 }

 if (newUser.dateOfBirth && isFutureDateValue(newUser.dateOfBirth)) {
  errors.dateOfBirth = "Date of Birth cannot be in the future";
 }

 if (newUser.startDate && isFutureDateValue(newUser.startDate)) {
  errors.startDate = "Start Date cannot be in the future";
 }

 if (!newUser.position?.trim()) {
 errors.position = "Position is required";
 }

 if (!newUser.startDate) {
 errors.startDate = "Start Date is required";
 }

 if (!newUser.employmentType) {
 errors.employmentType = "Employment Type is required";
 }

 if (!newUser.businessUnit) {
 errors.businessUnit = "Business Unit is required";
 }

 // a director (a senior management position with no department) is the one case without a department
 if (!newUser.department && !positions.some((position) => position.name === newUser.position && !position.department)) {
 errors.department = "Department is required";
 }

 if (canAssignProfiles && (!newUser.accessProfileIds || newUser.accessProfileIds.length === 0)) {
 errors.accessProfileIds = "Select at least one Access Profile";
 }

 if (!newUser.status) {
 errors.status = "Account Status is required";
 }

 setFormErrors(errors);
 // Take the admin to the first tab with an error instead of leaving them to hunt for it.
 const errorTabs = tabsWithErrors(errors);
 if (errorTabs.length > 0 && !errorTabs.includes(activeTab)) setActiveTab(errorTabs[0]);
 return Object.keys(errors).length === 0;
 };

 const handleRegeneratePassword = async () => {
 if (!generatedCredentials.id || isRegeneratingPassword) {
 return;
 }
 setIsRegeneratingPassword(true);
 try {
 const result = await settingsApi.resetPassword(generatedCredentials.id, { sendEmail: false });
 setGeneratedCredentials((prev) => ({ ...prev, password: result.password }));
 } catch (error: any) {
 showToast({
 type: "error",
 title: tr("Action failed"),
 message: error?.response?.data?.message || "Failed to regenerate password",
 });
 } finally {
 setIsRegeneratingPassword(false);
 }
 };

 const handleSubmit = async () => {
 if (!validateForm()) {
 showToast({ type: "error", title: tr("Action failed"), message: tr("Please fix all errors before submitting") });
 return;
 }
 if (hasBlockingSodViolation) {
 showToast({ type: "error", title: tr("Duty conflict"), message: tr("Resolve the blocked Access Profile conflict before creating this user.") });
 return;
 }

 try {
  setIsSubmitting(true);
  const activeProfileIds = new Set(lookupAccessProfiles.map((profile) => profile.value));
  if (!(newUser.accessProfileIds ?? []).every((id) => activeProfileIds.has(id))) {
   setFormErrors((prev) => ({ ...prev, accessProfileIds: "One or more selected Access Profiles is no longer active" }));
   return;
  }
  const payload = { ...newUser };

  const created = await settingsApi.createUser(payload);

  // Persist the draft Education/Certification entries now that the account exists --
  // same endpoints useUserProfile#saveEdu/saveCert use for an existing user. Failures here
  // are non-fatal to account creation itself (the account was already created successfully);
  // surface them as a separate warning instead of blocking the Credentials Modal.
  let qualificationSaveFailures = 0;
  for (const edu of draftEducationList) {
   try {
    await settingsApi.addUserEducation(created.user.id, {
     degree: edu.degree,
     fieldOfStudy: edu.fieldOfStudy,
     institution: edu.institution,
     graduationYear: edu.graduationYear,
     gpa: edu.gpa,
    });
   } catch {
    qualificationSaveFailures += 1;
   }
  }
  for (const cert of draftCertifications) {
   try {
    const createdCert = await settingsApi.addUserCertification(created.user.id, {
     name: cert.name,
     issuingOrg: cert.issuingOrg,
     issueDate: cert.issueDate,
     expiryDate: cert.expiryDate,
    });
    if (cert._file) {
     await settingsApi.uploadUserCertificationFile(created.user.id, (createdCert as Certification).id, cert._file);
    }
   } catch {
    qualificationSaveFailures += 1;
   }
  }

  setGeneratedCredentials({
   id: created.user.id,
   username: created.user.username,
   password: created.password,
  });
  setShowCredentialsModal(true);
  showToast({
   type: "success",
   title: tr("User created"),
   message: trFormat("The account of {name} was created.", { name: created.user.fullName }),
  });
  if (qualificationSaveFailures > 0) {
   showToast({
    type: "error",
    title: tr("Some records failed"),
    message: `${qualificationSaveFailures} education/certification entr${qualificationSaveFailures === 1 ? "y" : "ies"} could not be saved. Add ${qualificationSaveFailures === 1 ? "it" : "them"} from the user's profile.`,
   });
  }
 } catch (error: any) {
   if (error.response?.data?.body) {
    const body = error.response.data.body;
    if (body.code === "VALIDATION_ERROR" && body.details) {
     const newErrors: { [key: string]: string } = {};
     body.details.forEach((detail: any) => {
      newErrors[detail.field] = detail.message;
     });
     setFormErrors((prev) => ({ ...prev, ...newErrors }));
     showToast({ type: "error", title: tr("Validation Failed"), message: tr("Please fix the highlighted fields") });
     return;
    } else if (body.code === "BAD_REQUEST") {
     const msg = body.message || "Bad Request";
     if (/employee id already exists/i.test(msg)) {
      setFormErrors((prev) => ({ ...prev, employeeCode: msg }));
     } else if (/username already exists/i.test(msg)) {
      setFormErrors((prev) => ({ ...prev, username: msg }));
     } else if (/email already exists/i.test(msg)) {
      setFormErrors((prev) => ({ ...prev, email: msg }));
     } else {
      setApiErrorModal({ isOpen: true, title: tr("Create Failed"), message: msg });
     }
     showToast({ type: "error", title: tr("Validation Failed"), message: tr("Please fix the highlighted fields") });
     return;
    }
   }
   const { title, message } = normalizeApiMessage(error);
   setApiErrorModal({ isOpen: true, title, message });
  } finally {
   setIsSubmitting(false);
  }
  };

 const handleCancel = () => {
 setShowCancelModal(true);
 };

 const handleConfirmCancel = () => {
 setShowCancelModal(false);
 setIsNavigating(true);
 setTimeout(() => navigate(ROUTES.SETTINGS.USERS), 600);
 };

 const handleCredentialsClose = () => {
 setShowCredentialsModal(false);
 setIsNavigating(true);
 setTimeout(() => navigate(ROUTES.SETTINGS.USERS), 600);
 };

 const employeeCodeDisplay = newUser.employeeCode || "NTP.";

 // No Primary/Additional split -- user_access_profiles has no such distinction persisted at all,
 // it was a FE-only concept that (per audit) never even reached the backend. One flat multi-select
 // list matches what's actually stored and actually enforced (permissions are unioned across every
 // Access Profile a user holds, regardless of any ordering).
 const selectedAccessProfileIds = newUser.accessProfileIds ?? [];
 const { checking: checkingSod, hasBlockingViolation: hasBlockingSodViolation } =
  useSodAccessProfileCheck(selectedAccessProfileIds, true);

 const generateDraftId = () => `draft-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

 // Matches QualificationsTab's onEduSave/onEduDelete/onCertSave/onCertDelete contract exactly
 // (see tabs/QualificationsTab.tsx) -- that component owns its own Add/Edit/Delete-confirm modal
 // state internally, this view only applies the resulting change to the local draft list.
 const handleEduSave = (data: Omit<EducationItem, "id">, editing: EducationItem | null) => {
  if (editing) {
   setDraftEducationList((prev) => prev.map((e) => (e.id === editing.id ? { ...data, id: editing.id } : e)));
  } else {
   setDraftEducationList((prev) => [...prev, { ...data, id: generateDraftId() }]);
  }
 };
 const handleEduDelete = (id: string) => setDraftEducationList((prev) => prev.filter((e) => e.id !== id));

 const handleCertSave = (data: Omit<Certification, "id">, editing: Certification | null, file: File | null) => {
  if (editing) {
   setDraftCertifications((prev) => prev.map((c) => (c.id === editing.id
    ? {
      ...c,
      ...data,
      fileName: file ? file.name : c.fileName,
      fileType: file ? file.type : c.fileType,
      fileSize: file ? file.size : c.fileSize,
      fileObjectUrl: file ? URL.createObjectURL(file) : c.fileObjectUrl,
      _file: file ?? c._file,
    }
    : c)));
  } else {
   setDraftCertifications((prev) => [...prev, {
    ...data,
    id: generateDraftId(),
    fileName: file?.name,
    fileType: file?.type,
    fileSize: file?.size,
    fileObjectUrl: file ? URL.createObjectURL(file) : undefined,
    _file: file,
   }]);
  }
 };
 const handleCertDelete = (id: string) => setDraftCertifications((prev) => prev.filter((c) => c.id !== id));

 const businessUnitOptions = dedupeLookupOptions([
  ...lookupBusinessUnits,
  ...businessUnits.map((unit) => ({ raw: true, label: unit.name, value: unit.name })),
 ]);
 const departmentOptions = dedupeLookupOptions([
  ...lookupDepartments,
  ...formDepartments.map((dept) => ({ label: dept, value: dept })),
 ]);
 const positionOptionsWithFallback = dedupeLookupOptions([
  ...lookupPositions,
  ...positionOptions.slice(1),
 ]);

 // Adapter for the shared PersonalTab/EmploymentTab/QualificationsTab components (built for an
 // existing User + separate draft), reused here for creation -- the "user" and "draft" are the
 // same in-progress record, always editable, so isEditing is always true and there's no read-only
 // display state to worry about. Preserves the field-specific side effects the old inline inputs
 // had (username auto-fill from full name, resetting dependent business unit/department/position
 // selects) since the shared tabs only expose a single onDraftChange(key, value) callback.
 const draftAsUser: User = {
  ...(newUser as unknown as User),
  id: "",
  role: "",
  accessProfileNames: [],
  lastLogin: "Never",
  createdDate: "",
  lastUpdated: "",
 };
 const updateDraftField = (key: keyof User, value: string) => {
  if (key === "username") setIsUsernameEdited(true);
  setFormErrors((prev) => {
   const next = { ...prev, [key]: "" };
   if (key === "businessUnit") { next.department = ""; next.position = ""; }
   if (key === "department") { next.position = ""; }
   return next;
  });
  setNewUser((prev) => {
   const next: any = { ...prev, [key]: value };
   if (key === "businessUnit") { next.department = ""; next.position = ""; }
   if (key === "department") {
    next.position = "";
    // Auto-select Direct Manager as the chosen department's head, since that's who a new
    // employee in that department normally reports to -- Direct Manager stays a plain optional
    // field, so the admin can still edit or clear it afterward. Match on name only (not also
    // businessUnit): the Department dropdown's options can fall back to a looser source
    // (getUserFilters' aggregated department list) when the dictionary has no active
    // departments for the selected Business Unit yet, and that fallback list's businessUnit
    // pairing won't line up with the dictionary's -- name alone is what's actually unique here.
    const dept = departments.find((d) => d.name === value);
    next.managerName = dept?.departmentHeadName || "";
   }
   // the job title pre-fills the tick; the person who creates the account can still change it
   if (key === "position") next.seniorManagement = Boolean(positions.find((position) => position.name === value)?.seniorManagement);
   return next;
  });
 };

 const missing = countMissingRequired(newUser, canAssignProfiles);
 const missingTotal = Object.values(missing).reduce((sum, count) => sum + count, 0);
 const required = totalRequired(canAssignProfiles);
 const doneTotal = required - missingTotal;
 const tabs = profileTabItems((id) => ({
  description: missing[id] > 0 ? trFormat("{count} required left", { count: missing[id] }) : id === "qualifications" ? tr("Optional") : tr("Complete"),
  count: missing[id] > 0 ? missing[id] : undefined,
 }));

 return (
 <div className="flex w-full flex-1 flex-col gap-4 md:gap-6">
  {/* Header */}
  <PageHeader
   title={tr("Add User")}
   breadcrumbItems={addUserBreadcrumb(navigate)}
   actions={
    <>
     <Button onClick={handleCancel} variant="outline-emerald" size="sm" className="whitespace-nowrap gap-2">{tr("Cancel")}</Button>
     <Button onClick={handleSubmit} variant="default" size="sm" className="whitespace-nowrap gap-2" disabled={isSubmitting || isLoading || hasBlockingSodViolation || checkingSod}>
      {tr("Create User")}
     </Button>
    </>
   }
  />

  <ProfileTabLayout
   summary={
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">
     <div className="flex items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold text-slate-900">{tr("Required Fields")}</h2>
      <span className="text-xs text-slate-600">
       {trFormat("{done} of {total} done", { done: doneTotal, total: required })}
      </span>
     </div>
     <Progress value={doneTotal} max={required} size="sm" className="mt-3" />
    </div>
   }
   tabs={tabs}
   activeTab={activeTab}
   onTabChange={setActiveTab}
   compactNav={false}
  >
   {activeTab === "personal" && (
  <div>
   <PersonalTab
    user={draftAsUser}
    draft={draftAsUser}
    isEditing
    languageOptions={lookupLanguages}
    onDraftChange={updateDraftField}
    fieldErrors={formErrors}
   />
  </div>
   )}
   {activeTab === "employment" && (
   <EmploymentTab
    user={draftAsUser}
    draft={draftAsUser}
    isEditing
    draftDepartments={formDepartments}
    businessUnitOptions={businessUnitOptions}
    managerOptions={managerOptions}
    positionOptions={positionOptionsWithFallback}
    yearsOfService={null}
    onDraftChange={updateDraftField}
    onSeniorChange={(value) => setNewUser((prev) => ({ ...prev, seniorManagement: value }))}
    fieldErrors={formErrors}
   />
   )}
   {activeTab === "qualifications" && (
   <QualificationsTab
    user={draftAsUser}
    draft={draftAsUser}
    isEditing
    fieldErrors={formErrors}
    certifications={draftCertifications}
    educationList={draftEducationList}
    canEdit
    onDraftChange={updateDraftField}
    onCertSave={handleCertSave}
    onCertDelete={handleCertDelete}
    onEduSave={handleEduSave}
    onEduDelete={handleEduDelete}
   />
   )}
   {activeTab === "account" && (
   <AccountStatusTab
    mode="create"
    status={newUser.status}
    statusOptions={[{ label: tr("Select Account Status"), value: "" }, ...lookupStatuses]}
    onStatusChange={(value) => { setNewUser({ ...newUser, status: value as any }); setFormErrors({ ...formErrors, status: "" }); }}
    statusError={formErrors.status}
   />
   )}
   {activeTab === "security" && (
   <SecurityAuthorizationTab
    mode="create"
    mfaRequiredByAdmin={Boolean(newUser.mfaRequiredByAdmin)}
    onMfaRequiredByAdminChange={(value) => setNewUser({ ...newUser, mfaRequiredByAdmin: value })}
    canAssignProfiles={canAssignProfiles}
    allProfiles={accessProfiles}
    selectedProfileIds={selectedAccessProfileIds}
    onSelectionChange={(ids) => setNewUser({ ...newUser, accessProfileIds: ids })}
    selectionError={formErrors.accessProfileIds}
   />
   )}
  </ProfileTabLayout>

  {/* Modals */}
 <NavigationGuardModal
 isOpen={showCancelModal}
 onClose={() => setShowCancelModal(false)}
 onConfirm={handleConfirmCancel}
 mode="discard"
 currentPageTitle="Add User"
 title={tr("Cancel User Creation?")}
 primaryActionLabel="Cancel"
 secondaryActionLabel={tr("Continue editing")}
 description={tr("Are you sure you want to cancel? All entered information will be lost.")}
 />

 <CredentialsModal
 isOpen={showCredentialsModal}
 onClose={handleCredentialsClose}
 employeeCode={employeeCodeDisplay}
 username={generatedCredentials.username}
 password={generatedCredentials.password}
 onRegeneratePassword={handleRegeneratePassword}
 isRegeneratingPassword={isRegeneratingPassword}
 />

 <AlertModal
  isOpen={apiErrorModal.isOpen}
  onClose={() => setApiErrorModal({ isOpen: false, title: "", message: "" })}
  type="error"
  title={apiErrorModal.title}
  description={apiErrorModal.message}
  confirmText="Close"
  showCancel={false}
 />


 {isNavigating && <FullPageLoading text="Loading..." />}
 </div>
 );
};
