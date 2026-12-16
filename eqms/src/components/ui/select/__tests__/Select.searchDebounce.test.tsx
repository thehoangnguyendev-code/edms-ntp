import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Select } from "@/components/ui/select/Select";
import { MultiSelect } from "@/components/ui/select/MultiSelect";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const options = [{ label: "Alpha", value: "a" }, { label: "Bravo", value: "b" }];

it.each(["Select", "MultiSelect"])("%s ignores an older server result", async (kind) => {
  vi.useFakeTimers();
  let finish!: (data: typeof options) => void;
  const search = vi.fn().mockImplementationOnce(() => new Promise<typeof options>(resolve => { finish = resolve; }))
    .mockResolvedValue([options[1]]);
  const props = { options: [], onChange: vi.fn(), onSearch: search };
  render(kind === "Select" ? <Select {...props} value="" /> : <MultiSelect {...props} value={[]} />);
  fireEvent.click(screen.getByRole("combobox"));
  const input = screen.getByRole("textbox");
  for (const value of ["Alpha", "Bravo"]) {
    fireEvent.change(input, { target: { value } });
    await act(() => vi.advanceTimersByTimeAsync(300));
  }
  expect(screen.getByText("Bravo")).toBeInTheDocument();
  await act(async () => { finish([options[0]]); });
  expect(input).toHaveValue("Bravo");
  expect(screen.getByText("Bravo")).toBeInTheDocument();
  expect(screen.queryByText("Alpha")).toBeNull();
  expect(props.onChange).not.toHaveBeenCalled();
});

it("shows an empty server result without falling back to initial options", async () => {
  vi.useFakeTimers();
  render(<Select value="" onChange={vi.fn()} options={options} onSearch={vi.fn().mockResolvedValue([])} />);
  fireEvent.click(screen.getByRole("combobox"));
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "zzz" } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.queryByText("Alpha")).toBeNull();
  expect(screen.getByText("No results found")).toBeInTheDocument();
});

it("keeps a server-only selection across another search and clears it on reset", async () => {
  vi.useFakeTimers();
  const props = { options: [], onChange: vi.fn(), onSearch: vi.fn()
    .mockResolvedValueOnce([options[0]]).mockResolvedValue([]) };
  const { rerender } = render(<Select {...props} value="" />);
  const button = screen.getByRole("combobox");
  fireEvent.click(button);
  await act(() => vi.advanceTimersByTimeAsync(300));
  fireEvent.click(screen.getByText("Alpha"));
  expect(props.onChange).toHaveBeenCalledWith("a");
  rerender(<Select {...props} value="a" />);
  expect(button).toHaveTextContent("Alpha");
  fireEvent.click(button);
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(button).toHaveTextContent("Alpha");
  rerender(<Select {...props} value="" />);
  expect(button).not.toHaveTextContent("Alpha");
});

it.each(["Select", "MultiSelect"])("%s ignores an earlier failure after reopening", async kind => {
  vi.useFakeTimers();
  let fail!: (error: Error) => void;
  const props = { options: [], onChange: vi.fn(), onSearch: vi.fn()
    .mockImplementationOnce(() => new Promise((_, reject) => { fail = reject; }))
    .mockResolvedValue([options[1]]) };
  render(kind === "Select" ? <Select {...props} value="" /> : <MultiSelect {...props} value={[]} />);
  const button = screen.getByRole("combobox");
  fireEvent.click(button);
  await act(() => vi.advanceTimersByTimeAsync(300));
  fireEvent.mouseDown(document.body);
  fireEvent.click(button);
  await act(() => vi.advanceTimersByTimeAsync(300));
  expect(screen.getByText("Bravo")).toBeInTheDocument();
  await act(async () => { fail(new Error("offline")); });
  expect(screen.getByText("Bravo")).toBeInTheDocument();
});

it("keeps the current label when closing a search without selecting a result", async () => {
  vi.useFakeTimers();
  const change = vi.fn();
  render(<Select value="a" onChange={change} options={options} onSearch={vi.fn().mockResolvedValue([options[1]])} />);
  const button = screen.getByRole("combobox");
  fireEvent.click(button);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Bravo" } });
  await act(() => vi.advanceTimersByTimeAsync(300));
  fireEvent.mouseDown(document.body);
  expect(button).toHaveAttribute("aria-expanded", "false");
  expect(button).toHaveTextContent("Alpha");
  expect(change).not.toHaveBeenCalled();
});

it.each(["Select", "MultiSelect"])("%s debounces local search without delaying typing or changing selected values", (kind) => {
  vi.useFakeTimers();
  const change = vi.fn();
  render(kind === "Select" ? <Select value="" onChange={change} options={options} /> : <MultiSelect value={[]} onChange={change} options={options} />);
  fireEvent.click(screen.getByRole("combobox"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Al" } });
  act(() => vi.advanceTimersByTime(200));
  fireEvent.change(input, { target: { value: "Bravo" } });
  expect(input).toHaveValue("Bravo");
  act(() => vi.advanceTimersByTime(299));
  expect(screen.getByText("Alpha")).toBeInTheDocument();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.queryByText("Alpha")).not.toBeInTheDocument();
  expect(screen.getByText("Bravo")).toBeInTheDocument();
  expect(change).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "" } });
  expect(screen.getByText("Alpha")).toBeInTheDocument();
});

it.each(["Select", "MultiSelect"])("%s keeps one 300ms debounce for server search, cancels intermediate typing and unmounts safely", async (kind) => {
  vi.useFakeTimers();
  const search = vi.fn().mockResolvedValue(options);
  const view = render(kind === "Select" ? <Select value="" onChange={vi.fn()} options={[]} onSearch={search} /> : <MultiSelect value={[]} onChange={vi.fn()} options={[]} onSearch={search} />);
  fireEvent.click(screen.getByRole("combobox"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: "Al" } });
  await act(() => vi.advanceTimersByTimeAsync(200));
  fireEvent.change(input, { target: { value: "Bravo" } });
  await act(() => vi.advanceTimersByTimeAsync(299));
  expect(search).not.toHaveBeenCalled();
  await act(() => vi.advanceTimersByTimeAsync(1));
  expect(search).toHaveBeenCalledExactlyOnceWith("Bravo");
  fireEvent.change(input, { target: { value: "discard" } });
  view.unmount();
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(search).toHaveBeenCalledTimes(1);
});
