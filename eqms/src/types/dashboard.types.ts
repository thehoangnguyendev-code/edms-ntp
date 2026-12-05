import type { ReactNode } from "react";

/** One card of a dashboard: any module may offer cards; the dashboard feature lays them out. */
export type DashboardWidget = {
  id: string;
  label: string;
  width: "half" | "full";
  content: ReactNode;
  /** false: the card is in the widget library and appears on the dashboard only once a person adds it. */
  defaultVisible?: boolean;
  /** true: a card that leads the dashboard; a saved layout that does not know it yet shows it first, not last. */
  leading?: boolean;
};
