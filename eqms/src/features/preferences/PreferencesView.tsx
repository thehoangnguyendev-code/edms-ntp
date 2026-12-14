import { getApiErrorMessage } from '@/utils/apiError';
import { tr as __ariaTr } from "@/i18n";
import React, { useCallback, useEffect, useState } from 'react';
import { Globe, BellRing, ShieldCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useSearchParams } from 'react-router-dom';
import { useLeaveGuard } from '@/hooks/useLeaveGuard';
import { Button } from '@/components/ui/button/Button';
import { TabNav, TabItem } from '@/components/ui/tabs/TabNav';
import { PageHeader } from '@/components/ui/page/PageHeader';
import breadcrumbs from '@/components/ui/breadcrumb/breadcrumbs.config';
import { useToast } from '@/components/ui/toast';
import { FullPageLoading } from "@/components/ui/loading/Loading";
import { LocalizationTab } from "./components/LocalizationTab";
import { NotificationSettingsTab } from "./components/NotificationSettingsTab";
import { SecuritySettingsTab } from "./components/SecuritySettingsTab";
import { PreferenceTabId } from "@/features/preferences/preferences.types";
import { tr } from "@/i18n";

export const PreferencesView: React.FC = () => {
    const [searchParams, setSearchParams] = useSearchParams();
    const getTabFromSearchParams = (): PreferenceTabId => {
        const tab = searchParams.get('tab');
        return tab === 'localization' || tab === 'notifications' || tab === 'security'
            ? tab
            : 'localization';
    };
    const [activeTab, setActiveTab] = useState<PreferenceTabId>(getTabFromSearchParams);
    const { showToast } = useToast();
    const [isSaving, setIsSaving] = useState(false);
    const [saveHandler, setSaveHandler] = useState<null | (() => Promise<void>)>(null);
    const [resetHandler, setResetHandler] = useState<null | (() => void)>(null);
    const [isDirty, setIsDirty] = useState(false);
    // Leaving with changes that were not saved asks first (the breadcrumb, the sidebar, a reload); so does changing the tab, which drops the changes of the tab that is left.
    const { go, confirmLeave, modal: leaveModal } = useLeaveGuard(isDirty, 'Preferences', 'another page');
  // Wrap setSaveHandler so React doesn't treat the passed function as a state updater.
  const registerSaveHandler = useCallback((handler: (() => Promise<void>) | null) => {
    setSaveHandler(() => handler);
  }, []);
  const registerResetHandler = useCallback((handler: (() => void) | null) => {
    setResetHandler(() => handler);
  }, []);
    const [resetVersion, setResetVersion] = useState(0);

    useEffect(() => {
        setActiveTab(getTabFromSearchParams());
        // Only the active tab's own dirty state is meaningful -- clear the flag on every tab switch so
        // it doesn't keep showing the previous tab's unsaved state until the new tab reports its own.
        setIsDirty(false);
    }, [searchParams]);

    const TABS: TabItem[] = [
        { id: 'localization', label: tr('Localization'), icon: Globe },
        { id: 'notifications', label: 'Notifications', icon: BellRing },
        { id: 'security', label: 'Security', icon: ShieldCheck },
    ];

    const handleSave = async () => {
        setIsSaving(true);
        try {
            if (saveHandler) {
                await saveHandler();
                showToast({ type: 'success', title: tr("Preferences saved"), message: tr("Your preferences were updated.") });
                return;
            }

            showToast({ type: 'success', title: tr("Preferences saved"), message: tr("Your preferences were updated.") });
        } catch (error) {
            showToast({
                type: 'error',
                title: tr("Action failed"),
                // the reason the server gives, for example "Invalid verification code" (axios alone says "Request failed with status code 400")
                message: getApiErrorMessage(error, 'Failed to update preferences.'),
            });
        } finally {
            setIsSaving(false);
        }
    };

    const renderTabContent = () => {
        switch (activeTab) {
            case 'localization':
                return <LocalizationTab onRegisterSaveHandler={registerSaveHandler} onRegisterResetHandler={registerResetHandler} onDirtyChange={setIsDirty} />;
            case 'notifications':
                return <NotificationSettingsTab onRegisterSaveHandler={registerSaveHandler} onDirtyChange={setIsDirty} />;
            case 'security':
                return <SecuritySettingsTab onRegisterSaveHandler={registerSaveHandler} onDirtyChange={setIsDirty} />;
            default:
                return null;
        }
    };

    return (
        <div className="space-y-4 md:space-y-6 w-full flex-1 flex flex-col">
            {/* Header */}
            <PageHeader
                title={tr("Preferences")}
                breadcrumbItems={breadcrumbs.preferences(go, TABS.find(t => t.id === activeTab)?.label)}
                actions={
                    <>
                        <Button
                            variant="outline-emerald"
                            size="sm"
                            onClick={() => {
                                if (resetHandler) {
                                    resetHandler();
                                    showToast({ type: 'success', title: tr("Defaults restored"), message: tr("System localization defaults are filled in. Select Save Changes to apply them.") });
                                    return;
                                }
                                setResetVersion((value) => value + 1);
                            }}
                        >
                            {tr("Reset to Default")}
                        </Button>
                        <Button
                            variant="outline-emerald"
                            size="sm"
                            onClick={handleSave}
                            disabled={isSaving || !isDirty}
                        >
                            {tr("Save")}
                        </Button>
                    </>
                }
            />

            {/* Main Content Card */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex-1">
                <TabNav
                    tabs={TABS.map((item) => ({ ...item, dot: isDirty && item.id === activeTab, dotLabel: tr("Not saved yet") }))}
                    activeTab={activeTab}
                    onChange={(id) => confirmLeave(() => {
                        const nextTab = id as PreferenceTabId;
                        setActiveTab(nextTab);
                        setSearchParams(nextTab === 'localization' ? {} : { tab: nextTab }, { replace: true });
                    })}
                    ariaLabel={__ariaTr("Preference sections")}
                />
                <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                        key={`${activeTab}-${resetVersion}`}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                        className="p-4 md:p-5"
                    >
                        {renderTabContent()}
                    </motion.div>
                </AnimatePresence>
            </div>

            {isSaving && <FullPageLoading text="Saving changes..." />}
            {leaveModal}
        </div>
    );
};
