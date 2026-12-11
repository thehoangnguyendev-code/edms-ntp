import React, { useState } from 'react';
import { IconEye, IconEyeOff, IconInfoCircle, IconRefresh } from '@tabler/icons-react';
import { aiProvidersApi, type AiProvider, type AiProviderInput, type AiProviderPreset } from '@/api/aiProviders';
import { WarningBanner } from '@/components/ui/banner/WarningBanner';
import { Button } from '@/components/ui/button/Button';
import { CONTROL_STATE_CLASSES } from '@/components/ui/controlState';
import { FormModal } from '@/components/ui/modal/FormModal';
import { Select } from '@/components/ui/select/Select';
import { Switch } from '@/components/ui/switch/Switch';
import { useToast } from '@/components/ui/toast/Toast';
import { useFormDirty } from '@/hooks/useFormDirty';
import { tr, trFormat } from '@/i18n';
import { aiErrorMessage } from './aiErrorMessage';

const INPUT_CLASS = 'w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500';
const LABEL_CLASS = 'block text-xs sm:text-sm font-medium text-slate-700 mb-1.5';

const emptyForm = (presets: AiProviderPreset[]): AiProviderInput => {
  const first = presets[0];
  return { name: first?.label ?? '', preset: first?.code ?? '', baseUrl: first?.defaultBaseUrl ?? '', model: '', apiKey: '', enabled: true };
};

const formOf = (provider: AiProvider): AiProviderInput => ({
  name: provider.name, preset: provider.preset, baseUrl: provider.baseUrl, model: provider.model ?? '', apiKey: '', enabled: provider.enabled,
});

interface Props {
  /** The provider being edited; null adds a new one. Mounted only while open, so every opening starts fresh. */
  provider: AiProvider | null;
  presets: AiProviderPreset[];
  onClose: () => void;
  onSaved: () => void;
}

