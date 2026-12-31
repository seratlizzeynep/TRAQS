import { ACTIONS } from "./permissions.js";
// OpenAPI 3.0 description of the TRAQS REST API (served at /api/v1/openapi.json, UI at /api/v1/docs).
const idParam = { name: "id", in: "path", required: true, schema: { type: "integer" } };
const json = (schema) => ({ "application/json": { schema } });
const ref = (n) => ({ $ref: `#/components/schemas/${n}` });
const body = (schema) => ({ required: true, content: json(schema) });
const ok = (description, schema, code = "200") => ({
  [code]: schema ? { description, content: json(schema) } : { description },
});
const errs = {
  401: { description: "Missing, invalid or expired token" },
  403: { description: "No permission for this project or action" },
  404: { description: "Not found" },
  422: { description: "Validation error" },
};
const op = (summary, tag, { params = [], requestBody, responses, secured = true } = {}) => ({
  summary,
  tags: [tag],
  parameters: params,
  ...(requestBody ? { requestBody } : {}),
  ...(secured ? { security: [{ bearerAuth: [] }] } : {}),
  responses: { ...responses, ...(secured ? errs : {}) },
});
const arr = (s) => ({ type: "array", items: s });

export const openapi = {
  openapi: "3.0.3",
  info: {
    title: "TRAQS REST API",
    version: "1.0.0",
    description:
      "Versioned REST API (all paths live under /api/v1). Authenticate with a JWT in the " +
      "`Authorization: Bearer <token>` header. Calls without a grant for the project are rejected with 403.",
  },
  servers: [{ url: "/api/v1" }],
  tags: [
    { name: "Projects" },
    { name: "Modules" },
    { name: "Objects" },
    { name: "Links" },
    { name: "Traceability" },
    { name: "Meta" },
    { name: "Auth" },
    { name: "Users" },
    { name: "Attributes" },
  ],
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    schemas: {
      Project: {
        type: "object",
        properties: { id: { type: "integer" }, name: { type: "string" }, description: { type: "string" } },
      },
      ProjectInput: {
        type: "object",
        required: ["name"],
        properties: { name: { type: "string", maxLength: 200 }, description: { type: "string" }, icon: { type: "string", description: "Symbol of a project card" }, color: { type: "string", description: "Colour of a project card" } },
      },
      ProjectUpdate: {
        type: "object",
        properties: { name: { type: "string", maxLength: 200 }, description: { type: "string" }, icon: { type: "string", description: "Symbol of a project card" }, color: { type: "string", description: "Colour of a project card" } },
      },
      Module: {
        type: "object",
        properties: {
          id: { type: "integer" },
          project_id: { type: "integer" },
          name: { type: "string" },
          description: { type: "string" },
        },
      },
      Object: {
        type: "object",
        properties: {
          id: { type: "integer" },
          display_id: { type: "string", example: "REQ-0001" },
          module_id: { type: "integer" },
          parent_id: { type: "integer", nullable: true },
          position: { type: "integer", description: "0-based index among siblings" },
          heading: { type: "string" },
          text: { type: "string" },
          validation_status: { type: "string", enum: ["not_reviewed", "validated", "rejected"] },
          validated_by: { type: "string", nullable: true, description: "Reviewer who set the status" },
          validated_at: { type: "string", nullable: true, description: "When the status was set (ISO 8601)" },
          attributes: ref("AttributeValues"),
        },
      },
      ObjectNode: {
        allOf: [ref("Object"), { type: "object", properties: { children: arr({ $ref: "#/components/schemas/ObjectNode" }) } }],
      },
      ObjectInput: {
        type: "object",
        properties: {
          heading: { type: "string", maxLength: 300 },
          text: { type: "string" },
          parent_id: { type: "integer", nullable: true },
          position: { type: "integer", minimum: 0, description: "Omitted = append" },
        },
      },
      ObjectUpdate: {
        type: "object",
        properties: { heading: { type: "string", maxLength: 300 }, text: { type: "string" } },
      },
      ObjectMove: {
        type: "object",
        properties: { parent_id: { type: "integer", nullable: true }, position: { type: "integer", minimum: 0 } },
      },
      LinkEnd: {
        type: "object",
        properties: {
          id: { type: "integer" },
          display_id: { type: "string", example: "REQ-0001" },
          heading: { type: "string" },
          module_id: { type: "integer" },
          module_name: { type: "string" },
          deleted: { type: "boolean" },
        },
      },
      LinkType: {
        type: "object",
        properties: {
          name: { type: "string", example: "Derives" },
          inverse: { type: "string", example: "Derived from", description: "How the target reads the link" },
          description: { type: "string" },
          informative: { type: "boolean", description: "Not counted in coverage" },
          rule: {
            type: "object",
            nullable: true,
            properties: {
              description: { type: "string", description: "Default (English) text of the rule" },
              descriptions: { type: "object", description: "The same text per language, e.g. { \"tr\": \"...\" }" },
              allow: { description: '"any" or a list of [from, to] kind pairs' },
            },
          },
        },
      },
      LinkRuleStatus: {
        type: "object",
        description: "How the link stands against the link rules: ok, gap (skips a level, allowed) or violation (breaks a rule, e.g. after a Level changed)",
        properties: { status: { type: "string", enum: ["ok", "gap", "violation"] }, message: { type: "string" } },
      },
      Link: {
        type: "object",
        properties: {
          id: { type: "integer" },
          source_id: { type: "integer" },
          target_id: { type: "integer" },
          type: { type: "string", example: "Derives" },
          suspect: { type: "integer", enum: [0, 1], description: "1 when an end of the link was deleted" },
          source: ref("LinkEnd"),
          target: ref("LinkEnd"),
          rule: ref("LinkRuleStatus"),
        },
      },
      Role: { type: "string", enum: ["admin", "author", "reviewer", "viewer"] },
      LoginInput: {
        type: "object",
        required: ["username", "password"],
        properties: { username: { type: "string" }, password: { type: "string", format: "password" } },
      },
      User: {
        type: "object",
        properties: {
          id: { type: "integer" },
          username: { type: "string" },
          is_admin: { type: "boolean" },
          locked: { type: "boolean" },
        },
      },
      UserInput: {
        type: "object",
        required: ["username", "password"],
        description: "full_name and email are also required unless is_admin is true",
        properties: {
          username: { type: "string" },
          password: { type: "string", minLength: 8 },
          is_admin: { type: "boolean" },
          full_name: { type: "string" },
          email: { type: "string", format: "email" },
          title: { type: "string" },
        },
      },
      Member: {
        type: "object",
        properties: { user_id: { type: "integer" }, username: { type: "string" }, role: ref("Role") },
      },
      AttributeType: {
        type: "object",
        properties: {
          type: { type: "string", example: "number" },
          label: { type: "string" },
          input: { type: "string", enum: ["text", "number", "select", "date"] },
          option_fields: arr({ type: "object", properties: { key: { type: "string" }, label: { type: "string" }, kind: { type: "string" } } }),
        },
      },
      AttributeDefinition: {
        type: "object",
        properties: {
          id: { type: "integer" },
          project_id: { type: "integer" },
          key: { type: "string", example: "priority" },
          name: { type: "string" },
          description: { type: "string" },
          type: { type: "string", example: "enumeration" },
          options: { type: "object", example: { values: ["Must", "Should", "Could"] } },
          position: { type: "integer" },
        },
      },
      AttributeDefinitionInput: {
        type: "object",
        required: ["name", "type"],
        properties: {
          name: { type: "string" },
          key: { type: "string", description: "Optional; derived from the name when omitted" },
          description: { type: "string" },
          type: { type: "string" },
          options: { type: "object" },
        },
      },
      AttributeValues: {
        type: "object",
        additionalProperties: true,
        description: "Map of attribute key to value; null clears a value",
        example: { priority: "Must", weight: 3.5 },
      },
      BlacklistEntry: {
        type: "object",
        properties: { display_id: { type: "string" }, deleted_at: { type: "string", format: "date-time" } },
      },
    },
  },
  paths: {
    "/auth/login": {
      post: op("Log in; returns a JWT (expires after 30 min of inactivity, account locks after 5 failures)", "Auth", {
        secured: false,
        requestBody: body(ref("LoginInput")),
        responses: {
          ...ok("Token", {
            type: "object",
            properties: {
              token: { type: "string" },
              token_type: { type: "string", example: "Bearer" },
              inactivity_timeout_sec: { type: "integer" },
              user: ref("User"),
            },
          }),
          401: { description: "Invalid credentials" },
          423: { description: "Account locked" },
        },
      }),
    },
    "/auth/logout": { post: op("End the session", "Auth", { responses: ok("Logged out", null, "204") }) },
    "/auth/password": {
      post: op("Change your own password; ends your other sessions", "Auth", {
        requestBody: body({ type: "object", required: ["current_password", "new_password"], properties: { current_password: { type: "string", format: "password" }, new_password: { type: "string", minLength: 8, format: "password" } } }),
        responses: ok("Password changed", null, "204"),
      }),
    },
    "/auth/sessions": {
      get: op("Your open sessions and your previous login", "Auth", { responses: ok("Sessions", { type: "object" }) }),
      delete: op("End all your other sessions", "Auth", { responses: ok("Ended", null, "204") }),
    },
    "/auth/sessions/{sessionId}": {
      delete: op("End one of your sessions", "Auth", { params: [{ name: "sessionId", in: "path", required: true, schema: { type: "integer" } }], responses: ok("Ended", null, "204") }),
    },
    "/auth/me": {
      get: op("Current user and memberships", "Auth", {
        responses: ok("User", {
          allOf: [ref("User"), { type: "object", properties: { memberships: arr({ type: "object" }) } }],
        }),
      }),
    },
    "/users": {
      get: op("List users (administrator)", "Users", { responses: ok("Users", arr(ref("User"))) }),
      post: op("Create a user (administrator)", "Users", {
        requestBody: body(ref("UserInput")),
        responses: ok("Created", ref("User"), "201"),
      }),
    },
    "/me/preferences/{key}": {
      get: op("A preference of the signed-in user (null when never saved)", "Users", {
        params: [{ name: "key", in: "path", required: true, schema: { type: "string" } }],
        responses: ok("Preference", { type: "object" }),
      }),
      put: op("Save a preference of the signed-in user", "Users", {
        params: [{ name: "key", in: "path", required: true, schema: { type: "string" } }],
        requestBody: body({ type: "object", required: ["value"], properties: { value: { type: "array", items: { type: "string" } } } }),
        responses: ok("Preference", { type: "object" }),
      }),
    },
    "/me/overview": {
      get: op("The state of each project the user is a member of: requirement approvals, requirements without a test, failed tests and suspect links", "Projects", {
        responses: { 200: { description: "One entry per project" } },
      }),
    },
    "/me/home": {
      get: op("Totals over the projects the user is a member of, what is waiting for the user and what the team did last", "Projects", {
        responses: { 200: { description: "totals, waiting and activity" } },
      }),
    },
    "/me/work": {
      get: op("What waits for the signed-in user in every project: approvals asked of them and parts of their modules", "Users", {
        responses: ok("Work items with their status", { type: "array", items: { type: "object" } }),
      }),
    },
    "/modules/{id}/assignees": {
      put: op("Set the people responsible for a module", "Modules", {
        params: [idParam],
        requestBody: body({ type: "object", required: ["user_ids"], properties: { user_ids: { type: "array", items: { type: "integer" } } } }),
        responses: ok("Assignment", { type: "object" }),
      }),
    },
    "/projects/{id}/roles": {
      get: op("Roles of the project: built-in ones and its own (project administrator)", "Users", { params: [idParam], responses: ok("Roles", { type: "array", items: { type: "object" } }) }),
      post: op("Define a role", "Users", {
        params: [idParam],
        requestBody: body({ type: "object", required: ["name"], properties: { name: { type: "string" }, active: { type: "boolean" }, permissions: { type: "array", items: { type: "string", enum: ACTIONS } } } }),
        responses: ok("Role", { type: "object" }, "201"),
      }),
    },
    "/projects/{id}/roles/{ref}": {
      patch: op("Rename, activate or change the access of a role", "Users", { params: [idParam, { name: "ref", in: "path", required: true, schema: { type: "string" } }], requestBody: body({ type: "object" }), responses: ok("Role", { type: "object" }) }),
      delete: op("Delete a role; its members leave the project", "Users", { params: [idParam, { name: "ref", in: "path", required: true, schema: { type: "string" } }], responses: ok("Deleted", null, "204") }),
    },
    "/users/{id}": {
      patch: op("Change the user name, full name, e-mail or job title", "Users", { params: [idParam], requestBody: body({ type: "object" }), responses: ok("User", ref("User")) }),
      delete: op("Delete a user account (administrator); refused for your own account and for users with approval votes", "Users", { params: [idParam], responses: ok("Deleted", null, "204") }),
    },
    "/users/{id}/unlock": {
      post: op("Unlock a locked account (administrator)", "Users", { params: [idParam], responses: ok("User", ref("User")) }),
    },
    "/users/{id}/password": {
      put: op("Set a new password for a user (administrator); unlocks the account and ends its sessions", "Users", {
        params: [idParam],
        requestBody: body({ type: "object", required: ["password"], properties: { password: { type: "string", minLength: 8, format: "password" } } }),
        responses: ok("Password changed", null, "204"),
      }),
    },
    "/projects/{id}/members": {
      get: op("Members and roles of a project", "Projects", { params: [idParam], responses: ok("Members", arr(ref("Member"))) }),
    },
    "/projects/{id}/members/{userId}/permissions": {
      put: op("Set the permissions a member has on top of the role (project administrator)", "Projects", {
        params: [idParam, { name: "userId", in: "path", required: true, schema: { type: "integer" } }],
        requestBody: body({ type: "object", required: ["permissions"], properties: { permissions: { type: "array", items: { type: "string", enum: ACTIONS } } } }),
        responses: ok("Member permissions", { type: "object" }),
      }),
    },
    "/projects/{id}/members/{userId}": {
      put: op("Set the role of a user in a project", "Projects", {
        params: [idParam, { name: "userId", in: "path", required: true, schema: { type: "integer" } }],
        requestBody: body({ type: "object", required: ["role"], properties: { role: ref("Role") } }),
        responses: ok("Member", ref("Member")),
      }),
      delete: op("Remove a user from a project", "Projects", {
        params: [idParam, { name: "userId", in: "path", required: true, schema: { type: "integer" } }],
        responses: ok("Removed", null, "204"),
      }),
    },
    "/openapi.json": { get: op("This document", "Meta", { secured: false, responses: ok("OpenAPI document") }) },
    "/projects": {
      get: op("List the projects the caller may access", "Projects", { responses: ok("Projects", arr(ref("Project"))) }),
      post: op("Create a project", "Projects", {
        requestBody: body(ref("ProjectInput")),
        responses: ok("Created", ref("Project"), "201"),
      }),
    },
    "/projects/{id}": {
      get: op("Read a project", "Projects", { params: [idParam], responses: ok("Project", ref("Project")) }),
      patch: op("Update a project", "Projects", {
        params: [idParam],
        requestBody: body(ref("ProjectUpdate")),
        responses: ok("Project", ref("Project")),
      }),
      delete: op("Delete a project with its modules and objects", "Projects", {
        params: [idParam],
        responses: ok("Deleted", null, "204"),
      }),
    },
    "/projects/{id}/modules": {
      get: op("List modules of a project", "Modules", { params: [idParam], responses: ok("Modules", arr(ref("Module"))) }),
      post: op("Create a module", "Modules", {
        params: [idParam],
        requestBody: body(ref("ProjectInput")),
        responses: ok("Created", ref("Module"), "201"),
      }),
    },
    "/attribute-types": {
      get: op("Registered attribute types and the options each one accepts", "Attributes", { responses: ok("Types", arr(ref("AttributeType"))) }),
    },
    "/projects/{id}/attributes": {
      get: op("Attribute definitions of a project", "Attributes", { params: [idParam], responses: ok("Definitions", arr(ref("AttributeDefinition"))) }),
      post: op("Define a typed attribute (invalid options are rejected)", "Attributes", {
        params: [idParam],
        requestBody: body(ref("AttributeDefinitionInput")),
        responses: ok("Created", ref("AttributeDefinition"), "201"),
      }),
    },
    "/projects/{id}/attributes/defaults": {
      post: op("Add the configured default attributes the project does not have yet", "Attributes", {
        params: [idParam],
        responses: ok("Added definitions", arr(ref("AttributeDefinition")), "201"),
      }),
    },
    "/projects/{id}/attributes/order": {
      put: op("Set the order of the attributes (all ids, in the new order)", "Attributes", {
        params: [idParam],
        requestBody: body({ type: "object", required: ["ids"], properties: { ids: arr({ type: "integer" }) } }),
        responses: ok("Definitions", arr(ref("AttributeDefinition"))),
      }),
    },
    "/attributes/{id}": {
      get: op("Read an attribute definition", "Attributes", { params: [idParam], responses: ok("Definition", ref("AttributeDefinition")) }),
      patch: op("Change name, description or options (type and key are fixed; stored values must stay valid)", "Attributes", {
        params: [idParam],
        requestBody: body({ type: "object", properties: { name: { type: "string" }, description: { type: "string" }, options: { type: "object" } } }),
        responses: ok("Definition", ref("AttributeDefinition")),
      }),
      delete: op("Delete a definition together with its values", "Attributes", { params: [idParam], responses: ok("Deleted", null, "204") }),
    },
    "/objects/{id}/attributes": {
      put: op("Set or clear attribute values of an object (validated against the attribute types)", "Attributes", {
        params: [idParam],
        requestBody: body(ref("AttributeValues")),
        responses: ok("Object", ref("Object")),
      }),
    },
    "/projects/{id}/search": {
      get: op("Search objects of the project by ID and text (deleted objects are not returned)", "Projects", {
        params: [
          idParam,
          { name: "q", in: "query", required: true, schema: { type: "string" }, description: "e.g. REQ-0003 or a word" },
          { name: "limit", in: "query", schema: { type: "integer", default: 20, maximum: 100 } },
        ],
        responses: ok("Matches", arr({
          type: "object",
          properties: {
            id: { type: "integer" },
            display_id: { type: "string" },
            heading: { type: "string" },
            text: { type: "string" },
            module_id: { type: "integer" },
            module_name: { type: "string" },
          },
        })),
      }),
    },
    "/projects/{id}/id-blacklist": {
      get: op("IDs of deleted objects that are never issued again", "Projects", {
        params: [idParam],
        responses: ok("Blacklist", arr(ref("BlacklistEntry"))),
      }),
    },
    "/modules/{id}": {
      get: op("Read a module", "Modules", { params: [idParam], responses: ok("Module", ref("Module")) }),
      patch: op("Update a module", "Modules", {
        params: [idParam],
        requestBody: body(ref("ProjectUpdate")),
        responses: ok("Module", ref("Module")),
      }),
      delete: op("Delete a module", "Modules", { params: [idParam], responses: ok("Deleted", null, "204") }),
    },
    "/modules/{id}/objects": {
      get: op("Objects of a module as an ordered tree", "Objects", {
        params: [idParam, { name: "flat", in: "query", schema: { type: "boolean" }, description: "Flat list instead of tree" }],
        responses: ok("Tree", arr(ref("ObjectNode"))),
      }),
      post: op("Create an object (optionally under a parent, at a position)", "Objects", {
        params: [idParam],
        requestBody: body(ref("ObjectInput")),
        responses: ok("Created", ref("Object"), "201"),
      }),
    },
    "/objects/{id}": {
      get: op("Read an object", "Objects", { params: [idParam], responses: ok("Object", ref("Object")) }),
      patch: op("Update heading/text", "Objects", {
        params: [idParam],
        requestBody: body(ref("ObjectUpdate")),
        responses: ok("Object", ref("Object")),
      }),
      delete: op("Soft-delete an object and its subtree; IDs are blacklisted", "Objects", {
        params: [idParam],
        responses: ok("Deleted", null, "204"),
      }),
    },
    "/objects/{id}/move": {
      post: op("Re-parent and/or reorder an object", "Objects", {
        params: [idParam],
        requestBody: body(ref("ObjectMove")),
        responses: ok("Object", ref("Object")),
      }),
    },
    "/link-types": {
      get: op("Link types and the rule of each (config/link-rules.json)", "Links", { responses: ok("Types", arr(ref("LinkType"))) }),
    },
    "/projects/{id}/link-issues": {
      get: op("Links of the project that skip a level (gap) or no longer satisfy the link rules", "Links", {
        params: [idParam],
        responses: ok("Links with rule.status gap or violation", arr(ref("Link"))),
      }),
    },
    "/projects/{id}/trace-tree": {
      get: op("Traceability tree: branches from every top-level requirement (UR) down to the tests, gaps marked, coverage and test results rolled up per branch", "Traceability", {
        params: [idParam],
        responses: ok("Tree", { type: "object" }),
      }),
    },
    "/projects/{id}/analysis": {
      get: op("Runs of the chain analysis of a project, newest first", "Analysis", { params: [idParam], responses: ok("Runs", arr({ type: "object" })) }),
      post: op("Start the chain analysis; it runs in the background (202). A project has one running analysis at a time", "Analysis", {
        params: [idParam],
        responses: { 202: { description: "The started or already running analysis" } },
      }),
    },
    "/analysis/{id}": {
      get: op("Status, progress (0-100) and, when done, result of an analysis run: coverage, orphans, suspect links, quality and domain compliance", "Analysis", {
        params: [idParam],
        responses: ok("Run", { type: "object" }),
      }),
    },
    "/projects/{id}/intake": {
      get: op("Intake runs of a project, newest first", "AI", { params: [idParam], responses: ok("Runs", arr({ type: "object" })) }),
      post: op("Draft requirements from a document (text-based PDF, Word .docx or UTF-8 text, at most 10 MB): { filename, content in base64, mode: auto (default, drafted by the AI service) or manual (text only) }. Runs in the background (202) and changes no requirement", "AI", {
        params: [idParam],
        responses: { 202: { description: "The started run" } },
      }),
    },
    "/intake/{id}": {
      get: op("Status, progress and drafts of an intake run", "AI", { params: [idParam], responses: ok("Run", { type: "object" }) }),
      patch: op("Rename a document ({ name }) or save the work on its drafts ({ items })", "AI", { params: [idParam], responses: ok("Run", { type: "object" }) }),
      delete: op("Delete a finished intake run and the text kept with it", "AI", { params: [idParam], responses: { 204: { description: "Deleted" } } }),
    },
    "/projects/{id}/kinds": {
      get: op("The levels and test types in use in a project", "Projects", { params: [idParam], responses: ok("Values", { type: "object" }) }),
    },
    "/projects/{id}/relations": {
      get: op("Per object: the objects it hangs under and the number of tests verifying it", "Traceability", {
        params: [idParam],
        responses: ok("Relations by object id", { type: "object" }),
      }),
    },
    "/projects/{id}/trace-coverage": {
      get: op("Level-by-level coverage (UR to SR, SR to SW, SW to test, end to end), orphans, skipped levels, suspect links and test usage", "Traceability", {
        params: [idParam],
        responses: ok("Coverage", { type: "object" }),
      }),
    },
    "/objects/{id}/links": {
      get: op("Links of an object (both directions, also across modules)", "Links", { params: [idParam], responses: ok("Links", arr(ref("Link"))) }),
      post: op("Create a typed link from this object to another object of the same project", "Links", {
        params: [idParam],
        requestBody: body({
          type: "object",
          required: ["target_id", "type"],
          properties: { target_id: { type: "integer" }, type: { type: "string", description: "One of GET /link-types" } },
        }),
        responses: { ...ok("Created", ref("Link"), "201"), 409: { description: "This link already exists" }, 422: { description: "Breaks a link rule (the message names the rule), would create a cycle, or is otherwise invalid" } },
      }),
    },
    "/objects/{id}/validation": {
      post: op("Set the validation status of an object (Reviewer or Admin); reviewer name and date are stored", "Objects", {
        params: [idParam],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["status"], properties: { status: { type: "string", enum: ["not_reviewed", "validated", "rejected"] } } } } } },
        responses: { ...ok("The object", ref("Object")), 403: { description: "Only a Reviewer may set the status" }, 422: { description: "Unknown status" } },
      }),
    },
    "/objects/{id}/test-result": {
      post: op("Record the outcome of a test case; a failure notifies those who look after it", "Objects", {
        params: [idParam],
        requestBody: body({ type: "object", required: ["result"], properties: { result: { type: "string", enum: ["not_run", "passed", "failed"] } } }),
        responses: { ...ok("The object", ref("Object")), 422: { description: "Unknown result, or not a test case" } },
      }),
    },
    "/objects/{id}/details": {
      get: op("Rationale, acceptance criteria, tags and attached files of an object", "Objects", { params: [idParam], responses: ok("{rationale, criteria, tags, attachments}") }),
      put: op("Change rationale, acceptance criteria or tags; fields that are not sent stay", "Objects", {
        params: [idParam],
        requestBody: body({ type: "object", properties: { rationale: { type: "string" }, criteria: { type: "array", items: { type: "object" } }, tags: { type: "array", items: { type: "string" } } } }),
        responses: ok("The details"),
      }),
    },
    "/projects/{id}/details": { get: op("Details of every object of a project that has any", "Objects", { params: [idParam], responses: ok("Details by object id") }) },
    "/objects/{id}/attachments": {
      post: op("Attach a file (base64, at most 5 MB)", "Objects", { params: [idParam], requestBody: body({ type: "object", required: ["name", "data"], properties: { name: { type: "string" }, data: { type: "string" } } }), responses: ok("The files", undefined, "201") }),
    },
    "/attachments/{id}": {
      get: op("Download an attached file", "Objects", { params: [idParam], responses: ok("The file") }),
      delete: op("Remove an attached file", "Objects", { params: [idParam], responses: ok("Deleted", null, "204") }),
    },
    "/objects/{id}/comments": {
      get: op("The comments of an object and the people who can be mentioned", "Comments", { params: [idParam], responses: ok("{comments, people}") }),
      post: op("Comment on an object (needs write permission); each @username mentioned gets a notification", "Comments", {
        params: [idParam],
        requestBody: body({ type: "object", required: ["text"], properties: { text: { type: "string", maxLength: 4000 } } }),
        responses: ok("The comment", undefined, "201"),
      }),
    },
    "/notifications": { get: op("The signed-in user's notifications, newest first", "Comments", { responses: ok("Notifications") }) },
    "/notifications/read": {
      post: op("Mark one notification (id) or all of them as read", "Comments", {
        requestBody: body({ type: "object", properties: { id: { type: "integer" } } }),
        responses: ok("Done", undefined, "204"),
      }),
    },
    "/objects/{id}/impact": {
      get: op("Impact query: every requirement, design item and test case below the object (recursive), with level, depth and validation status", "Traceability", { params: [idParam], responses: ok("Impact") }),
    },
    "/projects/{id}/reviewers": {
      get: op("Users who can be chosen as approvers (project Reviewers and Admins, global admins)", "Objects", { params: [idParam], responses: ok("Users") }),
    },
    "/objects/{id}/approvers": {
      put: op("Choose the approvers of an object; the status becomes Validated when all approved, Rejected when one rejected", "Objects", {
        params: [idParam],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["user_ids"], properties: { user_ids: { type: "array", items: { type: "integer" } } } } } } },
        responses: { ...ok("The object", ref("Object")), 422: { description: "A user cannot approve in this project" } },
      }),
    },
    "/links/{id}/clear-suspect": {
      post: op("Clear the suspect flag of a link; a written reason is required and is logged with user and time", "Links", {
        params: [idParam],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["reason"], properties: { reason: { type: "string" } } } } } },
        responses: { ...ok("The link, no longer suspect", ref("Link")), 409: { description: "The link is not suspect" }, 422: { description: "Reason missing or empty" } },
      }),
    },
    "/links/{id}/clearances": {
      get: op("History of cleared suspect flags of a link (reason, user, time)", "Links", { params: [idParam], responses: ok("Clearances") }),
    },
    "/links/{id}": {
      delete: op("Delete a link", "Links", { params: [idParam], responses: ok("Deleted", null, "204") }),
    },
  },
};

// Swagger UI loaded from a pinned CDN version.
export const docsHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>TRAQS API</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui.css"></head>
<body><div id="ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5.17.14/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({ url: "openapi.json", dom_id: "#ui" });</script></body></html>`;
