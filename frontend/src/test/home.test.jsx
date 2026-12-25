import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "../App.jsx";
import { AuthProvider } from "../auth.jsx";
import { I18nProvider } from "../i18n.jsx";

const json = (status, body) => ({ ok: status < 400, status, statusText: "x", text: async () => JSON.stringify(body) });

it("shows the projects and keeps the user's own to-do list", async () => {
  sessionStorage.setItem("traqs.token", "t");
  let todos = [];
  global.fetch = vi.fn(async (url, opts = {}) => {
    if (url === "/api/v1/auth/me") return json(200, { id: 2, username: "ali", memberships: [{ project_id: 1, role: "author" }] });
    if (url === "/api/v1/projects") return json(200, [{ id: 1, name: "Alpha", description: "" }]);
    if (url === "/api/v1/home") return json(200, { projects: [{ id: 1, name: "Alpha", modules: 2, requirements: 4, validated: 1, updated_at: null }], levels: { UR: 2, SR: 1, SW: 1 }, activity: [], approvals: [] });
    if (url === "/api/v1/todos" && opts.method === "POST") { todos = [{ id: 5, title: JSON.parse(opts.body).title, done: false }]; return json(201, todos); }
    if (url === "/api/v1/todos/5") { todos = [{ ...todos[0], done: true }]; return json(200, todos); }
    return json(200, []);
  });
  render(<MemoryRouter initialEntries={["/"]}><I18nProvider><AuthProvider><App /></AuthProvider></I18nProvider></MemoryRouter>);
  expect(await screen.findByRole("progressbar", { name: "Alpha" })).toHaveAttribute("aria-valuenow", "25");
  await userEvent.type(screen.getByLabelText("Add a new task…"), "Write the report");
  await userEvent.click(screen.getByRole("button", { name: "Add" }));
  await userEvent.click(await screen.findByRole("checkbox", { name: "Write the report" }));
  expect(await screen.findByRole("checkbox", { name: "Write the report" })).toBeChecked();
});

it("searches the project list once there are many projects", async () => {
  sessionStorage.setItem("traqs.token", "t");
  const projects = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Project ${i + 1}`, description: "" }));
  global.fetch = vi.fn(async (url) => {
    if (url === "/api/v1/auth/me") return json(200, { id: 2, username: "ali", memberships: [] });
    if (url === "/api/v1/projects") return json(200, projects);
    return json(200, []);
  });
  render(<MemoryRouter initialEntries={["/"]}><I18nProvider><AuthProvider><App /></AuthProvider></I18nProvider></MemoryRouter>);
  await userEvent.type(await screen.findByRole("searchbox", { name: "Search projects…" }), "ct 17");
  expect(screen.getByRole("link", { name: "Project 17" })).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Project 2" })).not.toBeInTheDocument();
});
