import { tr } from "@/i18n";
import type { Turn } from "./AssistantMessage";

/** The fixed words of a saved conversation; the server writes the English one where a word is not given. */
const WORDS = ["Exported", "You", "Assistant", "Screen", "Image", "Attachments", "Sources", "page", "Screens read", "I only answer questions about using this system.",
  "You do not have permission to see this information.", "The assistant is not set up yet. An administrator adds an AI provider and its API key in the configuration, under Integrations.",
  "You have reached today’s number of questions. Ask again tomorrow.", "The AI service did not answer. Try again.", "The assistant could not answer. Try again."];

/** The names inside the answers as this screen shows them, so that the file reads as the screen did. */
export const exportNames = (turns: Turn[]): Record<string, string> => {
  const names = new Set(WORDS);
  turns.forEach(({ answer }) => {
    for (const found of (answer?.text ?? "").matchAll(/\[\[(.+?)\]\]/g)) names.add(found[1]);
    answer?.lookups?.forEach((name) => names.add(name));
    answer?.items?.forEach((item) => item.places?.forEach((place) => [...place.screen, place.button].forEach((name) => names.add(name))));
  });
  return Object.fromEntries([...names].map((name) => [name, tr(name)]).filter(([name, shown]) => name !== shown));
};
