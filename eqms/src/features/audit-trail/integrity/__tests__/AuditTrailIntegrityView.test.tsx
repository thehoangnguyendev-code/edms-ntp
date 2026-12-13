import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AuditTrailIntegrityView } from "../AuditTrailIntegrityView";
import { auditTrailApi, type IntegritySealOverview } from "@/api/auditTrail";

vi.mock("@/api/auditTrail", async (original) => ({ ...(await original<typeof import("@/api/auditTrail")>()), auditTrailApi: { getIntegritySeals: vi.fn() } }));

const seal = { seq: 2, periodStart: "1970-01-01T00:00:00Z", periodEnd: "2026-12-13T17:00:00Z", rowCount: 120, algorithm: "ML-DSA-65", keyId: "ab".repeat(32), merkleRoot: "cd".repeat(32), sealHash: "ef".repeat(32), createdAt: "2026-12-13T18:30:00Z" };
const overview = (patch: Partial<IntegritySealOverview> = {}): IntegritySealOverview => ({ enabled: true, algorithm: "ML-DSA-65", totalSeals: 2, totalRowsSealed: 240, newestSealAt: seal.createdAt, lastCheck: null, seals: [seal], ...patch });
const answer = (o: IntegritySealOverview) => vi.mocked(auditTrailApi.getIntegritySeals).mockResolvedValue({ overview: o, pagination: { page: 1, limit: 10, total: o.totalSeals, totalPages: 1 } });
const show = () => render(<MemoryRouter><AuditTrailIntegrityView /></MemoryRouter>);

beforeEach(() => vi.mocked(auditTrailApi.getIntegritySeals).mockReset());
afterEach(cleanup);

it("lists the seals with a shortened fingerprint and says no check has run yet", async () => {
  answer(overview());
  show();
  expect(await screen.findByText("cdcdcdcdcdcdcdcd…")).toBeTruthy();
  expect(screen.getByText(/No check has run since the server started/)).toBeTruthy();
  // the epoch is shown as "from the beginning", never as 1970
  expect(screen.getByText(/From the beginning/)).toBeTruthy();
  expect(screen.queryByText(/1970/)).toBeNull();
  expect(vi.mocked(auditTrailApi.getIntegritySeals)).toHaveBeenCalledWith({ page: 1, limit: 10 });
});

it("shows every problem of the last check as an error", async () => {
  answer(overview({ lastCheck: { checkedAt: "2026-12-13T18:30:00Z", sealsChecked: 2, rowsRecomputedForSeals: 2, problems: [{ seq: 1, code: "ROWS_CHANGED", sealedRows: null, foundRows: null, keyId: null }, { seq: 2, code: "ROWS_COUNT_CHANGED", sealedRows: 5, foundRows: 4, keyId: null }] } }));
  show();
  expect(await screen.findByText(/no longer match the sealed fingerprint/)).toBeTruthy();
  expect(screen.getByText(/5 audit records were sealed, now 4/)).toBeTruthy();
  expect(screen.getByText("The last check found problems")).toBeTruthy();
});

it("warns when sealing is off and shows the empty state", async () => {
  answer(overview({ enabled: false, totalSeals: 0, seals: [], newestSealAt: null }));
  show();
  expect(await screen.findByText(/Sealing is switched off/)).toBeTruthy();
  expect(screen.getByText("No seal yet")).toBeTruthy();
});

it("says so when the answer is not usable", async () => {
  // An answer without its body (a proxy error page, a server fault) must end in the error notice, never a blank screen.
  vi.mocked(auditTrailApi.getIntegritySeals).mockResolvedValue({} as never);
  show();
  expect(await screen.findByText("The integrity seals could not be read.")).toBeTruthy();
});
