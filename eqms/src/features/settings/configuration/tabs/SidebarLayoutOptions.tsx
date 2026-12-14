import React from 'react';
import { VisibilityOptions } from '@/components/ui/radio/VisibilityOptions';
import { tr } from "@/i18n";

type Layout = 'SINGLE' | 'DOUBLE';

const Thumb: React.FC<{ value: Layout }> = ({ value }) => (
  <svg viewBox="0 0 96 56" className="h-14 w-24 shrink-0 rounded-md border border-slate-200 bg-white" aria-hidden="true">
    {value === 'DOUBLE' && <line x1="18" y1="0" x2="18" y2="56" stroke="#e2e8f0" />}
    {value === 'DOUBLE' && [8, 20, 32, 44].map((y, i) => <rect key={y} x="6" y={y} width="6" height="6" rx="1.5" fill={i === 1 ? '#059669' : '#94a3b8'} />)}
    {value === 'DOUBLE' && [10, 20, 30, 40].map((y, i) => <rect key={y} x="26" y={y} width="28" height="3" rx="1.5" fill={i === 0 ? '#059669' : '#cbd5e1'} />)}
    {value === 'SINGLE' && [8, 40].map((y) => <g key={y}><rect x="8" y={y} width="5" height="5" rx="1.5" fill="#94a3b8" /><rect x="17" y={y + 1} width="30" height="3" rx="1.5" fill="#94a3b8" /></g>)}
    {value === 'SINGLE' && [19, 28].map((y, i) => <rect key={y} x="20" y={y} width="28" height="3" rx="1.5" fill={i === 0 ? '#059669' : '#cbd5e1'} />)}
    <line x1="60" y1="0" x2="60" y2="56" stroke="#cbd5e1" />
  </svg>
);

/** How the expanded sidebar shows the menu, for every user. */
export const SidebarLayoutOptions: React.FC<{ value: Layout; onChange: (value: Layout) => void }> = ({ value, onChange }) => (
  <div className="mb-4">
    <VisibilityOptions
      presentation="settings"
      name="sidebar-layout"
      ariaLabel={tr("Sidebar menu layout")}
      value={value}
      onChange={(next) => onChange(next as Layout)}
      options={[
        { value: 'SINGLE', icon: <Thumb value="SINGLE" />, label: tr("One level"), description: tr("One tree: modules open in place to show their entries.") },
        { value: 'DOUBLE', icon: <Thumb value="DOUBLE" />, label: tr("Two levels"), description: tr("Module icons in a column on the left, the entries of the chosen module beside them.") },
      ]}
    />
    <p className="mt-2 text-xs text-slate-500">{tr("Applies to the open sidebar on desktop and tablet, for every user, after you save. The collapsed sidebar and the phone menu do not change.")}</p>
  </div>
);
