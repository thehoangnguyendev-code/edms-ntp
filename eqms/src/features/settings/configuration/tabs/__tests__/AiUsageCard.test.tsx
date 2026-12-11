import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AiUsageCard } from "@/features/settings/configuration/tabs/AiUsageCard";

const state = vi.hoisted(() => ({ usage: vi.fn(), balance: vi.fn() }));
vi.mock("@/components/ui/chart", () => ({ ChartCanvas: ({ config, ariaLabel }: { config: unknown; ariaLabel: string }) => <div role="img" aria-label={ariaLabel} data-config={JSON.stringify(config)} /> }));
vi.mock("@/api/aiProviders", () => ({ aiProvidersApi: { usage: state.usage, balance: state.balance } }));

const totals = { questions: 2, inputTokens: 40000, outputTokens: 500 };

describe("AI usage", () => {
  beforeEach(() => { vi.clearAllMocks(); state.usage.mockResolvedValue({ today: totals, last30Days: totals, allTime: totals }); });
  afterEach(cleanup);

  it("shows the tokens used and what is left on the account", async () => {
    const reset = new Date(Date.now() + (3 * 24 + 18) * 3_600_000 + 60_000).toISOString();
    state.balance.mockResolvedValue({ status: "OK", message: null, monthlyCredits: 12.5, weekly: { used: 4, cap: 14, resetAt: reset },
      account: { totalTokens: 2_127_680_263, inputTokens: 2_124_357_641, outputTokens: 3_322_622, runs: 4683, periodStart: "2026-11-21T15:59:20Z", periodEnd: "2026-12-21T15:59:20Z",
        daily: [{ date: "2026-11-21", tokens: 100, runs: 2 }, { date: "2026-11-22", tokens: 0, runs: 0 }] } });
    render(<AiUsageCard canManage />);

    expect(await screen.findAllByText("40,500 tokens")).toHaveLength(3);
    expect(screen.getByText("12.5")).toBeTruthy();
    expect(screen.getByText("29%")).toBeTruthy();
    expect(screen.getByText(/4 of 14 used/)).toBeTruthy();
    expect(screen.getByText(/resets in 3d 18h/)).toBeTruthy();
    expect(screen.getByText("2.1B")).toBeTruthy();
    expect(screen.getByText("4,683")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Total tokens, day by day" }).getAttribute("data-config")).toContain("21/11");
  });

  it("says that the provider gives no balance instead of showing zero", async () => {
    state.balance.mockResolvedValue({ status: "NOT_OFFERED", message: null });
    render(<AiUsageCard canManage />);

    expect(await screen.findByText(/does not give its balance/)).toBeTruthy();
    expect(screen.queryByText("Monthly credits left")).toBeNull();
  });

  it("does not call the service for someone who may only view", async () => {
    render(<AiUsageCard canManage={false} />);

    await screen.findAllByText("40,500 tokens");
    expect(state.balance).not.toHaveBeenCalled();
    expect(screen.queryByText("Account of the AI service")).toBeNull();
  });
});
