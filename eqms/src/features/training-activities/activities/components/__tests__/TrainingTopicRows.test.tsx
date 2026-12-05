import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { TrainingTopicRows } from "@/features/training-activities/activities/components/TrainingTopicRows";

afterEach(cleanup);

function Harness() {
  const [topics, setTopics] = useState(["First", "Middle", "Last"]);
  return <TrainingTopicRows topics={topics} onChange={setTopics} />;
}

describe("TrainingTopicRows", () => {
  it("takes out the row that was pressed, not the last one, once its animation is over", async () => {
    render(<Harness />);
    fireEvent.click(screen.getAllByRole("button", { name: "Remove topic" })[1]);
    await waitFor(() => expect(screen.queryByDisplayValue("Middle")).toBeNull(), { timeout: 3000 });
    expect(screen.getByDisplayValue("First")).toBeTruthy();
    expect(screen.getByDisplayValue("Last")).toBeTruthy();
  });
});
