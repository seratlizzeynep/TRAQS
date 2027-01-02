import { useCallback, useEffect, useRef, useState } from "react";
import { get, put } from "../api.js";
import { useI18n } from "../i18n.jsx";
import { applyTheme, rememberedTheme, rememberTheme, THEMES } from "../theme.js";

// the palette with a few dabs of paint on it
const PaletteMark = () => (
  <svg className="icon" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.8 1.8-1.8 0-.5-.2-.9-.5-1.2-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z" />
    {[["7.5", "11.5", "#e8a1b4"], ["10", "7.5", "#d9b860"], ["14.5", "7.5", "#86b596"], ["17.3", "10.8", "#8fabe0"]].map(([x, y, paint]) => <circle key={paint} cx={x} cy={y} r="1.3" fill={paint} stroke="none" />)}
  </svg>
);

const DEFAULT = THEMES[0].id; // marked with a star in the palette

// The colour of the interface, kept with the account. A click shows the colour at once; it stays
// only when it is saved.
export default function ThemePicker() {
  const { t } = useI18n();
  const box = useRef(null);
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(rememberedTheme);
  const [picked, setPicked] = useState(saved);
  const kept = useRef(saved);
  const [failed, setFailed] = useState(false);

  const keep = useCallback((id) => {
    kept.current = id;
    setSaved(id);
    setPicked(id);
    rememberTheme(id);
    applyTheme(id);
  }, []);
  useEffect(() => {
    let current = true;
    // an account without a choice of its own gets the classic colour, whoever sat here before
    get("/me/preferences/theme").then((r) => current && keep(r?.value?.[0] ?? "plum")).catch(() => {});
    return () => { current = false; applyTheme(kept.current); }; // a preview does not outlive the picker
  }, [keep]);

  const choose = (id) => { setPicked(id); applyTheme(id); };
  const cancel = useCallback(() => {
    setOpen(false);
    setFailed(false);
    setPicked(kept.current);
    applyTheme(kept.current);
  }, []);
  const save = async () => {
    try {
      await put("/me/preferences/theme", { value: [picked] });
      keep(picked);
      setOpen(false);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  };
  useEffect(() => {
    if (!open) return;
    const away = (e) => !box.current?.contains(e.target) && cancel();
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open, cancel]);

  return (
    <div className="theme-picker" ref={box} onKeyDown={(e) => e.key === "Escape" && cancel()}>
      <button type="button" className="top-icon" aria-expanded={open} aria-label={t("theme.title")} title={t("theme.title")} onClick={() => (open ? cancel() : setOpen(true))}>
        <PaletteMark />
      </button>
      {open && (
        <div className="theme-list" role="group" aria-label={t("theme.title")}>
          <strong>{t("theme.title")}</strong>
          <div className="theme-swatches">
            {THEMES.map((x) => (
              <button type="button" key={x.id} className={x.id === DEFAULT ? "swatch is-default" : "swatch"} style={{ "--swatch": x.color }} aria-pressed={picked === x.id}
                aria-label={t(`theme.${x.id}`)} title={x.id === DEFAULT ? `${t(`theme.${x.id}`)} (${t("theme.default")})` : t(`theme.${x.id}`)} onClick={() => choose(x.id)} />
            ))}
          </div>
          <span className="theme-name">{t(`theme.${picked}`)}{picked === DEFAULT && <small> · ★ {t("theme.default")}</small>}</span>
          {failed && <p role="alert" className="error">{t("common.error")}</p>}
          <div className="theme-actions">
            <button type="button" onClick={cancel}>{t("theme.cancel")}</button>
            <button type="button" className="theme-save" disabled={picked === saved} onClick={save}>{t("common.save")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
