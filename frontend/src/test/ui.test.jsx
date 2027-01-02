import { fireEvent, render, screen, waitFor, within, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App.jsx";
import { AuthProvider } from "../auth.jsx";
import { I18nProvider } from "../i18n.jsx";

const json = (status, body) => ({ ok: status < 400, status, statusText: "x", text: async () => JSON.stringify(body) });

// Tiny fake backend: routes -> responder
function fakeApi(routes) {
  global.fetch = vi.fn(async (url, opts = {}) => {
    const key = `${opts.method ?? "GET"} ${String(url).replace("/api/v1", "")}`;
    const r = routes[key];
    if (!r) return json(404, { detail: `no route ${key}` });
    return typeof r === "function" ? r(opts) : r;
  });
}

const mount = (path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="*" element={<App />} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );

// attribute types and definitions as the server describes them
const TYPES = [
  { type: "text", label: "Text", input: "text", option_fields: [] },
  { type: "enumeration", label: "Enumeration", input: "select", option_fields: [{ key: "values", label: "Allowed values", kind: "string-list" }] },
  { type: "number", label: "Number", input: "number", option_fields: [] },
];
const DEFS = [
  { id: 1, project_id: 1, key: "priority", name: "Priority", description: "", type: "enumeration", options: { values: ["Must", "Should", "Could"] }, position: 0 },
  { id: 2, project_id: 1, key: "weight", name: "Weight", description: "", type: "number", options: { unit: "kg" }, position: 1 },
];
const projects = [{ id: 1, name: "Alpha", description: "first" }];
const me = (over) => ({ id: 1, username: "elif", is_admin: false, memberships: [{ project_id: 1, role: "viewer" }], ...over });

afterEach(() => vi.restoreAllMocks());
beforeEach(() => sessionStorage.clear());

const answer = async (name) =>
  userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name }));

// every card of an entry is a tab of its window
const openTab = async (name) => userEvent.click(await screen.findByRole("tab", { name }));

