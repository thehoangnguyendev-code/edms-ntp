import React from 'react';
import { VisibilityOptions } from '@/components/ui/radio/VisibilityOptions';
import type { GeneralConfig } from '@/features/settings/configuration/configuration.types';
import { tr } from "@/i18n";

interface FilterDrawerLayoutSectionProps {
  config: GeneralConfig;
  onChange: (key: 'mobileFilterLayout', value: string) => void;
}

/** The same drawer in each look, so that the choice is made by seeing it. */
const Thumb: React.FC<{ value: 'ACCORDION' | 'RAIL' }> = ({ value }) => (
  <svg viewBox="0 0 96 56" className="h-14 w-24 shrink-0 rounded-md border border-slate-200 bg-white" aria-hidden="true">
    {value === 'ACCORDION' && [8, 20, 32].map((y, i) => (
      <g key={y}>
        <rect x="8" y={y} width={i === 0 ? 30 : 38} height="3" rx="1.5" fill={i === 0 ? '#059669' : '#94a3b8'} />
        <rect x="72" y={y} width="14" height="3" rx="1.5" fill="#cbd5e1" />
        <line x1="8" y1={y + 7} x2="88" y2={y + 7} stroke="#e2e8f0" />
      </g>
    ))}
    {value === 'ACCORDION' && <rect x="8" y="44" width="80" height="6" rx="3" fill="#059669" />}
    {value === 'RAIL' && <rect x="0" y="0" width="30" height="56" rx="4" fill="#f8fafc" />}
    {value === 'RAIL' && [8, 20, 32].map((y, i) => <rect key={y} x="6" y={y} width={i === 0 ? 18 : 14} height="3" rx="1.5" fill={i === 0 ? '#059669' : '#94a3b8'} />)}
    {value === 'RAIL' && [8, 18, 28].map((y) => <rect key={y} x="38" y={y} width="48" height="6" rx="2" fill="#e2e8f0" />)}
    {value === 'RAIL' && <rect x="38" y="44" width="48" height="6" rx="3" fill="#059669" />}
  </svg>
);

/** How the filter drawer of every list is drawn on a phone or tablet. The fields and their values are the same in both. */
export const FilterDrawerLayoutSection: React.FC<FilterDrawerLayoutSectionProps> = ({ config, onChange }) => (
  <div className="border-t border-slate-200 pt-6">
    <h3 className="mb-3 text-sm font-semibold text-slate-900">{tr("Filter Drawer")}</h3>
    <VisibilityOptions
      presentation="settings"
      name="mobile-filter-layout"
      ariaLabel={tr("Filter drawer layout")}
      value={config.appearance?.mobileFilterLayout ?? 'ACCORDION'}
      onChange={(value) => onChange('mobileFilterLayout', value as 'ACCORDION' | 'RAIL')}
      options={[
        { value: 'ACCORDION', icon: <Thumb value="ACCORDION" />, label: tr("Accordion"), description: tr("Every field is a row that opens in place and shows what is chosen. Best for a few fields.") },
        { value: 'RAIL', icon: <Thumb value="RAIL" />, label: tr("Field list and values"), description: tr("The fields in a column on the left, the values of the selected field on the right. Best for many fields.") },
      ]}
    />
    <p className="mt-2 text-xs text-slate-500">{tr("Applies to the filter drawer of every list on a phone or tablet, for every user, after you save.")}</p>
  </div>
);
