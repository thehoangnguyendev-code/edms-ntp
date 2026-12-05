import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const lang = vi.hoisted(() => ({ language: "vi" as "vi" | "en", setLanguage: vi.fn() }));
const api = vi.hoisted(() => ({ getSystem: vi.fn(), getMine: vi.fn(), updateMine: vi.fn() }));
vi.mock("@/i18n", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useLanguage: () => ({ language: lang.language, setLanguage: lang.setLanguage, t: (_key: string, fallback: string) => fallback, tLabel: (english: string) => english }),
}));
vi.mock("@/api/localization", () => ({ localizationApi: api }));
vi.mock("@/components/ui/select/Select", () => ({
  Select: ({ label, value, options, onChange }: { label: string; value: string; options: { label: string; value: string }[]; onChange: (v: string) => void }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
  ),
}));

import { LocalizationTab } from "@/features/preferences/components/LocalizationTab";

beforeEach(() => {
  lang.language = "vi";
  lang.setLanguage.mockReset().mockResolvedValue(undefined);
  api.getSystem.mockResolvedValue({});
  api.getMine.mockResolvedValue({ useSystemDefaults: true, language: "vi" });
  api.updateMine.mockImplementation(async (value: object) => value);
});
afterEach(cleanup);

const mount = async () => {
  const dirty = vi.fn();
  let save: (() => Promise<void>) | null = null;
  const view = render(<LocalizationTab onDirtyChange={dirty} onRegisterSaveHandler={(h) => { save = h; }} />);
  await waitFor(() => expect(api.getMine).toHaveBeenCalled());
  await act(async () => { await Promise.resolve(); });
  return { dirty, view, save: () => save!() };
};
const languageSelect = () => screen.getByLabelText("Language") as HTMLSelectElement;

it("choosing a language here changes nothing until Save, then applies and keeps it", async () => {
  const { dirty, save } = await mount();
  act(() => { languageSelect().value = "en"; languageSelect().dispatchEvent(new Event("change", { bubbles: true })); });

  expect(lang.setLanguage).not.toHaveBeenCalled();
  expect(dirty).toHaveBeenLastCalledWith(true);

  await act(async () => { await save(); });
  expect(lang.setLanguage).toHaveBeenCalledWith("en");
  expect(api.updateMine).toHaveBeenLastCalledWith(expect.objectContaining({ language: "en" }));
});

it("follows the language switched in the sidebar, without a change waiting to be saved", async () => {
  const { dirty, view } = await mount();
  expect(languageSelect().value).toBe("vi");

  lang.language = "en";
  view.rerender(<LocalizationTab onDirtyChange={dirty} />);

  await waitFor(() => expect(languageSelect().value).toBe("en"));
  expect(dirty).not.toHaveBeenLastCalledWith(true);
  expect(lang.setLanguage).not.toHaveBeenCalled();
});
