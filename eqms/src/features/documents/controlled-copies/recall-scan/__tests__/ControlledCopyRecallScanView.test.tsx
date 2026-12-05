import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { RecallBatch, RecallItem } from "@/features/documents/api/controlledCopyRecallBatches";

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(["documents.controlled_copy.recall"]),
  navigateTo: vi.fn(),
  showToast: vi.fn(),
  api: {
    listMyDrafts: vi.fn(),
    createDraft: vi.fn(),
    addFiles: vi.fn(),
    getUploadProgress: vi.fn(),
    lookupCopy: vi.fn(),
    getBatch: vi.fn(),
    listItems: vi.fn(),
    updateItem: vi.fn(),
    fetchItemFile: vi.fn(),
    commit: vi.fn(),
    discard: vi.fn(),
  },
  signed: { reason: "Annual SOP refresh", signatureToken: "sig-token" } as { reason: string; signatureToken: string },
  signError: null as unknown,
}));

vi.mock("@/hooks/usePermissions", () => ({
  usePermissions: () => ({ hasPermission: (code: string) => mocks.permissions.has(code) }),
}));
vi.mock("@/hooks/useNavigateWithLoading", async (importOriginal) => {
  const all: any = await ((() => ({
  useNavigateWithLoading: () => ({ navigateTo: mocks.navigateTo }),
  useDebounce: (value: unknown) => value,
  useTableDragScroll: () => ({ scrollerRef: { current: null }, isDragging: false, dragEvents: {} }),
})) as (...args: any[]) => any)(importOriginal);
  return { useNavigateWithLoading: all.useNavigateWithLoading };
});
vi.mock("@/hooks/useDebounce", async (importOriginal) => {
  const all: any = await ((() => ({
  useNavigateWithLoading: () => ({ navigateTo: mocks.navigateTo }),
  useDebounce: (value: unknown) => value,
  useTableDragScroll: () => ({ scrollerRef: { current: null }, isDragging: false, dragEvents: {} }),
})) as (...args: any[]) => any)(importOriginal);
  return { useDebounce: all.useDebounce };
});
vi.mock("@/hooks/useTableDragScroll", async (importOriginal) => {
  const all: any = await ((() => ({
  useNavigateWithLoading: () => ({ navigateTo: mocks.navigateTo }),
  useDebounce: (value: unknown) => value,
  useTableDragScroll: () => ({ scrollerRef: { current: null }, isDragging: false, dragEvents: {} }),
})) as (...args: any[]) => any)(importOriginal);
  return { useTableDragScroll: all.useTableDragScroll };
});
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: mocks.showToast }) }));
vi.mock("@/components/ui/page/PageHeader", () => ({
  PageHeader: ({ title, actions }: { title: string; actions?: React.ReactNode }) => (
    <header>
      <h1>{title}</h1>
      {actions}
    </header>
  ),
}));
vi.mock("@/components/ui/breadcrumb/breadcrumbs.config", () => ({ controlledCopyRecallScan: () => [] }));
vi.mock("@/components/ui/esign-modal/ESignatureModal", () => ({
  ESignatureModal: ({ onConfirm, onClose, targetDetails }: { onConfirm: (d: unknown) => Promise<void>; onClose: () => void; targetDetails?: { code?: string } }) => (
    <div role="dialog" aria-label="signature">
      <span>signing {targetDetails?.code}</span>
      <button
        onClick={() =>
          onConfirm(mocks.signed).catch((error) => {
            mocks.signError = error;
            onClose();
          })
        }
      >
        sign
      </button>
    </div>
  ),
}));
vi.mock("@/features/documents/shared/components/ScanPreviewModal", () => ({
  // Like the real modal, which stays mounted to play its closing animation: it shows only while isOpen.
  ScanPreviewModal: ({ isOpen, title, loadFile, onClose }: { isOpen: boolean; title: string; loadFile: () => Promise<Blob>; onClose: () => void }) => !isOpen ? null : (
    <div role="dialog" aria-label="scan preview">
      <span>previewing {title}</span>
      <button onClick={() => loadFile()}>load</button>
      <button onClick={onClose}>close preview</button>
    </div>
  ),
}));
vi.mock("@/features/documents/api/controlledCopyRecallBatches", async () => {
  const actual = await vi.importActual<typeof import("@/features/documents/api/controlledCopyRecallBatches")>("@/features/documents/api/controlledCopyRecallBatches");
  return { ...actual, controlledCopyRecallApi: mocks.api };
});

import { ControlledCopyRecallScanView } from "@/features/documents/controlled-copies/recall-scan/ControlledCopyRecallScanView";

const item = (overrides: Partial<RecallItem>): RecallItem => ({
  id: "i1",
  itemNo: 1,
  fileName: "scan-1.pdf",
  contentType: "application/pdf",
  fileSize: 2048,
  sha256: "abc",
  virusStatus: "CLEAN",
  qrStatus: "DECODED",
  matchSource: "QR",
  matchStatus: "READY",
  excluded: false,
  outcome: "PENDING",
  previewAvailable: true,
  loosePage: false,
  readAndComply: false,
  copy: {
    id: "c1",
    number: "CC-001",
    documentNumber: "SOP.QA.0007",
    documentTitle: "Cleaning SOP",
    revisionNumber: "2.0.0",
    recipientName: "Lan Tran",
    status: "Distributed",
  },
  ...overrides,
});

