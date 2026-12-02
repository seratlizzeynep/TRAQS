import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n.jsx";
import { StatusBadge } from "../validation.jsx";

const show = (obj) => render(<I18nProvider initialLang="en"><StatusBadge obj={obj} /></I18nProvider>);

describe("StatusBadge", () => {
  it("shows who validated and when only after a click", () => {
    show({ validation_status: "validated", validated_by: "Ayse", validated_at: "2026-12-02T14:30:00.000Z" });
    expect(screen.queryByText(/Ayse/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Validated(1)" }));
    expect(screen.getByRole("status").textContent).toMatch(/Ayse/);
  });
  it("is plain text when nobody reviewed it", () => {
    show({ validation_status: "not_reviewed", validated_by: null, validated_at: null });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Not reviewed")).toBeTruthy();
  });
});

describe("StatusBadge with approvers", () => {
  it("lists every approver with their decision after a click", () => {
    show({
      validation_status: "not_reviewed", validated_by: null, validated_at: null,
      approvals: [
        { user_id: 1, username: "ayse", vote: "validated", voted_at: "2026-12-02T14:30:00.000Z" },
        { user_id: 2, username: "mehmet", vote: "not_reviewed", voted_at: null },
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Not reviewed" }));
    const text = screen.getByRole("status").textContent;
    expect(text).toMatch(/ayse: Validated/);
    expect(text).toMatch(/mehmet: waiting/);
  });
});

describe("StatusBadge count", () => {
  it("shows the number of people who validated next to Validated", () => {
    show({
      validation_status: "validated", validated_by: "mehmet", validated_at: "2026-12-02T15:00:00.000Z",
      approvals: [
        { user_id: 1, username: "ayse", vote: "validated", voted_at: "2026-12-02T14:30:00.000Z" },
        { user_id: 2, username: "mehmet", vote: "validated", voted_at: "2026-12-02T15:00:00.000Z" },
      ],
    });
    expect(screen.getByRole("button", { name: "Validated(2)" })).toBeTruthy();
  });
});
