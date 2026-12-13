import React from 'react';
import { LoadingIndicator } from '@/components/ui/loading/LoadingIndicator';
import { cn } from '@/components/ui/utils';
import { useLanguage } from '@/i18n';
import { ButtonAppearanceContext } from './ButtonAppearanceContext';
import { BUTTON_RADIUS_CLASSES, customButtonVariantClasses } from '@/config/button-appearance';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Button style variant */
  variant?: 'default' | 'outline' | 'outline-emerald' | 'ghost' | 'destructive' | 'secondary' | 'link';
  /** Button size with responsive support */
  size?: 'xs' | 'sm' | 'default' | 'lg' | 'xl' | 'icon' | 'icon-sm' | 'icon-lg';
  /** Make button full width */
  fullWidth?: boolean;
  /** Show loading indicator and disable interaction */
  loading?: boolean;
  /** Optional text to show while loading */
  loadingText?: string;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', fullWidth = false, loading = false, loadingText, type, children, disabled, ...props }, ref) => {
    const { tLabel } = useLanguage();
    const appearance = React.useContext(ButtonAppearanceContext);
    const customStyle = appearance.variants?.[variant];
    // A button often carries an icon beside its words: translate the text entries, leave the icon untouched.
    const translateNode = (node: React.ReactNode): React.ReactNode =>
      typeof node === 'string' ? tLabel(node) : Array.isArray(node) ? node.map(translateNode) : node;
    const content = translateNode(children);
    const resolvedLoadingText = loadingText
      ? (typeof loadingText === 'string' ? tLabel(loadingText) : loadingText)
      : (typeof children === 'string' ? tLabel(children) : tLabel('Loading...'));
    const variants = {
      default: 'bg-emerald-600 text-white hover:bg-emerald-700 active:scale-[0.97] transition-all duration-200',
      outline: 'border border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-200 text-slate-900 active:scale-[0.97] transition-all duration-200',
      'outline-emerald': 'border border-emerald-600 bg-white text-emerald-600 hover:bg-emerald-50 disabled:border-slate-300 disabled:text-slate-400 disabled:hover:bg-transparent active:scale-[0.97] transition-all duration-200',
      ghost: 'hover:bg-slate-100 hover:text-slate-900 active:scale-[0.97] transition-all duration-200',
      destructive: 'bg-red-600 text-white hover:bg-red-700 active:scale-[0.97] transition-all duration-200',
      secondary: 'bg-slate-100 text-slate-900 hover:bg-slate-200 active:scale-[0.97] transition-all duration-200',
      link: 'text-emerald-600 underline-offset-4 hover:underline active:scale-[0.97] transition-all duration-200',
    };

    const sizes = {
      // Responsive sizes — mobile sizes meet 44px minimum touch target
      xs: 'h-8 md:h-7 px-2 md:px-3 text-xs',
      sm: 'h-9 md:h-9 px-3 md:px-4 text-xs md:text-sm',
      default: 'h-10 md:h-11 px-4 md:px-6 text-sm md:text-base',
      lg: 'h-12 md:h-14 px-6 md:px-8 text-base md:text-lg',
      xl: 'h-14 md:h-16 px-8 md:px-10 text-lg md:text-xl',
      'icon-sm': 'h-10 w-10 md:h-9 md:w-9 p-0',
      icon: 'h-11 w-11 md:h-11 md:w-11 p-0',
      'icon-lg': 'h-12 w-12 md:h-14 md:w-14 p-0',
    };

    return (
      <button
        ref={ref}
        type={type ?? 'button'}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center rounded-lg font-medium',
          'ring-offset-background transition-all duration-200',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2',
          'disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed',
          customButtonVariantClasses(variant, customStyle) ?? variants[variant],
          sizes[appearance.sizes?.[size] ?? size],
          appearance.radius && BUTTON_RADIUS_CLASSES[appearance.radius],
          fullWidth && 'w-full',
          className
        )}
        {...props}
      >
        {loading ? (
          <span className="inline-flex items-center justify-center gap-2">
            <LoadingIndicator size={16} color={customStyle ? (customStyle === 'filled' ? '#ffffff' : 'currentColor') : (variant === 'default' || variant === 'destructive' ? '#ffffff' : undefined)} />
            <span>{resolvedLoadingText}</span>
          </span>
        ) : content}
      </button>
    );
  }
);
Button.displayName = 'Button';