export const AiProviderDialog: React.FC<Props> = ({ provider, presets, onClose, onSaved }) => {
  const { showToast } = useToast();
  const [form, setForm] = useState<AiProviderInput>(() => (provider ? formOf(provider) : emptyForm(presets)));
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);
  const { isDirty } = useFormDirty(form);

  const preset = presets.find((p) => p.code === form.preset);
  const moved = Boolean(provider && (form.preset !== provider.preset || form.baseUrl.trim().replace(/\/+$/, '') !== provider.baseUrl));
  const keySaved = Boolean(provider?.hasKey);
  const keyNeeded = Boolean(preset?.keyRequired && (!keySaved || moved));
  const complete = Boolean(form.name.trim() && preset && form.baseUrl.trim() && (!keyNeeded || form.apiKey.trim()));

  const set = (change: Partial<AiProviderInput>) => setForm((current) => ({ ...current, ...change }));

  const choosePreset = (code: string) => {
    const next = presets.find((p) => p.code === code);
    if (!next) return;
    setModels([]);
    // a name the person did not change follows the provider
    set({ preset: code, baseUrl: next.defaultBaseUrl, model: '', name: !form.name.trim() || form.name === preset?.label ? next.label : form.name });
  };

  const loadModels = async () => {
    if (!provider) return;
    setLoadingModels(true);
    try {
      const found = await aiProvidersApi.models(provider.id);
      setModels(found);
      if (found.length === 0) showToast({ type: 'info', title: tr('No models'), message: tr('The service gave no list of models: type the model name.') });
    } catch (error) {
      showToast({ type: 'error', title: tr('The models could not be loaded'), message: tr(aiErrorMessage(error)) });
    } finally {
      setLoadingModels(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      if (provider) await aiProvidersApi.update(provider.id, form);
      else await aiProvidersApi.create(form);
      showToast({ type: 'success', title: tr('Changes saved'), message: tr('The AI provider was saved. Test the connection to check it.') });
      onSaved();
      onClose();
    } catch (error) {
      showToast({ type: 'error', title: tr('Save failed'), message: tr(aiErrorMessage(error)) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      isOpen
      onClose={onClose}
      onConfirm={save}
      title={provider ? tr('Edit AI provider') : tr('Add AI provider')}
      confirmText="Save"
      isLoading={saving}
      confirmDisabled={!complete}
      dirty={isDirty}
      size="lg"
    >
      <div className="space-y-4">
        <Select label={tr('Provider')} value={form.preset} options={presets.map((p) => ({ raw: true, label: p.label, value: p.code }))} onChange={choosePreset} />
        <div>
          <label className={LABEL_CLASS} htmlFor="ai-name">{tr('Name')}</label>
          <input id="ai-name" className={INPUT_CLASS} value={form.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor="ai-address">{tr('Address of the service')}</label>
          <input id="ai-address" className={preset?.addressEditable ? INPUT_CLASS : CONTROL_STATE_CLASSES.readonlyField} value={form.baseUrl} readOnly={!preset?.addressEditable}
            maxLength={300} onChange={(e) => set({ baseUrl: e.target.value })} />
          {!preset?.addressEditable && <p className="mt-1.5 text-xs text-slate-500">{tr('Fixed for this provider, so its key cannot be sent anywhere else.')}</p>}
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor="ai-key">{preset?.keyRequired ? tr('API key') : tr('API key (optional)')}</label>
          <div className="relative">
            <input id="ai-key" type={showKey ? 'text' : 'password'} autoComplete="off" spellCheck={false} className={`${INPUT_CLASS} pr-10`} value={form.apiKey} maxLength={500}
              placeholder={keySaved && !moved ? trFormat('Saved, ends {hint}. Leave empty to keep it.', { hint: provider?.keyHint ?? '' }) : tr('Paste the key from the provider')}
              onChange={(e) => set({ apiKey: e.target.value })} />
            <button type="button" onClick={() => setShowKey((v) => !v)} aria-label={showKey ? tr('Hide the API key') : tr('Show the API key')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 transition-colors hover:text-slate-600">
              {showKey ? <IconEyeOff className="h-4 w-4" /> : <IconEye className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-1.5 text-xs text-slate-500">{tr('Stored encrypted. It is never shown again.')}</p>
        </div>
        {keySaved && moved && !form.apiKey.trim() && (
          <WarningBanner variant="warning" role="status" className="flex items-start gap-2">
            <IconInfoCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{preset?.keyRequired ? tr('The provider or its address changed: enter the API key again.') : tr('The provider or its address changed: the saved key will be removed unless you enter one.')}</span>
          </WarningBanner>
        )}
        <div>
          <label className={LABEL_CLASS} htmlFor="ai-model">{tr('Model')}</label>
          <div className="flex items-center gap-2">
            <input id="ai-model" className={`${INPUT_CLASS} min-w-0 flex-1`} value={form.model} maxLength={120}
              placeholder={tr('The model name, as the provider writes it')} onChange={(e) => set({ model: e.target.value })} />
            {provider && !moved && (
              <Button type="button" variant="outline-emerald" size="sm" className="shrink-0 gap-1.5" onClick={loadModels} loading={loadingModels} loadingText="Loading...">
                <IconRefresh className="h-4 w-4" />{tr('Load models')}
              </Button>
            )}
          </div>
          {models.length > 0 && (
            <Select aria-label={tr('Models of this account')} className="mt-2" value={models.includes(form.model) ? form.model : ''} placeholder={trFormat('Choose from {count} models', { count: models.length })}
              options={models.map((m) => ({ raw: true, label: m, value: m }))} onChange={(model) => set({ model: String(model) })} enableSearch />
          )}
          {!provider && <p className="mt-1.5 text-xs text-slate-500">{tr('Save first to load the list of models.')}</p>}
        </div>
        <div className="flex items-center gap-3">
          <Switch size="sm" checked={form.enabled} onChange={(enabled) => set({ enabled })} aria-label={tr('Enable this provider')} />
          <span className="text-sm font-medium text-slate-800">{form.enabled ? tr('Enabled') : tr('Disabled')}</span>
        </div>
      </div>
    </FormModal>
  );
};
