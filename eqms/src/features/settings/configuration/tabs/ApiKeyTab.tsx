import React, { useState } from 'react';
import { IconInfoCircle, IconPencil, IconPlugConnected, IconPlus, IconSparkles, IconTrash } from '@tabler/icons-react';
import { aiProvidersApi, type AiProvider } from '@/api/aiProviders';
import { Badge } from '@/components/ui/badge/Badge';
import { statusColor } from '@/components/ui/badge/statusColors';
import { WarningBanner } from '@/components/ui/banner/WarningBanner';
import { Button } from '@/components/ui/button/Button';
import { Checkbox } from '@/components/ui/checkbox/Checkbox';
import { Loading } from '@/components/ui/loading/Loading';
import { AlertModal } from '@/components/ui/modal/AlertModal';
import { Switch } from '@/components/ui/switch/Switch';
import { useToast } from '@/components/ui/toast/Toast';
import { tr, trFormat } from '@/i18n';
import type { AiProvidersController } from '@/features/settings/configuration/useAiProviders';
import { aiErrorMessage } from './aiErrorMessage';
import { AiProviderDialog } from './AiProviderDialog';
import { AiRatingsCard } from './AiRatingsCard';
import { AiUsageCard } from './AiUsageCard';
import { IntegrationSectionCard } from './IntegrationSectionCard';
import { IntegrationStatusCard } from './IntegrationStatusCard';

const INPUT_CLASS = 'w-full h-9 px-3 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500';
const LABEL_CLASS = 'block text-xs sm:text-sm font-medium text-slate-700 mb-1.5';

/** One kind of content that may leave the system, with what it sends. */
const SendableRow: React.FC<{ id: string; label: string; hint: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }> = ({ hint, ...box }) => (
  <div>
    <Checkbox {...box} />
    <p className="ml-7 text-xs text-slate-500">{hint}</p>
  </div>
);

