import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MultiSelect } from "@/components/ui/select/MultiSelect";

afterEach(cleanup);
const options = [{ label: "Alpha", value: "a" }, { label: "Alpine", value: "al" }, { label: "Bravo", value: "b" }, { label: "Charlie", value: "c" }];

/** "Select all" selects ALL the data, not only what is listed or searched at that moment. */
it("selects every option even when a search narrowed the list, and keeps what was already selected", async () => {
  const change = vi.fn();
  render(<MultiSelect value={["c"]} onChange={change} options={options} />);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Al" } });
  // the local search is debounced: wait for the list to narrow
  await waitFor(() => expect(screen.queryByText("Bravo")).toBeNull());

  fireEvent.click(screen.getByRole("button", { name: /^Select all/ }));

  expect(change).toHaveBeenCalledWith(["c", "a", "al", "b"]);
});

it("deselects every option when all of them are selected, whatever is listed", async () => {
  const change = vi.fn();
  render(<MultiSelect value={["a", "al", "b", "c"]} onChange={change} options={options} />);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Al" } });
  await waitFor(() => expect(screen.queryByText("Bravo")).toBeNull());

  fireEvent.click(screen.getByRole("button", { name: /^Deselect all/ }));

  expect(change).toHaveBeenCalledWith([]);
});

it("with no search it selects every option, as before", () => {
  const change = vi.fn();
  render(<MultiSelect value={[]} onChange={change} options={options} />);
  fireEvent.click(screen.getByRole("combobox"));

  fireEvent.click(screen.getByRole("button", { name: /^Select all/ }));

  expect(change).toHaveBeenCalledWith(["a", "al", "b", "c"]);
});

/** A search that asks the server does not hold the data: without a way to load all of it the button is not offered. */
it("does not offer Select all for a server search that cannot load all the data", () => {
  render(<MultiSelect value={[]} onChange={vi.fn()} options={[]} onSearch={vi.fn().mockResolvedValue(options)} />);
  fireEvent.click(screen.getByRole("combobox"));

  expect(screen.queryByRole("button", { name: /Select all/ })).toBeNull();
});

it("with onLoadAll a server search selects all the data, not only the last answer of the search", async () => {
  const change = vi.fn();
  const loadAll = vi.fn().mockResolvedValue(options);
  render(<MultiSelect value={["c"]} onChange={change} options={[]} onSearch={vi.fn().mockResolvedValue([options[0]])} onLoadAll={loadAll} />);
  fireEvent.click(screen.getByRole("combobox"));

  fireEvent.click(screen.getByRole("button", { name: /^Select all/ }));

  await waitFor(() => expect(change).toHaveBeenCalledWith(["c", "a", "al", "b"]));
  expect(loadAll).toHaveBeenCalledTimes(1);
});
