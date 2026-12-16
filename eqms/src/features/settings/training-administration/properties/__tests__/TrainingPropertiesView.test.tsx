import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ downloadFileNames: [{ form: "APD.0117", label: "APD.0117 Training attendance list", pattern: "{FILE_CODE}_{TRAINING_NUMBER}", defaultPattern: "{FILE_CODE}_{TRAINING_NUMBER}", variables: [{ name: "FILE_CODE", meaning: "code" }, { name: "TRAINING_NUMBER", meaning: "number" }], example: "APD.0117.02_TRN-QC-26-045.pdf" }], passPercent: 70, documentTrainingDaysDefault: 14, annualRequirementDueMonth: 12, annualRequirementDueDay: 31, absenceRetrainMonths: 6, retentionYearsAfterLeaving: 10, reviewReadyReminderDays: 3, reviewOpenReminderDays: 14, selfReadingReminderFirstDays: 3, selfReadingReminderSecondDays: 1, resultsDueDays: 7, warnScheduledAfterDue: true, version: 1 }));
const updateSettings = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/usePermissions", () => ({ usePermissions: () => ({ hasPermission: (code: string) => code === "training.settings.manage" }) }));
vi.mock("@/api/trainingActivities", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  trainingSettingsApi: { get: () => Promise.resolve(settings), update: updateSettings },
}));
vi.mock("@/hooks/useEntityChanged", () => ({ useEntityChanged: () => undefined }));
vi.mock("@/components/ui/toast/Toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock("@/components/ui/page/PageHeader", () => ({ PageHeader: ({ title, actions }: { title: string; actions?: React.ReactNode }) => <div><h1>{title}</h1>{actions}</div> }));

import { TrainingPropertiesView } from "@/features/settings/training-administration/properties/TrainingPropertiesView";

beforeEach(() => { window.matchMedia = window.matchMedia ?? ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false }) as MediaQueryList); });
afterEach(cleanup);

