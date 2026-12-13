import { createContext, useMemo, type ReactNode } from 'react';
import { normalizeButtonAppearance } from '@/config/button-appearance';

export const ButtonAppearanceContext = createContext(normalizeButtonAppearance(undefined));

/** Also scopes unsaved previews without affecting buttons outside the preview. */
export function ButtonAppearanceProvider({ value, children }: { value: unknown; children: ReactNode }) {
  const settings = useMemo(() => normalizeButtonAppearance(value), [value]);
  return <ButtonAppearanceContext.Provider value={settings}>{children}</ButtonAppearanceContext.Provider>;
}
