/** The title and message an announcement shows in a language: the Vietnamese wording for Vietnamese when there is one, the English wording otherwise. */
export const announcementWording = (
  announcement: { title: string; message: string; titleVi?: string | null; messageVi?: string | null },
  language: string,
): { title: string; message: string } =>
  language === "vi" && announcement.titleVi?.trim() && announcement.messageVi?.trim()
    ? { title: announcement.titleVi, message: announcement.messageVi }
    : { title: announcement.title, message: announcement.message };
