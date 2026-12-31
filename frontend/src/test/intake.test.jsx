import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n.jsx";
import Intake, { marked } from "../pages/Intake.jsx";

const state = vi.hoisted(() => ({ user: null, get: null, post: null, del: null, patch: null }));
vi.mock("../api.js", () => ({ get: (p) => state.get(p), post: (p, b) => state.post(p, b), patch: (p, b) => state.patch(p, b), del: (p) => state.del(p) }));
vi.mock("../auth.jsx", () => ({ useAuth: () => ({ user: state.user }) }));

const show = () =>
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={["/projects/1/intake"]}>
        <Routes><Route path="/projects/:projectId/intake" element={<Intake />} /></Routes>
      </MemoryRouter>
    </I18nProvider>
  );
const spec = () => new File(["The pump shall alarm."], "spec.txt", { type: "text/plain" });
const run = (over) => ({ id: 7, filename: "spec.txt", status: "done", progress: 100, error: null, result: { mode: "auto", text: "", drafts: [] }, ...over });
const modules = (p) =>
  p === "/projects/1/modules" ? [{ id: 3, name: "Main" }] : p === "/modules/3/objects?flat=true" ? [{ text: "The pump shall log doses." }] : null;

describe("document intake screen", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("traqs.lang", "en");
    state.user = { is_admin: true };
    state.get = async (p) => modules(p) ?? [];
    state.patch = async () => ({});
  });

  it("takes a dropped file and adds only the ticked drafts to the chosen module", async () => {
    const sent = [];
    const drafts = [
      { heading: "Alarm", text: "The pump shall alarm.", level: "SR", confidence: 0.82, source: "It must alarm." },
      { heading: "Log", text: "the pump shall log doses", level: "UR", confidence: 0.3 },
    ];
    state.post = async (path, body) => { sent.push([path, body]); return path.endsWith("intake") ? run({ status: "running", progress: 0, result: null }) : {}; };
    state.get = async (p) => modules(p) ?? (p === "/projects/1/intake" ? [] : run({ result: { mode: "auto", text: "Notes. It must alarm.", model: "m", drafts } }));
    show();
    fireEvent.drop(screen.getByText("Drag your document here"), { dataTransfer: { files: [spec()] } });
    await userEvent.click(screen.getByRole("button", { name: "Draft requirements" }));
    expect(screen.getByRole("status")).toHaveTextContent("Reading spec.txt");
    expect(await screen.findByText("82 %", {}, { timeout: 3000 })).toBeTruthy();
    expect(document.querySelector("mark").textContent).toBe("It must alarm.");
    expect(screen.getByRole("button", { name: "Add 0 to the project" }).disabled).toBe(true);
    expect(await screen.findByText("already in project")).toBeTruthy();
    await userEvent.click(screen.getByRole("checkbox", { name: "Select all" })); // leaves out the one the project has
    await userEvent.click(screen.getByRole("button", { name: "Add 1 to the project" }));
    expect(await screen.findByText("Added: 1.")).toBeTruthy();
    expect(sent).toEqual([
      ["/projects/1/intake", { filename: "spec.txt", content: btoa("The pump shall alarm."), mode: "auto" }],
      ["/modules/3/objects", { heading: "Alarm", text: "The pump shall alarm.", attributes: { level: "SR" }, intake_id: 7 }],
    ]);
  });

  it("lets the reader mark a passage and add it by hand", async () => {
    let sent;
    state.post = async (path, body) => {
      if (path.endsWith("intake")) return run({ result: { mode: "manual", text: "It must alarm.", drafts: [] } });
      sent = body;
      return {};
    };
    show();
    await userEvent.upload(screen.getByLabelText("Document"), spec());
    await userEvent.click(screen.getByRole("radio", { name: "Choose by hand" }));
    await userEvent.click(screen.getByRole("button", { name: "Open document" }));
    const text = await screen.findByText("It must alarm.");
    window.getSelection().selectAllChildren(text);
    await userEvent.click(screen.getByRole("button", { name: "Add selected text" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add 1 to the project" }));
    expect(sent).toEqual({ heading: "It must alarm.", text: "It must alarm.", attributes: {}, intake_id: 7 });
  });

  it("says when the model is unavailable and when nothing could be read", async () => {
    state.post = async () => run({ status: "failed", error: "model unavailable", result: null });
    const first = show();
    await userEvent.upload(screen.getByLabelText("Document"), spec());
    await userEvent.click(screen.getByRole("button", { name: "Draft requirements" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("model is unavailable");
    first.unmount();
    state.post = async () => run({ result: { reason: "scanned", drafts: [] } });
    show();
    await userEvent.upload(screen.getByLabelText("Document"), spec());
    await userEvent.click(screen.getByRole("button", { name: "Draft requirements" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("scanned");
  });

  it("lists the documents, renames and deletes one", async () => {
    const calls = [];
    let all = [{ id: 7, name: "Pump", filename: "spec.txt", status: "done", total: 4, added: 1, created_at: "2026-12-30T00:00:00Z" }];
    state.get = async (p) => modules(p) ?? (p === "/projects/1/intake" ? all : run({ name: "Pump", items: [{ heading: "Saved", text: "kept work", level: "SR", picked: true }] }));
    state.patch = async (p, b) => { calls.push([p, b]); return {}; };
    state.del = async (p) => { calls.push([p]); all = []; };
    show();
    expect(await screen.findByText("1/4")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "More actions: Pump" }));
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    const box = screen.getByRole("textbox", { name: "Name" });
    await userEvent.clear(box);
    await userEvent.type(box, "Pump v2");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.click(screen.getByRole("button", { name: "More actions: Pump" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("No document yet. Upload one above.")).toBeTruthy();
    expect(calls).toEqual([["/intake/7", { name: "Pump v2" }], ["/intake/7"]]);
  });

  it("opens a document with the saved work and saves changes", async () => {
    const calls = [];
    state.get = async (p) => modules(p) ?? (p === "/projects/1/intake" ? [{ id: 7, name: "Pump", filename: "spec.txt", status: "done", total: 1, added: 0, created_at: "2026-12-30T00:00:00Z" }]
      : run({ name: "Pump", items: [{ heading: "Saved", text: "kept work", level: "SR", picked: true }] }));
    state.patch = async (p, b) => { calls.push(b.items[0].heading); return {}; };
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Open" }));
    const heading = await screen.findByDisplayValue("Saved");
    expect(screen.getByRole("button", { name: "Save draft" }).disabled).toBe(true);
    await userEvent.type(heading, "!");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("✓ saved")).toBeTruthy();
    expect(calls).toEqual(["Saved!"]);
    await userEvent.click(screen.getByRole("button", { name: "My documents" }));
    expect(await screen.findByRole("button", { name: "Open" })).toBeTruthy();
  });

  it("is closed to a role that may not write", () => {
    state.user = { is_admin: false, memberships: [{ project_id: 1, role: "viewer" }] };
    show();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Draft requirements" })).toBeNull();
  });

  it("marks only the quotes it finds, without overlaps", () => {
    const parts = marked("a bb c", [{ source: "bb", confidence: 0.9 }, { source: "b c", confidence: 0.9 }, { source: "zz", confidence: 1 }]);
    expect(parts).toEqual([{ text: "a " }, { text: "bb", tone: "green", key: 0 }, { text: " c" }]);
  });
});
