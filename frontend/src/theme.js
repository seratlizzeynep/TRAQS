// The colour themes. Only the dark plum shades of the stylesheet change; gold, white and the status
// colours stay. In styles.css such a shade is written var(--p-rrggbb, #rrggbb), so that without a
// theme (or with the classic one) the page looks exactly as written there.
export const THEMES = [
  { id: "plum", color: "#3c2a40" },
  { id: "claret", color: "#370f20" },
  { id: "damson", color: "#320d2b" },
  { id: "aubergine", color: "#280f30" },
  { id: "petrol", color: "#042c35" },
  { id: "violet", color: "#250c3b" },
  { id: "black", color: "#161617" },
  { id: "navy", color: "#0c1028" },
  { id: "brown", color: "#251810" },
  { id: "night", color: "#0e0b2b" },
  { id: "slate", color: "#1c2833" },
  { id: "emerald", color: "#042218" },
  { id: "graphite", color: "#1d1f21" },
  { id: "mahogany", color: "#380c08" },
  { id: "ink", color: "#121f33" },
];

export const SHADES = "111013 1b0910 241a27 2a212c 2c2230 2d2030 332935 352b37 3c2a40 3c313f 483a4c 4d3652 522246 54405a 57445c 5a3a70 5d4f61 5d5262 6b2d5c 6b3f78 30102a 3a1433 2a0c22 181019 4a153d 3a0f30 2b0f27 6b4a62 363138 3d1530 4a1c41 5a1a4b 33112a 270b20 40183a 33102b 42123a 210b1d 57204a 6d5572 6d6270 725a77 7a6a80 816887 9a7fa0 d3c2de 47083f 2f0429 5c1451".split(" ");
// the shades used with transparency, set as "r, g, b"
export const SEE_THROUGH = "3c2a40 57445c 6b2d5c".split(" ");

const CLASSIC = THEMES[0].color;
const KEY = "traqs.theme";
const rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
const lightness = (c) => (Math.max(...c) + Math.min(...c)) / 510;

// A shade keeps its step from the classic plum: as much darker or lighter than the chosen colour.
export function shade(hex, color) {
  const l = lightness(rgb(hex));
  const base = lightness(rgb(CLASSIC.slice(1)));
  const to = rgb(color.slice(1));
  return to.map((v) => Math.round(l <= base ? (v * l) / base : v + ((255 - v) * (l - base)) / (1 - base)));
}

export function applyTheme(id) {
  const theme = THEMES.find((x) => x.id === id) ?? THEMES[0];
  const { style } = document.documentElement;
  const set = (name, value) => (theme.color === CLASSIC ? style.removeProperty(name) : style.setProperty(name, value));
  SHADES.forEach((h) => set(`--p-${h}`, `#${shade(h, theme.color).map((v) => v.toString(16).padStart(2, "0")).join("")}`));
  SEE_THROUGH.forEach((h) => set(`--pr-${h}`, shade(h, theme.color).join(", ")));
}

// the last choice on this computer, so that the page starts in it before the account is asked
export const rememberedTheme = () => { try { return localStorage.getItem(KEY) ?? "plum"; } catch { return "plum"; } };
export const rememberTheme = (id) => { try { localStorage.setItem(KEY, id); } catch { /* storage unavailable */ } };
