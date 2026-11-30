/**
 * §438 : ce qui sépare un objet d'une fiche de sa référence du Manuel des joueurs, depuis le Manuel 3.0.0 (identifiants du SRD de dnd5e
 * 6.1, activités et effets refaits). Pur : les deux côtés sont lus en objets simples (adapter : runtime/diagnostic/checks.mjs).
 *
 * Forme lue : `{ identifier, activities: { id: { type, effects: [id], damage: [formule], level: "min-max" } }, effects: { id: [changement] },
 * advancement: nombre }` — rien de ce qui est propre à la fiche (utilisations dépensées, préparation, nom traduit).
 */

/** Les deux listes ont-elles les mêmes éléments, dans n'importe quel ordre ? */
const sameSet = (a, b) => (a.length === b.length) && a.every(x => b.includes(x));

/**
 * Les raisons de remplacer l'objet par sa référence, dans l'ordre : `identifier`, `activities` (ids ajoutés ou retirés), `effects` (idem),
 * `content` (mêmes ids, contenu différent : type, effets posés, dégâts, porte de niveau d'une activité ; changements d'un effet),
 * `advancement` (la référence porte des avancements que l'objet n'a pas — un choix à refaire sur la fiche). Rien : `[]`.
 */
export function phbDifferences(own, reference) {
  const out = [];
  if ( reference.identifier && (own.identifier !== reference.identifier) ) out.push("identifier");
  const ownActs = Object.keys(own.activities ?? {}), refActs = Object.keys(reference.activities ?? {});
  const ownEffs = Object.keys(own.effects ?? {}), refEffs = Object.keys(reference.effects ?? {});
  if ( !sameSet(ownActs, refActs) ) out.push("activities");
  if ( !sameSet(ownEffs, refEffs) ) out.push("effects");
  const shared = (a, b) => a.filter(id => b.includes(id));
  const differs = shared(ownActs, refActs).some(id => JSON.stringify(own.activities[id]) !== JSON.stringify(reference.activities[id]))
    || shared(ownEffs, refEffs).some(id => JSON.stringify(own.effects[id]) !== JSON.stringify(reference.effects[id]));
  if ( differs ) out.push("content");
  if ( (reference.advancement ?? 0) > (own.advancement ?? 0) ) out.push("advancement");
  return out;
}

/**
 * La forme comparée d'un objet (données source, `toObject()` ou `_source`) : ce qui fait son automatisation, pas son état.
 * @param {object} data      `{ system, effects }` de l'objet.
 */
export function phbShape(data) {
  const system = data?.system ?? {};
  const activities = {};
  for ( const [id, a] of Object.entries(system.activities ?? {}) ) {
    activities[id] = {
      type: a?.type ?? null,
      effects: (a?.effects ?? []).map(e => e?.uuid ?? e?._id ?? null).sort(),
      damage: (a?.damage?.parts ?? []).map(p => (p?.custom?.enabled ? p.custom.formula : `${p?.number ?? ""}d${p?.denomination ?? ""}${p?.bonus ? `+${p.bonus}` : ""}`)),
      level: `${a?.visibility?.level?.min ?? ""}-${a?.visibility?.level?.max ?? ""}`,
      // A "forward" activity: the activity it casts (undefined otherwise, so absent from the comparison).
      forwardTo: (a?.type === "forward") ? (a?.activity?.id ?? null) : undefined
    };
  }
  const effects = {};
  for ( const e of data?.effects ?? [] ) {
    effects[e._id] = (e.system?.changes ?? e.changes ?? []).map(c => `${c.key}|${c.type ?? c.mode ?? ""}|${c.value}`).sort();
  }
  return { identifier: system.identifier ?? "", activities, effects, advancement: Object.keys(system.advancement ?? {}).length };
}

/**
 * §547: the activities a spell grant added to the sheet's copy — dnd5e gives a spell granted with free uses a "forward" activity
 * casting each slot-consuming activity, under a random id (`SpellConfigurationData#applySpellChanges`, spell-config.mjs:101-117). The
 * Handbook's reference never has it: compared as is, a granted spell (Divine Smite, Darkness of a drow…) was listed again after every
 * replacement. Returns the ids of the own forward activities absent from the reference whose target is an activity of the reference.
 * @param {ReturnType<typeof phbShape>} own
 * @param {ReturnType<typeof phbShape>} reference
 */
export function grantedForwards(own, reference) {
  const refIds = Object.keys(reference.activities ?? {});
  return Object.entries(own.activities ?? {})
    .filter(([id, a]) => !refIds.includes(id) && (a.type === "forward") && refIds.includes(a.forwardTo))
    .map(([id]) => id);
}

/** The own shape without the activities its spell grant added (`grantedForwards`), to compare with the reference. */
export function withoutGrantedForwards(own, reference) {
  const drop = grantedForwards(own, reference);
  if ( !drop.length ) return own;
  return { ...own, activities: Object.fromEntries(Object.entries(own.activities).filter(([id]) => !drop.includes(id))) };
}

/**
 * Issue #297: the id of the enchantment dnd5e adds to the copy of a spell that a "cast" activity keeps on the sheet ("Spell
 * Changes": no Concentration, another duration, components dropped… — `CastActivity.ENCHANTMENT_ID`, a static id cut to 16
 * characters).
 */
export const SPELL_CHANGES_ID = "dnd5espellchange";

/**
 * Issue #297: the own shape of a spell cached by a "cast" activity, without its "Spell Changes" enchantment. The Handbook's
 * reference never has that effect: compared as is, the cached spell was listed as "effects changed", and the replacement removed
 * what the activity had set on it. An effect of that id the reference also has is kept (compared like any other).
 * @param {ReturnType<typeof phbShape>} own
 * @param {ReturnType<typeof phbShape>} reference
 */
export function withoutSpellChanges(own, reference) {
  if ( !(SPELL_CHANGES_ID in (own.effects ?? {})) || (SPELL_CHANGES_ID in (reference.effects ?? {})) ) return own;
  return { ...own, effects: Object.fromEntries(Object.entries(own.effects).filter(([id]) => id !== SPELL_CHANGES_ID)) };
}

/**
 * Issue #297: the "Spell Changes" enchantment of a cached spell's source data, to put back on its replacement (null: none, or the
 * replacement already has an effect of that id).
 * @param {object} old          Source data of the sheet's spell (`{ effects }`).
 * @param {object} replacement  Data of the item that replaces it.
 * @returns {object|null}
 */
export function keptSpellChanges(old, replacement) {
  const effect = (old?.effects ?? []).find(e => e?._id === SPELL_CHANGES_ID) ?? null;
  return (effect && !(replacement?.effects ?? []).some(e => e?._id === SPELL_CHANGES_ID)) ? effect : null;
}

/** Le `sourceItem` d'un sort donné par une sous-classe renommée (`subclass:<ancien>` → `subclass:<nouveau>`), sinon null. */
export function renamedSourceItem(sourceItem, from, to) {
  return (sourceItem === `subclass:${from}`) ? `subclass:${to}` : null;
}

/** Une donnée d'objet cite-t-elle la sous-classe sous son ancien identifiant (`@scale.<id>.`, `@subclasses.<id>.`) ? */
export function citesSubclass(system, identifier) {
  const text = JSON.stringify(system ?? {});
  return text.includes(`@scale.${identifier}.`) || text.includes(`@subclasses.${identifier}.`);
}
