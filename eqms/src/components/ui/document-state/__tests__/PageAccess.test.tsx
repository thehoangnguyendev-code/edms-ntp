import { useEffect, useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { PageAccessBoundary, useDenyAccess } from "../PageAccess";

const Record = ({ status }: { status: number }) => {
  const denyAccess = useDenyAccess();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.reject({ response: { status } }).catch((e) => {
      if (!denyAccess(e)) setError("Could not load");
    });
  }, [status, denyAccess]);
  return (
    <>
      <p>{error}</p>
      <button type="button" onClick={() => navigate("/list")}>List</button>
    </>
  );
};

const open = (status: number) =>
  render(
    <MemoryRouter initialEntries={["/record"]}>
      <PageAccessBoundary>
        <Routes>
          <Route path="/record" element={<Record status={status} />} />
          <Route path="/list" element={<p>The list</p>} />
        </Routes>
      </PageAccessBoundary>
    </MemoryRouter>,
  );

describe("PageAccessBoundary", () => {
  it("replaces the page with Access Denied when the server refuses the record", async () => {
    open(403);
    expect(await screen.findByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "List" })).not.toBeInTheDocument();
  });

  it("leaves any other failure to the screen", async () => {
    open(500);
    expect(await screen.findByText("Could not load")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Access Denied" })).not.toBeInTheDocument();
  });

  it("forgets the refusal on another address", async () => {
    const Go = () => {
      const navigate = useNavigate();
      return <button type="button" onClick={() => navigate("/list")}>Menu</button>;
    };
    render(
      <MemoryRouter initialEntries={["/record"]}>
        <Go />
        <PageAccessBoundary>
          <Routes>
            <Route path="/record" element={<Record status={403} />} />
            <Route path="/list" element={<p>The list</p>} />
          </Routes>
        </PageAccessBoundary>
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Access Denied" });
    await userEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByText("The list")).toBeInTheDocument();
  });
});
