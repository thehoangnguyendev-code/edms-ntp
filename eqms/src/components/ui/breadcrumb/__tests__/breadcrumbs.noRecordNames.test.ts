import { expect, it } from "vitest";
import { accessReview, knowledgeCategoryEdit, knowledgeComponentEdit, trainingJobRoleEdit } from "@/components/ui/breadcrumb/breadcrumbs/settings";

const last = (items: { label: string }[]) => items[items.length - 1].label;

it("an edit or detail page shows the name of the screen in its breadcrumb, never the name of the record", () => {
  expect(last(trainingJobRoleEdit(undefined, "XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"))).toBe("Edit Work Position");
  expect(last(knowledgeComponentEdit(undefined, "Some component name"))).toBe("Edit Knowledge Category Component");
  expect(last(knowledgeCategoryEdit(undefined, "Some hierarchy name"))).toBe("Edit Knowledge Categories Hierarchy");
  expect(last(accessReview(undefined, "Q4 campaign"))).toBe("Access Review Details");
  expect(last(accessReview(undefined))).toBe("Access Review");
});
