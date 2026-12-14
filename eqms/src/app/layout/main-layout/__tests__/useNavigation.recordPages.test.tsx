import React from "react";
import { act, renderHook } from "@testing-library/react";
import { MemoryRouter, useNavigate } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { useNavigation } from "../useNavigation";

/** A record page has no menu entry of its own; the sidebar still has to show where the person is. */
const at = (address: string) =>
  renderHook(() => ({ ...useNavigation(), go: useNavigate() }), {
    wrapper: ({ children }) => <MemoryRouter initialEntries={[address]}>{children}</MemoryRouter>,
  });

describe("the menu entry of a record page", () => {
  it.each([
    ["/documents/controlled-copies/ready", "cc-ready"],
    ["/documents/controlled-copies/distributed", "cc-distributed"],
    ["/documents/revisions/pending-approval", "pending-approval"],
    ["/documents/owned", "doc-owned-me"],
  ])("stays on %s after opening a record from it", (list, entry) => {
    const { result } = at(list);
    const section = list.slice(0, list.lastIndexOf("/"));

    act(() => result.current.go(`${section}/0f1e`));

    expect(result.current.activeId).toBe(entry);
  });

  it.each([
    ["/documents/controlled-copies/0f1e", "cc-all"],
    ["/documents/uncontrolled-copies/0f1e", "uc-all"],
    ["/documents/revisions/review/0f1e", "rev-all"],
    ["/documents/0f1e", "doc-all"],
  ])("is the list of everything when %s is opened from a link", (address, entry) => {
    expect(at(address).result.current.activeId).toBe(entry);
  });

  it("moves when the record belongs to another list", () => {
    const { result } = at("/documents/controlled-copies/ready");

    act(() => result.current.go("/documents/revisions/0f1e"));

    expect(result.current.activeId).toBe("rev-all");
  });

  it("is none for an address that shares nothing with the menu", () => {
    const { result } = at("/documents/all");

    act(() => result.current.go("/profile"));

    expect(result.current.activeId).toBe("");
  });

  it("leaves the breadcrumbs of a record page to the page", () => {
    expect(at("/documents/controlled-copies/0f1e").result.current.breadcrumbs).toEqual([
      { label: "Dashboard", id: "dashboard" },
    ]);
  });
});
