import type { ReactNode } from 'react';
import { useBranding } from './BrandLogo';
import { ButtonAppearanceProvider } from '@/components/ui/button/ButtonAppearanceContext';

/** One branding subscription for all buttons, refreshed by the existing committed-save signal. */
export function ButtonBranding({ children }: { children: ReactNode }) {
  const { buttonAppearance } = useBranding();
  return <ButtonAppearanceProvider value={buttonAppearance}>{children}</ButtonAppearanceProvider>;
}
