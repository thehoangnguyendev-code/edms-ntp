import apiClient from "@/lib/api-client";

export interface MaintenanceStatus {
  /** The switch in System Administration > Configuration > General. */
  maintenanceMode: boolean;
}

/** Public: no session is needed, so the maintenance page knows when it may leave. */
export const fetchMaintenanceStatus = async (): Promise<MaintenanceStatus> =>
  (await apiClient.get<MaintenanceStatus>("/system/maintenance-status")).data;
