import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyTheme, SEE_THROUGH, SHADES, shade, THEMES } from "../theme.js";

const css = readFileSync("src/styles.css", "utf8");
const used = (prefix) => [...new Set([...css.matchAll(new RegExp(`var\\(--${prefix}-([0-9a-f]{6})`, "g"))].map((m) => m[1]))];

describe("colour themes", () => {
  it("knows every shade the stylesheet takes from the theme", () => {
    expect(used("p").filter((h) => !SHADES.includes(h))).toEqual([]);
    expect(used("pr").filter((h) => !SEE_THROUGH.includes(h))).toEqual([]);
  });

  it("turns the main plum into exactly the chosen colour, and the classic one changes nothing", () => {
    expect(shade("3c2a40", "#042c35")).toEqual([4, 44, 53]);
    applyTheme("petrol");
    expect(document.documentElement.style.getPropertyValue("--p-3c2a40")).toBe("#042c35");
    applyTheme(THEMES[0].id);
    expect(document.documentElement.style.getPropertyValue("--p-3c2a40")).toBe("");
  });
});
