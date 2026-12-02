import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { I18nProvider } from "../i18n.jsx";
import { StatusBadge } from "../validation.jsx";

const show = (obj) => render(<I18nProvider initialLang="en"><StatusBadge obj={obj} /></I18nProvider>);

describe("StatusBadge", () => {
  it("shows who validated and when only after a click", () => {
    show({ validation_status: "validated", validated_by: "Ayse", validated_at: "2026-12-02T14:30:00.000Z" });
    expect(screen.queryByText(/Ayse/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Validated" }));
    expect(screen.getByRole("status").textContent).toMatch(/Ayse/);
  });
  it("is plain text when nobody reviewed it", () => {
    show({ validation_status: "not_reviewed", validated_by: null, validated_at: null });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("Not reviewed")).toBeTruthy();
  });
});
