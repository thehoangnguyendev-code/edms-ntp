import React from 'react';
import { VisibilityOptions } from '@/components/ui/radio/VisibilityOptions';
import type { GeneralConfig } from '@/features/settings/configuration/configuration.types';
import { tr } from "@/i18n";
import { SCAN_GLOW_HEX } from "@/styles/tokens";

type ScanStyle = NonNullable<GeneralConfig['appearance']['assistantScanStyle']>;

/** A few strokes that show how each style moves, so that the choice is made by seeing it. */
const Thumb: React.FC<{ value: ScanStyle }> = ({ value }) => (
  <svg viewBox="0 0 96 56" className="h-14 w-24 shrink-0 rounded-md border border-slate-200 bg-white" aria-hidden="true">
    {value === 'TRACE' && (
      <>
        <rect x="10" y="8" width="50" height="7" rx="2" fill="none" stroke="#059669" strokeWidth="1.5" />
        <rect x="10" y="20" width="76" height="7" rx="2" fill="none" stroke="#059669" strokeWidth="1.5" />
        <line x1="4" y1="32" x2="92" y2="32" stroke="#059669" strokeWidth="2.5" />
        <rect x="10" y="39" width="76" height="7" rx="2" fill="#e2e8f0" />
      </>
    )}
    {value === 'RIPPLE' && [14, 28, 44, 62].map((r, i) => <circle key={r} cx="90" cy="50" r={r} fill="none" stroke="#059669" strokeWidth="2" opacity={1 - i * 0.22} />)}
    {value === 'COMET' && (
      <>
        <rect x="6" y="6" width="84" height="44" fill="none" stroke="#e2e8f0" strokeWidth="1.5" />
        <path d="M48 6 H90 V28" fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
        <path d="M48 6 H6 V28" fill="none" stroke="#059669" strokeWidth="2.5" strokeLinecap="round" opacity="0.6" />
        <circle cx="90" cy="28" r="4" fill="#059669" />
        <circle cx="6" cy="28" r="4" fill="#059669" />
      </>
    )}
    {value === 'FLOW' && (
      <>
        <linearGradient id="assistant-scan-flow" x1="0" y1="0" x2="1" y2="1">
          {SCAN_GLOW_HEX.map((colour, i) => <stop key={colour} offset={i / (SCAN_GLOW_HEX.length - 1)} stopColor={colour} />)}
        </linearGradient>
        <rect x="6" y="6" width="84" height="44" fill="none" stroke="url(#assistant-scan-flow)" strokeWidth="8" opacity="0.7" />
      </>
    )}
  </svg>
);

interface AssistantScanStyleSectionProps {
  config: GeneralConfig;
  onChange: (key: 'assistantScanStyle', value: string) => void;
}

/** How the screen is shown being read when a person asks the assistant to read it. What is read is the same in every style. */
export const AssistantScanStyleSection: React.FC<AssistantScanStyleSectionProps> = ({ config, onChange }) => (
  <div className="border-t border-slate-200 pt-6">
    <h3 className="mb-3 text-sm font-semibold text-slate-900">{tr("Assistant Screen Scan")}</h3>
    <VisibilityOptions
      presentation="settings"
      name="assistant-scan-style"
      ariaLabel={tr("Screen scan animation")}
      value={config.appearance?.assistantScanStyle ?? 'TRACE'}
      onChange={(value) => onChange('assistantScanStyle', value)}
      options={[
        { value: 'TRACE', icon: <Thumb value="TRACE" />, label: tr("Reading line"), description: tr("A line goes down the screen and each part lights up as it is reached.") },
        { value: 'RIPPLE', icon: <Thumb value="RIPPLE" />, label: tr("Ripple"), description: tr("Waves spread from the button and each edge lights up when they arrive.") },
        { value: 'COMET', icon: <Thumb value="COMET" />, label: tr("Light around the edges"), description: tr("Two lights run round the screen and meet. The content is not covered.") },
        { value: 'FLOW', icon: <Thumb value="FLOW" />, label: tr("Flowing colours"), description: tr("The colours keep flowing round the screen and a band of light passes over it.") },
      ]}
    />
    <p className="mt-2 text-xs text-slate-500">{tr("Applies to every user after you save. Nothing moves for a person whose device asks for reduced motion.")}</p>
  </div>
);
