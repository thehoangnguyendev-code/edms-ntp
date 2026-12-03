import { describe, expect, it } from "vitest";
import { slideTexts, type LoginCarouselSlide } from "@/services/api/branding";
import { pictureMotion } from "../components/LoginCarousel";

const slide: LoginCarouselSlide = {
  image: "data:image/png;base64,A",
  label: "Document Control", title: "All GMP documents in one place.", subtitle: "Draft, review, approve.",
  labelVi: "Kiểm soát Tài liệu", titleVi: "Mọi tài liệu GMP ở một nơi.", subtitleVi: "",
};

describe("texts of a sign-in slide", () => {
  it("shows the language of the screen", () => {
    expect(slideTexts(slide, "en")).toEqual({ label: "Document Control", title: "All GMP documents in one place.", subtitle: "Draft, review, approve." });
    expect(slideTexts(slide, "vi").title).toBe("Mọi tài liệu GMP ở một nơi.");
    expect(slideTexts(slide, "vi").label).toBe("Kiểm soát Tài liệu");
  });

  it("shows the other language when one is empty (a slide saved before the two languages has only one)", () => {
    expect(slideTexts(slide, "vi").subtitle).toBe("Draft, review, approve.");
    expect(slideTexts({ image: "x", title: "Only English", subtitle: "" }, "vi").title).toBe("Only English");
    expect(slideTexts({ image: "x", title: "", subtitle: "", titleVi: "Chỉ tiếng Việt" }, "en").title).toBe("Chỉ tiếng Việt");
  });
});

describe("transition of the pictures", () => {
  it("each style has its own way in and out; reduce motion is handled by the caller with FADE", () => {
    const slow = pictureMotion("KEN_BURNS", 6, false);
    expect(slow.enter).toMatchObject({ opacity: 0, scale: 1.12 });
    expect(pictureMotion("FADE", 6, false).enter).toEqual({ opacity: 0 });
    const slideIn = pictureMotion("SLIDE", 6, false).enter as (dir: number) => { x: string };
    expect(slideIn(1).x).toBe("100%");
    expect(slideIn(-1).x).toBe("-100%");
    expect(pictureMotion("ZOOM", 6, false).enter).toMatchObject({ opacity: 0, scale: 1.25 });
  });
});
