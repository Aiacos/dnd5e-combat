/**
 * #33: the text of the cover preview (adapter/attack/cover-preview.mjs), pure — the translation is passed as an argument.
 * A main line ("Clear", "Half Cover +2 AC", "Total Cover — blocked", "Half Cover ignored (Sharpshooter)")
 * and a source line ("by: obstacle, creature"), without any detail the player would not know: categories, and the
 * name of an area spell visible on the scene.
 */

/** The display order of the sources. */
const ORDER = ["manual", "wall", "surface", "creature", "grapple", "zone", "earth"];

/**
 * @param {import("../../adapter/attack/cover-preview.mjs").CoverPreview} preview
 * @param {(key: string, data?: object) => string} t   Translation of an `Apercu.*` key (without the namespace).
 * @returns {{css: string, main: string, sub: string|null}|null}
 */
export function coverPreviewText(preview, t) {
  if ( !preview ) return null;
  if ( preview.ignored ) {
    return { css: "ignored", main: t("Apercu.Ignore", { cover: t(`Apercu.Nom.${preview.ignored.degree}`), by: preview.ignored.by }), sub: null };
  }
  // §624: the "No cover" condition — said as such, with its source, instead of "Clear".
  if ( (preview.degree === "none") && preview.manual ) {
    return { css: "clear", main: t("Apercu.Aucun"), sub: t("Apercu.Par", { sources: t("Apercu.Source.manual") }) };
  }
  if ( preview.degree === "none" ) return { css: "clear", main: t("Apercu.Degage"), sub: null };
  const main = (preview.bonus === null) ? t("Apercu.Total") : t("Apercu.Bonus", { cover: t(`Apercu.Nom.${preview.degree}`), bonus: preview.bonus });
  const sources = [...new Set(preview.sources ?? [])]
    .sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))
    .map(s => ((s === "zone") && preview.zone) ? preview.zone : t(`Apercu.Source.${s}`));
  return { css: preview.degree, main, sub: sources.length ? t("Apercu.Par", { sources: sources.join(", ") }) : null };
}
