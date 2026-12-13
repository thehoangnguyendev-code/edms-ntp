import { api } from "@/lib/api-client";

/** One thing that has to be there before the action works. path is null when the person cannot open the screen. */
export interface AssistantSetupStep {
  text: string;
  screen: string[];
  path: string | null;
  nothingSetUp: boolean;
}

export interface AssistantItem {
  moduleKey: string;
  objectType: string;
  actionCode: string;
  statuses: string[];
  permissionCode: string;
  permissionName: string | null;
  held: boolean;
  relationMatchRule: string;
  requiredRelations: string[];
  forbiddenRelations: string[];
  grantingProfiles: string[];
  basis: string;
  setup?: AssistantSetupStep[];
  /** Where the action is done: the screen of the menu and the button on it. */
  places?: AssistantPlace[];
  /** The person's own Access Profiles that give the permission. */
  heldThrough?: string[];
}

export interface AssistantPlace {
  screen: string[];
  path: string;
  button: string;
  /** The button is on a record, which has to be opened first. */
  open: boolean;
}

export interface AssistantAnswer {
  status: "OK" | "OUT_OF_SCOPE" | "NOT_ALLOWED" | "NOT_CONFIGURED" | "LIMIT_REACHED" | "AI_FAILED";
  items: AssistantItem[];
  /** CATALOGUE: an answer about using the system; PROFILE: what an Access Profile gives; PERSON: what a person may do. */
  kind?: "CATALOGUE" | "PROFILE" | "PERSON";
  subject?: string | null;
  /** What the AI service wrote; the names of screens, buttons and statuses stand between double square brackets. */
  text?: string | null;
  /** Questions the AI service suggests asking next; none for answers it did not write. */
  followUps?: string[] | null;
  /** The documents the answer was written from. */
  sources?: AssistantSource[] | null;
  /** The screens whose data was read for the answer. */
  lookups?: string[] | null;
}

export interface AssistantSource {
  documentNumber: string;
  title: string;
  page: number;
  path: string;
}

export type AssistantRatingValue = "UP" | "DOWN";
export type AssistantRatingReason = "WRONG_SCREEN" | "WRONG_STEPS" | "INCOMPLETE" | "NOT_UNDERSTOOD" | "OTHER";

export interface AssistantReply {
  conversationId: string;
  messageId: number;
  answer: AssistantAnswer;
}

export interface AssistantConversation {
  id: string;
  /** The first question, shortened; the first file's name or empty when there were no words. */
  title: string;
  updatedAt: string;
  pinned?: boolean;
}

export type AssistantExportFormat = "MD" | "DOCX" | "PDF";
/** How long the person wants the answers; null is the usual length. */
export type AssistantLength = "SHORT" | "DETAILED";

/** What went with a stored question: an image that can be looked at again, or a file of which only the name was kept. */
export interface AssistantAttachment {
  id: number;
  kind: "IMAGE" | "FILE";
  name?: string | null;
  size: number;
}

/** One question and the answer it got. */
export interface AssistantStoredTurn {
  id: number;
  question: string;
  answer: AssistantAnswer;
  attachments: AssistantAttachment[];
  /** The name of the screen that was sent with the question; its words are not kept. */
  screenTitle?: string | null;
  createdAt: string;
  rating?: AssistantRatingValue | null;
}

