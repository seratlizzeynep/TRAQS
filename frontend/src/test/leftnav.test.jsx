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

  it("is made shorter and taller again from the keyboard or a double click", () => {
    show();
    const edge = screen.getByRole("separator", { name: "Set the height of the menu (double-click: full)" });
    fireEvent.keyDown(edge, { key: "ArrowDown" });
    expect(menu()).toHaveClass("sized");
    fireEvent.doubleClick(edge);
    expect(menu()).not.toHaveClass("sized");
  });

  it("is widened from the keyboard, within its limits", () => {
    show();
    const edge = screen.getByRole("separator", { name: "Set the width of the menu" });
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    expect(localStorage.getItem("traqs.navWidth")).toBe("280");
    for (let i = 0; i < 20; i += 1) fireEvent.keyDown(edge, { key: "ArrowLeft" });
    expect(localStorage.getItem("traqs.navWidth")).toBe("200");
  });
});
