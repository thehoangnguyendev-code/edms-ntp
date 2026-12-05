import { cleanup, render, waitFor, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MaintenanceModeView } from "@/features/auth/MaintenanceModeView";

const ctl = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/components/maintenance/maintenanceStatus", () => ({ fetchMaintenanceStatus: ctl.fetch }));
vi.mock("@/components/branding/BrandLogo", () => ({ BrandLogo: () => null, useBranding: () => ({ authBackground: null }) }));
vi.mock("@/components/branding/AuthVideoBackground", () => ({ AuthVideoBackground: () => null }));

const renderAt = () =>
  render(
    <MemoryRouter initialEntries={["/maintenance"]}>
      <Routes>
        <Route path="/maintenance" element={<MaintenanceModeView />} />
        <Route path="/login" element={<span>login page</span>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => ctl.fetch.mockReset());
afterEach(() => cleanup());

describe("maintenance page", () => {
  it("stays while maintenance mode is on", async () => {
    ctl.fetch.mockResolvedValue({ maintenanceMode: true });
    renderAt();
    await waitFor(() => expect(ctl.fetch).toHaveBeenCalled());
    expect(screen.queryByText("login page")).toBeNull();
  });

  it("leaves for the sign-in page once maintenance mode is off", async () => {
    ctl.fetch.mockResolvedValue({ maintenanceMode: false });
    renderAt();
    expect(await screen.findByText("login page")).toBeTruthy();
  });

  it("stays when the read fails or the answer is not understood", async () => {
    ctl.fetch.mockRejectedValueOnce(new Error("down"));
    renderAt();
    await waitFor(() => expect(ctl.fetch).toHaveBeenCalled());
    expect(screen.queryByText("login page")).toBeNull();
    cleanup();
    ctl.fetch.mockResolvedValue({});
    renderAt();
    await waitFor(() => expect(ctl.fetch).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("login page")).toBeNull();
  });
});
