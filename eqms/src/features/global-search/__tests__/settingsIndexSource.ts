/**
 * What the global search knows about the inside of the pages: the settings of Security & Authorization, Application Settings, System
 * Administration, Preferences and System Information, and the actions and tabs of the other modules. settingsIndex.test.ts builds resources/navigation/settings-index.json of the server from this and
 * from the screens, and fails when the file no longer matches them.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { VI_LABELS } from "@/i18n/catalog";

export interface IndexEntry {
  /** Menu id of the page; the server offers the entry only when the person has that page in their menu. */
  page: string;
  tab?: string;
  tabLabel?: string;
  /** The words shown on the screen (English); the screen translates them. */
  label: string;
  vi: string;
  /** Other words people type for it. */
  words?: string;
  /** Permissions, any of which is needed to do it; without one the entry is not offered even though the page is open to the person. */
  needs?: string[];
}

interface Screen {
  page: string;
  /** Component of the page, from src/. Its labels and those of the components it draws are read. */
  file?: string;
  /** Tabs as [id in the address, label]. Labels are read per tab when the file marks the tab's part. */
  tabs?: [string, string][];
  /** A component a tab receives from outside the page's own file. */
  extra?: Record<string, string>;
}

const CONFIG = "features/settings/configuration/tabs/";
const SETTINGS = "features/settings/";
const SECURITY = "features/security-authorization/";

export const SCREENS: Screen[] = [
  { page: "config-general", file: CONFIG + "GeneralTab.tsx", tabs: [["branding", "Branding"], ["sign-in", "Sign-in Screen"], ["appearance", "Appearance"], ["module-display", "Module Display"], ["system", "System"]] },
  { page: "config-security", file: CONFIG + "SecurityTab.tsx", tabs: [["password-rules", "Password Rules"], ["sessions-accounts", "Sessions & Accounts"], ["network-access", "Network Access"]], extra: { "network-access": CONFIG + "NetworkAccessPanel.tsx" } },
  { page: "config-notifications", file: CONFIG + "NotificationTab.tsx", tabs: [["channels-delivery", "Channels & Delivery"], ["email", "Email"]] },
  { page: "config-integrations", file: CONFIG + "IntegrationsTabs.tsx", tabs: [["storage", "Storage"], ["storage-usage", "Storage Usage"], ["onlyoffice", "OnlyOffice"], ["api-key", "API Key"]], extra: { "api-key": CONFIG + "ApiKeyTab.tsx" } },
  { page: "config-preview-file", file: CONFIG + "PreviewFileTab.tsx", tabs: [["onlyoffice-preview", "OnlyOffice Preview"], ["pdf-preview", "PDF Preview"]] },
  { page: "config-image-watermark", file: CONFIG + "ImageWatermarkTab.tsx", tabs: [["controlled-copy", "Controlled Copy"], ["specimen-signature", "Specimen Signature"]], extra: { "controlled-copy": CONFIG + "ImageWatermarkTab.tsx", "specimen-signature": CONFIG + "ImageWatermarkTab.tsx" } },
  { page: "config-features", file: CONFIG + "FeaturesTab.tsx" },
  { page: "electronic-signature-policies", file: SETTINGS + "electronic-signature/ElectronicSignatureSettingsView.tsx" },
  { page: "object-numbering", file: SETTINGS + "object-numbering/ObjectNumberingView.tsx" },
  { page: "notification-settings", tabs: [["all", "All Notifications"], ["in-app", "In-app Notification"], ["email", "Email Notification"]] },
  { page: "doc-admin-properties", file: SETTINGS + "document-administration/DocumentPropertiesView.tsx", tabs: [["visibility", "Visibility"], ["numbering", "Numbering & Effective Date"], ["workflow", "Review & Approval Workflow"], ["review", "Document Review"], ["duties", "Duty Reminders"], ["storage", "Storage & Knowledge Base"]] },
  { page: "controlled-copy-policy", file: SETTINGS + "document-administration/controlled-copies-policy/ControlledCopiesPolicyView.tsx", tabs: [["policy", "Policy"], ["markings", "Markings"]] },
  { page: "uncontrolled-copy-policy", file: SETTINGS + "document-administration/uncontrolled-copy-policy/UncontrolledCopyPolicyView.tsx", tabs: [["policy", "Policy"], ["markings", "Markings"]] },
  { page: "training-admin-properties", file: SETTINGS + "training-administration/properties/TrainingPropertiesView.tsx", tabs: [["assessment", "Assessment"], ["documents", "Document Training"], ["annual", "Annual & Retraining"], ["reminders", "Reminders"], ["files", "File Names"], ["retention", "Records Retention"], ["numbers", "Number Counters"]] },
  { page: "backup-admin-monitoring", file: "features/backup-monitoring/views/BackupMonitoringSettingsView.tsx" },
  { page: "report-admin-properties", file: "features/report/properties/ReportPropertiesView.tsx" },
  { page: "preferences", file: "features/preferences/PreferencesView.tsx", tabs: [["localization", "Localization"], ["notifications", "Notifications"], ["security", "Security"]] },
  { page: "system-information", tabs: [["application", "Application"], ["server", "Server"], ["database", "Database"], ["stack", "Technology Stack"], ["compliance", "Compliance"], ["licenses", "Licenses"], ["routing", "Routing"]] },
  { page: "sec-workflow-authorization", tabs: [["matrix", "Action Matrix"], ["transitions", "Workflow Transitions"], ["capabilities", "State Capabilities"], ["roles", "Workflow Roles"]] },
  { page: "sec-authorization-diagnostics", tabs: [["resolver", "Policy Resolver"], ["simulator", "Simulator"], ["relations", "Relation Definitions"]] },
  { page: "sec-permission-sets", tabs: [["sets", "Permission Sets"], ["catalog", "Browse Catalog"]] },
  { page: "sec-sod", tabs: [["same-record", "Same Record Rules"], ["constraints", "Permission Conflict Rules"]] },
  { page: "sec-access-review", tabs: [["campaigns", "Campaigns"], ["shares", "Knowledge Shares"], ["links", "Knowledge Links"]] },
  { page: "my-tasks", tabs: [["todo", "To Do"], ["sign", "Pending My Signature"]] },
  { page: "my-records", tabs: [["records", "My Records"], ["copies", "Copies Received"]] },
  { page: "training-job-assignments", tabs: [["assignments", "Job Assignments"], ["roles", "Work Positions Held"]] },
  { page: "training-personnel-reviews", tabs: [["alerts", "Alerts"], ["reviews", "Reviews"]] },
  { page: "training-compliance", tabs: [["summary", "Summary"], ["completion", "Matrix Completion"], ["gaps", "Gap List"], ["suspensions", "Work Suspensions"], ["retention", "Record Retention"]] },
  { page: "training-record-exports", tabs: [["personal", "One person"], ["batches", "Department and year"], ["deliveries", "Prints and e-mails"]] },
];

