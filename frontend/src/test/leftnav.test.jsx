import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LeftNav from "../components/LeftNav.jsx";
import { I18nProvider } from "../i18n.jsx";

vi.mock("../api.js", () => ({ get: () => Promise.resolve({}) }));
vi.mock("../auth.jsx", () => ({ useAuth: () => ({ user: { is_admin: true } }) }));

const show = () => render(<I18nProvider><MemoryRouter><LeftNav projectId={1} /></MemoryRouter></I18nProvider>);
const menu = () => screen.getByRole("navigation", { name: "Project navigation" });

describe("side menu", () => {
  beforeEach(() => { localStorage.clear(); localStorage.setItem("traqs.lang", "en"); });

  it("folds to its symbols with one button and remembers the choice", () => {
    show();
    const menu = screen.getByRole("navigation", { name: "Project navigation" });
    expect(screen.queryByRole("separator")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Narrow the menu" }));
    expect(menu.className).toContain("icons");
    expect(localStorage.getItem("traqs.nav")).toBe("narrow");
    fireEvent.click(screen.getByRole("button", { name: "Widen the menu" }));
    expect(menu.className).not.toContain("icons");
    expect(localStorage.getItem("traqs.nav")).toBe("wide");
  });
});
