import { ROUTES } from "@/config/routes";
import { getDefaultAuditTrailDateRange } from "@/components/audit-trail/utils/dateRange";

/**
 * The Audit Trail list of one object, from the first record to now: the All Records screen opens with the object's code already in the search box.
 */
export const objectHistoryPath = (objectCode: string): string => {
  const params = new URLSearchParams({
    search: objectCode,
    dateFrom: "01/01/2000 00:00:00",
    dateTo: getDefaultAuditTrailDateRange().endDate,
  });
  return `${ROUTES.AUDIT_TRAIL}?${params.toString()}`;
};
