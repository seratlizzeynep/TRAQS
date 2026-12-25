import { render, screen, waitFor, within } from "@testing-library/react";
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

it("lists the open sessions in the profile and ends another one", async () => {
  sessionStorage.setItem("traqs.token", "t");
  const calls = [];
  let sessions = [
    { id: 2, current: true, user_agent: "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0", created_at: 1, last_activity: 2 },
    { id: 1, current: false, user_agent: "Mozilla/5.0 (X11; Linux) Firefox/140.0", created_at: 1, last_activity: 1 },
  ];
  global.fetch = vi.fn(async (url, opts = {}) => {
    calls.push(`${opts.method ?? "GET"} ${url.replace("/api/v1", "")}`);
    if (opts.method === "DELETE") { sessions = sessions.slice(0, 1); return json(204, null); }
    if (url === "/api/v1/auth/me") return json(200, { id: 2, username: "ali", memberships: [] });
    if (url === "/api/v1/auth/sessions") return json(200, { previous_login: null, sessions });
    return json(200, []);
  });
  render(<MemoryRouter initialEntries={["/projects"]}><I18nProvider><AuthProvider><App /></AuthProvider></I18nProvider></MemoryRouter>);
  await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
  await userEvent.click(await screen.findByRole("button", { name: "Profile settings" }));
  expect(await screen.findByText("Chrome · Windows")).toBeInTheDocument();
  expect(screen.getByText("Firefox · Linux")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "End session" }));
  await waitFor(() => expect(screen.queryByText("Firefox · Linux")).not.toBeInTheDocument());
  expect(calls).toContain("DELETE /auth/sessions/1");
});

it("asks before logging out", async () => {
  sessionStorage.setItem("traqs.token", "t");
  const calls = [];
  global.fetch = vi.fn(async (url) => {
    calls.push(url);
    if (url === "/api/v1/auth/me") return json(200, { id: 2, username: "ali", memberships: [] });
    return json(200, url === "/api/v1/auth/logout" ? null : []);
  });
  render(<MemoryRouter initialEntries={["/projects"]}><I18nProvider><AuthProvider><App /></AuthProvider></I18nProvider></MemoryRouter>);
  await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
  const menu = document.querySelector(".account-list"); // the side card has a log out button too
  await userEvent.click(within(menu).getByRole("button", { name: "Log out" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(calls).not.toContain("/api/v1/auth/logout");
  await userEvent.click(within(screen.getByRole("navigation", { name: "Main menu" })).getByRole("button", { name: "Log out" }));
  await userEvent.click(screen.getByRole("button", { name: "Yes, log out" }));
  await waitFor(() => expect(calls).toContain("/api/v1/auth/logout"));
});
