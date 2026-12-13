/** Presentation tokens only. Button props and event semantics never change. */
export const BUTTON_VARIANTS = ['default', 'outline', 'outline-emerald', 'ghost', 'destructive', 'secondary', 'link'] as const;
export const BUTTON_SIZES = ['xs', 'sm', 'default', 'lg', 'xl', 'icon-sm', 'icon', 'icon-lg'] as const;
export const BUTTON_STYLES = ['filled', 'outline', 'soft', 'ghost', 'link'] as const;
export const BUTTON_RADII = ['square', 'small', 'standard', 'large', 'pill'] as const;
export type ButtonVariant = typeof BUTTON_VARIANTS[number];
export type ButtonSize = typeof BUTTON_SIZES[number];
export type ButtonStyle = typeof BUTTON_STYLES[number];
export interface ButtonAppearance {
  radius?: typeof BUTTON_RADII[number];
  variants?: Partial<Record<ButtonVariant, ButtonStyle>>;
  sizes?: Partial<Record<ButtonSize, ButtonSize>>;
}
export const isIconButtonSize = (size: string) => size === 'icon' || size.startsWith('icon-');

/** Invalid/stale public data falls back to the built-in presentation. */
export function normalizeButtonAppearance(value: unknown): ButtonAppearance {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const result: ButtonAppearance = {};
  if (BUTTON_RADII.includes(input.radius as never)) result.radius = input.radius as ButtonAppearance['radius'];
  for (const [field, keys, values] of [['variants', BUTTON_VARIANTS, BUTTON_STYLES], ['sizes', BUTTON_SIZES, BUTTON_SIZES]] as const) {
    const map = input[field];
    if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
    for (const key of keys) {
      const candidate = (map as Record<string, unknown>)[key];
      if (!(values as readonly unknown[]).includes(candidate)) continue;
      if (field === 'sizes' && isIconButtonSize(key) !== isIconButtonSize(candidate as string)) continue;
      // Destructive actions keep a conspicuous red treatment, never a plain link.
      if (field === 'variants' && key === 'destructive' && candidate === 'link') continue;
      (result[field] ??= {} as never)[key as never] = candidate as never;
    }
  }
  return result;
}

export const BUTTON_RADIUS_CLASSES = { square: 'rounded-none', small: 'rounded', standard: 'rounded-lg', large: 'rounded-xl', pill: 'rounded-full' } as const;

/** Always derive danger colour from the original role, not the selected look. */
export function customButtonVariantClasses(variant: ButtonVariant, style?: ButtonStyle): string | undefined {
  if (!style) return undefined;
  const palette = variant === 'destructive' ? {
    filled: 'bg-red-600 text-white hover:bg-red-700', outline: 'border border-red-600 bg-white text-red-600 hover:bg-red-50',
    soft: 'bg-red-50 text-red-700 hover:bg-red-100', ghost: 'text-red-700 hover:bg-red-50', link: 'text-red-700 underline-offset-4 hover:underline',
  } : ['outline', 'ghost', 'secondary'].includes(variant) ? {
    filled: 'bg-slate-900 text-white hover:bg-slate-800', outline: 'border border-slate-200 bg-white text-slate-900 hover:bg-slate-50',
    soft: 'bg-slate-100 text-slate-900 hover:bg-slate-200', ghost: 'text-slate-900 hover:bg-slate-100', link: 'text-slate-900 underline-offset-4 hover:underline',
  } : {
    filled: 'bg-emerald-600 text-white hover:bg-emerald-700', outline: 'border border-emerald-600 bg-white text-emerald-600 hover:bg-emerald-50',
    soft: 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100', ghost: 'text-emerald-700 hover:bg-emerald-50', link: 'text-emerald-600 underline-offset-4 hover:underline',
  };
  return `${palette[style]} active:scale-[0.97] transition-all duration-200`;
}
