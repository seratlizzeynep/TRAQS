import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.jsx";
import { AuthProvider } from "../auth.jsx";
import { I18nProvider } from "../i18n.jsx";

const json = (status, body) => ({ ok: status < 400, status, statusText: "x", text: async () => (body === null ? "" : JSON.stringify(body)) });
const mount = (section = "access") =>
  render(
    <MemoryRouter initialEntries={[`/projects/1/admin${section ? `?section=${section}` : ""}`]}>
      <I18nProvider>
        <AuthProvider>
          <Routes><Route path="*" element={<App />} /></Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );

const globalAdmin = { id: 1, username: "root", is_admin: true, memberships: [] };
const projectAdmin = { id: 2, username: "pa", is_admin: false, memberships: [{ project_id: 1, role: "admin" }] };
const members = [{ user_id: 3, username: "ali", role: "viewer" }];
const users = [
  { id: 1, username: "root", is_admin: true, locked: false },
  { id: 3, username: "ali", is_admin: false, locked: true, full_name: "ali", email: "ali@example.com" },
  { id: 4, username: "veli", is_admin: false, locked: false, full_name: "veli", email: "veli@example.com" },
];

let calls;
function backend(me, extra = {}) {
  sessionStorage.setItem("traqs.token", "t");
  calls = [];
  const routes = {
    "GET /auth/me": json(200, me),
    "GET /projects": json(200, [{ id: 1, name: "Alpha", description: "" }]),
    "GET /projects/1": json(200, { id: 1, name: "Alpha", description: "" }),
    "GET /projects/1/members": json(200, members),
    "GET /users": json(200, users),
    ...extra,
  };
  global.fetch = vi.fn(async (url, opts = {}) => {
    const key = `${opts.method ?? "GET"} ${String(url).replace("/api/v1", "")}`;
    calls.push([key, opts.body ? JSON.parse(opts.body) : undefined]);
    return routes[key] ?? json(204, null);
  });
}
const called = (key) => calls.filter(([k]) => k === key);
const ready = () => screen.findByRole("button", { name: "Actions veli" });
const memberList = () => within(screen.getByRole("list", { name: "Project members" }));
const detail = () => within(screen.getByRole("region", { name: "Access of the person" }));
const membersReady = () => screen.findByRole("heading", { name: "ali" });
const click = (name, scope = screen) => userEvent.click(scope.getByRole("button", { name }));
const popup = () => within(screen.getByRole("dialog"));

beforeEach(() => sessionStorage.clear());

