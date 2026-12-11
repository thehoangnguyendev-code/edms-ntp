import { tr as __ariaTr, getCatalogLanguage } from "@/i18n";
import { tr } from "@/i18n";
import React, { lazy, Suspense } from 'react';
import { IconDatabase, IconChartBar, IconFileText, IconArchive, IconStack2, IconKey } from '@tabler/icons-react';
import { Loading } from '@/components/ui/loading/Loading';
import type { IntegrationConfig, GeneralConfig } from '@/features/settings/configuration/configuration.types';
import type { OnlyOfficeStorageConfig } from '@/features/settings/configuration/configuration.types';
import { ConfigTabs, HISTORY_TAB } from './ConfigTabs';
import { ConfigHistory } from './ConfigHistory';
import type { IntegrationTabId } from './pageTabs';
import type { StoragePolicyController } from '@/features/settings/configuration/useStoragePolicyDraft';
import type { AiProvidersController } from '@/features/settings/configuration/useAiProviders';
import type { IntegrationChecksController } from '@/features/settings/configuration/useIntegrationChecks';

const IntegrationTab = lazy(() => import('./IntegrationTab').then((m) => ({ default: m.IntegrationTab })));
const StorageUsagePanel = lazy(() => import('./StorageUsagePanel').then((m) => ({ default: m.StorageUsagePanel })));
const OnlyOfficeTab = lazy(() => import('./OnlyOfficeTab').then((m) => ({ default: m.OnlyOfficeTab })));

const ApiKeyTab = lazy(() => import('./ApiKeyTab').then((m) => ({ default: m.ApiKeyTab })));

const ALL_TABS = [
  { id: 'storage', label: 'Storage', icon: IconArchive },
  { id: 'storage-usage', get label() { return tr('Storage Usage'); }, icon: IconChartBar },
  { id: 'onlyoffice', get label() { return tr('OnlyOffice'); }, icon: IconStack2 },
  { id: 'api-key', get label() { return tr('API Key'); }, icon: IconKey },
  HISTORY_TAB,
] as const;

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

interface IntegrationsTabsProps {
  integrations: IntegrationConfig;
  onIntegrationsChange: (config: IntegrationConfig) => void;
  onlyOffice: OnlyOfficeStorageConfig;
  onOnlyOfficeChange: (config: OnlyOfficeStorageConfig) => void;
  /** Tells the page whether the OnlyOffice settings can be saved. */
  onOnlyOfficeValidationChange: (isValid: boolean) => void;
  /** What was last saved, to mark the tabs that hold a change that is not saved yet. */
  saved?: { integrations: IntegrationConfig; general: GeneralConfig } | null;
  onlyOfficeValid: boolean;
  /** Storage Usage is for the people who may manage the configuration; without it that tab is left out. */
  canManage: boolean;
  /** The storage budget and warning threshold: held by the page, saved with its Save button. */
  storagePolicy: StoragePolicyController;
  /** The last "Test connection" result of each integration, kept by the server and shared by the tabs. */
  checks: IntegrationChecksController;
  /** The AI providers and the AI help of the assistant; its settings are saved with the page. */
  ai: AiProvidersController;
  activeTab: IntegrationTabId;
  onTabChange: (tab: IntegrationTabId) => void;
}

/**
 * The Integrations page: the storage form, the storage measurements and the OnlyOffice server, one to a tab. The OnlyOffice form stays mounted (hidden) while
 * another tab is open, because it is what tells the page whether the settings are valid: unmounting it would leave the page with an old answer.
 */
export const IntegrationsTabs: React.FC<IntegrationsTabsProps> = ({
  integrations, onIntegrationsChange, onlyOffice, onOnlyOfficeChange, onOnlyOfficeValidationChange, saved, onlyOfficeValid, canManage, storagePolicy, checks, ai, activeTab: requested, onTabChange,
}) => {
  const tabs = React.useMemo(() => ALL_TABS.filter((tab) => tab.id !== 'storage-usage' || canManage), [canManage, getCatalogLanguage()]);
  const activeTab = tabs.some((tab) => tab.id === requested) ? requested : tabs[0].id;
  const changed = React.useMemo(() => {
    const set = new Set<IntegrationTabId>();
    // The budget has its own draft (held by the page), so it is known whether or not the rest of the configuration has loaded.
    if (storagePolicy.isDirty) set.add('storage-usage');
    if (ai.isDirty) set.add('api-key');
    if (!saved) return set;
    if (!same(integrations, saved.integrations)) set.add('storage');
    if (!same(onlyOffice, saved.general?.backupSettings?.onlyOffice)) set.add('onlyoffice');
    return set;
  }, [integrations, onlyOffice, saved, storagePolicy.isDirty, ai.isDirty]);
  const invalid = React.useMemo(() => {
    const set = new Set<IntegrationTabId>();
    if (!onlyOfficeValid) set.add('onlyoffice');
    if (!storagePolicy.isValid) set.add('storage-usage');
    if (!ai.isValid) set.add('api-key');
    return set;
  }, [onlyOfficeValid, storagePolicy.isValid, ai.isValid]);

  return (
    <ConfigTabs
      tabs={tabs}
      activeTab={activeTab}
      onChange={onTabChange}
      changed={changed}
      invalid={invalid}
      onReset={(tab) => {
        if (tab === 'storage-usage') storagePolicy.reset();
        else if (tab === 'api-key') ai.reset();
        else if (!saved) return;
        else if (tab === 'storage') onIntegrationsChange(JSON.parse(JSON.stringify(saved.integrations)));
        else if (tab === 'onlyoffice' && saved.general?.backupSettings?.onlyOffice) onOnlyOfficeChange(JSON.parse(JSON.stringify(saved.general.backupSettings.onlyOffice)));
      }}
      ariaLabel={__ariaTr("Integration sections")}
      idPrefix="integrations"
    >
      <Suspense fallback={<Loading />}>
        {activeTab === 'storage' && <IntegrationTab config={integrations} onChange={onIntegrationsChange} savedStorage={saved?.integrations?.storage} checks={checks} />}
        {activeTab === 'storage-usage' && canManage && <StorageUsagePanel policy={storagePolicy} />}
        <div hidden={activeTab !== 'onlyoffice'}>
          <OnlyOfficeTab onlyOfficeConfig={onlyOffice} onOnlyOfficeChange={onOnlyOfficeChange} onOnlyOfficeValidationChange={onOnlyOfficeValidationChange} savedOnlyOffice={saved?.general?.backupSettings?.onlyOffice} checks={checks} />
        </div>
        {activeTab === 'api-key' && <ApiKeyTab ai={ai} canManage={canManage} />}
        {activeTab === 'history' && <ConfigHistory page="integrations" />}
      </Suspense>
    </ConfigTabs>
  );
};
