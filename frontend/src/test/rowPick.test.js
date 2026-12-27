import { afterEach, expect, test } from "vitest";
import { pickRow } from "../rowPick.js";

afterEach(() => { document.body.innerHTML = ""; });

test("a click on a free spot marks one row; controls are left alone; a second click clears it", () => {
  document.body.innerHTML = `<table><tbody>
    <tr><td id="a">one</td><td><button id="b">edit</button></td></tr>
    <tr><td id="c">two</td></tr>
  </tbody></table>`;
  document.addEventListener("click", pickRow);
  const marked = () => [...document.querySelectorAll("tr")].map((r) => r.hasAttribute("data-picked"));
  document.getElementById("b").click();
  expect(marked()).toEqual([false, false]);
  document.getElementById("a").click();
  expect(marked()).toEqual([true, false]);
  document.getElementById("c").click();
  expect(marked()).toEqual([false, true]);
  document.getElementById("c").click();
  expect(marked()).toEqual([false, false]);
  document.removeEventListener("click", pickRow);
});
