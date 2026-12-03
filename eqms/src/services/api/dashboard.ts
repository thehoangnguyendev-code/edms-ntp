import { api } from "./client";

export interface DashboardSummary {
  totalEffectiveDocuments: number;
  pendingReview: number;
  pendingApproval: number;
  pendingTraining: number;
  myPendingTasks: number;
  totalDocuments: number;
}

export interface DashboardActivityPoint {
  label: string;
  value: number;
}

export interface DashboardPendingWorkflowAction {
  revisionId: string;
  documentId: string;
  documentNumber: string;
  documentName: string;
  revisionNumber: string;
  status: string;
  taskType: "REVIEW" | "APPROVAL";
  createdAt: string;
}

export interface DashboardRecentActivity {
  id: string;
  entityType: string;
  entityName: string;
  entityCode: string;
  action: string;
  actionType: string;
  userFullName: string;
  fromStatus: string | null;
  toStatus: string | null;
  eventTime: string;
}

/** Documents of one Document Type in a lifecycle status (see GET /dashboard/effective-documents-by-type). */
export interface DashboardDocumentTypeCount {
  typeId: string;
  shortCode: string;
  name: string;
  documents: number;
}

/** GET /dashboard/system-monitoring: read when requested, administrative dashboard permission only. */
export interface DashboardSystemMonitoring {
  generatedAt: string;
  runtime: {
    applicationVersion: string;
    startedAt: string;
    uptimeMillis: number;
    heapUsedBytes: number;
    heapMaxBytes: number;
    availableProcessors: number;
  };
  database: {
    schemaMigrationVersion: string;
    appliedMigrations: number;
    poolActive: number | null;
    poolIdle: number | null;
    poolMax: number | null;
  };
  security: {
    /** Every user status, including those no user has. */
    usersByStatus: Record<string, number>;
    lockedAccounts: number;
    activeSessions: number;
    failedLogins24h: number;
    electronicSignatures30d: number;
  };
  compliance: {
    openAccessReviews: number;
    openAuditTrailReviews: number;
    openControlledCopyDiscrepancies: number;
  };
}

export interface DashboardAdminStats {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  totalDocuments: number;
  documentsByStatus: Record<string, number>;
  revisionsByStatus: Record<string, number>;
  auditEventsLast30Days: number;
  auditActivityByDay: DashboardActivityPoint[];
}

/** One figure of a module card (DashboardInsightResponse): `code` is a machine value the screen translates; `label` is a record's own name. */
export interface DashboardInsightItem {
  code: string | null;
  label: string | null;
  count: number | null;
  detail: string | null;
  /** ISO date or instant. */
  at: string | null;
  id: string | null;
}

export interface DashboardInsightPoint {
  /** yyyy-MM-dd or yyyy-MM. */
  bucket: string;
  count: number;
  average: number | null;
}

/** The figures of one card of the widget library, counted by the server within what the person may see. */
/** One line of "Needs attention": a card whose figure passed its rule (CRITICAL to act on, WARNING to watch); failed = could not be counted. */
export interface DashboardAttentionItem {
  key: string;
  severity: 'CRITICAL' | 'WARNING';
  count: number | null;
  failed: boolean;
}

export interface DashboardInsight {
  key: string;
  value: number | null;
  total: number | null;
  percent: number | null;
  thresholdDays: number | null;
  items: DashboardInsightItem[];
  series: DashboardInsightPoint[];
  generatedAt: string;
}

export const dashboardApi = {
  /** "Needs attention": the cards the person may open whose figure passed its rule, most urgent first. */
  getAttention: () =>
    api.get<{ items: DashboardAttentionItem[] }>("/dashboard/insights/attention").then((r) => r.data.items),

  /** The module cards this person may add to the dashboard (decided by the server, from the permissions of each card's screen). */
  getInsightKeys: () =>
    api.get<{ keys: string[] }>("/dashboard/insights").then((r) => r.data.keys),

  getInsight: (key: string) =>
    api.get<DashboardInsight>(`/dashboard/insights/${encodeURIComponent(key)}`).then((r) => r.data),

  getSummary: () =>
    api.get<DashboardSummary>("/dashboard/summary").then((r) => r.data),

  getDocumentActivity: (period: "month" | "quarter" | "year" = "month") =>
    api
      .get<DashboardActivityPoint[]>("/dashboard/document-activity", { params: { period } })
      .then((r) => r.data),

  getEffectiveDocumentsByType: () =>
    api
      .get<DashboardDocumentTypeCount[]>("/dashboard/effective-documents-by-type")
      .then((r) => r.data),

  getSystemMonitoring: () =>
    api.get<DashboardSystemMonitoring>("/dashboard/system-monitoring").then((r) => r.data),

  getPendingWorkflowActions: (search?: string) =>
    api.get<DashboardPendingWorkflowAction[]>("/dashboard/my-tasks", { params: { search: search || undefined } }).then((r) => r.data),

  getRecentActivity: () =>
    api
      .get<DashboardRecentActivity[]>("/dashboard/recent-activity")
      .then((r) => r.data),

  getAdminStats: () =>
    api.get<DashboardAdminStats>("/dashboard/admin-stats").then((r) => r.data),
};
