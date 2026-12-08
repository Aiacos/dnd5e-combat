/**
 * §409 (issue #44, lot 2) : la main libre de la composante somatique. Pur : aucune dépendance à Foundry.
 *
 * Règle 2024 : un sort à composante somatique (S) demande une main libre ; la composante matérielle (M) demande une main pour la bourse
 * ou le focaliseur, qui peut être la même que celle de S. Mage de guerre : S se fait même avec des armes ou un bouclier en main.
 * Une arme « à deux mains » ne compte deux mains qu'à l'attaque (2024) : entre deux coups, on la tient d'une main.
 */

/**
 * Ce que la créature tient : une entrée par objet en main.
 * @typedef {object} Held
 * @property {string} name
 * @property {string} [id]         The item's id (absent in pure tests).
 * @property {number} hands        Mains prises (1 ; 2 pour une arme « à deux mains » quand `twoHanded` ; §592 : 2 pour une pile de deux
 *                                 objets ou plus tenue des deux mains, `stackHands`).
 * @property {boolean} [twoHanded] Arme « à deux mains » (propriété `two` de dnd5e).
 * @property {boolean} [focus]     Un focaliseur d'incantation tenu (bâton, baguette, orbe…).
 * @property {boolean} [armament]  Une arme ou un bouclier (ce que Mage de guerre couvre). §642: a spell weapon in hand too (Flame
 *                                 Blade, the flame of Produce Flame: the user's decision, 2026-12-06).
 * @property {boolean} [spellWeapon] §640: a spell weapon in hand (its `id` is the spell's item id).
 * @property {boolean} [grapple]   §642: a creature grappled by hand.
 * @property {boolean} [fixed]     §642: cannot be put away to free a hand (a grappled creature).
 * @property {boolean} [weapon]    #320: a weapon (not a shield).
 * @property {boolean} [melee]     #320: a Melee weapon.
 * @property {boolean} [standard]  #320: a Simple or Martial weapon (not an improvised one).
 * @property {boolean} [proficient] #320: the creature is proficient with this weapon.
 */

/** #320: what a spell's Material component can be when it is a weapon (content key `weaponMaterial`). */
// §663: "proficient" — a weapon the caster is proficient with (True Strike, PHB 2024: its Material component says so).
export const WEAPON_MATERIALS = Object.freeze(["weapon", "melee", "proficient"]);

/** #320: the weapons a feature makes a Spellcasting Focus (content key `weaponFocus`, `weapons`). */
export const WEAPON_FOCUS_WEAPONS = Object.freeze(["any", "melee", "standard"]);

/**
 * #320: does one of the caster's `weaponFocus` rules make this held weapon a Spellcasting Focus for a spell of this class?
 * The Bladesinger, for instance: a Melee weapon they are proficient with, for their Wizard spells.
 * @param {Array<{weapons: string, proficient?: boolean, class?: string}>} rules
 * @param {Held} held
 * @param {string} [spellClass]  The identifier of the class the spell is cast as ("" when unknown).
 */
export function weaponIsFocus(rules, held, spellClass="") {
  if ( !held?.weapon ) return false;
  return (rules ?? []).some(rule => (!rule.class || (rule.class === spellClass))
    && ((rule.weapons === "any") || ((rule.weapons === "melee") && !!held.melee) || ((rule.weapons === "standard") && !!held.standard))
    && (!rule.proficient || !!held.proficient));
}

/**
 * #320, §663: can this held object be the weapon a `weaponMaterial` spell names? Never a shield, a focus or a spell weapon (no
 * `weapon` mark). Pure.
 * @param {"weapon"|"melee"|"proficient"} kind
 * @param {Held} held
 */
export function materialWeapon(kind, held) {
  if ( !held?.weapon ) return false;
  if ( kind === "melee" ) return !!held.melee;
  if ( kind === "proficient" ) return !!held.proficient;
  return true;
}

/** Mains prises pour incanter : une arme « à deux mains » n'en prend qu'une hors de l'attaque. */
export function handsUsed(held) {
  return (held ?? []).reduce((n, h) => n + (h.twoHanded ? 1 : Math.max(0, Number(h.hands) || 0)), 0);
}

/**
 * Le sort se heurte-t-il à l'absence de main libre ? null s'il passe, sinon `{ items }` : les noms de ce qui occupe les mains.
 * @param {object} use
 * @param {boolean} use.spell          L'utilisation lance un sort.
 * @param {boolean} use.somatic        Il garde sa composante S (une copie « cast » d'un objet qui en dispense ne l'a plus).
 * @param {boolean} [use.material]     Il a une composante M (la main du focaliseur suffit alors).
 * @param {string|null} [use.weaponMaterial]  #320: its Material component is a weapon ("weapon": any, "melee": a Melee one, §663
 *                                     "proficient": one the caster is proficient with) — the hand that holds such a weapon suffices,
 *                                     like the hand of a focus (PHB 2024, Components: the hand that reaches the Material component may
 *                                     be the one that performs the Somatic component).
 * @param {Held[]} use.held            Ce que la créature tient.
 * @param {boolean} [use.freeSomatic]  Mage de guerre (contenu `freeSomatic`).
 * @param {boolean} [use.waived]       Composante S levée pour ce lancement (Sort subtil).
 * @returns {{items: string[]}|null}
 */
