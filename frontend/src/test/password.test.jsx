import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import App from "../App.jsx";
import { AuthProvider } from "../auth.jsx";
import { I18nProvider } from "../i18n.jsx";

const json = (status, body) => ({ ok: status < 400, status, statusText: "x", text: async () => (body === null ? "" : JSON.stringify(body)) });

it("asks for an own password before the application can be used", async () => {
  sessionStorage.setItem("traqs.token", "t");
  let changed = false;
  const sent = [];
  global.fetch = vi.fn(async (url, opts = {}) => {
    if (url === "/api/v1/auth/password") { changed = true; sent.push(JSON.parse(opts.body)); return json(204, null); }
    if (url === "/api/v1/auth/me") return json(200, { id: 2, username: "ali", memberships: [], ...(!changed && { must_change_password: true }) });
    return json(200, []);
  });
  render(<MemoryRouter initialEntries={["/projects"]}><I18nProvider><AuthProvider><App /></AuthProvider></I18nProvider></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: "Set your password" })).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Current password"), "given-password");
  await userEvent.type(screen.getByLabelText("New password"), "my-own-password");
  await userEvent.type(screen.getByLabelText("Repeat new password"), "my-own-password");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Set your password" })).not.toBeInTheDocument());
  expect(sent).toEqual([{ current_password: "given-password", new_password: "my-own-password" }]);
});
