/** The shape of a Data Privacy Notice file (one file per language: dataPrivacyNotice.en.json, dataPrivacyNotice.vi.json). */
export interface NoticeSection {
  id: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
  notice?: { title: string; description: string };
}

export interface NoticeContent {
  title: string;
  intro: { title: string; description: string };
  sections: NoticeSection[];
}
