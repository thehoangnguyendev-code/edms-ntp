import { api } from '@/lib/api-client';
import type { PaginatedResponse } from "@/types";
import {
  normalizeNotificationSummaryCounts,
  type NotificationSummaryApiResponse,
  type NotificationSummaryCounts,
} from '@/types/notifications.types';
import { subscribeNotificationsChanged } from '@/lib/realtime/notificationEvents';
import { getCatalogLanguage } from '@/i18n';

const ENDPOINT = '/notifications';
const SUMMARY_CACHE_TTL_MS = 5000;
let summaryCache: { expiresAt: number; value: NotificationSummaryCounts } | null = null;
let summaryRequest: Promise<NotificationSummaryCounts> | null = null;
// also forgets a read that is on its way: it may have started before the change
const invalidateSummary = () => { summaryCache = null; summaryRequest = null; };

export interface NotificationUser {
  id: string;
  username: string;
  fullName: string;
  employeeCode?: string | null;
  email?: string | null;
  roleName?: string | null;
  position?: string | null;
  department?: string | null;
  businessUnit?: string | null;
}

export interface NotificationRelatedItem {
  id?: string | null;
  type?: string | null;
  documentNumber?: string | null;
  title?: string | null;
}

export interface Notification {
  id: string;
  type: string;
  scope: string;
  title: string;
  description: string;
  module: string;
  moduleKey?: string | null;
  priority: string;
  status: string;
  createdAt: string;
  readAt?: string | null;
  deletedAt?: string | null;
  actionUrl?: string | null;
  sender?: NotificationUser | null;
  recipient?: NotificationUser | null;
  relatedItem?: NotificationRelatedItem | null;
  metadata?: Record<string, unknown> | null;
  icon?: string | null;
}

export interface GetNotificationsParams {
  scope?: 'all' | 'personal' | 'system' | 'for-me';
  search?: string;
  type?: string;
  module?: string;
  priority?: string;
  status?: string;
  sender?: string;
  relatedNumber?: string;
  relatedTitle?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: string;
  sortDirection?: 'asc' | 'desc';
  page?: number;
  limit?: number;
  /** The language the person is reading now: the API renders the stored notification in that language. */
  language?: string;
}

export interface NotificationPreferences {
  channels: { email: boolean; inApp: boolean; push: boolean };
  modules: Record<string, boolean>;
}

export interface NotificationDeliveryFailure {
  id: string;
  recipient: string;
  notificationType: string;
  eventDomain?: string | null;
  channel?: string | null;
  errorMessage?: string | null;
  attempts: number;
  createdAt: string;
  lastAttemptAt: string;
  status: string;
}

const buildQueryString = (params?: GetNotificationsParams) => {
  const query = new URLSearchParams();
  if (!params) {
    return query.toString();
  }
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, String(value));
    }
  });
  return query.toString();
};

// registered when this module loads, so it runs before the screens read the summary again
subscribeNotificationsChanged(invalidateSummary);

export const notificationApi = {
  getNotifications: async (params?: GetNotificationsParams) => {
    const query = buildQueryString({ ...params, language: params?.language ?? getCatalogLanguage() });
    const response = await api.get<PaginatedResponse<Notification>>(
      query ? `${ENDPOINT}?${query}` : ENDPOINT,
    );
    return response.data;
  },

  getSummary: async (): Promise<NotificationSummaryCounts> => {
    if (summaryCache && summaryCache.expiresAt > Date.now()) return summaryCache.value;
    if (summaryRequest) return summaryRequest;
    const request: Promise<NotificationSummaryCounts> = api.get<NotificationSummaryApiResponse>(`${ENDPOINT}/summary`, { signal: new AbortController().signal })
      .then((response) => normalizeNotificationSummaryCounts(response.data))
      .then((value) => {
        if (summaryRequest === request) summaryCache = { expiresAt: Date.now() + SUMMARY_CACHE_TTL_MS, value };
        return value;
      })
      .finally(() => { if (summaryRequest === request) summaryRequest = null; });
    summaryRequest = request;
    return request;
  },

  /** Failed deliveries, searched, filtered, sorted and paged by the server. */
  getDeliveryFailures: async (params: Record<string, string | number | boolean | undefined> = { page: 1, limit: 20 }) => {
    const response = await api.get<PaginatedResponse<NotificationDeliveryFailure>>(`${ENDPOINT}/delivery-failures`, { params });
    return response.data;
  },

  getDeliveryFailureEventDomains: async () => {
    const response = await api.get<string[]>(`${ENDPOINT}/delivery-failures/event-domains`);
    return response.data;
  },

  retryDeliveryFailure: async (id: string) => {
    const response = await api.post<NotificationDeliveryFailure>(`${ENDPOINT}/delivery-failures/${id}/retry`);
    return response.data;
  },

  markAsRead: async (id: string) => {
    const response = await api.put<Notification>(`${ENDPOINT}/${id}/read`);
    invalidateSummary();
    return response.data;
  },

  markAllAsRead: async () => {
    const response = await api.put(`${ENDPOINT}/read-all`);
    invalidateSummary();
    return response.data;
  },

  markGroupAsRead: async (ids: string[]) => {
    const response = await api.put(`${ENDPOINT}/read`, { ids });
    invalidateSummary();
    return response.data;
  },

  deleteNotification: async (id: string) => {
    const response = await api.delete(`${ENDPOINT}/${id}`);
    invalidateSummary();
    return response.data;
  },

  deleteNotifications: async (ids: string[]) => {
    const response = await api.delete(ENDPOINT, { data: { ids } });
    invalidateSummary();
    return response.data;
  },

  clearAllRead: async () => {
    const response = await api.delete(`${ENDPOINT}/clear-all`);
    invalidateSummary();
    return response.data;
  },

  getPreferences: async () => {
    const response = await api.get<NotificationPreferences>(`${ENDPOINT}/preferences`);
    return response.data;
  },

  updatePreferences: async (prefs: Partial<NotificationPreferences>) => {
    const response = await api.put<NotificationPreferences>(`${ENDPOINT}/preferences`, prefs);
    return response.data;
  },
};
