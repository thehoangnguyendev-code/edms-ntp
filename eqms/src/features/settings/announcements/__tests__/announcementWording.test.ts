import { expect, it } from "vitest";
import { announcementWording } from "@/features/settings/announcements/announcementWording";

const both = { title: "Maintenance", message: "Down at 22:00.", titleVi: "Bảo trì", messageVi: "Ngừng lúc 22:00." };

it("shows the wording of the reader's language", () => {
  expect(announcementWording(both, "vi")).toEqual({ title: "Bảo trì", message: "Ngừng lúc 22:00." });
  expect(announcementWording(both, "en")).toEqual({ title: "Maintenance", message: "Down at 22:00." });
});

it("falls back to English when there is no complete Vietnamese wording", () => {
  expect(announcementWording({ title: "A", message: "B" }, "vi")).toEqual({ title: "A", message: "B" });
  expect(announcementWording({ title: "A", message: "B", titleVi: "x", messageVi: " " }, "vi")).toEqual({ title: "A", message: "B" });
});
