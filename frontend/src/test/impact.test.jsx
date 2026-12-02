import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n.jsx";
import ImpactCard from "../ImpactCard.jsx";

const json = (status, body) => ({ ok: status < 400, status, statusText: "x", text: async () => JSON.stringify(body) });
const mount = (body) => {
  global.fetch = vi.fn(async () => json(200, body));
  render(<MemoryRouter><I18nProvider initialLang="en"><ImpactCard objectId={5} /></I18nProvider></MemoryRouter>);
};

describe("ImpactCard", () => {
  it("lists the affected items with type, status and suspect marks", async () => {
    mount({
      total: 2, by_level: { SR: 1, TC: 1 },
      items: [
        { id: 6, display_id: "REQ-0006", heading: "Battery life", level: "SR", depth: 1, status: "validated", suspect: true },
        { id: 7, display_id: "REQ-0007", heading: "Battery test", level: "TC", depth: 2, status: "not_reviewed", suspect: false },
      ],
    });
    expect(await screen.findByText("Battery life")).toBeTruthy();
    expect(global.fetch.mock.calls[0][0]).toBe("/api/v1/objects/5/impact");
    const rows = screen.getAllByRole("row");
    expect(within(rows[1]).getByText("SR")).toBeTruthy();
    expect(within(rows[1]).getByText("Validated")).toBeTruthy();
    expect(within(rows[1]).getByText("suspect link")).toBeTruthy();
    expect(within(rows[2]).getByText("Not reviewed")).toBeTruthy();
    expect(screen.getByText("SR · 1")).toBeTruthy();
  });
  it("says so when nothing is affected", async () => {
    mount({ total: 0, by_level: {}, items: [] });
    await waitFor(() => expect(screen.getByText(/Nothing below this object/)).toBeTruthy());
  });
});