export interface AssistantConversationPage {
  data: AssistantConversation[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface AssistantState {
  available: boolean;
  images: boolean;
  /** Whether the words of an attached file may be sent. */
  files?: boolean;
  /** Whether the words of the screen may be sent. */
  screen: boolean;
  /** Whether a question may be asked about the open record. */
  records?: boolean;
  /** Whether a question may be answered from the documents the person may read. */
  documents?: boolean;
  model: string | null;
}

export const assistantApi = {
  /** GET /assistant/state -- whether the assistant is set up, and what it may be sent. */
  state: async (): Promise<AssistantState> => (await api.get<AssistantState>("/assistant/state")).data,

  /**
   * POST /assistant/ask -- how to do something, for the person who asks. The turn is kept in the conversation; images and files are base64. The answer comes as lines of
   * JSON: onText gets the words as the AI service writes them, onThought what it thinks before and between them, and the result is the checked answer.
   */
  ask: async (question: string, options: { conversationId: string | null; replaceFrom?: number; images: string[]; files: { name: string; data: string }[]; screen?: { title: string; text: string }; record?: string; documents?: boolean; length?: AssistantLength; requestId?: string; signal?: AbortSignal; onText?: (written: string) => void; onThought?: (thought: string) => void }): Promise<AssistantReply> => {
    const { onText, onThought, signal, ...body } = options;
    let read = 0;
    let written = "";
    let thought = "";
    let reply: AssistantReply | undefined;
    const take = (all: string, last: boolean) => {
      for (let end = all.indexOf("\n", read); end >= 0 || (last && read < all.length); end = all.indexOf("\n", read)) {
        const line = all.slice(read, end < 0 ? all.length : end).trim();
        read = end < 0 ? all.length : end + 1;
        if (!line) continue;
        const part = JSON.parse(line) as { thought?: string; delta?: string; reply?: AssistantReply };
        if (part.thought !== undefined) onThought?.((thought += part.thought));
        if (part.delta !== undefined) onText?.((written += part.delta));
        if (part.reply) reply = part.reply;
      }
    };
    const response = await api.post<string | { reply: AssistantReply }>("/assistant/ask", { question, ...body }, {
      timeout: 180_000,
      signal,
      onDownloadProgress: (progress) => {
        const text = (progress.event?.target as XMLHttpRequest | undefined)?.responseText;
        if (text) take(text, false);
      },
    });
    if (typeof response.data === "string") take(response.data, true);
    // a single line is already read as JSON by the client
    else reply = response.data.reply;
    if (!reply) throw new Error("The answer did not arrive");
    return reply;
  },

  /** POST /assistant/ask/{requestId}/stop -- ends the call to the AI service; nothing of the question is kept. */
  stop: async (requestId: string): Promise<void> => { await api.post(`/assistant/ask/${requestId}/stop`); },

  /** PUT /assistant/messages/{id}/rating -- on the person's own answer; rating null takes it back. */
  rate: async (messageId: number, body: { rating: AssistantRatingValue | null; reason: AssistantRatingReason | null; comment: string | null }): Promise<void> => {
    await api.put(`/assistant/messages/${messageId}/rating`, body);
  },

  /** GET /assistant/conversations -- the person's own: the pinned ones first, then by time; with latest, by time alone. */
  conversations: async (params: { search: string; page: number; limit: number; latest?: boolean }): Promise<AssistantConversationPage> =>
    (await api.get<AssistantConversationPage>("/assistant/conversations", { params })).data,

  turns: async (id: string): Promise<AssistantStoredTurn[]> => (await api.get<AssistantStoredTurn[]>(`/assistant/conversations/${id}`)).data,

  remove: async (id: string): Promise<void> => { await api.delete(`/assistant/conversations/${id}`); },

  /** PUT /assistant/conversations/{id} -- renames or pins; what is left out stays. */
  change: async (id: string, body: { title?: string; pinned?: boolean }): Promise<void> => { await api.put(`/assistant/conversations/${id}`, body); },

  /** POST /assistant/conversations/{id}/export -- saves the conversation as a file under the name the server gives it. */
  download: async (id: string, format: AssistantExportFormat, names: Record<string, string>): Promise<void> => {
    const response = await api.post<Blob>(`/assistant/conversations/${id}/export`, { format, names }, { responseType: "blob" });
    const disposition = String((response.headers as Record<string, unknown> | undefined)?.["content-disposition"] ?? "");
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    const address = URL.createObjectURL(response.data);
    const link = document.createElement("a");
    link.href = address;
    link.download = encoded ? decodeURIComponent(encoded) : `Assistant.${format.toLowerCase()}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // the browser is given time to take the file before its address is released
    window.setTimeout(() => URL.revokeObjectURL(address), 1000);
  },

  /** GET /assistant/attachments/{id} -- an image of the person's own question. */
  attachment: async (id: number): Promise<Blob> => (await api.get<Blob>(`/assistant/attachments/${id}`, { responseType: "blob" })).data,
};
