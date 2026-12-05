import type { ReactNode } from "react";

/**
 * A name someone entered (department, business unit, document type, sub type, position, access profile...). Badge, FormModal, Drawer and the other shared atoms translate a plain
 * string they are given; a name that happens to match a phrase of the catalog ("Quality Assurance", "Record", "Manual") would then be shown translated. Returned as a node, it is
 * shown exactly as stored (owner 2026-12-04: data is never translated).
 */
export function dataText(value: string | null | undefined): ReactNode {
  return value ? <>{value}</> : value;
}
