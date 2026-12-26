import { useCallback, useEffect, useRef, useState } from "react";
import { get, put } from "../api.js";
import { useI18n } from "../i18n.jsx";
import { applyTheme, rememberedTheme, rememberTheme, THEMES } from "../theme.js";
import Icon from "./Icon.jsx";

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
        <Icon name="palette" />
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
