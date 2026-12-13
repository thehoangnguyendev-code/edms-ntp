import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useFilterDraft } from "@/components/ui/filter/useFilterDraft";

describe("useFilterDraft", () => {
  it("answers a pick at once without touching the screen's own state", () => {
    const setStatus = vi.fn();
    const { result } = renderHook(() => useFilterDraft());
    expect(result.current.get("status", "All")).toBe("All");
    act(() => result.current.set("status", setStatus, "Active"));
    expect(result.current.get("status", "All")).toBe("Active");
    expect(setStatus).not.toHaveBeenCalled();
  });

  it("writes every pick into the screen on apply, then runs the follow-up once", () => {
    const setStatus = vi.fn();
    const setFrom = vi.fn();
    const applied = vi.fn();
    const { result } = renderHook(() => useFilterDraft(applied));
    act(() => result.current.set("status", setStatus, "Active"));
    act(() => result.current.set("status", setStatus, "Inactive"));
    act(() => result.current.set("from", setFrom, "2026-01-01"));
    act(() => result.current.apply());
    expect(setStatus).toHaveBeenCalledTimes(1);
    expect(setStatus).toHaveBeenCalledWith("Inactive");
    expect(setFrom).toHaveBeenCalledWith("2026-01-01");
    expect(applied).toHaveBeenCalledTimes(1);
    expect(result.current.get("status", "All")).toBe("All");
  });

  it("keeps both ends of a range when they are changed in the same tap", () => {
    const setRange = vi.fn();
    const { result } = renderHook(() => useFilterDraft());
    const committed = { from: "", to: "" };
    act(() => {
      result.current.merge("range", setRange, committed, { from: "2026-12-06" });
      result.current.merge("range", setRange, committed, { to: "2026-12-12" });
    });
    expect(result.current.get("range", committed)).toEqual({ from: "2026-12-06", to: "2026-12-12" });
    act(() => result.current.apply());
    expect(setRange).toHaveBeenCalledWith({ from: "2026-12-06", to: "2026-12-12" });
  });

  it("drops the picks on reset and applies nothing when nothing was picked", () => {
    const setStatus = vi.fn();
    const applied = vi.fn();
    const { result } = renderHook(() => useFilterDraft(applied));
    act(() => result.current.set("status", setStatus, "Active"));
    act(() => result.current.reset());
    act(() => result.current.apply());
    expect(setStatus).not.toHaveBeenCalled();
    expect(applied).not.toHaveBeenCalled();
    expect(result.current.get("status", "All")).toBe("All");
  });
});
