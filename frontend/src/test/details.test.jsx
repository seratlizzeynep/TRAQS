import { render, screen, within, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CriteriaCard, TagsRow } from "../details/DetailCards.jsx";
import { MindMapView } from "../details/MindMap.jsx";
import { I18nProvider } from "../i18n.jsx";

const json = (status, body) => ({ ok: status < 400, status, statusText: "x", text: async () => JSON.stringify(body) });
const wrap = (node) => render(<MemoryRouter><I18nProvider>{node}</I18nProvider></MemoryRouter>);
const details = { rationale: "", criteria: [{ text: "Stops", done: false }], tags: ["safety"], attachments: [] };
afterEach(cleanup);

describe("requirement details", () => {
  it("ticks and adds acceptance criteria, and removes a tag", async () => {
    const sent = [];
    global.fetch = vi.fn(async (_url, opts) => { sent.push(JSON.parse(opts.body)); return json(200, details); });
    wrap(<><CriteriaCard objectId={1} details={details} writable onChange={() => {}} /><TagsRow objectId={1} details={details} writable onChange={() => {}} /></>);
    await userEvent.click(screen.getByRole("checkbox", { name: "Stops" }));
    await userEvent.type(screen.getByRole("textbox", { name: "New criterion" }), "Warns{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Remove: safety" }));
    await waitFor(() => expect(sent).toHaveLength(3));
    expect(sent).toEqual([
      { criteria: [{ text: "Stops", done: true }] },
      { criteria: [{ text: "Stops", done: false }, { text: "Warns", done: false }] },
      { tags: [] },
    ]);
  });

  it("draws what is above and below, and cuts a cycle", async () => {
    const node = (id, extra) => ({ id, display_id: `REQ-${id}`, heading: `H${id}`, level: "SR", ...extra });
    global.fetch = vi.fn(async () => json(200, {
      1: { parents: [], children: [node(2)] },
      2: { parents: [node(1)], children: [node(3, { suspect: true })] },
      3: { parents: [node(2)], children: [node(2)] },
    }));
    wrap(<MindMapView projectId="1" object={node(2)} />);
    const map = await screen.findByRole("group", { name: "Mind map" });
    expect(within(map).getAllByRole("link").map((a) => a.querySelector("b").textContent)).toEqual(["REQ-1", "REQ-3"]);
    expect(within(map).getByText("suspect")).toBeTruthy();
  });
});