describe("login", () => {
  it("shows the login screen when signed out and reports wrong credentials", async () => {
    fakeApi({ "POST /auth/login": json(401, { detail: "invalid credentials" }) });
    mount();
    await userEvent.type(screen.getByLabelText("User name"), "elif");
    await userEvent.type(screen.getByLabelText("Password"), "bad");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Wrong user name or password.");
  });

  it("tells the user when the account is locked", async () => {
    fakeApi({ "POST /auth/login": json(423, { detail: "locked" }) });
    mount();
    await userEvent.type(screen.getByLabelText("User name"), "elif");
    await userEvent.type(screen.getByLabelText("Password"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/locked/i);
  });

  it("signs in, lands on the home page and reaches the workspace from its button", async () => {
    fakeApi({
      "POST /auth/login": json(200, { token: "t" }),
      "GET /auth/me": json(200, me()),
      "GET /projects": json(200, projects),
    });
    mount();
    await userEvent.type(screen.getByLabelText("User name"), "elif");
    await userEvent.type(screen.getByLabelText("Password"), "good");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("heading", { name: "Hello, Elif" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Account:/ }));
    expect(screen.queryByRole("button", { name: "Admin panel" })).not.toBeInTheDocument(); // a viewer has none
    // the home page has no page links in the bar
    expect(within(screen.getAllByRole("banner")[0]).queryByRole("link", { name: "Workspace" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Back to the workspace" }));
    expect(await screen.findByRole("heading", { name: "Projects" })).toBeInTheDocument();
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open: Alpha" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Project" })).not.toBeInTheDocument(); // projects are chosen on the list
    expect(screen.getByRole("searchbox", { name: "Search projects" })).toBeInTheDocument(); // the list has its own search
    expect(screen.queryByRole("group", { name: "Language" })).not.toBeInTheDocument(); // it is in the account menu
    await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
    expect(screen.getByRole("button", { name: /^Language/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Log out" })).toBeInTheDocument(); // no left menu on the project list
    expect(sessionStorage.getItem("traqs.token")).toBe("t");
  });
});

describe("signed in", () => {
  const signedIn = (user, extra = {}) => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({
      "GET /auth/me": json(200, user),
      "GET /projects": json(200, projects),
      "GET /projects/1": json(200, projects[0]),
      "GET /attribute-types": json(200, TYPES),
      "GET /link-types": json(200, []),
      "GET /projects/1/attributes": json(200, DEFS),
      "GET /projects/1/modules": json(200, [{ id: 7, project_id: 1, name: "System" }]),
      "GET /modules/7/objects": json(200, [
        { id: 1, display_id: "REQ-0001", heading: "Power", text: "", attributes: { priority: "Must" }, children: [
          { id: 2, display_id: "REQ-0002", heading: "Battery", text: "", attributes: { weight: 2.5 }, children: [] },
        ] },
      ]),
      "POST /auth/logout": json(204, null),
      ...extra,
    });
  };

  it("the module list can be narrowed by name", async () => {
    signedIn(me(), { "GET /projects/1/modules": json(200, [{ id: 7, project_id: 1, name: "System" }, { id: 8, project_id: 1, name: "Software" }]), "GET /modules/8/objects": json(200, []) });
    mount("/projects/1/modules");
    const box = await screen.findByRole("searchbox", { name: "Search modules" });
    await userEvent.type(box, "soft");
    expect(screen.getByRole("link", { name: "Open: Software" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Software" })).not.toBeInTheDocument(); // only the button opens a module
    expect(screen.queryByRole("link", { name: "Open: System" })).not.toBeInTheDocument();
    await userEvent.type(box, "zzz");
    expect(screen.getByText("No module matches the search.")).toBeInTheDocument();
  });

  it("viewer sees read-only navigation and no edit forms", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    expect(await screen.findByRole("heading", { name: /System/ })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Project navigation" });
    expect(nav).toHaveTextContent("Traceability");
    expect(nav).toHaveTextContent("Requirements");
    await userEvent.click(screen.getByRole("button", { name: /^Account:/ }));
    expect(screen.queryByRole("button", { name: /Admin panel|Import|Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add module" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add object" })).not.toBeInTheDocument();
  });

  it("author can add objects in an opened module", async () => {
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }));
    mount("/projects/1/modules/7");
    expect(await screen.findByRole("button", { name: "+ Object" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add module|Import|Export/ })).not.toBeInTheDocument();
  });

  it("admin has the admin panel button and can create projects", async () => {
    signedIn(me({ is_admin: true, memberships: [] }));
    mount("/projects/1/modules/7");
    await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
    expect(await screen.findByRole("button", { name: "Admin panel" })).toBeInTheDocument();
  });

  it("shows the object tree and collapses a branch", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    expect(await screen.findByText("Battery")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Collapse REQ-0001/ }));
    expect(screen.queryByText("Battery")).not.toBeInTheDocument();
  });

  it("searches the requirements from the box beside the add button", async () => {
    signedIn(me(), {
      "GET /modules/7/objects?flat=true": json(200, ["Battery", "Screen"].map((heading, n) => ({ id: n + 1, display_id: `REQ-000${n + 1}`, heading, text: "", attributes: { level: "SR" } }))),
      "GET /projects/1/relations": json(200, {}),
    });
    mount("/projects/1/requirements");
    await screen.findByText("Battery");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search requirements" }), "scr");
    expect(screen.queryByText("Battery")).not.toBeInTheDocument();
    expect(screen.getByText("Screen")).toBeInTheDocument();
  });

  it("an opened module has one search box, for its objects", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    expect(screen.getAllByRole("searchbox")).toEqual([screen.getByRole("searchbox", { name: "Search objects…" })]);
  });

  it("module table has the mock-up columns, outline numbers and the person and role in the top bar", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    for (const h of ["Object tree", "ID", "Text", "Requirements", "Flags"]) {
      expect(screen.getByRole("columnheader", { name: h })).toBeInTheDocument();
    }
    expect(screen.getByText("1.1")).toBeInTheDocument();
    expect(screen.getByRole("banner")).toHaveTextContent("Viewer / auditor");
    expect(screen.getByRole("banner")).toHaveTextContent("elif");
  });

  it("objects have no requirement attributes or approval status", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    for (const h of ["Priority", "Weight", "Status"]) expect(screen.queryByRole("columnheader", { name: h })).not.toBeInTheDocument();
  });

  it("authors edit attribute values in a pop-up; only changed values are sent, empty clears", async () => {
    const puts = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "PATCH /objects/2": json(200, {}),
      "PUT /objects/2/attributes": (opts) => { puts.push(JSON.parse(opts.body)); return json(200, {}); },
      "GET /modules/7/objects?flat=true": json(200, [{ id: 2, display_id: "REQ-0002", heading: "Battery", text: "", attributes: { level: "SR", weight: 2.5 } }]),
      "GET /projects/1/relations": json(200, {}),
    });
    mount("/projects/1/requirements");
    await screen.findByText("Battery");
    await userEvent.click(screen.getByRole("button", { name: "Edit REQ-0002" }));
    await userEvent.selectOptions(within(screen.getByRole("dialog")).getByLabelText("Priority"), "Should"); // select from the enumeration
    const weight = within(screen.getByRole("dialog")).getByLabelText("Weight");
    expect(weight).toHaveValue(2.5);
    await userEvent.clear(weight); // clearing the weight
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts).toEqual([{ priority: "Should", weight: null }]));
  });

  it("Save works in a module other than the first one", async () => {
    const patches = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /projects/1/modules": json(200, [{ id: 7, project_id: 1, name: "System" }, { id: 8, project_id: 1, name: "Software" }]),
      "GET /modules/8/objects": json(200, [{ id: 20, display_id: "REQ-0020", heading: "Driver", text: "", attributes: {}, children: [] }]),
      "PATCH /objects/20": (opts) => { patches.push(JSON.parse(opts.body)); return json(200, {}); },
    });
    mount("/projects/1/modules/8");
    await screen.findByText("Driver");
    await userEvent.click(screen.getByRole("button", { name: "Edit REQ-0020" }));
    const heading = screen.getByLabelText("Heading");
    await userEvent.clear(heading);
    await userEvent.type(heading, "Driver 2");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches).toEqual([{ heading: "Driver 2", text: "" }]));
  });

  it("nothing is sent for attributes when none was changed", async () => {
    const puts = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "PATCH /objects/2": json(200, {}),
      "PUT /objects/2/attributes": (opts) => { puts.push(opts.body); return json(200, {}); },
    });
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    await userEvent.click(screen.getByRole("button", { name: "Edit REQ-0002" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).not.toBeInTheDocument());
    expect(puts).toEqual([]);
  });

  it("object detail shows text, links with a suspect tag and the AI panel", async () => {
    signedIn(me(), {
      "GET /objects/2": json(200, { id: 2, display_id: "REQ-0002", heading: "Battery", text: "Lasts 8 h", module_id: 7, children: [] }),
      "GET /objects/2/links": json(200, [{
        id: 1, source_id: 2, target_id: 9, type: "Derives", suspect: 1,
        source: { id: 2, display_id: "REQ-0002", heading: "Battery", module_id: 7, module_name: "System", deleted: false },
        target: { id: 9, display_id: "REQ-0009", heading: "Gone", module_id: 7, module_name: "System", deleted: true },
      }]),
    });
    mount("/projects/1/objects/2");
    expect(await screen.findByRole("heading", { name: "Battery" })).toBeInTheDocument();
    expect(screen.getByText("REQ-0002")).toBeInTheDocument();
    expect((await screen.findAllByText(/Priority/))[0]).toBeInTheDocument(); // attributes come from the definitions
    await openTab("Description");
    expect(screen.getByText("Lasts 8 h")).toBeInTheDocument();
    await openTab(/^Links/);
    expect(await screen.findByText("deleted object")).toBeInTheDocument();
    expect(screen.getByText("suspect")).toBeInTheDocument();
    await openTab(/AI assistant/);
    expect(screen.getByRole("button", { name: "Classify" })).toBeDisabled();
  });

  it("change request and analysis screens render with a sample-data note", async () => {
    signedIn(me());
    const { unmount } = mount("/projects/1/changes");
    expect(await screen.findByRole("heading", { name: /Change request|Değişiklik isteği/i })).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("Sample data");
    unmount();
    mount("/projects/1/analysis");
    expect(await screen.findByRole("heading", { name: /Analysis dashboard/ })).toBeInTheDocument();
    expect(screen.getByText("92 %")).toBeInTheDocument();
  });

  it("authors can drag a row onto another one and the move is sent to the API", async () => {
    const moves = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /modules/7/objects": json(200, [
        { id: 1, display_id: "REQ-0001", heading: "Power", text: "", parent_id: null, children: [] },
        { id: 2, display_id: "REQ-0002", heading: "Display", text: "", parent_id: null, children: [] },
      ]),
      "POST /objects/2/move": (opts) => { moves.push(JSON.parse(opts.body)); return json(200, {}); },
    });
    mount("/projects/1/modules/7");
    const rowOf = (name) => screen.getByText(name).closest("tr");
    await screen.findByText("Display");
    const dt = { setData() {}, effectAllowed: "" };
    fireEvent.dragStart(rowOf("Display"), { dataTransfer: dt });
    fireEvent.dragOver(rowOf("Power"), { dataTransfer: dt });
    fireEvent.drop(rowOf("Power"), { dataTransfer: dt });
    await waitFor(() => expect(moves).toEqual([{ parent_id: 1, position: null }]));
  });

  it("authors add an object with heading and text", async () => {
    const posts = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "POST /modules/7/objects": (opts) => { posts.push(JSON.parse(opts.body)); return json(201, { id: 9 }); },
    });
    mount("/projects/1/modules/7");
    await userEvent.click(await screen.findByRole("button", { name: "+ Object" }));
    await userEvent.type(screen.getByLabelText("Heading"), "Alarm");
    await userEvent.type(screen.getByLabelText("Text (optional)"), "The system shall raise an alarm.");
    await userEvent.click(screen.getByRole("button", { name: "Add object" }));
    await waitFor(() => expect(posts).toEqual([{ heading: "Alarm", text: "The system shall raise an alarm." }]));
  });

  const level = { id: 3, project_id: 1, key: "level", name: "Level", description: "", type: "enumeration", options: { values: ["UR", "SR", "SW", "DI", "TC"] }, position: 0 };

  it("requirements are assigned to a part, several at once, from its detail page", async () => {
    const sent = [];
    const part = { id: 1, module_id: 7, display_id: "NSN-0001", heading: "Fuse", text: "", attributes: { level: "DI" }, approvals: [] };
    const req = (id, heading) => ({ id, display_id: `REQ-000${id}`, heading, text: "", attributes: { level: "SR" } });
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /objects/1": json(200, part),
      "GET /objects/1/links": json(200, []),
      "GET /link-types": json(200, []),
      "GET /modules/7/objects?flat=true": json(200, [part, req(5, "No self-ignition"), req(6, "Stays dry")]),
      "POST /objects/1/links": (o) => { sent.push(JSON.parse(o.body)); return json(201, {}); },
    });
    mount("/projects/1/objects/1");
    await openTab(/^Links/);
    await userEvent.click(await screen.findByRole("button", { name: "Assign requirements" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /No self-ignition/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /Stays dry/ }));
    await userEvent.click(screen.getByRole("button", { name: "Assign selected (2)" }));
    await waitFor(() => expect(sent).toEqual([{ target_id: 5, type: "Satisfies" }, { target_id: 6, type: "Satisfies" }]));
  });

  it("a requirement page has the tiles for objects and test cases, keeps its own cards and can still derive", async () => {
    const reqObj = { id: 5, module_id: 7, display_id: "REQ-0005", heading: "Stays dry", text: "Under rain", attributes: { level: "UR" }, approvals: [] };
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /objects/5": json(200, reqObj),
      "GET /objects/5/links": json(200, [{ id: 1, type: "Satisfies", source_id: 1, target_id: 5, source: { id: 1, display_id: "NSN-0001", heading: "Fuse", module_id: 7 }, target: reqObj }]),
      "GET /link-types": json(200, [{ name: "Derives" }]),
    });
    mount("/projects/1/objects/5");
    for (const card of ["Description", "Comments"]) expect(await screen.findByRole("tab", { name: card })).toBeInTheDocument();
    await openTab(/^Links/);
    expect(await screen.findByRole("button", { name: /^Objects\s*1$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Test cases\s*0$/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign objects" })).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "Add link" })).toBeInTheDocument();
  });

  it("comments on a part with an @mention, and the bell opens what mentions you", async () => {
    const sent = [];
    const read = [];
    const part = { id: 1, module_id: 7, display_id: "NSN-0001", heading: "Fuse", text: "", attributes: { level: "DI" }, approvals: [] };
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /objects/1": json(200, part),
      "GET /objects/1/links": json(200, []),
      "GET /objects/1/comments": json(200, { comments: [], people: [{ id: 2, username: "zey", title: "Engineer" }, { id: 3, username: "ali" }] }),
      "POST /objects/1/comments": (o) => { sent.push(JSON.parse(o.body)); return json(201, {}); },
      "GET /notifications": json(200, [{ id: 9, object_id: 1, project_id: 1, display_id: "NSN-0001", actor: "zey", text: "look @elif", created_at: "2026-01-01T10:00:00Z", read_at: null }]),
      "POST /notifications/read": (o) => { read.push(JSON.parse(o.body)); return json(204, null); },
    });
    mount("/projects/1/objects/1");
    await openTab("Comments");
    const box = await screen.findByRole("textbox", { name: "Write a comment" });
    await userEvent.type(box, "check this @ze");
    await userEvent.click(within(screen.getByRole("list", { name: "People to mention" })).getByRole("button", { name: /@zey/ }));
    expect(box).toHaveValue("check this @zey ");
    await userEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(sent).toEqual([{ text: "check this @zey" }]));
    await userEvent.click(await screen.findByRole("button", { name: "Notifications (1)" }));
    await userEvent.click(screen.getByRole("button", { name: /mentioned you/ }));
    await waitFor(() => expect(read).toEqual([{ id: 9 }]));
  });

  it("lists a part's requirements in a pop-up and removes one there", async () => {
    const removed = [];
    const part = { id: 1, module_id: 7, display_id: "NSN-0001", heading: "Fuse", text: "", attributes: { level: "DI" }, approvals: [] };
    const link = { id: 4, type: "Satisfies", source_id: 1, target_id: 5, source: part, target: { id: 5, display_id: "REQ-0005", heading: "Stays dry", module_id: 7 } };
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /objects/1": json(200, part),
      "GET /objects/1/links": json(200, [link]),
      "DELETE /links/4": () => { removed.push(4); return json(204, null); },
    });
    mount("/projects/1/objects/1");
    await openTab(/^Links/);
    await userEvent.click(await screen.findByRole("button", { name: /^Requirements\s*1$/ }));
    const dialog = within(screen.getAllByRole("dialog").at(-1));
    expect(dialog.getByText("Stays dry")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Close" })).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /REQ-0005$/ }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(removed).toEqual([4]));
  });

  it("tests are assigned to a part: the test verifies it", async () => {
    const sent = [];
    const part = { id: 1, module_id: 7, display_id: "NSN-0001", heading: "Fuse", text: "", attributes: { level: "DI" }, approvals: [] };
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /objects/1": json(200, part),
      "GET /objects/1/links": json(200, []),
      "GET /modules/7/objects?flat=true": json(200, [part, { id: 8, display_id: "TC-0008", heading: "Heat", text: "", attributes: { level: "TC" } }]),
      "POST /objects/8/links": (o) => { sent.push(JSON.parse(o.body)); return json(201, {}); },
    });
    mount("/projects/1/objects/1");
    await openTab(/^Links/);
    await userEvent.click(await screen.findByRole("button", { name: "Assign tests" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Heat/ }));
    await userEvent.click(screen.getByRole("button", { name: "Assign selected (1)" }));
    await waitFor(() => expect(sent).toEqual([{ target_id: 1, type: "Verifies" }]));
  });

  it("the navigation shows a branch only for levels and test types in use", async () => {
    signedIn(me(), { "GET /projects/1/kinds": json(200, { level: ["SR"], test_type: ["System"] }) });
    mount("/projects/1/modules");
    // outside a section its levels are folded away until the reader opens it
    expect(await screen.findByRole("button", { name: /^Expand: Requirements/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "SR – System requirement" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Expand: Requirements/ }));
    await userEvent.click(screen.getByRole("button", { name: /^Expand: Test/ }));
    expect(screen.getByRole("link", { name: "SR – System requirement" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ST – System tests" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "UR – User requirement" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Unit tests" })).not.toBeInTheDocument();
  });

  it("modules are shown as cards and added with a button", async () => {
    const posts = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "POST /projects/1/modules": (o) => { posts.push(JSON.parse(o.body)); return json(201, { id: 8 }); },
    });
    mount("/projects/1/modules");
    expect(await screen.findByRole("link", { name: "Open: System" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Object" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add module" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Module name"), "Body");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(posts).toEqual([{ name: "Body" }]));
  });

  it("a module is renamed and deleted from its card, each after a confirmation", async () => {
    const sent = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "PATCH /modules/7": (o) => { sent.push(JSON.parse(o.body)); return json(200, {}); },
      "DELETE /modules/7": () => { sent.push("deleted"); return new Response(null, { status: 204 }); },
    });
    mount("/projects/1/modules");
    await userEvent.click(await screen.findByRole("button", { name: "Edit: System" }));
    const name = within(screen.getByRole("dialog")).getByLabelText("Module name");
    await userEvent.clear(name);
    await userEvent.type(name, "Body");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    expect(sent).toEqual([]);
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent).toEqual([{ name: "Body" }]));
    await userEvent.click(screen.getByRole("button", { name: "Delete: System" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(sent).toEqual([{ name: "Body" }, "deleted"]));
  });

  it("a new requirement asks only for its level; a new test case for its type", async () => {
    const sent = [];
    const record = (name) => (o) => { sent.push([name, JSON.parse(o.body)]); return json(201, { id: 9 }); };
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /projects/1/attributes": json(200, [level]),
      "GET /modules/7/objects?flat=true": json(200, []),
      "GET /projects/1/relations": json(200, {}),
      "POST /projects/1/attributes": record("attribute"),
      "POST /modules/7/objects": record("object"),
    });
    mount("/projects/1/tests");
    const open = await screen.findByRole("button", { name: "Add test" });
    await waitFor(() => expect(open).toBeEnabled());
    await userEvent.click(open);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.queryByLabelText("Module")).not.toBeInTheDocument();
    await userEvent.selectOptions(dialog.getByLabelText("Test type"), "System");
    await userEvent.type(dialog.getByLabelText("Heading"), "Boot");
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(sent.map(([n]) => n)).toEqual(["object"]));
    expect(sent[0][1]).toEqual({ heading: "Boot", text: "", attributes: { level: "TC", test_type: "System" } });
  });

  it("a new test case can verify several requirements, picked from a searchable list", async () => {
    const sent = [];
    const reqs = [1, 2].map((id) => ({ id, display_id: `REQ-000${id}`, heading: id === 1 ? "Need" : "Speed", text: "", attributes: { level: "UR" } }));
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "GET /projects/1/attributes": json(200, [{ id: 5, project_id: 1, key: "level", name: "Level", type: "enumeration", options: { values: ["UR", "TC"] }, position: 0 }]),
      "GET /modules/7/objects?flat=true": json(200, reqs),
      "GET /projects/1/relations": json(200, {}),
      "POST /modules/7/objects": json(201, { id: 9 }),
      "POST /objects/9/links": (o) => { sent.push(JSON.parse(o.body).target_id); return json(201, {}); },
    });
    mount("/projects/1/tests");
    const open = await screen.findByRole("button", { name: "Add test" });
    await waitFor(() => expect(open).toBeEnabled());
    await userEvent.click(open);
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByRole("searchbox"), "spe");
    expect(dialog.queryByRole("checkbox", { name: /Need/ })).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("checkbox", { name: /Speed/ }));
    await userEvent.clear(dialog.getByRole("searchbox"));
    await userEvent.click(dialog.getByRole("checkbox", { name: /Need/ }));
    await userEvent.selectOptions(dialog.getByLabelText("Test type"), "Unit");
    await userEvent.type(dialog.getByLabelText("Heading"), "Both");
    await userEvent.click(dialog.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(sent).toEqual([2, 1]));
  });

  it("lists the modules and approvals of the signed-in user, and back returns there", async () => {
    const part = { id: 3, module_id: 7, display_id: "NSN-0003", heading: "Board", text: "", attributes: { level: "DI" }, approvals: [] };
    const reqObj = { id: 4, module_id: 7, display_id: "REQ-0004", heading: "Stays dry", text: "", attributes: { level: "UR" }, approvals: [{ user_id: 1, username: "elif", vote: "not_reviewed" }] };
    signedIn(me(), {
      "GET /projects/1/modules": json(200, [{ id: 7, project_id: 1, name: "System", assignees: [{ id: 1, username: "elif" }] }]),
      "GET /modules/7/objects?flat=true": json(200, [part, reqObj]),
      "GET /objects/3": json(200, part),
      "GET /objects/3/links": json(200, []),
    });
    mount("/projects/1/assigned");
    expect(await screen.findByRole("link", { name: "System" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "REQ-0004" })).toBeInTheDocument();
    expect(screen.getByText("Pending")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "NSN-0003" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("heading", { name: "Assigned to me" })).toBeInTheDocument();
  });

  it("authors delete an object after confirming; cancelling does nothing", async () => {
    const deleted = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "DELETE /objects/2": () => { deleted.push(2); return json(204, null); },
    });
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    await userEvent.click(screen.getByRole("button", { name: "Delete REQ-0002" }));
    await answer("Cancel");
    expect(deleted).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Delete REQ-0002" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("REQ-0002");
    await answer("Delete");
    await waitFor(() => expect(deleted).toEqual([2]));
  });

  it("authors edit heading and text of an object in a pop-up", async () => {
    const patches = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "PATCH /objects/2": (opts) => { patches.push(JSON.parse(opts.body)); return json(200, {}); },
    });
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    await userEvent.click(screen.getByRole("button", { name: "Edit REQ-0002" }));
    const heading = screen.getByLabelText("Heading");
    expect(heading).toHaveValue("Battery");
    await userEvent.clear(heading);
    await userEvent.type(heading, "Battery life");
    await userEvent.type(screen.getByLabelText("Text (optional)"), "At least 8 h.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(patches).toEqual([{ heading: "Battery life", text: "At least 8 h." }]));
    expect(screen.queryByLabelText("Heading")).not.toBeInTheDocument(); // editing ended
  });

  it("cancel and Escape leave the object unchanged", async () => {
    const patches = [];
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }), {
      "PATCH /objects/2": (opts) => { patches.push(opts.body); return json(200, {}); },
    });
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    await userEvent.click(screen.getByRole("button", { name: "Edit REQ-0002" }));
    await userEvent.type(screen.getByLabelText("Heading"), "x");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(screen.getByRole("button", { name: "Edit REQ-0002" }));
    await userEvent.type(screen.getByLabelText("Heading"), "y{Escape}");
    expect(screen.queryByLabelText("Heading")).not.toBeInTheDocument();
    expect(patches).toEqual([]);
  });

  it("viewers see no edit buttons", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    expect(screen.queryByRole("button", { name: /^Edit REQ/ })).not.toBeInTheDocument();
  });

  it("viewers see no delete buttons", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    expect(screen.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
  });

  it("viewers cannot drag rows", async () => {
    signedIn(me());
    mount("/projects/1/modules/7");
    await screen.findByText("Battery");
    expect(screen.getByText("Battery").closest("tr")).not.toHaveAttribute("draggable", "true");
  });

  it("an address of a project that does not exist shows a clear message and a way back", async () => {
    signedIn(me({ is_admin: true, memberships: [] }), {
      "GET /projects/9": json(404, { detail: "Project 9 not found" }),
    });
    mount("/projects/9/modules");
    expect(await screen.findByRole("alert")).toHaveTextContent("This project does not exist, or you have no access to it.");
    expect(screen.getByRole("link", { name: "Back to projects" })).toHaveAttribute("href", "/projects");
    expect(screen.queryByText("Loading…")).not.toBeInTheDocument();
  });

  it("a user without access to the project gets a not-found message", async () => {
    signedIn(me({ memberships: [] }));
    mount("/projects/1/modules/7");
    expect(await screen.findByRole("alert")).toHaveTextContent("does not exist, or you have no access");
  });

  it("log out returns to the login screen, from the project list and from inside a project", async () => {
    signedIn(me());
    mount("/projects");
    await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, log out" }));
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(sessionStorage.getItem("traqs.token")).toBeNull();
    cleanup();
    signedIn(me());
    mount("/projects/1/modules/7");
    // the side menu has its own button for it
    await userEvent.click(within(await screen.findByRole("navigation", { name: "Project navigation" })).getByRole("button", { name: "Log out" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, log out" }));
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
  });
});

describe("home page", () => {
  const project = (id, name, more) => ({ id, name, validated: 0, not_reviewed: 0, rejected: 0, untested: 0, failed: 0, suspect: 0, ...more });
  const overview = [project(1, "Alpha", { validated: 3, not_reviewed: 1, untested: 2 }), project(2, "Beta", { rejected: 1, failed: 2 })];
  const more = {
    totals: { requirements: 5, tests: 2, links: 3, approved: 3 },
    waiting: [{ kind: "untested", id: 9, display_id: "REQ-0009", heading: "Dose limit", project_id: 1, project_name: "Alpha" }],
    activity: [{ kind: "comment", actor: "ege", subject: "REQ-0009", object_id: 9, at: new Date().toISOString(), project_id: 1, project_name: "Alpha" }],
  };
  const home = (user) => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({
      "GET /auth/me": json(200, user),
      "GET /projects": json(200, projects),
      "GET /me/overview": json(200, overview),
      "GET /me/home": json(200, more),
      "GET /notifications": json(200, []),
    });
    mount("/");
  };
  const names = () => screen.getAllByRole("link", { name: /^Open: / }).map((a) => a.getAttribute("aria-label").slice(6));

  it("shows the totals beside the emblem and the projects, the urgent ones first, narrowed by name", async () => {
    home(me());
    expect(await screen.findByText("75% approved")).toBeInTheDocument();
    expect(names()).toEqual(["Beta", "Alpha"]);
    expect(screen.getByRole("link", { name: /without a test/ })).toHaveAttribute("href", "/projects/1/requirements");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search projects\u2026" }), "alp");
    expect(names()).toEqual(["Alpha"]);
  });

  it("lists what is waiting and what happened last", async () => {
    home(me());
    expect(await screen.findByRole("link", { name: "Go: REQ-0009" })).toHaveAttribute("href", "/projects/1/objects/9");
    expect(screen.getByRole("link", { name: /commented on REQ-0009/ })).toHaveAttribute("href", "/projects/1/objects/9");
  });

  it("offers the admin panel to a project manager", async () => {
    home(me({ memberships: [{ project_id: 1, role: "admin" }] }));
    await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Admin panel" }));
    expect(await screen.findByRole("heading", { name: "Admin panel" })).toBeInTheDocument();
  });
});

