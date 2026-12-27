/**
 * §397 : « Lancer un combat » (MJ) — la règle seule : qui la fenêtre propose, dans quelle liste et coché ou non, quelles initiatives se
 * partagent un jet, et quand le premier round peut commencer.
 *
 * Décisions de l'utilisateur (2026-11-07) :
 *  - « Joueurs » : ce que contrôlent les joueurs connectés et qui a une initiative (personnages, familiers, invocations), coché ;
 *  - « Vus par les joueurs » : les autres créatures qu'un token des joueurs voit, cochées ;
 *  - « Reste de la carte » : les autres, décochées — hors créatures à 0 PV, acteurs qui ne sont pas des créatures, pièges marqués,
 *    tokens d'un autre niveau de la scène ;
 *  - une invocation « juste après son maître » n'a pas son propre jet ; une invocation sans initiative (Serviteur invisible) n'est pas
 *    proposée ;
 *  - case « une initiative par type de créature » : les PNJ d'un même acteur partagent un jet.
 *
 * Pur : aucune dépendance à Foundry.
 */

/**
 * @typedef {object} LaunchEntry
 * @property {string} id                Id du token.
 * @property {string} actorKey          L'acteur (de base pour un token non lié) : sert au regroupement.
 * @property {boolean} player           Possédé par un joueur.
 * @property {boolean} online           Un de ses joueurs est connecté.
 * @property {boolean} creature         Une créature (personnage ou PNJ), not a group, a vehicle, nor a token the engine holds for an object (TRN-161).
 * @property {boolean} alive            Plus de 0 PV, pas mort.
 * @property {boolean} sameLevel        Au niveau affiché de la scène.
 * @property {boolean} notCombatant     Marqué « hors combat » (`flags.dnd5e-combat.notCombatant`).
 * @property {"own"|"after"|"none"|null} summon  La règle d'initiative d'une invocation, null sinon.
 * @property {boolean} seen             Un token des joueurs le voit.
 * @property {boolean} [inCombat]       Already in the combat the launch will use (added through the token HUD or the tracker).
 * @property {boolean} [combatantHidden] That combatant is hidden from the players.
 * @property {boolean} [stealthHidden]  Hidden by Stealth (the engine's effect).
 */

/**
 * Range les tokens d'une scène dans les trois listes de la fenêtre.
 * @param {LaunchEntry[]} entries
 * @returns {{players: LaunchEntry[], seen: LaunchEntry[], rest: LaunchEntry[]}}  Chaque entrée reçoit `checked`.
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
 * Les PNJ qui lancent eux-mêmes : un jet par combattant, ou par acteur quand `grouped`. Les invocations « après » leur maître ne lancent
 * pas. Rend `[{ roll, copies }]` : `roll` lance, `copies` reçoivent le même résultat.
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

/** Tous les combattants ont-ils une initiative ? (le premier round peut commencer) */
export function allRolled(initiatives) {
  const list = initiatives ?? [];
  return list.length > 0 && list.every(n => Number.isFinite(n));
}
