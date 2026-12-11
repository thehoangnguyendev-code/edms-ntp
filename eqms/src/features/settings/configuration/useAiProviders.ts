import { useCallback, useEffect, useState } from 'react';
import { aiProvidersApi, type AiOverview } from '@/api/aiProviders';

/** What the two number fields hold while edited: text, exactly as typed. */
export type AiAssistantDraft = { enabled: boolean; dailyLimit: string; timeoutSeconds: string; imagesAllowed: boolean; screenAllowed: boolean; recordsAllowed: boolean; documentsAllowed: boolean; filesAllowed: boolean; lookupsAllowed: boolean };

const toDraft = (overview: AiOverview): AiAssistantDraft => ({
  enabled: overview.assistant.enabled,
  dailyLimit: String(overview.assistant.dailyLimit),
  timeoutSeconds: String(overview.assistant.timeoutSeconds),
  imagesAllowed: overview.assistant.imagesAllowed,
  screenAllowed: overview.assistant.screenAllowed,
  recordsAllowed: Boolean(overview.assistant.recordsAllowed),
  documentsAllowed: Boolean(overview.assistant.documentsAllowed),
  filesAllowed: Boolean(overview.assistant.filesAllowed),
  lookupsAllowed: Boolean(overview.assistant.lookupsAllowed),
});

const whole = (text: string, min: number, max: number) => /^\d+$/.test(text.trim()) && Number(text) >= min && Number(text) <= max;

/**
 * The AI providers and the AI help of the assistant (Configuration → Integrations → API Key), held by the page. The assistant settings are saved, reset and
 * guarded with the page's Save like every other setting on it; a provider is saved in its own dialog, because a key is entered once and never read back.
 */
export function useAiProviders(enabled: boolean) {
  const [overview, setOverview] = useState<AiOverview | null>(null);
  const [original, setOriginal] = useState<AiAssistantDraft | null>(null);
  const [draft, setDraft] = useState<AiAssistantDraft | null>(null);
  const [failed, setFailed] = useState(false);

  /** Reads the providers again; the assistant fields being edited are kept. */
  const reload = useCallback(async () => {
    setFailed(false);
    try {
      const loaded = await aiProvidersApi.overview();
      if (!loaded?.assistant) throw new Error('no AI settings in the answer');
      setOverview(loaded);
      setOriginal((current) => current ?? toDraft(loaded));
      setDraft((current) => current ?? toDraft(loaded));
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (enabled) void reload();
  }, [enabled, reload]);

  const isDirty = Boolean(draft && original && JSON.stringify(draft) !== JSON.stringify(original));
  const errors = {
    dailyLimit: draft && !whole(draft.dailyLimit, 1, 500) ? 'Enter a whole number from 1 to 500.' : undefined,
    timeoutSeconds: draft && !whole(draft.timeoutSeconds, 3, 60) ? 'Enter a whole number from 3 to 60.' : undefined,
  };
  const isValid = !isDirty || (!errors.dailyLimit && !errors.timeoutSeconds);

  const save = useCallback(async () => {
    if (!draft || !isDirty) return;
    const saved = await aiProvidersApi.saveAssistant({ enabled: draft.enabled, dailyLimit: Number(draft.dailyLimit), timeoutSeconds: Number(draft.timeoutSeconds), imagesAllowed: draft.imagesAllowed, screenAllowed: draft.screenAllowed, recordsAllowed: draft.recordsAllowed, documentsAllowed: draft.documentsAllowed, filesAllowed: draft.filesAllowed, lookupsAllowed: draft.lookupsAllowed });
    const next = { enabled: saved.enabled, dailyLimit: String(saved.dailyLimit), timeoutSeconds: String(saved.timeoutSeconds), imagesAllowed: saved.imagesAllowed, screenAllowed: saved.screenAllowed, recordsAllowed: Boolean(saved.recordsAllowed), documentsAllowed: Boolean(saved.documentsAllowed), filesAllowed: Boolean(saved.filesAllowed), lookupsAllowed: Boolean(saved.lookupsAllowed) };
    setOriginal(next);
    setDraft(next);
  }, [draft, isDirty]);

  return { overview, failed, reload, draft, setDraft, errors, isDirty, isValid, save, reset: () => setDraft(original) };
}

export type AiProvidersController = ReturnType<typeof useAiProviders>;
