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

/** Le `sourceItem` d'un sort donné par une sous-classe renommée (`subclass:<ancien>` → `subclass:<nouveau>`), sinon null. */
export function renamedSourceItem(sourceItem, from, to) {
  return (sourceItem === `subclass:${from}`) ? `subclass:${to}` : null;
}

/** Une donnée d'objet cite-t-elle la sous-classe sous son ancien identifiant (`@scale.<id>.`, `@subclasses.<id>.`) ? */
export function citesSubclass(system, identifier) {
  const text = JSON.stringify(system ?? {});
  return text.includes(`@scale.${identifier}.`) || text.includes(`@subclasses.${identifier}.`);
}

/**
 * Issue #297: the id of the "Spell Changes" enchantment dnd5e puts on a spell cached for a "cast" activity
 * (`CastActivity.ENCHANTMENT_ID = staticID("dnd5espellchanges")`, cast.mjs:23 and 118-145; `staticID` cuts to 16 characters,
 * utils.mjs:583). It carries what the item changes in the spell (no concentration, no components, its ability, its DC) and the
 * Handbook's reference never has it.
 */
export const CAST_ENCHANTMENT_ID = "dnd5espellchange";

/**
 * Issue #297: the own shape of a spell cached for a cast activity, without its "Spell Changes" enchantment, to compare with the
 * reference. Compared as is, every spell cast by an item or a feature was listed as "effects differ" from the Handbook.
 * @param {ReturnType<typeof phbShape>} own
 */
export function withoutCastEnchantment(own) {
  if ( !own?.effects || !(CAST_ENCHANTMENT_ID in own.effects) ) return own;
  const { [CAST_ENCHANTMENT_ID]: _drop, ...effects } = own.effects;
  return { ...own, effects };
}

/**
 * Issue #297: the replacement data of a cached spell keeps its "Spell Changes" enchantment. Without it the spell asks again for
 * concentration and components, and uses the sheet's spellcasting ability instead of the item's. `changes`, when given (the activity
 * still exists: `CastActivity#getSpellChanges`), replaces the stored ones, as dnd5e does when the activity changes
 * (activities.mjs:484-487). Mutates and returns `data`; does nothing without an old enchantment.
 * @param {object} data           Replacement item data (from the reference).
 * @param {object[]} oldEffects   The cached spell's effects (source data).
 * @param {object[]} [changes]    Fresh changes from the cast activity.
 */
export function keepCastEnchantment(data, oldEffects, changes) {
  const old = (oldEffects ?? []).find(e => e?._id === CAST_ENCHANTMENT_ID);
  if ( !old ) return data;
  const kept = structuredClone(old);
  if ( Array.isArray(changes) ) kept.system = { ...(kept.system ?? {}), changes: structuredClone(changes) };
  data.effects = [...(data.effects ?? []).filter(e => e?._id !== CAST_ENCHANTMENT_ID), kept];
  return data;
}

/**
 * Issue #361: what another item's ModifyItem advancement put on this item — dnd5e 6.1 copies the feature's enchantment onto the target
 * (flagged `flags.dnd5e.advancementOrigin`, ModifyItemAdvancement#apply; the diagnostic's `modify-item` check does the same), and the
 * enchantment's riders follow (activities and effects flagged `flags.dnd5e.dependentOn` = the enchantment's id,
 * EnchantmentData#collectRiders). The Handbook's reference never has them: compared as is, Mage Hand enchanted by Mage Hand
 * Legerdemain was "effects changed", and the replacement dropped the enchantment, which `modify-item` then listed again — a loop.
 * Only ids absent from the reference count.
 * @param {object} data            Item source data (`toObject()`): `{ effects, system: { activities } }`.
 * @param {object} referenceData   The reference's source data.
 * @returns {{ effects: string[], activities: string[] }}  Ids of the enchantments and riders.
 */
export function advancementEnchantments(data, referenceData) {
  const refEffects = new Set((referenceData?.effects ?? []).map(e => e?._id));
  const refActivities = new Set(Object.keys(referenceData?.system?.activities ?? {}));
  const effects = (data?.effects ?? []).filter(e => e?._id && !refEffects.has(e._id));
  const enchantments = effects.filter(e => e.flags?.dnd5e?.advancementOrigin).map(e => e._id);
  if ( !enchantments.length ) return { effects: [], activities: [] };
  const dependsOnOne = flags => {
    const on = String(flags?.dnd5e?.dependentOn ?? "");
    return !!on && enchantments.some(id => (on === id) || on.endsWith(`.ActiveEffect.${id}`));
  };
  const riders = effects.filter(e => !enchantments.includes(e._id) && dependsOnOne(e.flags)).map(e => e._id);
  const activities = Object.entries(data?.system?.activities ?? {})
    .filter(([id, a]) => !refActivities.has(id) && dependsOnOne(a?.flags)).map(([id]) => id);
  return { effects: [...enchantments, ...riders], activities };
}

/**
 * Issue #361: the item's source data without what another item's ModifyItem advancement put on it (`advancementEnchantments`), to
 * compare with the reference. Returns `data` itself when there is nothing to drop.
 * @param {object} data
 * @param {object} referenceData
 */
export function withoutAdvancementEnchantments(data, referenceData) {
  const drop = advancementEnchantments(data, referenceData);
  if ( !drop.effects.length && !drop.activities.length ) return data;
  const activities = Object.fromEntries(Object.entries(data.system?.activities ?? {}).filter(([id]) => !drop.activities.includes(id)));
  return { ...data, effects: (data.effects ?? []).filter(e => !drop.effects.includes(e?._id)),
    system: { ...(data.system ?? {}), activities } };
}

/**
 * Issue #361: the replacement data keeps, under the same ids, what another item's ModifyItem advancement put on the old item — the
 * enchantment and its riders — so the advancement's `value.modified` still names them and `modify-item` has nothing to add.
 * Mutates and returns `data`.
 * @param {object} data      Replacement item data (from the reference).
 * @param {object} oldData   The old item's source data.
 */
export function keepAdvancementEnchantments(data, oldData) {
  const kept = advancementEnchantments(oldData, data);
  if ( !kept.effects.length && !kept.activities.length ) return data;
  data.effects = [...(data.effects ?? []).filter(e => !kept.effects.includes(e?._id)),
    ...(oldData.effects ?? []).filter(e => kept.effects.includes(e?._id)).map(e => structuredClone(e))];
  if ( kept.activities.length ) {
    data.system ??= {};
    data.system.activities = { ...(data.system.activities ?? {}) };
    for ( const id of kept.activities ) data.system.activities[id] = structuredClone(oldData.system.activities[id]);
  }
  return data;
}
