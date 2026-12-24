// What a table says, in the page's language. English is both the key and the fallback; other
// languages come from assets/lang/<code>.js, see tools/build_languages.py.
// The same lookup as window.DATText in assets/stores.js, so a table works even without that file.
export const t = globalThis.DATText ?? ((en, vars = {}) => en.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? ""));
/** "24 December" in the page's language, always with the digits 0–9 the cards use. */
export const dayAndMonth = (date) => {
  const lang = globalThis.DAT_LANG;
  if (lang?.months) return `${date.getUTCDate()} ${lang.months[date.getUTCMonth()]}`; // languages some browsers have no dates for
  return date.toLocaleDateString(lang?.locale ?? "en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
};
