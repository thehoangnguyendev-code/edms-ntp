import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/api/settings", () => ({ settingsApi: {} }));

import { GeneralTab } from "@/features/settings/configuration/tabs/GeneralTab";
import type { GeneralConfig } from "@/features/settings/configuration/configuration.types";

const baseConfig = {
  systemName: "EQMS",
  systemDisplayName: "EQMS",
  systemLogo: "",
  systemFavicon: "",
  systemFooterLeft: "",
  adminEmail: "admin@example.com",
  maintenanceMode: false,
  dateTimeFormat: "DD/MM/YYYY HH:mm:ss",
  timeZone: "UTC",
  backupSettings: {},
  locale: { language: "en", numberFormat: "en-US" },
  appearance: { theme: "light", primaryColor: "#10b981", compactMode: false, showBreadcrumbs: true, sidebarDefaultCollapsed: false, animationsEnabled: true },
} as unknown as GeneralConfig;

const input = () => screen.getByLabelText("Header Title in English (Dashboard)") as HTMLInputElement;
const vietnamese = () => screen.getByLabelText("Header Title in Vietnamese (Dashboard)") as HTMLInputElement;

describe("GeneralTab > Branding > Header Title", () => {
  it("sits in the Branding tab and has one field per language, each with an example, and says an empty one shows nothing", () => {
    render(<GeneralTab config={baseConfig} onChange={vi.fn()} />);
    const branding = screen.getByRole("tabpanel");
    expect(branding).toContainElement(input());
    expect(input().value).toBe("");
    expect(input().placeholder).toBe("Electronic Quality Management Software");
    expect(vietnamese().placeholder).toBe("Phần mềm Quản lý Chất lượng Điện tử");
    expect(screen.getByText(/A language left empty shows no title/)).toBeInTheDocument();
    expect(screen.getByText(/stays there while the page is scrolled/)).toBeInTheDocument();
  });

  it("shows the configured text", () => {
    render(<GeneralTab config={{ ...baseConfig, systemHeaderTitle: "Quality Hub" }} onChange={vi.fn()} />);
    expect(input().value).toBe("Quality Hub");
  });

  it("changes only the header title", () => {
    const onChange = vi.fn();
    render(<GeneralTab config={baseConfig} onChange={onChange} />);
    fireEvent.change(input(), { target: { value: "Quality Hub" } });
    const draft = onChange.mock.calls[0][0] as GeneralConfig;
    expect(draft.systemHeaderTitle).toBe("Quality Hub");
    expect(draft.systemFooterLeft).toBe(baseConfig.systemFooterLeft);
    expect(draft.systemDisplayName).toBe(baseConfig.systemDisplayName);
    expect(draft.appearance).toEqual(baseConfig.appearance);
  });

  it("changes only the Vietnamese title from the Vietnamese field", () => {
    const onChange = vi.fn();
    render(<GeneralTab config={{ ...baseConfig, systemHeaderTitle: "Quality Hub" }} onChange={onChange} />);
    fireEvent.change(vietnamese(), { target: { value: "Trung tâm" } });
    const draft = onChange.mock.calls[0][0] as GeneralConfig;
    expect(draft.systemHeaderTitleVi).toBe("Trung tâm");
    expect(draft.systemHeaderTitle).toBe("Quality Hub");
  });

  it("keeps the title to one line of at most 120 characters, like the server requires", () => {
    const onChange = vi.fn();
    render(<GeneralTab config={baseConfig} onChange={onChange} />);
    expect(input().maxLength).toBe(120);

    // A browser input drops line breaks by itself (jsdom does too); the tab is ours to turn into a space.
    fireEvent.change(input(), { target: { value: "two\nlines\there" } });
    const typed = (onChange.mock.calls[0][0] as GeneralConfig).systemHeaderTitle ?? "";
    expect(typed).not.toMatch(/[\r\n\t]/);
    expect(typed).toBe("twolines here");

    fireEvent.change(input(), { target: { value: "x".repeat(150) } });
    expect(((onChange.mock.calls[1][0] as GeneralConfig).systemHeaderTitle ?? "").length).toBe(120);
  });

  it("lets the administrator clear it", () => {
    const onChange = vi.fn();
    render(<GeneralTab config={{ ...baseConfig, systemHeaderTitle: "Quality Hub" }} onChange={onChange} />);
    fireEvent.change(input(), { target: { value: "" } });
    expect((onChange.mock.calls[0][0] as GeneralConfig).systemHeaderTitle).toBe("");
  });
});
