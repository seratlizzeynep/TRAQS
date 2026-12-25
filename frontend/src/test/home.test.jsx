import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "../App.jsx";
import { AuthProvider } from "../auth.jsx";
import { I18nProvider } from "../i18n.jsx";

const json = (status, body) => ({ ok: status < 400, status, statusText: "x", text: async () => JSON.stringify(body) });

it("lists what is assigned to the user per project and how much of it is validated", async () => {
  sessionStorage.setItem("traqs.token", "t");
  const object = (id, heading, extra) => ({ id, heading, display_id: `REQ-000${id}`, validation_status: "not_reviewed", approvals: [], ...extra });
  global.fetch = vi.fn(async (url) => {
    if (url === "/api/v1/auth/me") return json(200, { id: 2, username: "ali", memberships: [] });
    if (url === "/api/v1/projects") return json(200, [{ id: 1, name: "Alpha" }, { id: 2, name: "Beta" }]);
    if (url === "/api/v1/projects/1/modules") return json(200, [{ id: 7, assignees: [{ id: 2 }] }]);
    if (url === "/api/v1/projects/2/modules") return json(200, [{ id: 8, assignees: [] }]);
    if (url === "/api/v1/modules/7/objects?flat=true") return json(200, [object(1, "Open one"), object(2, "Done one", { validation_status: "validated" })]);
    if (url === "/api/v1/modules/8/objects?flat=true") return json(200, [object(3, "Someone else's", { approvals: [{ user_id: 9 }] })]);
    return json(200, []);
  });
  render(<MemoryRouter initialEntries={["/"]}><I18nProvider><AuthProvider><App /></AuthProvider></I18nProvider></MemoryRouter>);
  expect(await screen.findByRole("link", { name: "Open one" })).toHaveAttribute("href", "/projects/1/objects/1");
  expect(screen.queryByRole("link", { name: "Done one" })).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Beta" })).not.toBeInTheDocument();
  expect(screen.getByRole("img", { name: "%50 completed" })).toBeInTheDocument();
});
