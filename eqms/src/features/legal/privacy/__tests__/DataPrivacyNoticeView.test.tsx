import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/features/legal/privacy/dataPrivacyNotice.en.json";
import vi_ from "@/features/legal/privacy/dataPrivacyNotice.vi.json";

const lang = { language: "en" };
vi.mock("@/i18n", async (orig) => ({ ...(await orig<typeof import("@/i18n")>()), useLanguage: () => ({ language: lang.language, setLanguage: vi.fn(), t: (_k: string, f: string) => f, tLabel: (s: string) => s }) }));
vi.mock("@/components/branding/BrandLogo", () => ({ BrandLogo: () => <img alt="logo" /> }));
vi.mock("@/components/auth/AuthLanguageSwitch", () => ({ AuthLanguageSwitch: () => <div>language</div> }));

import { DataPrivacyNoticeView } from "@/features/legal/privacy/DataPrivacyNoticeView";

// jsdom has no scrolling of elements: a no-op that the tests can watch
if (!HTMLElement.prototype.scrollTo) HTMLElement.prototype.scrollTo = () => {};

afterEach(() => { cleanup(); lang.language = "en"; window.history.replaceState(null, "", "/privacy-notice"); });

describe("Data Privacy Notice files", () => {
  it("the Vietnamese file has the same sections, in the same order and shape, as the English one", () => {
    expect(vi_.sections.map((s) => s.id)).toEqual(en.sections.map((s) => s.id));
    en.sections.forEach((s, i) => {
      const v = vi_.sections[i] as typeof s;
      expect([v.paragraphs.length, v.bullets?.length ?? 0, Boolean(v.notice)]).toEqual([s.paragraphs.length, s.bullets?.length ?? 0, Boolean(s.notice)]);
    });
    expect(vi_.title).not.toBe(en.title);
  });
});

describe("Data Privacy Notice page", () => {
  it("numbers the sections without icons and leaves the font to the application", async () => {
    render(<DataPrivacyNoticeView />);
    const heading = await screen.findByRole("heading", { level: 2, name: /^1\./ });
    expect(heading.querySelector("svg")).toBeNull();
    expect(document.querySelector("[data-privacy-notice] .tabular-nums")).toBeNull();
    expect(document.querySelector("[data-privacy-notice]")?.className).toContain("font-sans");
  });

  it("shows the notice in the language of the screen, with a table of contents of every section", async () => {
    lang.language = "vi";
    render(<DataPrivacyNoticeView />);
    expect(await screen.findByRole("heading", { level: 1, name: vi_.title })).toBeTruthy();
    const nav = screen.getByRole("complementary", { name: "Contents" });
    expect(nav.querySelectorAll("a[data-toc-id]").length).toBe(vi_.sections.length + 1);
    await waitFor(() => expect(document.title).toBe(vi_.title));
  });

  it("choosing a section scrolls to it and puts it in the address", async () => {
    const scrollTo = vi.spyOn(HTMLElement.prototype as unknown as { scrollTo: () => void }, "scrollTo").mockImplementation(() => {});
    render(<DataPrivacyNoticeView />);
    await screen.findByRole("heading", { level: 1, name: en.title });
    const link = document.querySelector('aside a[data-toc-id="rights"]') as HTMLAnchorElement;
    fireEvent.click(link);
    expect(scrollTo).toHaveBeenCalled();
    expect(window.location.hash).toBe("#rights");
    expect(document.getElementById("rights")).toBeTruthy();
    scrollTo.mockRestore();
  });

  it("an address with a section opens on that section", async () => {
    window.history.replaceState(null, "", "/privacy-notice#retention");
    const scrollTo = vi.spyOn(HTMLElement.prototype as unknown as { scrollTo: () => void }, "scrollTo").mockImplementation(() => {});
    render(<DataPrivacyNoticeView />);
    await screen.findByRole("heading", { level: 1, name: en.title });
    await waitFor(() => expect(scrollTo).toHaveBeenCalled());
    scrollTo.mockRestore();
  });
});
