import en from "../locales/en.js";

// The three default attributes are stored in English on the server. Show them in the user's language
// as long as nobody renamed or re-described them; custom or edited attributes show as stored.
export const attrName = (d, t) => (en[`attrdef.${d.name}.name`] === d.name ? t(`attrdef.${d.name}.name`) : d.name);
export const attrDesc = (d, t) => {
  const k = `attrdef.${d.name}.desc`;
  return en[k] && en[k] === d.description ? t(k) : d.description;
};
