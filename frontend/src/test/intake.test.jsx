import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n.jsx";
import Intake from "../pages/Intake.jsx";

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
const upload = async () => {
  await userEvent.upload(screen.getByLabelText("Document"), new File(["The pump shall alarm."], "spec.txt", { type: "text/plain" }));
  await userEvent.click(screen.getByRole("button", { name: "Draft requirements" }));
};
const run = (over) => ({ id: 7, filename: "spec.txt", status: "done", progress: 100, error: null, result: { drafts: [] }, ...over });

describe("document intake screen", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("traqs.lang", "en");
    state.user = { is_admin: true };
    state.get = async () => [];
  });

  it("uploads the file, follows the progress and lists the drafts with their confidence", async () => {
    let sent;
    state.post = async (path, body) => { sent = [path, body]; return run({ status: "running", progress: 0, result: null }); };
    state.get = async (p) =>
      p === "/projects/1/intake" ? [] : run({ result: { model: "m", drafts: [{ heading: "Alarm", text: "The pump shall alarm.", level: "SR", confidence: 0.82 }] } });
    show();
    await upload();
    expect(screen.getByRole("status")).toHaveTextContent("Reading spec.txt");
    expect(await screen.findByText("82 %", {}, { timeout: 3000 })).toBeTruthy();
    expect(sent).toEqual(["/projects/1/intake", { filename: "spec.txt", content: btoa("The pump shall alarm.") }]);
  });

  it("says when the model is unavailable and when nothing could be read", async () => {
    state.post = async () => run({ status: "failed", error: "model unavailable", result: null });
    const first = show();
    await upload();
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
});
