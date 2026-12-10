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
}

export interface AssistantAnswer {
  status: "OK" | "NO_MATCH" | "NOT_ALLOWED";
  items: AssistantItem[];
  /** CATALOGUE: what is needed to do something; PROFILE: what an Access Profile gives; PERSON: what a person may do. */
  kind?: "CATALOGUE" | "PROFILE" | "PERSON";
  subject?: string | null;
  /** The question asked why something is not possible. */
  explain?: boolean;
  /** The question asked how to do it, or what has to be set up first. */
  asksSetup?: boolean;
}

export const assistantApi = {
  /** POST /assistant/ask -- what is needed to do something, for the person who asks. Read only. */
  ask: async (question: string): Promise<AssistantAnswer> => {
    const response = await api.post<AssistantAnswer>("/assistant/ask", { question });
    return response.data;
  },
};
