import { api } from "@/lib/api-client";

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
}

export interface AssistantAnswer {
  status: "OK" | "NO_MATCH";
  items: AssistantItem[];
}

export const assistantApi = {
  /** POST /assistant/ask -- what is needed to do something, for the person who asks. Read only. */
  ask: async (question: string): Promise<AssistantAnswer> => {
    const response = await api.post<AssistantAnswer>("/assistant/ask", { question });
    return response.data;
  },
};
