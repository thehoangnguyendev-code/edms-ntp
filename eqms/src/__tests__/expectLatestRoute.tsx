import type { ReactElement } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, type Mock } from "vitest";
import { BreadcrumbProvider } from "@/contexts/BreadcrumbContext";

/** Open B before A finishes, then deliver A after B is already visible. */
export async function expectLatestRoute(
  element: ReactElement, param: string, read: Mock,
  first: object, second: object, currentLabel = "Current record",
) {
  let finish!: (data: object) => void;
  read.mockImplementationOnce(() => new Promise<object>(resolve => { finish = resolve; }))
    .mockResolvedValue(second);
  render(
    <BreadcrumbProvider>
      <MemoryRouter initialEntries={["/records/a"]}>
        <Link to="/records/b">Next record</Link>
        <Routes><Route path={`/records/:${param}`} element={element} /></Routes>
      </MemoryRouter>
    </BreadcrumbProvider>,
  );
  expect(read).toHaveBeenCalledWith("a");
  await act(async () => { fireEvent.click(screen.getByText("Next record")); });
  expect(read).toHaveBeenCalledWith("b");
  const visible = () => [
    ...screen.queryAllByText(currentLabel), ...screen.queryAllByDisplayValue(currentLabel),
  ];
  expect(visible().length).toBeGreaterThan(0);
  await act(async () => { finish(first); });
  expect(visible().length).toBeGreaterThan(0);
}
