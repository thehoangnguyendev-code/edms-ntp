import { DashLoading } from 'respinner';
import { useBranding } from '@/components/branding/BrandLogo';
import { loadingColor, loadingStyle, type LoadingStyle } from '@/config/loading';
import { cn } from '@/components/ui/utils';
import { Ring } from '@/components/ui/loading/loading-ui/Ring';
import { Spokes } from '@/components/ui/loading/loading-ui/Spokes';
import { Classic } from '@/components/ui/loading/loading-ui/Classic';
import { DotsRing } from '@/components/ui/loading/loading-ui/DotsRing';
import { Arc } from '@/components/ui/loading/loading-ui/Arc';
import { DualArc } from '@/components/ui/loading/loading-ui/DualArc';
import { FadeArc } from '@/components/ui/loading/loading-ui/FadeArc';
import { ConcentricRing } from '@/components/ui/loading/loading-ui/ConcentricRing';
import { OrbitRing } from '@/components/ui/loading/loading-ui/OrbitRing';
import { SatelliteRing } from '@/components/ui/loading/loading-ui/SatelliteRing';
import { ClockRing } from '@/components/ui/loading/loading-ui/ClockRing';
import { QuarterRing } from '@/components/ui/loading/loading-ui/QuarterRing';
import { DashRing } from '@/components/ui/loading/loading-ui/DashRing';
import { Pulse } from '@/components/ui/loading/loading-ui/Pulse';
import { Ripple } from '@/components/ui/loading/loading-ui/Ripple';
import { PulseDot } from '@/components/ui/loading/loading-ui/PulseDot';
import { Dots } from '@/components/ui/loading/loading-ui/Dots';
import { BobbingDots } from '@/components/ui/loading/loading-ui/BobbingDots';
import { BouncingDots } from '@/components/ui/loading/loading-ui/BouncingDots';
import { Typing } from '@/components/ui/loading/loading-ui/Typing';
import { Wave } from '@/components/ui/loading/loading-ui/Wave';
import { Bars } from '@/components/ui/loading/loading-ui/Bars';
import './loading-ui/animations.css';
import './loading.css';

const VISUALS = {
  ring: Ring, spokes: Spokes, classic: Classic, 'dots-ring': DotsRing,
  arc: Arc, 'dual-arc': DualArc, 'fade-arc': FadeArc, 'concentric-ring': ConcentricRing,
  'orbit-ring': OrbitRing, 'satellite-ring': SatelliteRing, 'clock-ring': ClockRing,
  'quarter-ring': QuarterRing, 'dash-ring': DashRing, pulse: Pulse, ripple: Ripple,
  'pulse-dot': PulseDot, dots: Dots, 'bobbing-dots': BobbingDots,
  'bouncing-dots': BouncingDots, typing: Typing, wave: Wave, bars: Bars,
};

interface VisualProps {
  variant?: LoadingStyle;
  color?: string;
  size?: number;
  className?: string;
}

/** Pure preview: never writes to Branding or reads the unsaved draft globally. */
export function LoadingVisual({ variant = 'system', color = '#059669', size = 32, className }: VisualProps) {
  const selected = loadingStyle(variant);
  const Visual = selected === 'system' ? null : VISUALS[selected];
  return (
    <span aria-hidden="true" data-loading-style={selected} className={cn('eqms-loading-indicator inline-flex shrink-0 items-center justify-center', className)} style={{ color, width: size, height: size }}>
      <span className="eqms-loading-visual block h-full w-full">
        {/* Preserve each vendor's display mode and animation style. The two arcs
            need a box because their original div roots were adapted to spans. */}
        {Visual ? <Visual className={cn('h-full w-full', (selected === 'arc' || selected === 'dual-arc') && 'inline-block')} aria-hidden="true" role="presentation" /> : <DashLoading color={color} size={size} />}
      </span>
      <svg className="eqms-loading-static h-full w-full" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" strokeDasharray="42 15" /></svg>
    </span>
  );
}

/** Every user reads the same server-authoritative Branding, refreshed after commit. */
export function LoadingIndicator({ color, ...props }: Omit<VisualProps, 'variant'>) {
  const branding = useBranding();
  return <LoadingVisual {...props} variant={loadingStyle(branding.loadingStyle)} color={color ?? loadingColor(branding.loadingColor)} />;
}
