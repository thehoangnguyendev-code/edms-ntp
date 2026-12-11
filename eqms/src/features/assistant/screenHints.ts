/** What the assistant offers according to the screen the person is on. */

const BY_SCREEN: [prefix: string, questions: string[]][] = [
  ["/documents/controlled-copies", ["How do I recall a controlled copy?", "How do I distribute a controlled copy?", "What do I do when a controlled copy is lost or damaged?"]],
  ["/documents/revisions", ["How do I submit a revision for review?", "How do I publish a document?", "Why can I not edit this revision?"]],
  ["/documents", ["How do I create a document?", "How do I create a new revision?", "How do I publish a document?"]],
  ["/training-management", ["How do I create a training activity?", "How do I record attendance and results?", "What happens when someone misses a training?"]],
  ["/report", ["How do I run a report?", "How do I download a report as PDF?", "Who can see my report?"]],
  ["/settings", ["How do I create a user?", "How do I give a person a permission?", "How do I turn on the AI assistant?"]],
];

export const GENERAL_QUESTIONS = ["How do I publish a document?", "How do I create a training activity?", "What can I do with a controlled copy?"];

export const questionsFor = (pathname: string) => BY_SCREEN.find(([prefix]) => pathname === prefix || pathname.startsWith(`${prefix}/`))?.[1] ?? GENERAL_QUESTIONS;

const ID = "(?:[0-9A-Za-z]{12}|[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})";
const RECORD = new RegExp(`^/documents/(?:revisions/(?:(?:review|approval|training|edit)/)?|controlled-copies/)?${ID}(?:/publishing|/destroy)?/?$`);

/** Whether the screen shows one record that a question can be asked about. The server decides again from the address. */
export const isRecordScreen = (pathname: string) => RECORD.test(pathname);
