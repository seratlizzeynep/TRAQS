import { test } from "node:test";
import assert from "node:assert/strict";
import { ensureAdmin } from "../src/auth.js";
import { PERSON, setup } from "./helpers.js";

const login = async (c, username, password) =>
  c.withToken((await c.withToken(null).post("/auth/login", { username, password })).body.token);

test("a password set by somebody else must be changed before anything else is possible", async () => {
  const c = await setup({ forcePasswordChange: true });
  try {
    const u = (await c.post("/users", { ...PERSON, username: "ali", password: "first-password" })).body;
    let ali = await login(c, "ali", "first-password");
    assert.equal((await ali.get("/auth/me")).body.must_change_password, true);
    assert.equal((await ali.get("/projects")).status, 403);
    const change = (current_password, new_password) => ali.post("/auth/password", { current_password, new_password });
    assert.equal((await change("wrong-password", "second-password")).status, 422);
    assert.equal((await change("first-password", "short")).status, 422);
    assert.equal((await change("first-password", "first-password")).status, 409);
    const other = await login(c, "ali", "first-password");
    assert.equal((await change("first-password", "second-password")).status, 204);
    assert.equal((await ali.get("/projects")).status, 200);
    assert.equal((await other.get("/auth/me")).status, 401); // other sessions end

    await c.put(`/users/${u.id}/password`, { password: "reset-password" });
    ali = await login(c, "ali", "reset-password");
    assert.equal((await ali.get("/projects")).status, 403);
  } finally {
    c.close();
  }
});

test("the first administrator changes the password too, and guessing locks the account", async () => {
  const c = await setup({ forcePasswordChange: true, maxFailedLogins: 2 });
  try {
    c.db.prepare("DELETE FROM users").run();
    await ensureAdmin(c.db, "admin", "12345");
    const admin = await login(c, "admin", "12345");
    assert.equal((await admin.get("/projects")).status, 403);
    const guess = () => admin.post("/auth/password", { current_password: "nope", new_password: "long-enough-pw" });
    assert.equal((await guess()).status, 422);
    assert.equal((await guess()).status, 423);
    assert.equal((await admin.get("/auth/me")).status, 401);
  } finally {
    c.close();
  }
});
