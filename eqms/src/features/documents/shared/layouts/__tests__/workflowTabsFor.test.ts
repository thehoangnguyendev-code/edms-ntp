import { describe, expect, it } from "vitest";
import { DEFAULT_WORKFLOW_TABS, workflowTabsFor } from "@/features/documents/shared/layouts/DocumentWorkflowLayout";

describe("workflowTabsFor", () => {
  it("leaves out Training Information for a revision of a document that does not require training", () => {
    expect(workflowTabsFor(false).map((t) => t.id)).not.toContain("training");
    expect(workflowTabsFor(false)).toHaveLength(DEFAULT_WORKFLOW_TABS.length - 1);
  });

  it("keeps it when training is required, and while that is not known yet", () => {
    expect(workflowTabsFor(true).map((t) => t.id)).toContain("training");
    expect(workflowTabsFor(undefined).map((t) => t.id)).toContain("training");
    expect(workflowTabsFor(null).map((t) => t.id)).toContain("training");
  });
});
