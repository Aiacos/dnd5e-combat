/**
 * Se libérer par un test (SPEC §16.54) : « une créature Entravée peut entreprendre une action pour effectuer un test de
 * Force (Athlétisme) contre votre DD de sauvegarde des sorts » — Enchevêtrement, Frappe piégeuse, Tentacules noirs
 * d'Evard ; Filet collant du kuo-toa, Absorber, Submerger dans le Monster Manual. Le test est écrit dans le texte de
 * l'item, en enrichisseur de dnd5e :
 *
 *   [[/check ability=str skill=ath dc=@attributes.spell.dc]]   (sorts du PHB)
 *   [[/check ath dc=@skills.ath.passive format=long]]           (Monster Manual)
 *   [[/skill ath 10]]
 *
 * Forme de l'enrichisseur : dnd5e 6.0.3, `parseConfig` et `enrichCheck` (dnd5e.mjs:32003-32016, :32383) — paires
 * `clé=valeur` ou valeurs seules, rangées d'après ce qu'elles sont (caractéristique, compétence, nombre = DD).
 */

const ENRICHER = /\[\[\/(check|skill)\s+([^\]]*)\]\]/i;

/**
 * Le premier test d'un texte, ou null.
 * @param {string} text
 * @param {{abilities: string[], skills: string[], defaultDc?: string|null}} known  clés de `CONFIG.DND5E.abilities` / `.skills` ;
 *   `defaultDc` : le DD d'un test écrit sans DD — celui des sorts du lanceur pour un sort (« contre votre DD de sauvegarde des
 *   sorts »), que les textes importés (DDB Importer : `[[/check str format=long]]`) ne mettent pas dans l'enrichisseur. Sans lui,
 *   un test sans DD reste illisible.
 * @returns {{ability: string|null, skill: string|null, dc: string}|null}  `dc` : nombre ou formule (`@attributes.spell.dc`)
 */
export function parseEscapeCheck(text, { abilities=[], skills=[], defaultDc=null }={}) {
  const m = String(text ?? "").match(ENRICHER);
  if ( !m ) return null;
  const out = { ability: null, skill: null, dc: null };
  for ( const token of m[2].trim().split(/\s+/) ) {
    const [key, value] = token.includes("=") ? token.split("=", 2) : [null, token];
    const v = value.toLowerCase();
    if ( key === "ability" ) out.ability = v;
    else if ( key === "skill" ) out.skill = v.split(/[,|]/)[0];
    else if ( key === "dc" ) out.dc = value;
    else if ( key ) continue;   // format=long, passive…
    else if ( /^\d+$/.test(v) ) out.dc = v;
    else if ( skills.includes(v) ) out.skill = v;
    else if ( abilities.includes(v) ) out.ability = v;
  }
  out.dc ??= defaultDc;
  if ( !out.dc || (!out.ability && !out.skill) ) return null;
  return out;
}

/**
 * The escape check a content entry declares (`escapeCheck`), in the shape `parseEscapeCheck` returns, or null. For an item whose
 * text gives the check without an enricher (Chain, Rope: "a successful DC 18 Dexterity (Acrobatics) check").
 * `dcByActivity`: the DC when the effect was placed by one of these activities of the item (a trap whose activities, one per
 * level bracket, each come with their own escape DC); `dc` for any other activity, or when the activity is not known.
 * @param {{escapeCheck?: {ability?: string, skill?: string, dc: number|string, dcByActivity?: Record<string, number|string>}}|null} entry
 * @param {string|null} [activityId]  Id of the activity that placed the effect, when the effect says it.
 * @returns {{ability: string|null, skill: string|null, dc: string}|null}
 */
export function declaredEscapeCheck(entry, activityId=null) {
  const c = entry?.escapeCheck;
  if ( !c || ((c.dc ?? "") === "") || (!c.ability && !c.skill) ) return null;
  const own = (activityId && c.dcByActivity && Object.hasOwn(c.dcByActivity, activityId)) ? c.dcByActivity[activityId] : null;
  return { ability: c.ability ?? null, skill: c.skill ?? null, dc: String(own ?? c.dc) };
}

/** Les effets dont on se libère par ce test : Entravé, sans Agrippé (l'empoignade a son propre S'échapper). */
export const escapableStatuses = statuses => statuses.includes("restrained") && !statuses.includes("grappled");
