import { api } from '@/lib/api-client';
import type { IntegrationCheck } from '@/api/settings';

export interface AiProvider {
  id: string;
  name: string;
  preset: string;
  presetLabel: string;
  baseUrl: string;
  model: string | null;
  /** The key itself is never sent to the screen: only that one is saved and how it ends. */
  hasKey: boolean;
  keyHint: string | null;
  keyChangedAt: string | null;
  enabled: boolean;
  isDefault: boolean;
  subject: string;
  lastTest: IntegrationCheck | null;
}

export interface AiProviderPreset {
  code: string;
  label: string;
  defaultBaseUrl: string;
  addressEditable: boolean;
  keyRequired: boolean;
}

export interface AiAssistantSettings {
  enabled: boolean;
  dailyLimit: number;
  timeoutSeconds: number;
  imagesAllowed: boolean;
  /** The words of the screen a person is looking at may be sent. */
  screenAllowed: boolean;
  /** What the open record says may be sent, when the person asks about it. */
  recordsAllowed: boolean;
  /** Passages of documents the person may read may be sent, when they ask for them. */
  documentsAllowed: boolean;
  filesAllowed: boolean;
  lookupsAllowed: boolean;
}

export interface AiRatedAnswer {
  id: number;
  person: string;
  question: string;
  answer: string | null;
  rating: 'UP' | 'DOWN';
  reason: string | null;
  comment: string | null;
  ratedAt: string;
}

export interface AiOverview {
  providers: AiProvider[];
  presets: AiProviderPreset[];
  assistant: AiAssistantSettings;
}

export interface AiTotals {
  questions: number;
  inputTokens: number;
  outputTokens: number;
}

/** The tokens counted by this system. */
export interface AiUsage {
  today: AiTotals;
  last30Days: AiTotals;
  allTime: AiTotals;
  /** The last 30 days, only the days with a question. */
  daily?: AiDay[];
}

/** One day (UTC): date is yyyy-MM-dd. */
export interface AiDay {
  date: string;
  tokens: number;
  runs: number;
}

/** The whole account of the AI service in its billing period, every program that uses it. */
export interface AiAccount {
  totalTokens: number;
  inputTokens: number;
  outputTokens: number;
  runs: number;
  periodStart: string | null;
  periodEnd: string | null;
  daily: AiDay[];
}

export interface AiBalanceWindow {
  used: number;
  cap: number;
  resetAt: string | null;
}

/** What is left on the account of the AI service, when the service gives it. */
export interface AiBalance {
  status: 'OK' | 'NO_PROVIDER' | 'NOT_OFFERED' | 'FAILED';
  message: string | null;
  monthlyCredits?: number | null;
  purchasedCredits?: number | null;
  freeCredits?: number | null;
  fiveHour?: AiBalanceWindow | null;
  weekly?: AiBalanceWindow | null;
  monthly?: AiBalanceWindow | null;
  account?: AiAccount | null;
}

export interface AiProviderInput {
  name: string;
  preset: string;
  baseUrl: string;
  model: string;
  /** Empty keeps the saved key. */
  apiKey: string;
  enabled: boolean;
}

const BASE = '/settings/ai-providers';

export const aiProvidersApi = {
  overview: async (): Promise<AiOverview> => (await api.get<AiOverview>(BASE)).data,
  create: async (input: AiProviderInput): Promise<AiProvider> => (await api.post<AiProvider>(BASE, input)).data,
  update: async (id: string, input: AiProviderInput): Promise<AiProvider> => (await api.put<AiProvider>(`${BASE}/${id}`, input)).data,
  remove: async (id: string): Promise<void> => { await api.delete(`${BASE}/${id}`); },
  useForAssistant: async (id: string): Promise<AiProvider> => (await api.post<AiProvider>(`${BASE}/${id}/default`)).data,
  /** Calls the AI service, so it may take longer than an ordinary request. */
  test: async (id: string): Promise<AiProvider> => (await api.post<AiProvider>(`${BASE}/${id}/test`, undefined, { timeout: 120_000 })).data,
  models: async (id: string): Promise<string[]> => (await api.get<string[]>(`${BASE}/${id}/models`, { timeout: 60_000 })).data,
  usage: async (): Promise<AiUsage> => (await api.get<AiUsage>(`${BASE}/usage`)).data,
  /** Asks the AI service, so it may take longer than an ordinary request. fresh: read again instead of what the server kept for a few minutes. */
  balance: async (fresh = false): Promise<AiBalance> => (await api.get<AiBalance>(`${BASE}/balance`, { params: { fresh }, timeout: 90_000 })).data,
  ratings: async (params: { rating?: 'UP' | 'DOWN'; page: number; limit: number }): Promise<{ data: AiRatedAnswer[]; pagination: { page: number; limit: number; total: number; totalPages: number } }> =>
    (await api.get<{ data: AiRatedAnswer[]; pagination: { page: number; limit: number; total: number; totalPages: number } }>(`${BASE}/ratings`, { params })).data,
  saveAssistant: async (settings: AiAssistantSettings): Promise<AiAssistantSettings> => (await api.put<AiAssistantSettings>(`${BASE}/assistant`, settings)).data,
};
