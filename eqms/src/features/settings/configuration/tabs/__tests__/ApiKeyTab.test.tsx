import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiKeyTab } from "@/features/settings/configuration/tabs/ApiKeyTab";
import type { AiProvider } from "@/api/aiProviders";
import type { AiProvidersController } from "@/features/settings/configuration/useAiProviders";

const state = vi.hoisted(() => ({ update: vi.fn(), create: vi.fn(), test: vi.fn() }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/api/aiProviders", () => ({ aiProvidersApi: { update: state.update, create: state.create, test: state.test, usage: () => new Promise(() => undefined), ratings: () => new Promise(() => undefined), balance: () => new Promise(() => undefined) } }));

const provider: AiProvider = {
  id: "1", name: "Company DeepSeek", preset: "DEEPSEEK", presetLabel: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat",
  hasKey: true, keyHint: "9f2c", keyChangedAt: null, enabled: true, isDefault: true, subject: "DeepSeek · https://api.deepseek.com/v1 · deepseek-chat", lastTest: null,
};
const presets = [
  { code: "DEEPSEEK", label: "DeepSeek", defaultBaseUrl: "https://api.deepseek.com/v1", addressEditable: false, keyRequired: true },
  { code: "CUSTOM", label: "Other (OpenAI compatible)", defaultBaseUrl: "", addressEditable: true, keyRequired: false },
];
const controller = (providers: AiProvider[]) => ({
  overview: { providers, presets, assistant: { enabled: false, dailyLimit: 20, timeoutSeconds: 15, imagesAllowed: false, screenAllowed: false, recordsAllowed: false, documentsAllowed: false, filesAllowed: false, lookupsAllowed: false } },
  draft: { enabled: false, dailyLimit: "20", timeoutSeconds: "15", imagesAllowed: false, screenAllowed: false, recordsAllowed: false, documentsAllowed: false, filesAllowed: false, lookupsAllowed: false }, setDraft: vi.fn(), errors: {}, failed: false, reload: vi.fn(),
}) as unknown as AiProvidersController;

describe("API Key tab", () => {
  beforeEach(() => { vi.clearAllMocks(); state.update.mockResolvedValue(provider); state.test.mockResolvedValue(provider); });
  afterEach(cleanup);

  it("shows a provider by the end of its key only", () => {
    render(<ApiKeyTab ai={controller([provider])} canManage />);

    expect(screen.getByText("Company DeepSeek")).toBeTruthy();
    expect(screen.getByText(/····9f2c/)).toBeTruthy();
    expect(screen.getByText("Used by the assistant")).toBeTruthy();
  });

  it("offers no change to someone who may only view", () => {
    render(<ApiKeyTab ai={controller([provider])} canManage={false} />);

    expect(screen.queryByRole("button", { name: /Add AI provider/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Test connection/ })).toBeNull();
  });

  it("opens an edit with an empty key field, and saves without a key to keep the stored one", async () => {
    render(<ApiKeyTab ai={controller([provider])} canManage />);

    fireEvent.click(screen.getByRole("button", { name: "Edit Company DeepSeek" }));
    expect((screen.getByLabelText("API key") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Address of the service") as HTMLInputElement).readOnly).toBe(true);
    fireEvent.change(screen.getByLabelText("Model"), { target: { value: "deepseek-reasoner" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(state.update).toHaveBeenCalledWith("1", expect.objectContaining({ apiKey: "", model: "deepseek-reasoner" })));
  });

  const passed = { integration: "AI" as const, success: true, message: "The key works. Choose a model.", steps: [], checkedAt: "2026-12-10T04:33:15Z", checkedBy: "Admin", subject: provider.subject };

  it("does not call a passed test ready while no model is chosen", () => {
    render(<ApiKeyTab ai={controller([{ ...provider, model: null, lastTest: passed }])} canManage />);

    expect(screen.getByText("No model chosen")).toBeTruthy();
    expect(screen.queryByText("Last test passed")).toBeNull();
  });

  it("shows a passed test of a provider with a model as passed", () => {
    render(<ApiKeyTab ai={controller([{ ...provider, lastTest: passed }])} canManage />);

    expect(screen.getByText("Last test passed")).toBeTruthy();
    expect(screen.queryByText("No model chosen")).toBeNull();
  });

  it("tests the connection of one provider", async () => {
    render(<ApiKeyTab ai={controller([provider])} canManage />);

    fireEvent.click(screen.getByRole("button", { name: /Test connection/ }));

    await waitFor(() => expect(state.test).toHaveBeenCalledWith("1"));
  });
});