describe("test results and notification kinds", () => {
  const tc = { id: 9, display_id: "TC-0001", heading: "Login test", text: "", module_id: 7, attributes: { level: "TC" }, approvals: [], validation_status: "not_reviewed", test_result: "not_run" };

  it("records the result of a test case", async () => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({
      "GET /auth/me": json(200, me({ is_admin: true })),
      "GET /projects": json(200, projects),
      "GET /projects/1": json(200, projects[0]),
      "GET /objects/9": json(200, tc),
      "GET /attribute-types": json(200, TYPES),
      "GET /projects/1/attributes": json(200, DEFS),
      "POST /objects/9/test-result": json(200, { ...tc, test_result: "failed" }),
    });
    mount("/projects/1/objects/9");
    await openTab("Test result");
    const failed = await screen.findByRole("button", { name: "Failed" });
    // choosing alone records nothing, and cancel takes the choice back
    const actions = () => within(failed.parentElement.nextElementSibling);
    await userEvent.click(failed);
    await userEvent.click(actions().getByRole("button", { name: "Cancel" }));
    expect(failed).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(failed);
    await userEvent.click(actions().getByRole("button", { name: "Save" }));
    await waitFor(() => expect(failed.parentElement.nextElementSibling).toBeNull());
    expect(failed).toHaveAttribute("aria-pressed", "true");
  });

  it("shows failed tests and new projects among the notifications, each with a way to it", async () => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({
      "GET /auth/me": json(200, me()),
      "GET /projects": json(200, projects),
      "GET /me/work": json(200, []),
      "GET /notifications": json(200, [
        { id: 2, type: "test_failed", project_id: 1, project_name: "Alpha", object_id: 9, display_id: "TC-0001", actor: "ada", created_at: "2026-01-02T10:00:00Z", read_at: null },
        { id: 1, type: "project_added", project_id: 1, project_name: "Alpha", object_id: null, actor: "ada", created_at: "2026-01-01T10:00:00Z", read_at: null },
      ]),
    });
    mount("/");
    await userEvent.click(await screen.findByRole("button", { name: "Notifications (2)" }));
    expect(screen.getByRole("button", { name: "Go: TC-0001 test failed" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go: You were added to Alpha" })).toBeInTheDocument();
  });
});

describe("project tile actions", () => {
  const signedIn = (user) => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({
      "GET /auth/me": json(200, user),
      "GET /projects": json(200, projects),
      "PATCH /projects/1": json(200, projects[0]),
      "DELETE /projects/1": json(204, null),
    });
  };
  const sent = (method) => global.fetch.mock.calls.find(([, o]) => o?.method === method);

  it("renames a project with the pencil button", async () => {
    signedIn(me({ is_admin: true }));
    mount("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "Edit: Alpha" }));
    await userEvent.clear(screen.getByDisplayValue("Alpha"));
    await userEvent.type(document.activeElement, "Beta");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await answer("Save");
    expect(JSON.parse(sent("PATCH")[1].body)).toEqual({ name: "Beta", description: "first", icon: "layers", color: "plum" });
  });

  it("offers a few symbols and colours, and the rest under more options, for a new project", async () => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({ "GET /auth/me": json(200, me({ is_admin: true })), "GET /projects": json(200, projects), "POST /projects": json(201, projects[0]) });
    mount("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "New project" }));
    expect(screen.getAllByRole("button", { name: /^Symbol \d+$/ })).toHaveLength(12);
    expect(screen.queryByRole("button", { name: "Dusty rose" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "More symbols" }));
    expect(screen.getAllByRole("button", { name: /^Symbol \d+$/ })).toHaveLength(36);
    expect(screen.queryByRole("button", { name: "Dusty rose" })).not.toBeInTheDocument(); // colours open on their own
    await userEvent.click(screen.getByRole("button", { name: "More colours" }));
    await userEvent.click(screen.getByRole("button", { name: "Symbol 17" }));
    await userEvent.click(screen.getByRole("button", { name: "Dusty rose" }));
    await userEvent.type(screen.getByLabelText("Project name"), "Gamma");
    await userEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(JSON.parse(sent("POST")[1].body)).toEqual({ name: "Gamma", description: "", icon: "rocket", color: "rose" });
  });

  it("shows the people of a project and their roles", async () => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({
      "GET /auth/me": json(200, me({ is_admin: true })),
      "GET /projects": json(200, projects),
      "GET /projects/1/members": json(200, [{ user_id: 2, username: "ada", full_name: "Ada Kaya", role: "viewer" }]),
    });
    mount("/projects");
    await userEvent.click(await screen.findByRole("button", { name: "Project members: Alpha" }));
    expect(await screen.findByText("Ada Kaya")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveTextContent("Viewer");
  });

  it("narrows the projects by the search box", async () => {
    signedIn(me({ is_admin: true }));
    mount("/projects");
    const box = await screen.findByRole("searchbox", { name: "Search projects" });
    await userEvent.type(box, "zzz");
    expect(screen.getByText("No project matches the search.")).toBeInTheDocument();
    await userEvent.clear(box);
    await userEvent.type(box, "alp");
    expect(screen.getByRole("link", { name: "Open: Alpha" })).toBeInTheDocument();
  });

  it("deletes a project only after confirmation", async () => {
    signedIn(me({ is_admin: true }));
    mount("/projects");
    const bin = await screen.findByRole("button", { name: "Delete: Alpha" });
    await userEvent.click(bin);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(sent("DELETE")).toBeUndefined();
    await userEvent.click(bin);
    await answer("Delete");
    expect(sent("DELETE")).toBeDefined();
  });

  it("shows no pencil or bin to a viewer", async () => {
    signedIn(me());
    mount("/projects");
    await screen.findByRole("link", { name: "Open: Alpha" });
    expect(screen.queryByRole("button", { name: /^(Edit|Delete): / })).not.toBeInTheDocument();
  });
});

describe("list screens and admin panel", () => {
  const signedIn = (user, posts, extra = {}) => {
    sessionStorage.setItem("traqs.token", "t");
    const level = { id: 3, project_id: 1, key: "level", name: "Level", description: "", type: "enumeration", options: { values: ["UR", "SR", "SW", "DI", "TC"] }, position: 0 };
    const item = (id, lv, heading) => ({ id, display_id: `REQ-000${id}`, heading, text: "", attributes: { level: lv }, children: [] });
    fakeApi({
      "GET /auth/me": json(200, user),
      "GET /projects": json(200, projects),
      "GET /projects/1": json(200, projects[0]),
      "GET /attribute-types": json(200, TYPES),
      "GET /projects/1/attributes": json(200, [level]),
      "GET /projects/1/modules": json(200, [{ id: 7, project_id: 1, name: "System" }]),
      "GET /modules/7/objects?flat=true": json(200, [item(1, "UR", "Need"), item(2, "SR", "Behaviour"), item(3, "DI", "Board")]),
      "GET /projects/1/kinds": json(200, { level: ["UR", "SR", "DI"], test_type: [] }),
      "GET /projects/1/relations": json(200, { 3: { parents: [{ id: 2, display_id: "REQ-0002" }], tests: 0 } }),
      "GET /projects/1/members": json(200, []),
      "GET /users": json(200, []),
      "POST /modules/7/objects": (o) => { posts?.push(JSON.parse(o.body)); return json(201, { id: 9 }); },
      "POST /objects/9/links": (o) => { posts?.push(JSON.parse(o.body)); return json(201, {}); },
      ...extra,
    });
  };

  it("requirements are listed by level from the branches in the left navigation", async () => {
    signedIn(me());
    mount("/projects/1/requirements");
    expect(await screen.findByText("Need")).toBeInTheDocument();
    expect(screen.getByText("Behaviour")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "REQ-0003" })).not.toBeInTheDocument(); // the part is not a requirement
    await userEvent.click(screen.getByRole("link", { name: "SR – System requirement" }));
    await waitFor(() => expect(screen.queryByText("Need")).not.toBeInTheDocument());
    expect(await screen.findByText("Behaviour")).toBeInTheDocument();
  });

  it("lists the part each requirement belongs to, and has no design items screen", async () => {
    signedIn(me());
    mount("/projects/1/requirements");
    const row = (await screen.findByText("Behaviour")).closest("tr");
    expect(within(row).getByText("Board")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Design items" })).not.toBeInTheDocument();
  });

  it("the admin panel opens as a page with a card per section", async () => {
    signedIn(me({ is_admin: true }));
    mount("/projects/1/modules");
    await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Admin panel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: /Attributes/ }));
    expect(await screen.findByRole("button", { name: "+ Add attribute" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /Users/ }));
    expect(await screen.findByRole("heading", { name: "Users" })).toBeInTheDocument();
  });

  it("authors have no admin panel: attributes are managed by administrators", async () => {
    signedIn(me({ memberships: [{ project_id: 1, role: "author" }] }));
    mount("/projects/1/modules");
    await screen.findByRole("heading", { name: /Modules/ });
    await userEvent.click(screen.getByRole("button", { name: /^Account:/ }));
    expect(screen.queryByRole("button", { name: "Admin panel" })).not.toBeInTheDocument();
  });

  it("filters through one panel, hides columns in the view filter, and resets both", async () => {
    signedIn(me(), null, { "GET /projects/1/kinds": json(200, { level: ["SR"], test_type: [] }) });
    mount("/projects/1/requirements");
    await screen.findByText("Behaviour");
    expect(screen.queryByRole("button", { name: "Filter: Heading" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Filter" })); // the panel starts closed
    expect(screen.getByRole("button", { name: "Clear all filters" })).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Heading" }), "nee");
    expect(screen.getByRole("cell", { name: "Behaviour" })).toBeInTheDocument(); // not before Apply
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(screen.queryByRole("cell", { name: "Behaviour" })).not.toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Need" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear all filters" }));
    expect(screen.getByRole("cell", { name: "Behaviour" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add view" }));
    await userEvent.type(screen.getByRole("textbox", { name: "View name" }), "Narrow");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("checkbox", { name: "Heading" }));
    expect(screen.getByRole("cell", { name: "Behaviour" })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("cell", { name: "Behaviour" })).not.toBeInTheDocument());
    await userEvent.click(screen.getByText(/^Narrow/));
    await userEvent.click(screen.getByRole("button", { name: "All columns" }));
    expect(screen.getByRole("cell", { name: "Behaviour" })).toBeInTheDocument();
    localStorage.clear();
  });

  it("shows the people of a module in a pop-up, not on the card", async () => {
    signedIn(me(), null, { "GET /projects/1/modules": json(200, [{ id: 7, project_id: 1, name: "System", assignees: [{ id: 3, username: "zey", title: "Engineer" }] }]) });
    mount("/projects/1/modules");
    const open = await screen.findByRole("button", { name: "Assigned people: System" });
    expect(screen.queryByText(/zey/)).not.toBeInTheDocument();
    await userEvent.click(open);
    expect(within(screen.getByRole("dialog")).getByText("zey")).toBeInTheDocument();
    expect(within(screen.getByRole("dialog")).getByText(/Engineer/)).toBeInTheDocument();
  });

  it("assigns people to a module from its card", async () => {
    const put = [];
    signedIn(me({ is_admin: true }), null, {
      "GET /projects/1/members": json(200, [{ user_id: 3, username: "ali", role: "viewer", full_name: "Ali Demir" }]),
      "GET /users": json(200, [{ id: 3, username: "ali", full_name: "Ali Demir" }]),
      "PUT /modules/7/assignees": (o) => { put.push(JSON.parse(o.body)); return json(200, {}); },
    });
    mount("/projects/1/modules");
    await userEvent.click((await screen.findAllByRole("button", { name: /^Add people:/ }))[0]);
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(await dialog.findByRole("checkbox", { name: "Ali Demir" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(put).toEqual([{ user_ids: [3] }]));
  });
});

describe("saved views", () => {
  it("saves what a table shows under a name, brings it back and deletes it", async () => {
    sessionStorage.setItem("traqs.token", "t");
    let saved = [JSON.stringify({ name: "Short", hidden: ["col.text"], values: {} })];
    fakeApi({
      "GET /auth/me": json(200, me({ is_admin: true })),
      "GET /projects": json(200, projects),
      "GET /projects/1": json(200, projects[0]),
      "GET /projects/1/modules": json(200, [{ id: 7, name: "System", assignees: [] }]),
      "GET /modules/7/objects": json(200, [{ id: 1, module_id: 7, parent_id: null, display_id: "REQ-0001", heading: "Power", text: "Long text", attributes: {}, approvals: [], children: [] }]),
      "GET /me/preferences/views.objects": () => json(200, { value: saved }),
      "PUT /me/preferences/views.objects": (o) => { saved = JSON.parse(o.body).value; return json(200, {}); },
      "PUT /me/preferences/hidden.objects": json(200, {}),
    });
    mount("/projects/1/modules/7");
    await screen.findByText("Long text");
    await userEvent.click(screen.getByText(/^Views/));
    await userEvent.click(await screen.findByRole("button", { name: "Short" }));
    expect(screen.queryByText("Long text")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add view" }));
    await userEvent.type(screen.getByRole("textbox", { name: "View name" }), "Mine");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(saved.map((v) => JSON.parse(v).name)).toEqual(["Short", "Mine"]));
    await userEvent.click(screen.getByText(/^(Views|Mine) /));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search views…" }), "sho");
    expect(screen.queryByRole("button", { name: "Mine" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Delete view: Short" }));
    await answer("Delete");
    await waitFor(() => expect(saved.map((v) => JSON.parse(v).name)).toEqual(["Mine"]));
  });
});

describe("search in an opened module", () => {
  it("keeps only the objects that match what is typed", async () => {
    sessionStorage.setItem("traqs.token", "t");
    const object = (id, heading) => ({ id, module_id: 7, parent_id: null, display_id: `REQ-000${id}`, heading, text: "", attributes: {}, approvals: [], children: [] });
    fakeApi({
      "GET /auth/me": json(200, me({ is_admin: true })),
      "GET /projects": json(200, projects),
      "GET /projects/1": json(200, projects[0]),
      "GET /projects/1/modules": json(200, [{ id: 7, name: "System", assignees: [] }]),
      "GET /modules/7/objects": json(200, [object(1, "Power supply"), object(2, "Cooling")]),
    });
    mount("/projects/1/modules/7");
    await screen.findByText("Cooling");
    await userEvent.type(screen.getByRole("searchbox", { name: "Search objects…" }), "power");
    expect(screen.getByText("Power supply")).toBeInTheDocument();
    expect(screen.queryByText("Cooling")).toBeNull();
  });
});

describe("bulk actions", () => {
  const object = (id, heading) => ({ id, module_id: 7, parent_id: null, display_id: `REQ-000${id}`, heading, text: "", attributes: { level: "UR" }, approvals: [], children: [] });
  const routes = (extra) => ({
    "GET /auth/me": json(200, me({ is_admin: true })),
    "GET /projects": json(200, projects),
    "GET /projects/1": json(200, projects[0]),
    "GET /projects/1/modules": json(200, [{ id: 7, name: "System", assignees: [] }]),
    "GET /modules/7/objects?flat=true": json(200, [object(1, "Power supply"), object(2, "Cooling")]),
    "GET /projects/1/relations": json(200, {}),
    "GET /projects/1/attributes": json(200, DEFS),
    "GET /attribute-types": json(200, TYPES),
    ...extra,
  });

  it("validates every ticked requirement after asking", async () => {
    sessionStorage.setItem("traqs.token", "t");
    const done = vi.fn(() => json(200, {}));
    fakeApi(routes({ "POST /objects/1/validation": done, "POST /objects/2/validation": done }));
    mount("/projects/1/requirements");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Select all" }));
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Validate" }));
    expect(done).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(2));
  });

  it("deletes only the ticked requirement, after asking", async () => {
    sessionStorage.setItem("traqs.token", "t");
    const first = vi.fn(() => json(200, {}));
    const second = vi.fn(() => json(200, {}));
    fakeApi(routes({ "DELETE /objects/1": first, "DELETE /objects/2": second }));
    mount("/projects/1/requirements");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Select REQ-0002" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Bulk actions" })).getByRole("button", { name: "Delete" }));
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(second).toHaveBeenCalledTimes(1));
    expect(first).not.toHaveBeenCalled();
  });

  const people = [{ id: 3, username: "ayse", full_name: "Ayse K", title: "", email: "" }];

  it("adds the chosen approvers to every ticked requirement", async () => {
    sessionStorage.setItem("traqs.token", "t");
    const first = vi.fn(() => json(200, {}));
    fakeApi(routes({ "GET /projects/1/reviewers": json(200, people), "PUT /objects/1/approvers": first }));
    mount("/projects/1/requirements");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Select REQ-0001" }));
    await userEvent.click(screen.getByRole("button", { name: "Assign people" }));
    await userEvent.click(await screen.findByRole("checkbox", { name: /Ayse K/ }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(first).toHaveBeenCalledTimes(1));
    expect(JSON.parse(first.mock.calls[0][0].body)).toEqual({ user_ids: [3] });
  });

  it("links the chosen test case to every ticked requirement", async () => {
    sessionStorage.setItem("traqs.token", "t");
    const link = vi.fn(() => json(201, {}));
    const test = { ...object(9, "Load test"), display_id: "TC-0009", attributes: { level: "TC" } };
    fakeApi(routes({ "GET /modules/7/objects?flat=true": json(200, [object(1, "Power supply"), test]), "POST /objects/9/links": link }));
    mount("/projects/1/requirements");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Select REQ-0001" }));
    await userEvent.click(screen.getByRole("button", { name: "Link tests" }));
    await userEvent.click(screen.getByRole("checkbox", { name: /TC-0009/ }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(link).toHaveBeenCalledTimes(1));
    expect(JSON.parse(link.mock.calls[0][0].body)).toEqual({ target_id: 1, type: "Verifies" });
  });

  it("offers ticking in an opened module too", async () => {
    sessionStorage.setItem("traqs.token", "t");
    const part = { ...object(5, "Pump"), attributes: {} };
    fakeApi(routes({ "GET /modules/7/objects": json(200, [part]) }));
    mount("/projects/1/modules/7");
    await userEvent.click(await screen.findByRole("checkbox", { name: "Select REQ-0005" }));
    const bar = screen.getByRole("group", { name: "Bulk actions" });
    expect(within(bar).getByRole("button", { name: "Assign people" })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });
});

describe("colour preference", () => {
  const colour = () => document.documentElement.style.getPropertyValue("--p-3c2a40");

  it("previews a colour, drops it on cancel and keeps it with the account on save", async () => {
    sessionStorage.setItem("traqs.token", "t");
    const save = vi.fn(() => json(200, {}));
    fakeApi({ "GET /auth/me": json(200, me()), "GET /projects": json(200, projects), "GET /me/preferences/theme": json(200, { value: null }), "PUT /me/preferences/theme": save });
    mount("/projects");
    const opener = await screen.findByRole("button", { name: "Colour theme" });
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Petrol" }));
    expect(colour()).toBe("#042c35");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(colour()).toBe("");
    expect(save).not.toHaveBeenCalled();
    await userEvent.click(opener);
    await userEvent.click(screen.getByRole("button", { name: "Petrol" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(JSON.parse(save.mock.calls[0][0].body)).toEqual({ value: ["petrol"] });
    expect(colour()).toBe("#042c35");
    localStorage.removeItem("traqs.theme");
    document.documentElement.removeAttribute("style");
  });
});

describe("language pop-up", () => {
  it("changes the language only when it is saved", async () => {
    sessionStorage.setItem("traqs.token", "t");
    fakeApi({ "GET /auth/me": json(200, me()), "GET /projects": json(200, projects) });
    mount("/projects");
    const open = async () => {
      await userEvent.click(await screen.findByRole("button", { name: /^Account:/ }));
      await userEvent.click(screen.getByRole("button", { name: /^Language/ }));
      await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Türkçe" }));
    };
    await open();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("link", { name: "Workspace" })).toBeInTheDocument();
    await open();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    expect(screen.getByRole("link", { name: "Çalışma alanı" })).toBeInTheDocument();
    localStorage.removeItem("traqs.lang");
  });
});