/**
 * What a person does on a page that is not a labelled field: [page, English, Vietnamese, other words, tab, permissions]. Where the page has a
 * button for it, the English is the words of the button, so the search can light it up.
 */
export const FUNCTIONS: [string, string, string, string?, string?, string[]?][] = [
  ["sec-user-management", "Add User", "Thêm người dùng", "tạo tài khoản new account", undefined, ["settings.user.create"]],
  ["sec-user-management", "Reset Password", "Đặt lại mật khẩu", "quên mật khẩu forgot password", undefined, ["settings.user.reset_password"]],
  ["sec-user-management", "Reset MFA", "Đặt lại xác thực hai lớp", "2fa authenticator mất điện thoại", undefined, ["settings.user.reset_mfa"]],
  ["sec-user-management", "Unlock Account", "Mở khoá tài khoản", "bị khoá locked", undefined, ["settings.user.edit"]],
  ["sec-user-management", "Suspend User", "Tạm ngưng người dùng", "khoá tài khoản disable", undefined, ["settings.user.edit"]],
  ["sec-user-management", "Terminate User", "Cho nghỉ việc", "xoá người dùng deactivate nghỉ việc", undefined, ["settings.user.edit"]],
  ["sec-time-limited-roles", "Time-Limited Access", "Quyền có thời hạn", "tạm thời temporary access uỷ quyền"],
  ["sec-logged-in-users", "Force Logout", "Buộc đăng xuất", "đá phiên kick session đang đăng nhập online", undefined, ["settings.user.force_logout"]],
  ["sec-access-explorer", "Who Has This Permission", "Ai đang có quyền này", "tra quyền who can"],
  ["sec-access-profiles", "Create Access Profile", "Tạo hồ sơ truy cập", "vai trò role phân quyền gán quyền"],
  ["sec-permission-sets", "Create Permission Set", "Tạo bộ quyền", "nhóm quyền permission group", "sets"],
  ["sec-sod", "Edit Revision Integrity Rules", "Sửa quy tắc toàn vẹn bản sửa đổi", "toàn vẹn bản sửa đổi tài liệu document revision integrity tách nhiệm vụ", "same-record"],
  ["sec-sod", "Create Conflict Rule", "Tạo quy tắc xung đột", "tách nhiệm vụ segregation of duties", "constraints"],
  ["sec-sod-violation-review", "Review SoD Violations", "Rà soát vi phạm tách nhiệm vụ", "xung đột quyền conflict"],
  ["sec-access-review", "Start Access Review Campaign", "Tạo đợt rà soát quyền", "rà soát định kỳ recertification", "campaigns"],
  ["dict-business-units", "Add Business Unit", "Thêm khối đơn vị", "đơn vị unit"],
  ["dict-departments", "Add Department", "Thêm bộ phận", "phòng ban"],
  ["dict-positions", "Add Position", "Thêm chức danh", "chức vụ job title"],
  ["dict-storage-locations", "Add Storage Location", "Thêm vị trí lưu trữ", "kho tủ hồ sơ"],
  ["dict-retention-policies", "Add Retention Policy", "Thêm chính sách lưu giữ", "thời gian lưu hồ sơ retention"],
  ["education-degree-levels", "Add Degree Level", "Thêm trình độ", "bằng cấp"],
  ["education-schools", "Add School", "Thêm trường học", "đại học"],
  ["system-announcements", "Create Announcement", "Tạo thông báo hệ thống", "banner popup thông cáo"],
  ["config-general", "Maintenance Mode", "Chế độ bảo trì", "khoá hệ thống tạm ngưng", "system"],
  ["config-general", "Company Logo", "Logo công ty", "đổi logo thương hiệu favicon", "branding"],
  ["config-security", "Password Policy", "Chính sách mật khẩu", "độ dài mật khẩu hết hạn password rules", "password-rules"],
  ["config-security", "Session Timeout", "Hết phiên làm việc", "tự đăng xuất khoá màn hình idle auto logout", "sessions-accounts"],
  ["config-security", "Two-Factor Authentication", "Xác thực hai lớp", "mfa 2fa otp mã xác thực", "sessions-accounts"],
  ["config-notifications", "Send Test Email", "Gửi email thử", "smtp máy chủ thư", "email"],
  ["config-integrations", "Test Storage Connection", "Thử kết nối kho file", "minio s3", "storage"],
  ["electronic-signature-policies", "Electronic Signature Policy", "Chính sách chữ ký điện tử", "ký điện tử e-sign mfa khi ký"],
  ["object-numbering", "Numbering Format", "Định dạng đánh số", "mã tự động số hiệu"],
  ["notification-settings", "Notification Events", "Sự kiện thông báo", "bật tắt thông báo email nhắc việc", "all"],
  ["notification-settings", "Email Template Design", "Thiết kế mẫu email", "giao diện thư logo email", "email"],
  ["doc-admin-name-formats", "Document Name Format", "Định dạng tên tài liệu", "đặt tên file"],
  ["doc-admin-document-types", "Add Document Type", "Thêm loại tài liệu", "sop wi frm"],
  ["doc-admin-document-sub-types", "Add Document Sub-Type", "Thêm loại tài liệu con", "sub type"],
  ["doc-admin-knowledge-categories", "Knowledge Folder Tree", "Cây thư mục tri thức", "danh mục knowledge"],
  ["publishing-templates", "Publishing Template", "Mẫu ban hành", "trang bìa header footer pdf đóng dấu"],
  ["controlled-copy-policy", "Controlled Copy Stamp", "Dấu bản sao kiểm soát", "in ấn watermark thu hồi", "markings"],
  ["uncontrolled-copy-policy", "Uncontrolled Copy Stamp", "Dấu bản sao không kiểm soát", "in ấn watermark tải về", "markings"],
  ["training-admin-code-rules", "Training Code Rules", "Quy tắc mã đào tạo", "đánh số khoá đào tạo"],
  ["training-admin-vendors", "Add Training Vendor", "Thêm đơn vị đào tạo", "nhà cung cấp giảng viên ngoài"],
  ["training-admin-job-roles", "Add Work Position", "Thêm vị trí công việc", "vai trò công việc job role"],
  ["training-admin-review-checklists", "Review Checklist", "Danh mục kiểm tra rà soát", "checklist đào tạo"],
  ["training-admin-notifications", "Training Reminders", "Nhắc việc đào tạo", "email đào tạo quá hạn"],
  ["training-admin-annex", "Training Forms", "Biểu mẫu đào tạo", "apd phụ lục annex"],
  ["backup-admin-monitoring", "Backup Report Key", "Khoá nhận báo cáo sao lưu", "backup giám sát cảnh báo"],
  ["report-admin-appearance", "Report Layout and Logo", "Bố cục và logo báo cáo", "mẫu in báo cáo header footer"],
  ["report-admin-types", "Report Types", "Loại báo cáo", "bật tắt báo cáo"],
  ["report-admin-name-formats", "Report File Name Format", "Định dạng tên file báo cáo", "đặt tên báo cáo"],
  ["preferences", "Change Password", "Đổi mật khẩu", "password của tôi", "security"],
  ["preferences", "Display Language", "Ngôn ngữ hiển thị", "tiếng việt english", "localization"],
  ["preferences", "My Notification Settings", "Cài đặt thông báo của tôi", "tắt email nhận thông báo", "notifications"],
  ["system-information", "Application Version", "Phiên bản ứng dụng", "version build", "application"],
  ["dashboard", "Customize Dashboard", "Tuỳ chỉnh bảng điều khiển", "thêm thẻ đổi bố cục sắp xếp widget add card layout"],
  ["knowledge-base", "Shared by me", "Tôi đã chia sẻ", "chia sẻ thư mục tài liệu kiến thức share folder"],
  ["notifications", "Mark all as read", "Đánh dấu tất cả đã đọc", "thông báo chưa đọc"],
  ["doc-all", "New Document", "Tạo tài liệu mới", "thêm soạn thảo sop biểu mẫu create", undefined, ["documents.document.create"]],
  ["doc-all", "Legacy Import", "Nhập tài liệu cũ", "tài liệu đã hiệu lực trước đây import", undefined, ["documents.document.create"]],
  ["doc-all", "Upgrade Revision", "Nâng phiên bản tài liệu", "sửa đổi tài liệu ban hành lại new revision", undefined, ["documents.revision.upgrade"]],
  ["doc-all", "Request Controlled Copy", "Yêu cầu bản sao kiểm soát", "xin bản in cấp phát", undefined, ["documents.controlled_copy.request"]],
  ["doc-all", "Request Uncontrolled Copy", "Yêu cầu bản sao không kiểm soát", "xin bản tham khảo", undefined, ["documents.uncontrolled_copy.request"]],
  ["cc-all", "Recall by Scan", "Thu hồi bằng bản quét", "quét bản giấy thu hồi hàng loạt trả lại", undefined, ["documents.controlled_copy.recall"]],
  ["cc-distributed", "Report Lost/Damaged", "Báo mất hoặc hỏng bản sao", "thất lạc rách cấp lại", undefined, ["documents.controlled_copy.report_lost_damaged"]],
  ["online-records", "Update Online Record", "Cập nhật hồ sơ trực tuyến", "mở sửa sổ theo dõi", undefined, ["documents.online_record.update", "documents.online_record.manage"]],
  ["records", "Executed Records", "Hồ sơ đã thực hiện", "bản quét biểu mẫu đã điền"],
  ["training-activities", "New Training Activity", "Tạo hoạt động đào tạo", "mở lớp khoá đào tạo", undefined, ["training.activity.organize"]],
  ["training-assessments", "New Test", "Tạo bài kiểm tra", "đề thi câu hỏi bảng kiểm", undefined, ["training.assessment.manage", "training.assessment.manage_all"]],
  ["training-matrices", "New Matrix", "Tạo ma trận đào tạo", "lập ma trận", undefined, ["training.matrix.manage", "training.admin.manage"]],
  ["training-requirements", "New Requirement", "Tạo yêu cầu đào tạo", "kế hoạch đào tạo năm đột xuất", undefined, ["training.requirement.prepare", "training.admin.manage"]],
  ["training-job-assignments", "New Job Assignment", "Tạo phân công công việc", "giao việc nhân viên mới điều chuyển", "assignments", ["training.job_assignment.manage"]],
  ["training-personnel-reviews", "New Review", "Tạo đợt rà soát đào tạo cá nhân", "nghỉ dài ngày chuyển bộ phận", "reviews", ["training.job_assignment.manage"]],
  ["training-specimen-signatures", "Upload Specimen Signature", "Tải lên chữ ký mẫu", "đăng ký chữ ký", undefined, ["training.signature.manage"]],
  ["training-record-exports", "Send Changed Records Now", "Gửi ngay hồ sơ đã thay đổi", "gửi email hồ sơ đào tạo cho trưởng đơn vị", "deliveries", ["training.record.export"]],
  ["training-compliance", "Gap List", "Danh sách còn thiếu đào tạo", "ai chưa đào tạo quá hạn nợ đào tạo", "gaps"],
  ["training-compliance", "Matrix Completion", "Mức hoàn thành ma trận", "tỷ lệ hoàn thành đào tạo", "completion"],
  ["training-compliance", "Work Suspensions", "Đình chỉ công việc", "không đạt đào tạo ngừng làm", "suspensions"],
  ["my-tasks", "To Do", "Việc đào tạo của tôi", "bài cần học cần đọc đến hạn", "todo"],
  ["my-tasks", "Pending My Signature", "Chờ tôi ký", "ký xác nhận đào tạo", "sign"],
  ["my-records", "My Records", "Hồ sơ đào tạo của tôi", "đã học chứng nhận", "records"],
  ["report-templates", "Run Report", "Chạy báo cáo", "tạo xuất báo cáo excel pdf generate"],
  ["report-scheduled", "New Schedule", "Hẹn lịch gửi báo cáo", "báo cáo tự động định kỳ gửi email", undefined, ["reports.schedule.manage", "report.module.export"]],
  ["report-template-management", "New Report Template", "Tạo mẫu báo cáo", "thiết kế báo cáo mới", undefined, ["reports.definition.manage"]],
  ["audit-trail-all", "Export", "Xuất nhật ký kiểm toán", "tải audit trail excel", undefined, ["audit.export"]],
  ["audit-trail-review", "New Campaign", "Tạo đợt rà soát nhật ký kiểm toán", "rà soát audit trail định kỳ", undefined, ["audit.review.manage"]],
  ["restore-records", "Record Restore", "Ghi nhận khôi phục", "diễn tập phục hồi dữ liệu restore", undefined, ["backup.rehearsal.record"]],
];

