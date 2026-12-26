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

  it("moves to the right and remembers it", () => {
    const { unmount } = show();
    fireEvent.click(screen.getByRole("button", { name: "Put the menu on the right" }));
    expect(menu()).toHaveClass("right");
    unmount();
    show();
    expect(menu()).toHaveClass("right");
  });

  it("is widened from the keyboard, within its limits", () => {
    show();
    const edge = screen.getByRole("separator", { name: "Set the width of the menu" });
    fireEvent.keyDown(edge, { key: "ArrowRight" });
    expect(localStorage.getItem("traqs.navWidth")).toBe("280");
    for (let i = 0; i < 20; i += 1) fireEvent.keyDown(edge, { key: "ArrowLeft" });
    expect(localStorage.getItem("traqs.navWidth")).toBe("210");
  });
});
