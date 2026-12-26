import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth.jsx";
import { I18nProvider } from "../i18n.jsx";
import Login from "../pages/Login.jsx";

const show = () => render(<I18nProvider><AuthProvider><Login /></AuthProvider></I18nProvider>);

afterEach(() => { localStorage.clear(); sessionStorage.clear(); vi.unstubAllGlobals(); });

describe("remembered username", () => {
  it("asks only for the password, until another account is chosen", async () => {
    localStorage.setItem("traqs.lang", "en");
    localStorage.setItem("traqs.lastUser", "admin");
    show();
    expect(await screen.findByRole("heading", { name: "Hello, admin" })).toBeInTheDocument();
    expect(screen.queryByLabelText("User name")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Sign in with another account" }));
    expect(screen.getByLabelText("User name")).toHaveValue("");
    expect(localStorage.getItem("traqs.lastUser")).toBeNull();
  });

  it("is saved after a successful sign-in only", async () => {
    localStorage.setItem("traqs.lang", "en");
    let ok = false;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(ok ? { token: "t" } : { detail: "no" }), { status: ok ? 200 : 401, headers: { "content-type": "application/json" } })));
    show();
    await userEvent.type(await screen.findByLabelText("User name"), "ada");
    await userEvent.type(screen.getByLabelText("Password"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await screen.findByRole("alert");
    expect(localStorage.getItem("traqs.lastUser")).toBeNull();
    ok = true;
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await vi.waitFor(() => expect(localStorage.getItem("traqs.lastUser")).toBe("ada"));
  });
});