export function somaticBlocked({ spell, somatic, material=false, weaponMaterial=null, held=[], freeSomatic=false, waived=false }) {
  if ( !spell || !somatic || waived ) return null;
  if ( handsUsed(held) < 2 ) return null;
  if ( material && held.some(h => h.focus) ) return null;
  if ( material && weaponMaterial && held.some(h => materialWeapon(weaponMaterial, h)) ) return null;
  if ( freeSomatic && held.every(h => h.armament) ) return null;
  return { items: held.map(h => h.name) };
}

/** Le contrôle des mains s'applique-t-il à cet acteur ? Réglage `somaticHands` : "off", "pc" (personnages joueurs), "all". */
export function handsCheckedFor(setting, isCharacter) {
  if ( setting === "all" ) return true;
  if ( setting === "off" ) return false;
  return !!isCharacter;
}

/**
 * Hands an object takes while the creature wields a spell weapon beside it (Flame Blade, Produce Flame: « in your free hand »). Unlike
 * casting (`handsUsed`), a two-handed weapon takes both hands here: the user's decision (2026-11-29) is that it is put away for the blade.
 * @param {Held} h
 */
export const wieldingHands = h => (h.twoHanded ? 2 : Math.max(0, Number(h.hands) || 0));

/**
 * §567: does a spell weapon find a free hand, and if not, what can be put away to free one? `free`: a hand is free (nothing to ask).
 * `choices`: the held objects whose putting away frees a hand (a two-handed weapon; either of two one-handed objects) — never what is
 * `fixed` (§642: a creature grappled by hand). Pure.
 * @param {Held[]} held
 * @returns {{free: boolean, choices: Held[]}}
 */
export function spellWeaponGrip(held=[]) {
  const used = (held ?? []).reduce((n, h) => n + wieldingHands(h), 0);
  if ( used < 2 ) return { free: true, choices: [] };
  return { free: false, choices: held.filter(h => !h.fixed && (used - wieldingHands(h) < 2)) };
}

/**
 * §642 (on §584, §640): the one list of what holds a hand — what is held for casting (weapons, shield, lit light, held focus), the
 * active spell weapons (a Flame Blade, the flame of Produce Flame: one hand each, `spellWeapon`, counted as a weapon in hand,
 * `armament`), the creatures grappled by hand (`grapple`, `fixed`). `except`: the spell being cast or used — its own spell weapon is
 * left out (cast again, it takes no new hand, §567; its attack is made with it). Pure.
 * @param {object} lists
 * @param {Held[]} [lists.casting]                              What is held for casting (adapter/spells/hands.mjs `castingHands`).
 * @param {{itemId: string, name: string}[]} [lists.weapons]    The active spell weapons (adapter/effects/traces.mjs `spellWeapons`).
 * @param {{id: string, name: string}[]} [lists.grapples]       The creatures grappled by hand.
 * @param {string|null} [lists.except]                          The item id of the spell being cast.
 * @returns {Held[]}
 */
export function allHeld({ casting=[], weapons=[], grapples=[], except=null }={}) {
  return [
    ...(casting ?? []),
    ...(weapons ?? []).filter(w => w?.itemId && (w.itemId !== except))
      .map(w => ({ id: w.itemId, name: w.name, hands: 1, armament: true, spellWeapon: true })),
    ...(grapples ?? []).map(g => ({ id: g.id, name: g.name, hands: 1, grapple: true, fixed: true }))
  ];
}

/**
 * §642: the hands rule is off for this creature and a spell weapon is cast with both hands full — nothing is asked, but another spell
 * weapon in hand cannot stay active without a hand: the id of the one the new weapon replaces (its spell ends), or null (a hand is
 * free, or no other spell weapon is held: the interface picks a hand, as before). Pure.
 * @param {Held[]} held
 * @returns {string|null}
 */
export function replacedSpellWeapon(held=[]) {
  if ( spellWeaponGrip(held).free ) return null;
  return (held ?? []).find(h => h.spellWeapon && h.id)?.id ?? null;
}

/**
 * §149, §584: is the other hand busy for an attack with the weapon `weaponId`? Anything else held takes a hand — a weapon, a
 * shield, a lit light, a held focus, a spell weapon, a creature grappled by hand (`handsHeld`, adapter/spells/hands.mjs): the same list as for
 * casting, so a torch or an orb in the other hand keeps a Versatile weapon in one hand. Pure.
 * @param {Held[]} held
 * @param {string|null} weaponId  The id of the weapon that attacks (left out of the count).
 * @returns {boolean}
 */
export function otherHandBusy(held, weaponId) {
  // §592: the attacking weapon itself fills the other hand when it is a stack held in both hands (two spears, one inventory line).
  return (held ?? []).some(h => ((h.id !== weaponId) ? (wieldingHands(h) > 0) : (!h.twoHanded && (Number(h.hands) > 1))));
}

/**
 * §592 (Combat UI §82, user's decision 2026-12-01): the hands a one-handed object takes — 2 when it is a stack of two or more (two
 * daggers on one inventory line) that Combat UI's weapon set in hand holds in both hands (`handsInSet`: `[mainId, offId]`), else 1.
 * Pure.
 * @param {string} id
 * @param {number} quantity
 * @param {Array<string|null>|null} handsInSet
 * @returns {1|2}
 */
export function stackHands(id, quantity, handsInSet) {
  return ((Number(quantity) >= 2) && Array.isArray(handsInSet) && (handsInSet[0] === id) && (handsInSet[1] === id)) ? 2 : 1;
}
