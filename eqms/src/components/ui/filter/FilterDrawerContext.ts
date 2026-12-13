import { createContext } from "react";

/** True inside the filter drawer, so a control (the date range) can draw itself for a phone instead of opening a popover. */
export const FilterDrawerContext = createContext(false);