describe("Administration (S13)", () => {
  it("fills in the next free admin user name when Admin is ticked, and keeps a typed one", async () => {
    backend(globalAdmin, { "GET /users": json(200, [...users, { id: 9, username: "admin2", is_admin: false }]) });
    mount("users");
    await ready();
    await click("Add user");
    const name = () => popup().getByLabelText("User name");
    const admin = () => popup().getByRole("checkbox", { name: "Administrator" });
    await userEvent.click(admin());
    expect(name()).toHaveValue("admin3"); // one administrator so far, and admin2 is taken
    await userEvent.click(admin());
    expect(name()).toHaveValue("");
    await userEvent.type(name(), "boss");
    await userEvent.click(admin());
    expect(name()).toHaveValue("boss");
  });

  it("narrows the people to one job title and ticks everyone shown", async () => {
    const staff = [
      { id: 5, username: "a", full_name: "Ada", title: "Software Engineer", email: "ada@x.io" },
      { id: 6, username: "b", full_name: "Bora", title: "Tester" },
      { id: 7, username: "c", full_name: "Can", title: "Software Engineer" },
    ];
    backend(globalAdmin, { "GET /users": json(200, staff) });
    mount();
    await membersReady();
    await userEvent.click(within(screen.getByRole("list", { name: "Roles / Groups" })).getByText("Approver / quality"));
    await click("Add member");
    expect(screen.getByRole("dialog")).toHaveFocus(); // no field is active on opening
    await userEvent.selectOptions(popup().getByLabelText("Job title"), "Software Engineer");
    expect(popup().queryByText("Bora")).not.toBeInTheDocument();
    await userEvent.click(popup().getByRole("checkbox", { name: /Select everyone shown/ }));
    await click("Save (2)", popup());
    await waitFor(() => expect(called("PUT /projects/1/members/7")).toHaveLength(1));
    expect(called("PUT /projects/1/members/5")).toHaveLength(1);
    expect(called("PUT /projects/1/members/6")).toHaveLength(0);
  });

  it("a global administrator can reset a password", async () => {
    backend(globalAdmin);
    mount("users");
    expect(await screen.findByRole("heading", { name: "Admin panel" })).toBeInTheDocument();
    await ready();
    await click("Actions veli");
    expect(popup().queryByLabelText("New password")).not.toBeInTheDocument();
    await click("Change password", popup());
    await userEvent.type(popup().getByLabelText("New password"), "brand-new-pass");
    await userEvent.type(popup().getByLabelText("Repeat new password"), "brand-new-pas");
    await click("Save", popup());
    expect(popup().getByRole("alert")).toHaveTextContent("not the same");
    expect(called("PUT /users/4/password")).toHaveLength(0);
    await userEvent.type(popup().getByLabelText("Repeat new password"), "s");
    await click("Save", popup());
    await waitFor(() => expect(called("PUT /users/4/password")).toEqual([["PUT /users/4/password", { password: "brand-new-pass" }]]));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  });

  it("creates an account in a pop-up and explains a too short password", async () => {
    backend(globalAdmin, { "POST /users": json(422, { detail: "short" }) });
    mount("users");
    await ready();
    await click("Add user");
    await userEvent.type(popup().getByLabelText("User name"), "newbie");
    await userEvent.type(popup().getByLabelText("Password"), "abc");
    await click("Save", popup());
    expect(called("POST /users")).toHaveLength(0); // name and e-mail are still missing
    await userEvent.type(popup().getByLabelText("Full name"), "New Person");
    await userEvent.type(popup().getByLabelText("E-mail"), "new@example.com");
    await click("Save", popup());
    expect(await screen.findByRole("alert")).toHaveTextContent("at least 8 characters");
    expect(called("POST /users")[0][1]).toEqual({ username: "newbie", password: "abc", is_admin: false, full_name: "New Person", email: "new@example.com" });
  });

  it("opens with a card for each section and goes to the chosen one", async () => {
    backend(globalAdmin);
    mount(null);
    await userEvent.click(await screen.findByRole("button", { name: /Users/ }));
    expect(await screen.findByRole("list", { name: "Users" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /Access/ }));
    expect(await membersReady()).toBeInTheDocument();
  });

  it("changes a member's role and own permissions only on save, and removes a member after a confirmation", async () => {
    backend(globalAdmin);
    mount();
    await membersReady();
    expect(detail().getByRole("button", { name: "Save" })).toBeDisabled(); // nothing changed yet
    await userEvent.selectOptions(detail().getByLabelText("Role"), "reviewer");
    expect(detail().getByRole("checkbox", { name: "View" })).toBeDisabled(); // comes from the role
    expect(detail().getByRole("checkbox", { name: /Baselines/ })).toBeDisabled(); // not built yet
    await userEvent.click(detail().getByRole("checkbox", { name: "Edit" }));
    expect(called("PUT /projects/1/members/3/permissions")).toHaveLength(0);
    await click("Save", detail());
    await waitFor(() => expect(called("PUT /projects/1/members/3")).toEqual([["PUT /projects/1/members/3", { role: "reviewer" }]]));
    await waitFor(() => expect(called("PUT /projects/1/members/3/permissions")).toEqual([["PUT /projects/1/members/3/permissions", { permissions: ["write"] }]]));
    await click("Delete ali", detail());
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(called("DELETE /projects/1/members/3")).toHaveLength(1));
  });

  it("adds several users to the project at once; admins and holders of the role are not offered", async () => {
    backend(globalAdmin);
    mount();
    await membersReady();
    expect(screen.getByRole("button", { name: "Add member" })).toBeDisabled(); // no role chosen yet
    await userEvent.click(within(screen.getByRole("list", { name: "Roles / Groups" })).getByText("Approver / quality"));
    await click("Add member");
    const list = () => within(popup().getByRole("group", { name: "Users" }));
    expect(popup().queryByLabelText("Role")).not.toBeInTheDocument();
    await userEvent.click(list().getByRole("checkbox", { name: /ali/ }));
    await userEvent.click(list().getByRole("checkbox", { name: /veli/ }));
    await click("Save (2)", popup());
    await waitFor(() => expect(called("PUT /projects/1/members/4")).toEqual([["PUT /projects/1/members/4", { role: "reviewer" }]]));
    expect(called("PUT /projects/1/members/3")).toHaveLength(1);
  });

  it("adds a role with a name and a switch, and edits the access of every role", async () => {
    backend(projectAdmin);
    mount();
    await screen.findByRole("button", { name: "Actions Viewer / auditor" });
    await click("Add role");
    expect(popup().queryByRole("checkbox", { name: "Approve" })).not.toBeInTheDocument();
    await userEvent.type(popup().getByLabelText("Role name"), "Tester");
    await userEvent.click(popup().getByRole("switch", { name: "Role is active" }));
    await click("Save", popup());
    await waitFor(() => expect(called("POST /projects/1/roles")).toEqual([["POST /projects/1/roles", { name: "Tester", active: false }]]));
    await click("Actions Requirements engineer");
    await click("Edit role");
    await userEvent.click(popup().getByRole("checkbox", { name: "Approve" }));
    await click("Save", popup());
    await waitFor(() => expect(called("PATCH /projects/1/roles/author")).toEqual([["PATCH /projects/1/roles/author", { active: true, permissions: ["read", "write", "extract", "intake_add", "delete", "comment", "test", "trace", "export", "review"] }]]));
    await click("Actions Viewer / auditor");
    await click("Delete Viewer / auditor");
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(called("DELETE /projects/1/roles/viewer")).toHaveLength(1));
  });

  it("changes a user's name, e-mail and job title, sending only what changed", async () => {
    backend(globalAdmin);
    mount("users");
    await ready();
    await click("Actions veli");
    await userEvent.clear(popup().getByLabelText("Full name"));
    await userEvent.type(popup().getByLabelText("Full name"), "Veli Ak");
    await userEvent.type(popup().getByLabelText("Job title"), "Tester");
    await click("Save", popup());
    await waitFor(() => expect(called("PATCH /users/4")).toEqual([["PATCH /users/4", { full_name: "Veli Ak", title: "Tester" }]]));
  });

  it("unlocks a locked account, and offers no delete button for your own", async () => {
    backend(globalAdmin);
    mount("users");
    await ready();
    expect(screen.queryByRole("button", { name: "Delete root" })).not.toBeInTheDocument();
    await click("Actions ali", within(screen.getByRole("list", { name: "Users" })));
    await userEvent.click(popup().getByLabelText("Unlock"));
    await click("Save", popup());
    await waitFor(() => expect(called("POST /users/3/unlock")).toHaveLength(1));
  });

  it("a project administrator manages members but sees no user management", async () => {
    backend(projectAdmin);
    mount();
    expect(await membersReady()).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /Users/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Users" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add member" })).not.toBeInTheDocument();
    expect(called("GET /users")).toHaveLength(0); // the user list is never requested
  });

  it("authors and viewers do not get the screen", async () => {
    backend({ id: 5, username: "au", is_admin: false, memberships: [{ project_id: 1, role: "author" }] });
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Page not found.");
  });
});
