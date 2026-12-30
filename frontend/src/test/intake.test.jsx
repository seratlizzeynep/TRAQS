import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n.jsx";
import Intake, { marked } from "../pages/Intake.jsx";

const state = vi.hoisted(() => ({ user: null, get: null, post: null }));
vi.mock("../api.js", () => ({ get: (p) => state.get(p), post: (p, b) => state.post(p, b) }));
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
const modules = (p) => (p === "/projects/1/modules" ? [{ id: 3, name: "Main" }] : null);

describe("document intake screen", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("traqs.lang", "en");
    state.user = { is_admin: true };
    state.get = async (p) => modules(p) ?? [];
  });

  it("takes a dropped file and adds only the ticked drafts to the chosen module", async () => {
    const sent = [];
    const drafts = [
      { heading: "Alarm", text: "The pump shall alarm.", level: "SR", confidence: 0.82, source: "It must alarm." },
      { heading: "Easy", text: "The pump shall be easy.", level: "UR", confidence: 0.3 },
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
    await userEvent.click(screen.getByRole("checkbox", { name: "Choose: Alarm" }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1 to the project" }));
    expect(await screen.findByText("Added: 1.")).toBeTruthy();
    expect(sent).toEqual([
      ["/projects/1/intake", { filename: "spec.txt", content: btoa("The pump shall alarm."), mode: "auto" }],
      ["/modules/3/objects", { heading: "Alarm", text: "The pump shall alarm.", attributes: { level: "SR" } }],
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
    expect(screen.queryByRole("button", { name: "Add selected text" })).toBeNull();
    window.getSelection().selectAllChildren(text);
    fireEvent.mouseUp(text);
    await userEvent.click(screen.getByRole("button", { name: "Add selected text" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add 1 to the project" }));
    expect(sent).toEqual({ heading: "It must alarm.", text: "It must alarm.", attributes: {} });
  });

  it("says when the model is unavailable and when nothing could be read", async () => {
    state.post = async () => run({ status: "failed", error: "model unavailable", result: null });
    const first = show();
    await userEvent.upload(screen.getByLabelText("Document"), spec());
    await userEvent.click(screen.getByRole("button", { name: "Draft requirements" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("model is unavailable");
    first.unmount();
    state.get = async (p) => (p === "/projects/1/intake" ? [{ id: 7 }] : run({ result: { reason: "scanned", drafts: [] } }));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("scanned");
  });

  it("is closed to a role that may not write", () => {
    state.user = { is_admin: false, memberships: [{ project_id: 1, role: "viewer" }] };
    show();
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Draft requirements" })).toBeNull();
  });

  it("marks only the quotes it finds, without overlaps", () => {
    const parts = marked("a bb c", [{ source: "bb", confidence: 0.9 }, { source: "b c", confidence: 0.9 }, { source: "zz", confidence: 1 }]);
    expect(parts).toEqual([{ text: "a " }, { text: "bb", tone: "green" }, { text: " c" }]);
  });
});