/** Labels that say nothing on their own: they are on many screens and would only fill the results. */
const GENERIC = new Set(["Name", "Code", "Description", "Status", "Type", "Search", "Module", "Category", "Active", "Inactive", "Reason", "Note", "Notes", "Value",
  "Options", "Preview", "Details", "Summary", "Settings", "General", "Others", "Other", "Default", "Format", "Title", "Content", "Actions", "Information", "Color", "Size", "Mode", "Unit", "Days", "Months", "Years", "Time", "Date"]);

const FOLLOWED = /^features\/(settings|preferences|security-authorization|report|backup-monitoring)\//;
const NOT_FOLLOWED = /(Modal|Drawer|History|Preview|Wizard)$/;

const LABEL_PATTERNS: RegExp[] = [
  /\b(?:title|label)=\{\s*tr\(\s*(["'])((?:(?!\1).)+)\1\s*\)/g,
  /<(FormSection|FormField|Checkbox|Group|Select|Toggle|Switch|NumberField|IntegrationSectionCard|RadioCardGroup)\b[^>]*?\b(?:title|label)="([^"{}]+)"/g,
  /<(h[2-4]|label|legend)\b[^>]*>\s*\{\s*tr\(\s*["']([^"']+)["']\s*\)/g,
  /<(p|span) [^>]*font-(?:medium|semibold)[^>]*>\s*\{\s*tr\(\s*["']([^"']+)["']\s*\)/g,
];

const useful = (label: string) => label.length >= 4 && label.length <= 70 && !/[{}]/.test(label) && !/[.?!:]$/.test(label) && !GENERIC.has(label) && !/^(No |Loading|http|[a-z])/.test(label);

const resolve = (src: string, from: string, spec: string): string | null => {
  const base = spec.startsWith("@/") ? spec.slice(2) : spec.startsWith(".") ? path.posix.join(path.posix.dirname(from), spec) : null;
  if (!base) return null;
  return [".tsx", "/index.tsx"].map((end) => base + end).find((file) => existsSync(path.join(src, file))) ?? null;
};

/** The labels written in a piece of a file, and in the components that piece draws. */
function labelsOf(src: string, file: string, whole: string, part: string, seen: Set<string>, depth: number): string[] {
  const found: string[] = [];
  for (const pattern of LABEL_PATTERNS) {
    for (const match of part.matchAll(pattern)) found.push(match[2]);
  }
  if (depth >= 2) return found;
  const imports = [
    ...whole.matchAll(/import\s+(?:type\s+)?(\{[^}]*\}|\w+)\s+from\s+["']([^"']+)["']/g),
    ...whole.matchAll(/const (\w+) = lazy\(\(\) => import\(["']([^"']+)["']\)/g),
  ];
  for (const [, names, spec] of imports) {
    const used = names.replace(/[{}]/g, " ").split(",").map((n) => n.trim().split(/\s+as\s+/).pop()!).filter((n) => /^[A-Z]/.test(n) && !NOT_FOLLOWED.test(n));
    if (!used.some((name) => new RegExp(`<${name}[\\s/>]`).test(part))) continue;
    const child = resolve(src, file, spec);
    if (!child || !FOLLOWED.test(child) || seen.has(child)) continue;
    seen.add(child);
    const text = readFileSync(path.join(src, child), "utf8");
    found.push(...labelsOf(src, child, text, text, seen, depth + 1));
  }
  return found;
}

/** The parts of a page's file that belong to each tab: from a tab's marker to the next marker of any tab. */
function tabParts(text: string, ids: string[]): Map<string, string> {
  const marks: { at: number; id: string }[] = [];
  for (const id of ids) {
    const marker = new RegExp(`(?:activeTab|tab) [!=]== ["']${id}["']|case ["']${id}["']:|-panel-${id}["']|^\\s{4}["']?${id}["']?: (?:\\(|<)`, "gm");
    for (const match of text.matchAll(marker)) marks.push({ at: match.index!, id });
  }
  marks.sort((a, b) => a.at - b.at);
  const parts = new Map<string, string>();
  marks.forEach((mark, i) => parts.set(mark.id, (parts.get(mark.id) ?? "") + text.slice(mark.at, marks[i + 1]?.at ?? text.length)));
  return parts;
}

export function buildSettingsIndex(src: string): IndexEntry[] {
  const vi = VI_LABELS as Record<string, string>;
  const entries: IndexEntry[] = [];
  const taken = new Set<string>();
  const add = (entry: IndexEntry) => {
    const key = `${entry.page}|${entry.label.toLowerCase()}`;
    if (!taken.has(key)) {
      taken.add(key);
      entries.push(entry);
    }
  };
  const tabOf = (page: string, id?: string) => SCREENS.find((s) => s.page === page)?.tabs?.find(([tab]) => tab === id);

  for (const [page, label, viLabel, words, tab, needs] of FUNCTIONS) {
    add({ page, ...(tab ? { tab, tabLabel: tabOf(page, tab)?.[1] } : {}), label, vi: viLabel, ...(words ? { words } : {}), ...(needs ? { needs } : {}) });
  }
  for (const screen of SCREENS) {
    const text = screen.file ? readFileSync(path.join(src, screen.file), "utf8") : "";
    if (!screen.tabs) {
      for (const label of labelsOf(src, screen.file!, text, text, new Set([screen.file!]), 0).filter(useful)) {
        add({ page: screen.page, label, vi: vi[label] ?? label });
      }
      continue;
    }
    const parts = tabParts(text, [...screen.tabs.map(([id]) => id), "history"]); // History ends the last tab
    for (const [tab, tabLabel] of screen.tabs) {
      add({ page: screen.page, tab, tabLabel, label: tabLabel, vi: vi[tabLabel] ?? tabLabel });
      const labels = screen.file ? labelsOf(src, screen.file, text, parts.get(tab) ?? "", new Set([screen.file]), 0) : [];
      const extra = screen.extra?.[tab];
      if (extra) {
        const child = readFileSync(path.join(src, extra), "utf8");
        labels.push(...labelsOf(src, extra, child, child, new Set([extra]), 0));
      }
      for (const label of labels.filter(useful)) add({ page: screen.page, tab, tabLabel, label, vi: vi[label] ?? label });
    }
  }
  return entries;
}
