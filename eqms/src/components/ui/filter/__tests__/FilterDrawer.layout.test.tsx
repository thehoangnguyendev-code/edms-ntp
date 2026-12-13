import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { FilterAccordionItem, FilterDrawer } from "@/components/ui/filter/FilterDrawer";

const branding = vi.hoisted(() => ({ mobileFilterLayout: "ACCORDION" as "ACCORDION" | "RAIL" | undefined }));
vi.mock("@/components/branding/BrandLogo", () => ({ useBranding: () => branding }));

beforeAll(() => {
  window.matchMedia = window.matchMedia || ((query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, onchange: null, dispatchEvent: () => false }) as unknown as MediaQueryList);
});
beforeEach(() => { branding.mobileFilterLayout = "ACCORDION"; });

function drawer(expanded: string | null = null) {
  return render(
    <FilterDrawer isOpen onClose={() => {}} onClear={() => {}}>
      <FilterAccordionItem label="Status" summary="Effective" isExpanded={expanded === "Status"} onToggle={() => {}}>
        <button>Effective option</button>
      </FilterAccordionItem>
      <FilterAccordionItem label="Department" isExpanded={expanded === "Department"} onToggle={() => {}}>
        <button>Quality option</button>
      </FilterAccordionItem>
    </FilterDrawer>,
  );
}

describe("the filter drawer in the accordion look", () => {
  it("shows what is chosen on a closed field, and the options only when it is open", () => {
    drawer();
    expect(screen.getByText("Effective")).toBeTruthy();
    expect(screen.queryByText("Effective option")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });
  it("says All in grey on a field with nothing chosen", () => {
    render(
      <FilterDrawer isOpen onClose={() => {}} onClear={() => {}}>
        <FilterAccordionItem label="Department" summary="All" summaryActive={false} isExpanded={false} onToggle={() => {}}><span /></FilterAccordionItem>
      </FilterDrawer>,
    );
    expect(screen.getByText("All").className).toContain("text-slate-400");
  });
  it("falls back to the accordion when the administrator set nothing", () => {
    branding.mobileFilterLayout = undefined;
    drawer();
    expect(screen.queryByRole("tab")).toBeNull();
  });
});

describe("the filter drawer in the rail look", () => {
  beforeEach(() => { branding.mobileFilterLayout = "RAIL"; });
  it("lists every field on the left and opens the first one", () => {
    drawer();
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["StatusEffective", "Department"]);
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Effective option")).toBeTruthy();
    expect(screen.queryByText("Quality option")).toBeNull();
  });
  it("shows the values of the field that is picked", () => {
    drawer();
    fireEvent.click(screen.getByRole("tab", { name: "Department" }));
    expect(screen.getByText("Quality option")).toBeTruthy();
    expect(screen.queryByText("Effective option")).toBeNull();
  });
});

describe("the filter drawer with declared fields", () => {
  const setup = () => {
    const setStatus = vi.fn();
    const setFrom = vi.fn();
    const setTo = vi.fn();
    const applied = vi.fn();
    const onClose = vi.fn();
    render(
      <FilterDrawer
        isOpen
        onClose={onClose}
        onClear={() => {}}
        onApplied={applied}
        fields={[
          { id: "status", label: "Status", value: "All", options: [{ label: "All", value: "All" }, { label: "Active", value: "Active" }], onChange: setStatus },
          { id: "created", type: "dateRange", label: "Created", from: "", to: "", onChange: (from, to) => { setFrom(from); setTo(to); } },
        ]}
      />,
    );
    return { setStatus, setFrom, setTo, applied, onClose };
  };

  it("marks a pick at once, changes the screen only on Show Results, then runs the follow-up once", async () => {
    const { setStatus, applied } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Active" }));
    expect(screen.getByText("Active", { selector: "span.text-xs" })).toBeTruthy();
    expect(setStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Show Results" }));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith("Active"));
    expect(applied).toHaveBeenCalledTimes(1);
  });

  it("drops the picks when the drawer is closed without Show Results", async () => {
    const { setStatus, applied, onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Active" }));
    fireEvent.click(screen.getByRole("button", { name: "Close drawer" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(setStatus).not.toHaveBeenCalled();
    expect(applied).not.toHaveBeenCalled();
  });

  it("applies nothing when nothing was picked", () => {
    const { setStatus, applied } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Show Results" }));
    expect(setStatus).not.toHaveBeenCalled();
    expect(applied).not.toHaveBeenCalled();
  });
});
