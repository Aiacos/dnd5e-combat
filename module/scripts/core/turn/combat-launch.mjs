/**
 * §397: "Start a combat" (GM) — the rule alone: who the window offers, in which list and checked or not, which Initiatives
 * share a roll, and when the first round can begin.
 *
 * Decisions of the user (2026-11-07):
 *  - "Players": what the connected players control and that has an Initiative (characters, familiars, summons), checked;
 *  - "Seen by the players": the other creatures that a players' token sees, checked;
 *  - "Rest of the map": the others, unchecked — except creatures at 0 HP, actors that are not creatures, marked traps,
 *    tokens of another level of the scene;
 *  - a summon "right after its master" has no roll of its own; a summon without Initiative (Unseen Servant) is not
 *    offered;
 *  - checkbox "one Initiative per creature type": the NPCs of the same actor share a roll.
 *
 * Pure: no dependency on Foundry.
 */

/**
 * @typedef {object} LaunchEntry
 * @property {string} id                Id of the token.
 * @property {string} actorKey          The actor (the base actor for an unlinked token): used for grouping.
 * @property {boolean} player           Owned by a player.
 * @property {boolean} online           One of its players is connected.
 * @property {boolean} creature         A creature (character or NPC), not a group, a vehicle, nor an object that is not piloted (TRN-161).
 * @property {boolean} alive            More than 0 HP, not dead.
 * @property {boolean} sameLevel        On the scene's displayed level.
 * @property {boolean} notCombatant     Marked "out of combat" (`flags.dnd5e-combat.notCombatant`).
 * @property {"own"|"after"|"none"|null} summon  The Initiative rule of a summon, null otherwise.
 * @property {boolean} seen             A players' token sees it.
 * @property {boolean} [inCombat]       Already in the combat the launch will use (added through the token HUD or the tracker).
 * @property {boolean} [combatantHidden] That combatant is hidden from the players.
 * @property {boolean} [stealthHidden]  Hidden by Stealth (the engine's effect).
 */

/**
 * Sorts the tokens of a scene into the three lists of the window.
 * @param {LaunchEntry[]} entries
 * @returns {{players: LaunchEntry[], seen: LaunchEntry[], rest: LaunchEntry[]}}  Each entry gets `checked`.
 */
export function classify(entries) {
  const players = [];
  const seen = [];
  const rest = [];
  for ( const raw of entries ?? [] ) {
    const e = { ...raw, masked: defaultMasked(raw) };
    // Already in the tracker: always listed, checked and locked — the launch keeps it, whatever the other filters say.
    if ( e.inCombat ) {
      const entry = { ...e, checked: true, locked: true };
      if ( e.player && e.online ) players.push(entry);
      else if ( e.seen ) seen.push(entry);
      else rest.push(entry);
      continue;
    }
    if ( !e.creature || e.notCombatant || (e.summon === "none") ) continue;
    if ( e.player && e.online ) { players.push({ ...e, checked: e.alive }); continue; }
    if ( !e.alive ) continue;
    if ( e.seen ) { seen.push({ ...e, checked: true }); continue; }
    if ( !e.sameLevel ) continue;
    rest.push({ ...e, checked: false });
  }
  return { players, seen, rest };
}

/**
 * The NPCs that roll for themselves: one roll per combatant, or per actor when `grouped`. Summons "after" their master do not
 * roll. Returns `[{ roll, copies }]`: `roll` rolls, `copies` receive the same result.
 * @param {Array<{id: string, actorKey: string, summon?: string|null}>} npcs
 * @param {boolean} grouped
 */
export function initiativeGroups(npcs, grouped) {
  const own = (npcs ?? []).filter(n => n.summon !== "after");
  if ( !grouped ) return own.map(n => ({ roll: n.id, copies: [] }));
  const byActor = new Map();
  for ( const n of own ) {
    const group = byActor.get(n.actorKey);
    if ( group ) group.copies.push(n.id);
    else byActor.set(n.actorKey, { roll: n.id, copies: [] });
  }
  return [...byActor.values()];
}

/**
 * « Masked » in the launch window = hidden from the players in the tracker (user's request, 2026-12-18). Already in the tracker: what the
 * tracker says. Otherwise masked by default when its token is hidden, or when a GM-side creature is Hidden (Stealth): a hidden creature
 * is masked automatically. A player's creature that hides stays shown to its party.
 * @param {{inCombat?: boolean, combatantHidden?: boolean, hiddenToken?: boolean, stealthHidden?: boolean, player?: boolean}} e
 */
export function defaultMasked(e) {
  if ( e.inCombat ) return !!e.combatantHidden;
  return !!e.hiddenToken || (!e.player && !!e.stealthHidden);
}

/**
 * How a creature enters the tracker at the launch. Hidden when masked or when no player's creature sees it. Shown again by itself once
 * a player's creature sees it (`reveal`) unless the GM masked it on purpose, or its token is hidden (the GM reveals it).
 * @param {{masked: boolean, byDefault: boolean, unseen: boolean, tokenHidden: boolean}} c  `byDefault`: the GM left the default.
 * @returns {{hidden: boolean, reveal: boolean}}
 */
export function combatantVisibility({ masked, byDefault, unseen, tokenHidden }) {
  const hidden = !!masked || !!unseen;
  return { hidden, reveal: hidden && !tokenHidden && (!masked || !!byDefault) };
}

/**
 * The combat the launch uses when one already exists (user's rule, 2026-12-18: the launch adds to the existing tracker, it never makes a
 * second one). The token HUD creates a combat with no scene when none is viewed (client/documents/token.mjs:1557-1566), so a combat with
 * no scene counts too. In order: the viewed combat, a combat of the scene, an active combat with no scene — never a started one.
 * @param {Array<{id: string, started: boolean, active: boolean, sceneId: string|null}>} combats
 * @param {{sceneId: string, viewedId?: string|null}} where
 * @returns {string|null}  The combat's id, or null: a new one is created.
 */
export function reusableCombat(combats, { sceneId, viewedId=null }) {
  const open = (combats ?? []).filter(c => !c.started && (!c.sceneId || (c.sceneId === sceneId)));
  return (open.find(c => c.id === viewedId) ?? open.find(c => c.sceneId === sceneId) ?? open.find(c => !c.sceneId && c.active))?.id ?? null;
}

/** Do all the combatants have an Initiative? (the first round can begin) */
export function allRolled(initiatives) {
  const list = initiatives ?? [];
  return list.length > 0 && list.every(n => Number.isFinite(n));
}