const batchOf = (items: RecallItem[], overrides: Partial<RecallBatch> = {}): RecallBatch => {
  const active = items.filter((i) => !i.excluded);
  const ready = active.filter((i) => i.matchStatus === "READY").length;
  const blocked = active.filter((i) => i.matchStatus === "BLOCKED").length;
  const unmatched = active.filter((i) => i.matchStatus === "UNMATCHED").length;
  return {
    id: "b1",
    batchNumber: "RCB-2026-00001",
    status: "DRAFT",
    totalItems: items.length,
    readyItems: ready,
    blockedItems: blocked,
    unmatchedItems: unmatched,
    excludedItems: items.length - active.length,
    readyToCommit: ready > 0 && blocked === 0 && unmatched === 0,
    items,
    ...overrides,
  };
};

const pdf = (name: string) => new File(["%PDF-1.7"], name, { type: "application/pdf" });

const upload = async (files: File[]) => {
  // Files go up one at a time: the first starts the draft, the others are added to it. The mocked server answers every call with the batch the test set up.
  mocks.api.addFiles.mockImplementation(() => mocks.api.createDraft.mock.results[0]?.value);
  fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files } });
  fireEvent.click(await screen.findByRole("button", { name: /Read codes and review/i }));
};

beforeEach(() => {
  // The shared table layout reads the screen width.
  window.matchMedia = ((query: string) => ({
    matches: true, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  window.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  mocks.permissions = new Set(["documents.controlled_copy.recall"]);
  mocks.signError = null;
  mocks.navigateTo.mockReset();
  mocks.showToast.mockReset();
  Object.values(mocks.api).forEach((fn) => fn.mockReset());
  mocks.api.listMyDrafts.mockResolvedValue([]);
  mocks.api.lookupCopy.mockImplementation((_batch: string, number: string) =>
    Promise.resolve({ copy: { id: "c1", number, documentNumber: "SOP.0001", revisionNumber: "2.0", documentTitle: "Cleaning", recipientName: "Minh Le", status: "Distributed" }, problem: null }));
});

describe("Recall by Scan", () => {
  it("tells a user without the recall permission and calls nothing", () => {
    mocks.permissions = new Set();
    render(<ControlledCopyRecallScanView />);

    expect(screen.getByText(/not allowed to recall controlled copies/i)).toBeInTheDocument();
    expect(mocks.api.listMyDrafts).not.toHaveBeenCalled();
  });

  it("uploads the chosen scans and shows what was read and matched for each", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([
      item({ id: "i1", itemNo: 1 }),
      item({ id: "i2", itemNo: 2, fileName: "blurry.pdf", qrStatus: "NOT_FOUND", matchStatus: "UNMATCHED", matchSource: null, copy: null,
        matchMessage: "No code could be read on this scan." }),
      item({ id: "i3", itemNo: 3, fileName: "old.pdf", matchStatus: "BLOCKED", matchMessage: "Controlled copy CC-OLD was already recalled.",
        copy: { id: "c3", number: "CC-OLD", recipientName: "Hoa Pham" } }),
      item({ id: "i4", itemNo: 4, fileName: "bad.pdf", virusStatus: "INFECTED", qrStatus: "NOT_ATTEMPTED", matchStatus: "BLOCKED", previewAvailable: false, copy: null,
        matchMessage: "The file was rejected by the virus scanner." }),
    ]));
    render(<ControlledCopyRecallScanView />);
    const files = [pdf("scan-1.pdf"), pdf("blurry.pdf"), pdf("old.pdf"), pdf("bad.pdf")];

    await upload(files);

    await waitFor(() => expect(mocks.api.createDraft).toHaveBeenCalledWith([files[0]], expect.any(Function), expect.any(String)));
    expect(mocks.api.addFiles).toHaveBeenCalledTimes(3);
    expect(mocks.api.addFiles).toHaveBeenNthCalledWith(1, "b1", [files[1]], expect.any(Function), expect.any(String));
    expect(await screen.findByText("RCB-2026-00001")).toBeInTheDocument();
    expect(screen.getByText("CC-001")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText("Needs a match")).toBeInTheDocument();
    expect(screen.getByText("No code found")).toBeInTheDocument();
    expect(screen.getByText("Virus found")).toBeInTheDocument();
    expect(screen.getByText(/already recalled/)).toBeInTheDocument();
    expect(screen.getByText("1 ready")).toBeInTheDocument();
    expect(screen.getByText("3 need attention")).toBeInTheDocument();
    // An infected file offers no preview and cannot be matched.
    expect(screen.queryByRole("button", { name: "Preview bad.pdf" })).toBeNull();
    // ...and says why next to the file name, only for the scan that was refused (the others can be previewed).
    expect(screen.getAllByText(/No preview: The file was rejected by the virus scanner/).length).toBeGreaterThan(0);
    // the reason of every scan has a column of its own, apart from the result
    expect(screen.getByRole("columnheader", { name: /Reason/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /Result/ })).toBeInTheDocument();
    expect(screen.queryByText(/No preview: Controlled copy CC-OLD/)).toBeNull();
    // Nothing can be recalled while a scan still needs attention.
    expect(screen.getByRole("button", { name: /Recall 1 controlled copy/i })).toBeDisabled();
  });

  it("keeps at most 50 scans in one batch", () => {
    render(<ControlledCopyRecallScanView />);
    const many = Array.from({ length: 53 }, (_, i) => pdf(`s${i}.pdf`));

    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: many } });

    expect(screen.getByText(/50 of 50 files chosen/)).toBeInTheDocument();
    expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ type: "warning", title: "Too many files" }));
  });

  it("only takes PDF scans and says so when other files are left out", () => {
    render(<ControlledCopyRecallScanView />);
    const picture = new File(["x"], "scan.jpg", { type: "image/jpeg" });

    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf"), picture] } });

    expect(screen.getByText(/1 of 50 files chosen/)).toBeInTheDocument();
    expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ type: "warning", title: "Only PDF scans are accepted" }));
  });


  it("uploads one file at a time and shows the progress from 0 to 100%", async () => {
    let finishFirst: (value: RecallBatch) => void = () => undefined;
    mocks.api.createDraft.mockImplementation((_files: File[], onProgress?: (loaded: number) => void) => {
      onProgress?.(0);
      return new Promise<RecallBatch>((resolve) => {
        finishFirst = resolve;
      });
    });
    mocks.api.addFiles.mockImplementation(() => Promise.resolve(batchOf([item({ id: "i1", itemNo: 1 }), item({ id: "i2", itemNo: 2, fileName: "b.pdf" })])));
    render(<ControlledCopyRecallScanView />);
    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf"), pdf("b.pdf")] } });

    fireEvent.click(screen.getByRole("button", { name: /Read codes and review/i }));

    const bar = await screen.findByRole("progressbar", { name: "Upload progress" });
    expect(bar).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByText(/File 1 of 2 · a\.pdf/)).toBeInTheDocument();
    // The second file is not sent while the first is still being processed.
    expect(mocks.api.addFiles).not.toHaveBeenCalled();

    finishFirst(batchOf([item({ id: "i1", itemNo: 1 })]));

    await waitFor(() => expect(mocks.api.addFiles).toHaveBeenCalledTimes(1));
    expect(mocks.api.addFiles).toHaveBeenCalledWith("b1", [expect.objectContaining({ name: "b.pdf" })], expect.any(Function), expect.any(String));
    expect(await screen.findByText("RCB-2026-00001")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("does not show 100% when the bytes are sent: the bar follows the step the server reports", async () => {
    let finish: (value: RecallBatch) => void = () => undefined;
    mocks.api.createDraft.mockImplementation((files: File[], onProgress?: (loaded: number) => void) => {
      onProgress?.(files[0].size); // all bytes sent; the server is still working
      return new Promise<RecallBatch>((resolve) => {
        finish = resolve;
      });
    });
    mocks.api.getUploadProgress.mockResolvedValue({ stage: "VIRUS_SCAN", message: "Scanning for viruses...", percent: 15 });
    render(<ControlledCopyRecallScanView />);
    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf")] } });

    fireEvent.click(screen.getByRole("button", { name: /Read codes and review/i }));

    expect(await screen.findByText("Scanning for viruses...")).toBeInTheDocument();
    // 20% for sending the file + 80% of the server's 15% = 32%
    expect(screen.getByRole("progressbar", { name: "Upload progress" })).toHaveAttribute("aria-valuenow", "32");
    expect(mocks.api.getUploadProgress).toHaveBeenCalledWith(expect.any(String));

    mocks.api.getUploadProgress.mockResolvedValue({ stage: "STORING", message: "Storing the file...", percent: 55 });
    expect(await screen.findByText("Storing the file...")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Upload progress" })).toHaveAttribute("aria-valuenow", "64");

    finish(batchOf([item({ id: "i1", itemNo: 1 })]));
    expect(await screen.findByText("RCB-2026-00001")).toBeInTheDocument();
  });

  it("does not let a late answer about the first file draw over the second one (the bar went to 100% and showed the old file)", async () => {
    let answerLate: () => void = () => undefined;
    let secondStarted: () => void = () => undefined;
    const first = batchOf([item({ id: "i1", itemNo: 1 })]);
    mocks.api.createDraft.mockImplementation((files: File[], onProgress?: (loaded: number) => void) => {
      onProgress?.(files[0].size);
      return new Promise<RecallBatch>((resolve) => window.setTimeout(() => resolve(first), 700)); // the server answers after the poll has asked
    });
    mocks.api.addFiles.mockImplementation(() => new Promise<RecallBatch>(() => { secondStarted(); })); // the second file stays in flight
    // the answer to the first file's question comes only after the first file is done, with that file's last step
    mocks.api.getUploadProgress.mockImplementation(() => new Promise((resolve) => { answerLate = () => resolve({ stage: "DONE", message: "Done.", percent: 100 }); }));
    render(<ControlledCopyRecallScanView />);
    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf"), pdf("b.pdf")] } });
    const started = new Promise<void>((resolve) => { secondStarted = resolve; });

    fireEvent.click(screen.getByRole("button", { name: /Read codes and review/i }));
    await started;
    await waitFor(() => expect(screen.getByText(/File 2 of 2 · b\.pdf/)).toBeInTheDocument());
    answerLate();
    await new Promise((resolve) => window.setTimeout(resolve, 50));

    expect(screen.getByRole("progressbar", { name: "Upload progress" })).toHaveAttribute("aria-valuenow", "50");
    expect(screen.queryByText(/File 1 of 2/)).toBeNull();
  });

  it("opens the batch only when the bar is full, not as soon as the server answers", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })]));
    render(<ControlledCopyRecallScanView />);
    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf")] } });

    fireEvent.click(screen.getByRole("button", { name: /Read codes and review/i }));

    // The server has answered, yet the bar is shown at 100% first and the upload screen stays until then.
    const bar = await screen.findByRole("progressbar", { name: "Upload progress" });
    await waitFor(() => expect(bar).toHaveAttribute("aria-valuenow", "100"));
    expect(screen.queryByText("RCB-2026-00001")).toBeNull();
    expect(await screen.findByText("RCB-2026-00001")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("shows each scan as a card on a narrow screen, with the same actions and no table", async () => {
    window.matchMedia = ((query: string) => ({
      matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, onchange: null, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    mocks.api.createDraft.mockResolvedValue(batchOf([
      item({ id: "i2", itemNo: 1, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null, matchMessage: "No code could be read on this scan." }),
    ]));
    mocks.api.updateItem.mockResolvedValue(batchOf([item({ id: "i2", itemNo: 1, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null, excluded: true })]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("blurry.pdf")]);

    expect(await screen.findByText("1. blurry.pdf")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("No code could be read on this scan.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Exclude" }));
    await waitFor(() => expect(mocks.api.updateItem).toHaveBeenCalledWith("b1", "i2", { excluded: true }));
  });

  it("leaves out a file over the size limit before anything is uploaded", () => {
    render(<ControlledCopyRecallScanView />);
    const big = new File(["x"], "huge.pdf", { type: "application/pdf" });
    Object.defineProperty(big, "size", { value: 51 * 1024 * 1024 });

    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf"), big] } });

    expect(screen.getByText(/1 of 50 files chosen/)).toBeInTheDocument();
    expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ type: "warning", title: "File too large" }));
    expect(mocks.api.createDraft).not.toHaveBeenCalled();
  });

  it("lists each file of an upload with its state and can stop after the file being sent", async () => {
    let finishFirst: (value: RecallBatch) => void = () => undefined;
    mocks.api.createDraft.mockImplementation((_files: File[], onProgress?: (loaded: number) => void) => {
      onProgress?.(0);
      return new Promise<RecallBatch>((resolve) => {
        finishFirst = resolve;
      });
    });
    render(<ControlledCopyRecallScanView />);
    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf"), pdf("b.pdf")] } });
    fireEvent.click(screen.getByRole("button", { name: /Read codes and review/i }));

    const list = await screen.findByRole("list", { name: "Files in this upload" });
    expect(within(list).getByLabelText("Uploading")).toBeInTheDocument();
    expect(within(list).getByLabelText("Waiting")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Stop After This File" }));
    finishFirst(batchOf([item({ id: "i1", itemNo: 1 })]));

    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Upload stopped", message: "1 file not sent." })));
    // the file that went in is in the draft that opens; the second was never sent
    expect(await screen.findByText("RCB-2026-00001")).toBeInTheDocument();
    expect(mocks.api.addFiles).not.toHaveBeenCalled();
  });

  it("narrows the table to the group a badge counts, asked of the server, and shows every scan again when pressed twice", async () => {
    const blurry = item({ id: "i2", itemNo: 2, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null });
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1, fileName: "ok.pdf" }), blurry]));
    mocks.api.listItems.mockResolvedValue([blurry]);
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("ok.pdf"), pdf("blurry.pdf")]);
    await screen.findByText("RCB-2026-00001");

    fireEvent.click(await screen.findByRole("button", { name: "1 need attention" }));

    await waitFor(() => expect(mocks.api.listItems).toHaveBeenCalledWith("b1", { search: undefined, status: "ATTENTION", sortBy: "itemNo", sortDirection: "asc" }));
    await waitFor(() => expect(screen.queryByText("ok.pdf")).toBeNull());
    expect(screen.getByRole("button", { name: "1 need attention" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "1 need attention" }));
    expect(await screen.findByText("ok.pdf")).toBeInTheDocument();
  });

  it("keeps the Recall button off while a scan needs attention, and enables it once the list can be recalled", async () => {
    const blurry = item({ id: "i2", itemNo: 2, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null });
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1, fileName: "ok.pdf" }), blurry]));
    mocks.api.updateItem.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1, fileName: "ok.pdf" }), { ...blurry, excluded: true }]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("ok.pdf"), pdf("blurry.pdf")]);

    // The completed upload deliberately remains visible for 900 ms before this button appears.
    expect(await screen.findByRole("button", { name: /Recall 1 controlled copy/i }, { timeout: 3000 })).toBeDisabled();

    fireEvent.click(screen.getAllByRole("button", { name: "Exclude" })[1]);

    await waitFor(() => expect(screen.getByRole("button", { name: /Recall 1 controlled copy/i })).toBeEnabled());
  });

  it("links the record a signed scan was filed as", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf(
      [item({ id: "i1", itemNo: 1, outcome: "RECALLED", outcomeMessage: "Recalled; scan filed as REC-0007", executedRecordId: "r1", executedRecordNumber: "REC-0007" })],
      { status: "COMMITTED" },
    ));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("scan-1.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: /Open REC-0007/ }));

    expect(mocks.navigateTo).toHaveBeenCalledWith("/documents/records?search=REC-0007");
  });

  it("discards any open draft from the list after a confirmation, without opening it", async () => {
    mocks.api.listMyDrafts.mockResolvedValue([
      { id: "d1", batchNumber: "RCB-2026-00005", status: "DRAFT", createdAt: "2026-11-10T01:00:00Z", totalItems: 2 },
      { id: "d2", batchNumber: "RCB-2026-00006", status: "DRAFT", createdAt: "2026-11-11T01:00:00Z", totalItems: 1 },
    ]);
    mocks.api.discard.mockResolvedValue(undefined);
    render(<ControlledCopyRecallScanView />);

    expect(await screen.findByText(/2 scans/)).toBeInTheDocument();
    expect(screen.getByText(/1 scan ·/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard RCB-2026-00006" }));
    expect(mocks.api.discard).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Discard draft/i }));

    await waitFor(() => expect(mocks.api.discard).toHaveBeenCalledWith("d2"));
    await waitFor(() => expect(screen.queryByText("RCB-2026-00006")).toBeNull());
    expect(screen.getByText("RCB-2026-00005")).toBeInTheDocument();
    expect(mocks.api.getBatch).not.toHaveBeenCalled();
  });

  it("asks before leaving while an upload is under way", async () => {
    mocks.api.createDraft.mockImplementation((_files: File[], onProgress?: (loaded: number) => void) => {
      onProgress?.(0);
      return new Promise<RecallBatch>(() => undefined);
    });
    render(<ControlledCopyRecallScanView />);
    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf")] } });
    fireEvent.click(screen.getByRole("button", { name: /Read codes and review/i }));
    await screen.findByRole("progressbar", { name: "Upload progress" });

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(mocks.navigateTo).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Leave" }));
    expect(mocks.navigateTo).toHaveBeenCalledWith("/documents/controlled-copies/all", { replace: true });
  });

  it("stops at the first file that fails and leaves the rest chosen for a retry", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })]));
    mocks.api.addFiles.mockRejectedValue(new Error("scanner down"));
    render(<ControlledCopyRecallScanView />);
    fireEvent.change(screen.getByTestId("recall-scan-input"), { target: { files: [pdf("a.pdf"), pdf("b.pdf"), pdf("c.pdf")] } });

    fireEvent.click(screen.getByRole("button", { name: /Read codes and review/i }));

    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ type: "error" })));
    expect(mocks.api.addFiles).toHaveBeenCalledTimes(1);
    // a.pdf is already in the draft; b.pdf and c.pdf were not sent.
    expect(await screen.findByText("RCB-2026-00001")).toBeInTheDocument();
  });

  it("searches and sorts the scans on the server, not in the browser", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([
      item({ id: "i1", itemNo: 1, fileName: "zeta.pdf" }),
      item({ id: "i2", itemNo: 2, fileName: "alpha.pdf", copy: { id: "c2", number: "CC-002", recipientName: "Minh Le" } }),
    ]));
    mocks.api.listItems.mockResolvedValue([item({ id: "i2", itemNo: 2, fileName: "alpha.pdf", copy: { id: "c2", number: "CC-002", recipientName: "Minh Le" } })]);
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("zeta.pdf"), pdf("alpha.pdf")]);
    await screen.findByText("RCB-2026-00001"); // the screen opens once the bar is full
    await screen.findByText("zeta.pdf");
    // Nothing is fetched while the query is the default one.
    expect(mocks.api.listItems).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole("textbox", { name: "Search scans" }), { target: { value: "CC-002" } });

    await waitFor(() => expect(mocks.api.listItems).toHaveBeenCalledWith("b1", { search: "CC-002", sortBy: "itemNo", sortDirection: "asc" }));
    await waitFor(() => expect(screen.queryByText("zeta.pdf")).toBeNull());
    expect(screen.getByText("alpha.pdf")).toBeInTheDocument();
    expect(screen.queryByText(/of 2 scans/)).toBeNull();

    fireEvent.click(screen.getByRole("columnheader", { name: /^Scan/ }));

    await waitFor(() => expect(mocks.api.listItems).toHaveBeenLastCalledWith("b1", { search: "CC-002", sortBy: "file", sortDirection: "asc" }));
  });

  it("excludes a scan and shows the server's recomputed batch", async () => {
    const first = batchOf([
      item({ id: "i1", itemNo: 1 }),
      item({ id: "i2", itemNo: 2, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null }),
    ]);
    mocks.api.createDraft.mockResolvedValue(first);
    mocks.api.updateItem.mockResolvedValue(batchOf([
      item({ id: "i1", itemNo: 1 }),
      item({ id: "i2", itemNo: 2, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null, excluded: true }),
    ]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("a.pdf"), pdf("blurry.pdf")]);
    await screen.findByText("RCB-2026-00001"); // the screen opens once the bar is full
    await screen.findByText("blurry.pdf");
    const excludeButtons = screen.getAllByRole("button", { name: /Exclude/ });
    expect(excludeButtons).toHaveLength(2);

    fireEvent.click(excludeButtons[1]);

    await waitFor(() => expect(mocks.api.updateItem).toHaveBeenCalledWith("b1", "i2", { excluded: true }));
    expect(await screen.findByText("Excluded")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Recall 1 controlled copy/i })).toBeEnabled();
  });

  it("matches a scan whose code could not be read by the copy number typed in", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([
      item({ id: "i2", itemNo: 1, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null }),
    ]));
    mocks.api.updateItem.mockResolvedValue(batchOf([item({ id: "i2", itemNo: 1, fileName: "blurry.pdf", matchSource: "MANUAL" })]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("blurry.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: "Match by number" }));
    fireEvent.change(screen.getByLabelText("Controlled copy number"), { target: { value: " CC-001 " } });
    expect(await screen.findByText("Issued to Minh Le")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Match" }));

    await waitFor(() => expect(mocks.api.updateItem).toHaveBeenCalledWith("b1", "i2", { copyNumber: "CC-001" }));
    expect(await screen.findByText(/matched by hand/)).toBeInTheDocument();
  });

  it("asks for the page number too when the item is a single page that could not be recognised", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([
      item({
        id: "p1", itemNo: 2, fileName: "pile - page 4.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null,
        loosePage: true, sourceFileName: "pile.pdf", sourcePages: "page 4 of pile.pdf",
        matchMessage: "No code could be read on this page. Enter its controlled copy number and its page number.",
      }),
    ]));
    mocks.api.updateItem.mockResolvedValue(batchOf([item({ id: "p1", itemNo: 2, matchSource: "MANUAL" })]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("pile.pdf")]);

    expect(await screen.findByText("Page not recognised")).toBeInTheDocument();
    expect(screen.getByText("page 4 of pile.pdf")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Match by number" }));
    fireEvent.change(screen.getByLabelText("Controlled copy number"), { target: { value: "CC-001" } });
    await screen.findByText("Issued to Minh Le");
    // Without the page number the page cannot be placed.
    expect(screen.getByRole("button", { name: "Place page" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Page number"), { target: { value: "x2" } });
    fireEvent.click(screen.getByRole("button", { name: "Place page" }));

    await waitFor(() => expect(mocks.api.updateItem).toHaveBeenCalledWith("b1", "p1", { copyNumber: "CC-001", pageNumber: 2 }));
  });

  it("shows the copy a typed number matches and will not match one that cannot be recalled or does not exist", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([
      item({ id: "i2", itemNo: 1, fileName: "blurry.pdf", matchStatus: "UNMATCHED", qrStatus: "NOT_FOUND", copy: null, matchSource: null }),
    ]));
    mocks.api.lookupCopy.mockImplementation((_batch: string, number: string) => {
      if (number === "CC-009") {
        return Promise.resolve({ copy: { id: "c9", number, documentNumber: "SOP.0009", status: "Obsoleted" }, problem: "Controlled copy CC-009 was already recalled." });
      }
      return Promise.resolve({ copy: null, problem: `No controlled copy has the number "${number}".` });
    });
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("blurry.pdf")]);
    fireEvent.click(await screen.findByRole("button", { name: "Match by number" }));
    expect(screen.getByRole("button", { name: "Match" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Controlled copy number"), { target: { value: "CC-009" } });
    expect(await screen.findByText(/already recalled/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Match" })).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Controlled copy number"), { target: { value: "NOPE" } });
    expect(await screen.findByText(/No controlled copy has the number "NOPE"/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Match" })).toBeDisabled();
    expect(mocks.api.updateItem).not.toHaveBeenCalled();
  });

  it("shows which pages of a copy a split item holds", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([
      item({ id: "g1", itemNo: 1, fileName: "pile - CC-001.pdf", pageNumbers: "1,2,3", expectedPages: 3, sourceFileName: "pile.pdf", sourcePages: "pages 3, 1, 5 of pile.pdf" }),
    ]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("pile.pdf")]);

    expect(await screen.findByText(/Pages 1, 2, 3 of 3/)).toBeInTheDocument();
  });

  it("sets a scan of a read-only copy apart and removes it with one click, leaving the others to be recalled", async () => {
    const readOnly = item({
      id: "r1", itemNo: 2, fileName: "read.pdf", matchStatus: "BLOCKED", readAndComply: true,
      matchMessage: "Controlled copy CC-002 is for reading only (Read and comply) and is not recalled by scan.",
      copy: { id: "c2", number: "CC-002", documentNumber: "SOP.QA.0008", documentTitle: "Gowning SOP", revisionNumber: "1.0.0", recipientName: "Lan Tran", status: "Distributed" },
    });
    const written = item({ id: "w1", itemNo: 1, fileName: "written.pdf" });
    mocks.api.createDraft.mockResolvedValue(batchOf([written, readOnly]));
    mocks.api.updateItem.mockResolvedValue(batchOf([written, { ...readOnly, excluded: true }]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("written.pdf"), pdf("read.pdf")]);

    expect(await screen.findByText(/scan is of copies issued for reading only/)).toBeInTheDocument();
    expect(screen.queryByText(/need attention/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Recall 1 controlled copy/i })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Remove read.pdf" }));

    await waitFor(() => expect(mocks.api.updateItem).toHaveBeenCalledWith("b1", "r1", { excluded: true }));
    expect(await screen.findByText("Removed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Recall 1 controlled copy/i })).toBeEnabled();
  });

  it("opens a scan in the preview modal", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("scan-1.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: "Preview scan-1.pdf" }));

    expect(screen.getByText("previewing scan-1.pdf")).toBeInTheDocument();
    fireEvent.click(screen.getByText("load"));
    expect(mocks.api.fetchItemFile).toHaveBeenCalledWith("b1", "i1");
    fireEvent.click(screen.getByText("close preview"));
    expect(screen.queryByText("previewing scan-1.pdf")).toBeNull();
    // It can be opened again after being closed.
    fireEvent.click(screen.getByRole("button", { name: "Preview scan-1.pdf" }));
    expect(screen.getByText("previewing scan-1.pdf")).toBeInTheDocument();
  });

  it("will not go on to the signature until the DCO confirms the paper was physically checked", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("scan-1.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: /Recall 1 controlled copy/i }, { timeout: 3000 }));

    const proceed = screen.getByRole("button", { name: "Continue to Sign" });
    expect(proceed).toBeDisabled();
    expect(screen.queryByRole("dialog", { name: "signature" })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(proceed).toBeEnabled();
    expect(mocks.api.commit).not.toHaveBeenCalled();
  });

  it("recalls the reviewed list with one signature and shows the outcome", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 }), item({ id: "i2", itemNo: 2, fileName: "b.pdf",
      copy: { id: "c2", number: "CC-002", recipientName: "Minh Le" } })]));
    mocks.api.commit.mockResolvedValue(batchOf([
      item({ id: "i1", itemNo: 1, outcome: "RECALLED", outcomeMessage: "Recalled; scan filed as EXEC-1" }),
      item({ id: "i2", itemNo: 2, fileName: "b.pdf", outcome: "RECALLED", outcomeMessage: "Recalled; scan filed as EXEC-2" }),
    ], { status: "COMMITTED", committedByName: "Dco User" }));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("a.pdf"), pdf("b.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: /Recall 2 controlled copies/i }, { timeout: 3000 }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Sign" }));
    expect(screen.getByText("signing RCB-2026-00001")).toBeInTheDocument();
    fireEvent.click(screen.getByText("sign"));

    await waitFor(() => expect(mocks.api.commit).toHaveBeenCalledTimes(1));
    expect(mocks.api.commit).toHaveBeenCalledWith("b1", { reason: "Annual SOP refresh", receivedAt: undefined, signatureToken: "sig-token" });
    expect(await screen.findByText("Committed")).toBeInTheDocument();
    expect(screen.getAllByText("Recalled")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Open Records" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Recall 2 controlled copies/i })).toBeNull();
  });

  it("sends the date the paper was received when it is not today", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })]));
    mocks.api.commit.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1, outcome: "RECALLED" })], { status: "COMMITTED" }));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("a.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: /Recall 1 controlled copy/i }, { timeout: 3000 }));
    // Pick the 1st of the previous month in the date picker (dd/MM/yyyy on screen, an ISO date in the request).
    const now = new Date();
    const target = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const pad = (n: number) => String(n).padStart(2, "0");
    const todayText = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
    fireEvent.click(screen.getByText(todayText));
    fireEvent.click(await screen.findByRole("button", { name: "Previous month" }));
    fireEvent.click(await screen.findByRole("button", { name: `01/${pad(target.getMonth() + 1)}/${target.getFullYear()}` }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Sign" }));
    fireEvent.click(screen.getByText("sign"));

    await waitFor(() => expect(mocks.api.commit).toHaveBeenCalledWith("b1", expect.objectContaining({ receivedAt: `${target.getFullYear()}-${pad(target.getMonth() + 1)}-01` })));
  });

  it("reloads the batch when the recall is refused, so the DCO sees which scans are no longer ready", async () => {
    const refused = new Error("Nothing was recalled. Fix or exclude these scans first: Scan 1");
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })]));
    mocks.api.commit.mockRejectedValue(refused);
    mocks.api.getBatch.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1, matchStatus: "BLOCKED", matchMessage: "Controlled copy CC-001 was already recalled." })]));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("a.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: /Recall 1 controlled copy/i }, { timeout: 3000 }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Continue to Sign" }));
    fireEvent.click(screen.getByText("sign"));

    await waitFor(() => expect(mocks.api.getBatch).toHaveBeenCalledWith("b1"));
    expect(mocks.signError).toBe(refused);
    expect(await screen.findByText(/already recalled/)).toBeInTheDocument();
    expect(screen.queryByText("Committed")).toBeNull();
  });

  it("discards a draft only after confirmation, recalling nothing", async () => {
    mocks.api.createDraft.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })]));
    mocks.api.discard.mockResolvedValue(batchOf([], { status: "DISCARDED" }));
    render(<ControlledCopyRecallScanView />);
    await upload([pdf("a.pdf")]);

    fireEvent.click(await screen.findByRole("button", { name: "Discard Draft" }));
    expect(mocks.api.discard).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Discard draft/i }));

    await waitFor(() => expect(mocks.api.discard).toHaveBeenCalledWith("b1"));
    expect(mocks.api.commit).not.toHaveBeenCalled();
    expect(await screen.findByText(/Upload scans of returned paper copies/)).toBeInTheDocument();
  });

  it("offers to resume an open draft", async () => {
    mocks.api.listMyDrafts.mockResolvedValue([{ id: "b9", batchNumber: "RCB-2026-00009", status: "DRAFT", totalItems: 3, createdAt: "2026-10-05T08:00:00Z" }]);
    mocks.api.getBatch.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })], { id: "b9", batchNumber: "RCB-2026-00009" }));
    render(<ControlledCopyRecallScanView />);

    fireEvent.click(await screen.findByRole("button", { name: "Resume" }));

    await waitFor(() => expect(mocks.api.getBatch).toHaveBeenCalledWith("b9"));
    expect(await screen.findByText("RCB-2026-00009")).toBeInTheDocument();
  });

  it("adds scans to an open draft in a dialog: choose them, read the codes there, and the dialog closes when they are in", async () => {
    mocks.api.listMyDrafts.mockResolvedValue([{ id: "b9", batchNumber: "RCB-2026-00009", status: "DRAFT", totalItems: 1, createdAt: "2026-10-05T08:00:00Z" }]);
    const opened = batchOf([item({ id: "i1", itemNo: 1 })], { id: "b9", batchNumber: "RCB-2026-00009" });
    mocks.api.getBatch.mockResolvedValue(opened);
    mocks.api.addFiles.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 }), item({ id: "i2", itemNo: 2, fileName: "more.pdf" })], { id: "b9", batchNumber: "RCB-2026-00009" }));
    render(<ControlledCopyRecallScanView />);
    fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
    await screen.findByText("RCB-2026-00009");

    // nothing is chosen from the page itself: the button opens the dialog
    expect(screen.queryByTestId("recall-scan-add-input")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add More Scans" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Add More Scans")).toBeInTheDocument();
    expect(within(dialog).getByText(/Choose up to 49 scans/)).toBeInTheDocument();
    expect(mocks.api.addFiles).not.toHaveBeenCalled();

    const files = [pdf("more.pdf")];
    fireEvent.change(within(dialog).getByTestId("recall-scan-add-input"), { target: { files } });
    fireEvent.click(await within(dialog).findByRole("button", { name: /Read codes and review/i }));

    await waitFor(() => expect(mocks.api.addFiles).toHaveBeenCalledWith("b9", files, expect.any(Function), expect.any(String)));
    // the scan panel is in the dialog while the codes are read
    expect(within(screen.getByRole("dialog")).getByRole("progressbar", { name: "Upload progress" })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull(), { timeout: 4000 });
    expect(await screen.findByText("more.pdf")).toBeInTheDocument();
  });

  it("does not let the Add More Scans dialog be closed while its files are being sent, and keeps what was not sent when it fails", async () => {
    mocks.api.listMyDrafts.mockResolvedValue([{ id: "b9", batchNumber: "RCB-2026-00009", status: "DRAFT", totalItems: 1, createdAt: "2026-10-05T08:00:00Z" }]);
    mocks.api.getBatch.mockResolvedValue(batchOf([item({ id: "i1", itemNo: 1 })], { id: "b9", batchNumber: "RCB-2026-00009" }));
    let fail: (error: Error) => void = () => undefined;
    mocks.api.addFiles.mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
    render(<ControlledCopyRecallScanView />);
    fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
    await screen.findByText("RCB-2026-00009");
    fireEvent.click(screen.getByRole("button", { name: "Add More Scans" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByTestId("recall-scan-add-input"), { target: { files: [pdf("x.pdf")] } });
    fireEvent.click(await within(dialog).findByRole("button", { name: /Read codes and review/i }));
    await within(dialog).findByRole("progressbar", { name: "Upload progress" });

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    fail(new Error("scanner down"));
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ type: "error" })));
    // the dialog stays, with the file that was not sent, so it can be tried again
    expect(within(screen.getByRole("dialog")).getByText("x.pdf")).toBeInTheDocument();
  });

  it("reports an upload the server refuses", async () => {
    mocks.api.createDraft.mockRejectedValue(new Error("Request failed"));
    render(<ControlledCopyRecallScanView />);

    await upload([pdf("a.pdf")]);

    await waitFor(() => expect(mocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ type: "error" })));
    expect(screen.getByText(/Upload scans of returned paper copies/)).toBeInTheDocument();
  });
});
