import { api } from './client';

/** Keys the server knows (UserUiPreferenceService); anything else is refused. */
export const NOTIFICATION_DOCK_PREFERENCE = 'notification-dock';

export const SIDEBAR_FAVORITES_PREFERENCE = 'sidebar-favorites';

/** Ordered widget visibility and width, scoped to the signed-in user. */
export const DASHBOARD_LAYOUT_PREFERENCE = 'dashboard-layout';
export interface DashboardLayoutPreference {
  /** width: quarter | third | half | two-thirds | three-quarters | full; height: rows of 80 px, absent = as tall as the content. */
  widgets: Array<{ id: string; visible: boolean; width: string; height?: number }>;
}

/** The menu entries the user starred, in the order they were starred. Absent until the user has starred or unstarred one. */
export interface SidebarFavoritesPreference {
  ids?: string[];
}

/** The notification list pinned to the side. `pinned` is absent until the user has chosen. */
export interface NotificationDockPreference {
  pinned?: boolean;
}

/** The signed-in user's own interface preferences, kept on the server so they follow the user to any browser. */
export const userUiPreferencesApi = {
  get: async <T extends object>(key: string): Promise<T> => {
    const response = await api.get<T>(`/user-ui-preferences/${encodeURIComponent(key)}`);
    return (response.data ?? {}) as T;
  },

  save: async <T extends object>(key: string, value: T): Promise<void> => {
    await api.put(`/user-ui-preferences/${encodeURIComponent(key)}`, value);
  },
};