/** Configuration → Integrations → API Key: the accounts with AI services, and the one use the assistant makes of them. */
export const ApiKeyTab: React.FC<{ ai: AiProvidersController; canManage: boolean }> = ({ ai, canManage }) => {
  const { showToast } = useToast();
  const [editing, setEditing] = useState<AiProvider | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AiProvider | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { overview, draft, setDraft, errors } = ai;

  if (!overview || !draft) {
    return ai.failed ? (
      <WarningBanner variant="warning" className="flex flex-wrap items-center justify-between gap-2">
        <span>{tr('The AI providers could not be loaded.')}</span>
        <Button type="button" variant="outline-emerald" size="sm" onClick={() => void ai.reload()}>{tr('Try again')}</Button>
      </WarningBanner>
    ) : <Loading />;
  }

  const used = overview.providers.find((p) => p.isDefault);
  const usable = Boolean(used?.enabled && used.model);

  const run = async (key: string, action: () => Promise<void>, failedTitle: string) => {
    setBusy(key);
    try {
      await action();
    } catch (error) {
      showToast({ type: 'error', title: tr(failedTitle), message: tr(aiErrorMessage(error)) });
    } finally {
      setBusy(null);
      void ai.reload();
    }
  };

  const test = (provider: AiProvider) => run(`test:${provider.id}`, async () => {
    const tested = await aiProvidersApi.test(provider.id);
    showToast({
      type: tested.lastTest?.success ? 'success' : 'error',
      title: tested.lastTest?.success ? tr('Connection successful') : tr('Connection failed'),
      message: tr(tested.lastTest?.message ?? ''),
    });
  }, 'Connection failed');

  const allow = (key: 'imagesAllowed' | 'screenAllowed' | 'recordsAllowed' | 'documentsAllowed' | 'filesAllowed' | 'lookupsAllowed') => ({
    id: `ai-${key}`, checked: draft[key], disabled: !canManage, onChange: (value: boolean) => setDraft({ ...draft, [key]: value }),
  });

  const numberField = (id: string, label: string, hint: string, key: 'dailyLimit' | 'timeoutSeconds') => (
    <div>
      <label className={LABEL_CLASS} htmlFor={id}>{label}</label>
      <input id={id} inputMode="numeric" className={INPUT_CLASS} value={draft[key]} disabled={!canManage} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} />
      {errors[key] ? <p className="mt-1 text-xs text-red-600">{tr(errors[key]!)}</p> : <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );

  return (
    <div className="space-y-4 md:space-y-6">
      <IntegrationSectionCard title={tr('AI of the assistant')} description={tr('The assistant answers with AI. It works only while it is on and a provider with an API key is chosen for it.')}>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
          <div className="flex items-center gap-3">
            <Switch size="sm" checked={draft.enabled} disabled={!canManage} onChange={(enabled) => setDraft({ ...draft, enabled })} aria-label={tr('Use the assistant')} />
            <span className="text-sm font-medium text-slate-800">{draft.enabled ? tr('The assistant is on') : tr('The assistant is off')}</span>
          </div>
          <p className={`max-w-xl text-xs ${draft.enabled && !usable ? 'text-amber-800' : 'text-slate-500'}`}>
            {used && usable ? trFormat('Provider used: {name}', { name: used.name }) : tr('No provider is ready: it needs to be enabled, chosen for the assistant and have a model.')}
          </p>
        </div>
        <WarningBanner variant="info" className="flex items-start gap-2">
          <span>{tr('The question, the earlier turns of the conversation, the description of the system (actions, screens, buttons) and which actions the person holds the permission for are sent to the provider, and images too when they are allowed below. Records and documents go only when allowed below and the person sends them with a question; nothing is sent on its own. The AI writes the answer, which can be wrong; the permission, screen and conditions under it come from this system. Check the provider’s data terms before turning this on.')}</span>
        </WarningBanner>
        <section className="rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold text-slate-800">{tr('May be sent to the AI service')}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{tr('What the assistant may pass to the provider, and what each one sends.')}</p>
          <div className="mt-4 space-y-3">
            <SendableRow {...allow('imagesAllowed')}
              label={tr('Images may be sent to the AI service')}
              hint={tr('A screenshot can show document content or personal data, which then goes to the provider. The model must be able to read images.')} />
            <SendableRow {...allow('screenAllowed')}
              label={tr('The words of the screen may be sent to the AI service')}
              hint={tr('Scan screen sends what the person sees, with names, codes and record contents, to the provider. Passwords are never read.')} />
            <SendableRow {...allow('recordsAllowed')}
              label={tr('The open record may be sent to the AI service')}
              hint={tr('Only when the person chooses "About this record" with a question: the status of the document, revision or controlled copy, the people named on it and what the person may do with it.')} />
            <SendableRow {...allow('documentsAllowed')}
              label={tr('Document passages may be sent to the AI service')}
              hint={tr('Only when the person chooses "Ask the documents": passages of the Effective documents they may read in the Knowledge Base, so that the AI can answer what an SOP says.')} />
            <SendableRow {...allow('filesAllowed')}
              label={tr('File contents may be sent to the AI service')}
              hint={tr('The words of the PDF, Word, Excel, text and CSV files a person attaches to a question. The file itself is not kept.')} />
            <SendableRow {...allow('lookupsAllowed')}
              label={tr('Data of the system may be read and sent to the AI service')}
              hint={tr('The AI reads what it needs to answer, in every module, with the permissions of the person asking: what they cannot open on a screen it cannot read. Passwords, keys and contact details are left out.')} />
          </div>
        </section>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {numberField('ai-daily-limit', tr('Questions per person per day'), tr('Limits the cost. Each question sent to the AI service counts.'), 'dailyLimit')}
          {numberField('ai-timeout', tr('Waiting time (seconds)'), tr('After this the assistant says that the AI service did not answer.'), 'timeoutSeconds')}
        </div>
      </IntegrationSectionCard>

      <AiUsageCard canManage={canManage} />

      {canManage && <AiRatingsCard />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{tr('AI providers')}</h3>
          <p className="text-xs text-slate-500">{tr('Accounts with AI services and their API keys.')}</p>
        </div>
        {canManage && (
          <Button type="button" variant="outline-emerald" size="sm" className="gap-1.5" onClick={() => setEditing('new')}>
            <IconPlus className="h-4 w-4" />{tr('Add AI provider')}
          </Button>
        )}
      </div>

      {overview.providers.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{tr('No AI provider is added yet.')}</p>
      )}

      {overview.providers.map((provider) => (
        <IntegrationStatusCard
          key={provider.id}
          icon={<IconSparkles className="h-5 w-5" />}
          title={provider.name}
          subtitle={provider.hasKey ? `${provider.subject} · ${tr('key')} ····${(provider.keyHint ?? '').replace(/·/g, '')}` : provider.subject}
          badge={(
            <>
              {provider.isDefault && <Badge color="blue" size="xs">{tr('Used by the assistant')}</Badge>}
              <Badge color={statusColor(provider.enabled ? 'ENABLED' : 'DISABLED')} semantic={provider.enabled ? 'success' : 'neutral'}>{provider.enabled ? tr('Enabled') : tr('Disabled')}</Badge>
            </>
          )}
          action={canManage ? (
            <>
              <Button type="button" variant="outline-emerald" size="sm" className="gap-1.5" disabled={busy !== null} loading={busy === `test:${provider.id}`} loadingText="Testing..." onClick={() => test(provider)}>
                <IconPlugConnected className="h-4 w-4" />{tr('Test connection')}
              </Button>
              {!provider.isDefault && provider.enabled && (
                <Button type="button" variant="outline-emerald" size="sm" disabled={busy !== null}
                  onClick={() => run(`use:${provider.id}`, async () => { await aiProvidersApi.useForAssistant(provider.id); }, 'Save failed')}>
                  {tr('Use for the assistant')}
                </Button>
              )}
              <Button type="button" variant="outline-emerald" size="sm" aria-label={trFormat('Edit {name}', { name: provider.name })} disabled={busy !== null} onClick={() => setEditing(provider)}>
                <IconPencil className="h-4 w-4" />
              </Button>
              <Button type="button" variant="outline-emerald" size="sm" aria-label={trFormat('Delete {name}', { name: provider.name })} disabled={busy !== null} onClick={() => setDeleting(provider)}>
                <IconTrash className="h-4 w-4" />
              </Button>
            </>
          ) : undefined}
          check={provider.lastTest ?? undefined}
          currentSubject={provider.subject}
          incomplete={provider.model ? undefined : tr('No model chosen')}
          emptyText={tr('No connection test has been run yet.')}
        />
      ))}

      {editing && (
        <AiProviderDialog provider={editing === 'new' ? null : editing} presets={overview.presets} onClose={() => setEditing(null)} onSaved={() => void ai.reload()} />
      )}

      <AlertModal
        isOpen={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (target) void run(`delete:${target.id}`, async () => { await aiProvidersApi.remove(target.id); }, 'Delete failed');
        }}
        type="warning"
        title={tr('Delete this AI provider?')}
        description={<p className="text-sm text-slate-600">{trFormat('{name} and its saved API key are deleted. This is recorded in the Audit Trail.', { name: deleting?.name ?? '' })}</p>}
        confirmText="Delete"
      />
    </div>
  );
};