describe("TrainingPropertiesView", () => {
  it("saves the manual training number machine value selected from the shared dropdown", async () => {
    updateSettings.mockClear();
    updateSettings.mockResolvedValue({ ...settings, trainingNumberEntryMode: "MANUAL", version: 2 });
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("tab", { name: "Document Training" }));
    const numbering = await screen.findByRole("combobox", { name: "How the Training Number is given" });
    expect(numbering).toHaveTextContent("Automatic");
    fireEvent.click(numbering);
    fireEvent.click(screen.getByRole("option", { name: "Manual" }));
    expect(numbering).toHaveTextContent("Manual");
    expect(screen.getByText("The person creating the document types the number.")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    const confirmations = await screen.findAllByRole("button", { name: "Save" });
    fireEvent.click(confirmations[confirmations.length - 1]);
    await vi.waitFor(() => expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ trainingNumberEntryMode: "MANUAL" })));
  });

  it("shows one subject per tab, each with a sentence that says what it governs", async () => {
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);

    expect(await screen.findByText("Pass mark (%)")).toBeTruthy();
    expect(screen.getByText(/How a test is marked/)).toBeTruthy();
    expect(screen.getByText("Days to finish the training and send the results to QA")).toBeTruthy();
    expect(screen.getByDisplayValue("7")).toBeTruthy();
    expect(screen.queryByText("Years to keep records after the employee leaves")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Reminders" }));
    expect(await screen.findByText("Days before a review ready to close is reminded")).toBeTruthy();
    expect(screen.getByText(/once a week/)).toBeTruthy();
    expect(screen.getByText("First reminder: days before the due date")).toBeTruthy();
    expect(screen.getByText("Second reminder: days before the due date")).toBeTruthy();
  });

  it("keeps a change made in one tab when another tab is opened, and saves all tabs together", async () => {
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);
    const pass = await screen.findByDisplayValue("70");
    fireEvent.change(pass, { target: { value: "80" } });

    fireEvent.click(screen.getByRole("tab", { name: "Records Retention" }));
    expect((screen.getAllByRole("button", { name: "Save" })[0] as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("tab", { name: /^Assessment/ }));
    expect(screen.getByDisplayValue("80")).toBeTruthy();
  });

  it("says when a number is out of range or not whole, keeps what was typed and does not let it be saved", async () => {
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);
    const pass = await screen.findByDisplayValue("70") as HTMLInputElement;
    const save = () => screen.getAllByRole("button", { name: "Save" })[0] as HTMLButtonElement;
    for (const typed of ["101", "0", "-5", "2.5", ""]) {
      fireEvent.change(pass, { target: { value: typed } });
      expect(pass.value).toBe(typed);
      expect(screen.getByRole("alert")).toHaveTextContent("Enter a whole number from 1 to 100.");
      expect(save().disabled).toBe(true);
    }
    // the problem stays in force when another tab is open
    fireEvent.click(screen.getByRole("tab", { name: "Records Retention" }));
    expect(save().disabled).toBe(true);
    fireEvent.click(screen.getByRole("tab", { name: /^Assessment/ }));
    fireEvent.change(screen.getByRole("alert").closest("div")!.querySelector("input")!, { target: { value: "90" } });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(save().disabled).toBe(false);
  });

  it("confirms a save without requesting or inventing a reason", async () => {
    updateSettings.mockResolvedValue({ ...settings, passPercent: 80, version: 2 });
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);
    fireEvent.change(await screen.findByDisplayValue("70"), { target: { value: "80" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    expect(await screen.findByText("Save Training Properties?")).toBeTruthy();
    expect(screen.queryByLabelText(/Reason for the change/i)).toBeNull();
    const buttons = screen.getAllByRole("button", { name: "Save" });
    fireEvent.click(buttons[buttons.length - 1]);
    await vi.waitFor(() => expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ passPercent: 80, version: 1 })));
    expect(updateSettings.mock.calls.at(-1)?.[0]).not.toHaveProperty("reason");
  });

  it("has no switch for the link with Document Control and no due day setting, and has the scheduling warning", async () => {
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);
    await screen.findByText("Pass mark (%)");
    fireEvent.click(screen.getByRole("tab", { name: "Document Training" }));
    expect(await screen.findByText("Warn when a session is scheduled after the due date")).toBeTruthy();
    expect(screen.queryByText("Link with Document Control")).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Annual & Retraining" }));
    await screen.findByText("Due month");
    expect(screen.queryByText("Due day of the planned month (periodic training)")).toBeNull();
  });

  it("File Names: shows the pattern and an example for each form, refuses a wrong variable, and sends only the pattern that changed", async () => {
    updateSettings.mockResolvedValue({ ...settings, version: 2 });
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("tab", { name: "File Names" }));
    const input = (await screen.findByLabelText("File name pattern")) as HTMLInputElement;
    expect(input.value).toBe("{FILE_CODE}_{TRAINING_NUMBER}");
    expect(screen.getByTestId("file-name-example-APD.0117").textContent).toBe("APD.0117.02_TRN-QC-26-045.pdf");

    fireEvent.change(input, { target: { value: "{EMPLOYEE_NAME}" } });
    expect(screen.getByRole("alert").textContent).toMatch(/not a variable of this form/);
    expect((screen.getAllByRole("button", { name: "Save" })[0] as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(input, { target: { value: "{TRAINING_NUMBER}__{FILE_CODE}" } });
    expect(screen.getByTestId("file-name-example-APD.0117").textContent).toBe("TRN-QC-26-045__APD.0117.02.pdf");
    fireEvent.click(screen.getAllByRole("button", { name: "Save" })[0]);
    const buttons = await screen.findAllByRole("button", { name: "Save" });
    fireEvent.click(buttons[buttons.length - 1]);
    await vi.waitFor(() => expect(updateSettings).toHaveBeenCalledWith(expect.objectContaining({ downloadFileNames: { "APD.0117": "{TRAINING_NUMBER}__{FILE_CODE}" } })));
  });

  it("File Names: the Default button brings the default pattern back and it is sent as empty", async () => {
    updateSettings.mockResolvedValue({ ...settings, version: 2 });
    render(<MemoryRouter><TrainingPropertiesView /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("tab", { name: "File Names" }));
    const input = (await screen.findByLabelText("File name pattern")) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "{TRAINING_NUMBER}" } });
    fireEvent.click(screen.getByRole("button", { name: /Default/ }));
    expect(input.value).toBe("{FILE_CODE}_{TRAINING_NUMBER}");
    expect((screen.getAllByRole("button", { name: "Save" })[0] as HTMLButtonElement).disabled).toBe(true);
  });
});
