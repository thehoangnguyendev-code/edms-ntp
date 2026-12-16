import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useResponsiveSidebar } from "../useResponsiveSidebar";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("restores the desktop choice independently of tablet and phone toggles", () => {
  vi.useFakeTimers();
  vi.stubGlobal("innerWidth", 1440);
  const { result } = renderHook(useResponsiveSidebar);
  const resize = (width: number) => act(() => {
    vi.stubGlobal("innerWidth", width);
    window.dispatchEvent(new Event("resize"));
    vi.advanceTimersByTime(160);
  });
  resize(950);
  expect(result.current.isSidebarCollapsed).toBe(true);
  resize(1440);
  expect(result.current.isSidebarCollapsed).toBe(false);
  act(() => result.current.toggleSidebar());
  resize(950);
  act(() => result.current.toggleSidebar());
  expect(result.current.isSidebarCollapsed).toBe(false);
  resize(375);
  act(() => result.current.toggleSidebar());
  resize(1440);
  expect(result.current.isSidebarCollapsed).toBe(true);
  expect(result.current.isMobileMenuOpen).toBe(false);
});
