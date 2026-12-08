import React from 'react';
import { VisibilityOptions } from '@/components/ui/radio/VisibilityOptions';
import type { GeneralConfig } from '@/features/settings/configuration/configuration.types';
import { tr } from "@/i18n";

interface StatCardStyleSectionProps {
  config: GeneralConfig;
  onChange: (key: 'statCardStyle', value: string) => void;
}

/** Three figures drawn in each look, so that the choice is made by seeing it. */
const Thumb: React.FC<{ value: 'STRIP' | 'TINT' }> = ({ value }) => (
  <svg viewBox="0 0 96 56" className="h-14 w-24 shrink-0 rounded-md border border-slate-200 bg-white" aria-hidden="true">
    {value === 'STRIP' && <rect x="6" y="14" width="84" height="28" rx="4" fill="none" stroke="#cbd5e1" />}
    {value === 'STRIP' && [34, 62].map((x) => <line key={x} x1={x} y1="14" x2={x} y2="42" stroke="#cbd5e1" />)}
    {[6, 36, 66].map((x, i) => (
      <g key={x}>
        {value === 'TINT' && <rect x={x} y="14" width="24" height="28" rx="4" fill={['#ecfdf5', '#fef2f2', '#fffbeb'][i]} stroke={['#a7f3d0', '#fecaca', '#fde68a'][i]} />}
        {value === 'STRIP' && <circle cx={x + 5} cy="21" r="1.8" fill={['#059669', '#dc2626', '#f59e0b'][i]} />}
        <rect x={x + (value === 'STRIP' ? 9 : 4)} y="20" width="12" height="2.4" rx="1" fill="#94a3b8" />
        <rect x={x + 4} y="28" width="10" height="8" rx="1.5" fill="#334155" />
      </g>
    ))}
  </svg>
);

/** How the stat cards of every screen are drawn. The figures and their meaning are the same in both. */
export const StatCardStyleSection: React.FC<StatCardStyleSectionProps> = ({ config, onChange }) => (
  <div className="border-t border-slate-200 pt-6">
    <h3 className="mb-3 text-sm font-semibold text-slate-900">{tr("Stat Cards")}</h3>
    <VisibilityOptions
      presentation="settings"
      name="stat-card-style"
      ariaLabel={tr("Stat card style")}
      value={config.appearance?.statCardStyle ?? 'STRIP'}
      onChange={(value) => onChange('statCardStyle', value as 'STRIP' | 'TINT')}
      options={[
        { value: 'STRIP', icon: <Thumb value="STRIP" />, label: tr("Divided strip"), description: tr("One framed block with a coloured dot on the figures that need attention. The calmest look.") },
        { value: 'TINT', icon: <Thumb value="TINT" />, label: tr("Tinted cards"), description: tr("Separate cards whose background takes the colour of what the figure means.") },
      ]}
    />
    <p className="mt-2 text-xs text-slate-500">{tr("Applies to the stat cards of every screen, for every user, after you save.")}</p>
  </div>
);
