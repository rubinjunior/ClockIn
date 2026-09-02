import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { ReportEntryPicker, type ReportEditableEntry } from "@/components/reports/report-entry-picker";

vi.mock("@/components/entries/entry-editor", () => ({
  EntryEditorTrigger: ({ ariaLabel, labelOverride, onBeforeOpen }: { ariaLabel: string; labelOverride?: ReactNode; onBeforeOpen?: () => void }) => (
    <button type="button" aria-label={ariaLabel} onClick={onBeforeOpen}>{labelOverride ?? "עיפרון"}</button>
  ),
}));

afterEach(cleanup);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

function entry(id: string, startTime: string, endTime: string): ReportEditableEntry {
  return {
    id,
    startTime,
    endTime,
    duration: "01:00",
    category: "עבודה מהבית",
    note: "פגישת צוות",
    editable: { id, clockInLocal: `2026-09-01T${startTime}`, clockOutLocal: `2026-09-01T${endTime}`, categoryId: null, note: "פגישת צוות" },
  };
}

describe("ReportEntryPicker", () => {
  it("opens the only report directly without a chooser", () => {
    render(<ReportEntryPicker entries={[entry("one", "09:00", "10:00")]} dateLabel="יום שלישי, 1.9" />);
    expect(screen.getByRole("button", { name: "עריכת דיווח 09:00" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /בחירת דיווח לעריכה/ })).not.toBeInTheDocument();
  });

  it("shows one day-level pencil and lets the user choose between multiple reports", () => {
    render(<ReportEntryPicker entries={[entry("one", "09:00", "10:00"), entry("two", "11:30", "12:30")]} dateLabel="יום שלישי, 1.9" />);
    fireEvent.click(screen.getByRole("button", { name: "בחירת דיווח לעריכה יום שלישי, 1.9" }));

    expect(screen.getByRole("heading", { name: "בחירת דיווח לעריכה" })).toBeVisible();
    expect(screen.getByText("09:00–10:00")).toBeVisible();
    expect(screen.getByText("11:30–12:30")).toBeVisible();
    expect(screen.getAllByRole("button", { name: /^עריכת דיווח \d/ })).toHaveLength(2);
  });
});
