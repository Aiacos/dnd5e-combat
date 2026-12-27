/**
 * Ce que le moteur publie pour une interface externe (SPEC §40.1) : `game.modules.get("dnd5e-combat").api.ui`. Lecture
 * seule, sur n'importe quel client ; aucune règle ici — les mêmes lectures que le tracker (ui/budget.mjs), le contrôle de
 * légalité (runtime/turn/turn.mjs `useIssues`) et le plafond de déplacement (runtime/engine/actions.mjs `movementCap`). Le moteur ne
 * connaît aucune interface : une interface qui recopiait ces calculs (flag `turn` du combattant, historique du token) les
 * lit ici.
 */

import { reactionAvailable, movementAllowance } from "../core/turn/turn.mjs";
import { clickAttackAt, clickAttacks } from "./click-attack.mjs";
import { combatantFor, currentTurnKey, isOwnTurn, readBudget, movementOf, historyCosts, costFor } from "../adapter/turn/turn.mjs";
import { readUnitFactors } from "../adapter/movement/units.mjs";
import { multiattackLeft } from "../adapter/monsters/multiattack.mjs";
import { movementCap } from "../runtime/engine/actions.mjs";
import { useIssues, gripOf } from "../runtime/turn/turn.mjs";
import { refusal } from "../runtime/engine/forced.mjs";
import { lightState, globalLightState } from "./illumination.mjs";
import { openUsages } from "../runtime/engine/lifecycle.mjs";
import { menuEntriesFor, doorMenuFor, groundMenuFor, showGroundMenu, showTokenMenu, pendingTargeting } from "./pointer.mjs";
import { quickConditionsFor } from "./quick-conditions.mjs";
import { openEffectApplier } from "./effect-applier.mjs";
import { poolsOf } from "../adapter/damage/absorb.mjs";
import { movableZoneOf } from "../runtime/areas/zones.mjs";
import { carriedLightsOf, carriedLightState } from "../adapter/vision/lights.mjs";
import { spellWeapons } from "../adapter/effects/traces.mjs";
import { toggleCarriedLight } from "../runtime/vision/lights.mjs";
import { ritualModeOf } from "../adapter/characters/grimoire.mjs";
import { potionOptions } from "../runtime/items/potion-choice.mjs";
import { identifierOf } from "../adapter/content/content.mjs";
import { startTimer } from "./timers.mjs";
import { TIMER_ICONS } from "../core/table/timers.mjs";
import { awaitingState } from "./awaiting.mjs";
import { climbingOf } from "../adapter/movement/climb.mjs";
import { coverPreviewOf } from "../adapter/attack/cover-preview.mjs";
import { currentTheme, currentThemeClasses, applyTheme } from "./theme.mjs";
import { cursorKinds } from "./cursor-kinds.mjs";

/**
 * Le budget du tour d'un combattant, tel que le moteur le juge : une action reste disponible tant que l'action Attaquer a
 * des attaques à donner ; la réaction suit « pas deux dans le même tour » (§19.6). null hors d'un combat commencé.
 * Qui a le droit de le voir est l'affaire de l'interface (le tracker du moteur : ui/budget.mjs `budgetVisible`).
 * @param {Combatant} combatant
 * @returns {{action: boolean, bonus: boolean, reaction: boolean, attacks: {used: number, granted: number, left: number},
 *            dashed: boolean, disengaged: boolean, dodging: boolean, ownTurn: boolean}|null}
 */
function budget(combatant) {
  if ( !combatant?.actor || !combatant.combat?.started ) return null;
  const b = readBudget(combatant);
  const left = Math.max(0, b.attacks.granted - b.attacks.used);
  return {
    action: (b.action > 0) || (left > 0), bonus: b.bonus > 0, reaction: reactionAvailable(b, currentTurnKey()),
    attacks: { used: b.attacks.used, granted: b.attacks.granted, left },
    dashed: !!b.dashed, disengaged: !!b.disengaged, dodging: !!b.dodging, ownTurn: isOwnTurn(combatant)
  };
}

/**
 * Le déplacement du tour d'un token en combat, dans l'unité de la grille : dépensé (escaliers et relevé compris,
 * téléportations exclues), permis (vitesse, Foncer, déplacement ouvert par un effet), et ce qui reste **réellement** — le
 * plafond que le moteur applique à la marche (victime traînée, tour achevé par un ordre). null hors combat ou sans vitesse.
 * @param {Token|TokenDocument} token
 * §196 : plus `mode` (l'action de déplacement du token : `walk`, `climb`, `fly`…) et `multiplier` (ce que coûte un pied dans ce mode :
 * 2 en escalade sans vitesse d'escalade, le coût de dnd5e ; 1 sinon) — l'anneau d'une interface suit ainsi le grimpeur.
 * @returns {{spent: number, allowance: number, left: number, speed: number, units: string, dashed: boolean, mode: string|null,
 *            multiplier: number}|null}
 */
function movement(token) {
  const doc = token?.document ?? token;
  const combatant = doc?.actor ? combatantFor(doc.actor) : null;
  const m = combatant ? movementOf(combatant, readUnitFactors()) : null;
  if ( !m ) return null;
  const b = readBudget(combatant);
  const allowance = movementAllowance(b, m.speed);
  // Le plafond se compare à l'historique du cœur, téléportations comprises (runtime/engine/actions.mjs `movementCap`).
  const history = historyCosts(doc);
  const cap = movementCap(doc);
  const left = b.stopped ? 0 : Math.max(0, Number.isFinite(cap) ? cap - history.spent - history.excluded : allowance - m.spent);
  const mode = doc._source?.movementAction ?? null;
  const multiplier = (mode === "climb") ? (climbingOf(doc).multiplier ?? 1) : 1;
  return { spent: m.spent, allowance, left, speed: m.speed, units: m.units, dashed: !!b.dashed, mode, multiplier };
}

/**
 * Ce qui cloche si cette activité était utilisée maintenant, avant de savoir qui elle vise (budget et tour, emplacement déjà
 * lancé ce tour, Silence, limites d'usage, états qui empêchent d'agir, Rage) : les raisons, traduites ; vide = rien.
 * @param {Activity} activity
 * @param {{cost?: string|null, attackMode?: string|null, recast?: boolean}} [options]
 * @returns {string[]}
 */
function issues(activity, options={}) {
  if ( !activity?.actor ) return [];
  options = { ...potionCost(activity), ...options };
  // §111 : une zone déplaçable déjà posée (Rayon de lune) — l'utiliser la déplace, sans emplacement ; sans rien coûter si sa
  // règle le dit (`movable.cost: "none"`).
  const zone = movableZoneOf(activity);
  if ( !zone ) return useIssues(activity, options).lines;
  return useIssues(activity, { ...options, recast: true, ...(zone.rule.cost === "none" ? { cost: "free" } : {}) }).lines;
}

/**
 * Issue #31 : une potion de soins que la règle maison fera boire par l'action (l'action Bonus déjà prise) — son coût est l'action, pas
 * celui de la donnée : une interface ne la grise pas faute d'action Bonus.
 */
function potionCost(activity) {
  try { const p = potionOptions(activity); return (p && !p.ask && (p.mode === "action")) ? { cost: "action" } : {}; } catch { return {}; }
}

/**
 * §137 : ce que coûterait cette activité au budget du tour, tel que le moteur le jugera — « action », « bonus », « reaction », autre
 * chose ou null. Diffère de l'activation de la donnée quand une règle la change (Observateur : Chercher par une action Bonus, tant
 * qu'elle est libre).
 * @param {Activity} activity
 * @returns {string|null}
 */
function cost(activity) {
  if ( !activity?.actor ) return null;
  // Une zone déplaçable déjà posée que sa règle déplace sans rien coûter (`movable.cost: "none"`).
  if ( movableZoneOf(activity)?.rule.cost === "none" ) return null;
  // §145 : le coût après les règles du tour (Arts martiaux : la frappe à mains nues en action Bonus une fois l'action prise), sinon
  // celui de la donnée et des règles fixes (Observateur).
  try { return useIssues(activity, potionCost(activity)).request?.cost ?? costFor(activity) ?? null; } catch { return null; }
}

/**
 * §205 : les raisons (`issues`) et le coût (`cost`) d'une case d'interface en un seul calcul. Les deux passent par `useIssues` : une
 * barre qui les demandait séparément le faisait deux fois par case (28 cases : ~14 ms chacun, mesuré le 2026-10-18 dans darsh-dnd-ui).
 * Mêmes valeurs que `issues(activity)` et `cost(activity)` : une zone déplaçable déjà posée (Rayon de lune) garde ses raisons « en
 * relance » et son coût de donnée, calculés à part comme avant.
 * @param {Activity} activity
 * @returns {{ issues: string[], cost: string|null }}
 */
function cell(activity) {
  if ( !activity?.actor ) return { issues: [], cost: null };
  const zone = movableZoneOf(activity);
  if ( zone ) return { issues: issues(activity), cost: cost(activity) };
  let result;
  try { result = useIssues(activity, potionCost(activity)); } catch { return { issues: issues(activity), cost: null }; }
  // §410 : `resources` — le moteur juge aussi emplacements, utilisations, quantité et préparation (une interface n'a plus à les juger) ;
  // `forceable` — toutes ces raisons s'ouvrent dans la fenêtre « Utiliser quand même » (§408). Issue #46 : faux quand ce client ne peut
  // pas passer outre (réglage « Action impossible » en refus strict, chez un joueur) — une interface peut montrer un cadenas.
  return { issues: result.lines, cost: result.request?.cost ?? costFor(activity) ?? null, resources: true,
    forceable: refusal().proceed !== false };
}

/**
 * §111 : l'activité a-t-elle une zone déplaçable déjà posée (Rayon de lune) ? L'utiliser la déplace alors (ui/pointer.mjs, §16.14) :
 * rien n'est lancé, aucun emplacement n'est dépensé — une interface ne doit ni la griser faute d'emplacement, ni demander un niveau.
 * @param {Activity} activity
 * @returns {boolean}
 */
function movableZone(activity) {
  return !!movableZoneOf(activity);
}

/**
 * §18.19 : ce qui reste des Attaques multiples ouvertes ce tour par cet acteur — uuids des items encore jouables (`left`),
 * de ceux du plan qui n'ont plus rien (`spent`), noms des premiers. null sans plan ouvert.
 * @param {Actor5e} actor
 * @returns {{left: string[], spent: string[], names: string[]}|null}
 */
function multiattack(actor) {
  const combatant = actor ? combatantFor(actor) : null;
  const multi = combatant ? readBudget(combatant).multi : null;
  const status = multi ? multiattackLeft(actor, multi) : null;
  return status ? { left: [...status.left], spent: [...status.spent], names: [...status.names] } : null;
}

/**
 * §108 : les réserves qui absorbent les dégâts de cet acteur, actives (Égide arcanique créée depuis le dernier repos long) :
 * points restants et maximum (les utilisations de l'item, adapter/damage/absorb.mjs). Vide sans réserve active.
 * @param {Actor5e} actor
 * @returns {Array<{name: string, img: string, identifier: string, value: number, max: number}>}
 */
function wards(actor) {
  return poolsOf(actor).map(({ item, pool }) => ({ name: item.name, img: item.img, identifier: identifierOf(item).id ?? "",
    value: pool, max: Number(item.system.uses?.max) || pool }));
}

/**
 * §139 : comment ce sort se lancerait maintenant — « ritual » : en rituel d'office (sans emplacement, même non préparé avec Savoir
 * rituel) ; « ask » : le joueur choisira rituel ou emplacement ; « none » : comme d'habitude. Une interface ne grise pas un sort
 * « ritual » faute de préparation ni d'emplacement.
 * @param {Activity} activity
 * @returns {"none"|"ritual"|"ask"}
 */
function ritual(activity) {
  try { return ritualModeOf(activity); } catch { return "none"; }
}

/** Un document par lui-même ou par son uuid ; un Token (objet du canevas) par son document. */
const docOf = x => (typeof x === "string") ? fromUuidSync(x, { strict: false }) : (x?.document ?? x);

/**
 * #33 : l'abri qu'aurait `target` contre une attaque de `attacker` avec `activity`, tel que CE client peut le montrer — le calcul
 * du verdict, mais un joueur ne compte que les créatures qu'il voit (l'invisible ne se trahit pas) ; « none » est un résultat.
 * @param {TokenDocument|Token|string} attacker
 * @param {TokenDocument|Token|string} target
 * @param {Activity|string} activity     Une activité d'attaque.
 * @param {object} [options]             `posA` : position de l'attaquant au bout d'une approche ; `attackMode`.
 * @returns {{degree: string, bonus: number|null, sources: string[], zone: string|null, manual: boolean,
 *            ignored: {degree: string, by: string}|null}|null}  null : pas une attaque, ou la scène n'est pas affichée ici.
 */
function cover(attacker, target, activity, options={}) {
  try { return coverPreviewOf(docOf(attacker), docOf(target), docOf(activity), options); } catch { return null; }
}

export const uiApi = {
  /**
   * The suite's interface theme (2026-11-28): `theme()` → `{ id, scheme, interfaceScheme }` — `id` among `dnd5e-auto`,
   * `dnd5e-light`, `dnd5e-dark`, `bg3` (this user's choice, else the table's); `scheme`: `light` | `dark`, what windows wear;
   * `interfaceScheme`: the same for a HUD on Foundry's interface layer. Changes are published by `dnd5e-combat.themeChanged`.
   */
  theme: currentTheme,
  /**
   * `themeClasses({ onMap?, application? })` → the classes a themed element wears now (`dnd5e2`, `themed`, `theme-<scheme>`,
   * `das-theme-<id>`, `titlebar` with `application`). A window rather puts `das-themed` in its `classes`: the Core completes and
   * repaints it. `onMap`: laid over the map, dark whatever the scheme.
   */
  themeClasses: currentThemeClasses,
  /** `applyTheme(element, { onMap? })` — themes an element built by hand (menu, banner); it is repainted when the theme changes. */
  applyTheme,
  /**
   * #417: `cursorKinds()` → the board's situational cursors, `[{ kind, variable, image, hotspot: [x, y], fallback }]`. A neighbour
   * replaces one by setting `variable` on the root (`document.documentElement.style.setProperty(variable, 'url("…") x y')`: an image
   * and its hotspot, no keyword); without it, `image` at `hotspot` is drawn. `fallback` (the keyword) is shown when the image cannot
   * be loaded. Not listed: the aiming crosshair and the prompt reticle.
   */
  cursorKinds,
  /**
   * §272 : `timer({ token, seconds, label?, icon?, id? })` — une minuterie au-dessus du token, chez tous les clients qui le voient
   * (engrenage qui tourne, jauge à l'accent du thème) ; rend `{ id, done, stop() }` (`stop` : geste interrompu, partout).
   * `icon`: "gear" (default) or one of `timerIcons` — a picture that blinks instead of turning.
   */
  timer: startTimer,
  /** The pictures `timer` knows as `icon` (`["eye"]`): a neighbour asks for one only when it is listed, older engines draw the gear. */
  timerIcons: Object.freeze(Object.keys(TIMER_ICONS)),
  /**
   * §381 (issue #35) : `awaiting()` — qui la table attend : `[{ id, userId, userName, token, actor, kind, gm, player, since, seconds,
   * refreshed, shown }]` (uuids ; `kind` : « reaction », « choice » ou « roll » ; `seconds` : le délai de la fenêtre, null sans délai ;
   * `shown` : ce que CE client en montre, « token », « banner » ou « none »). Jamais ce que la fenêtre demande. Ses changements se
   * publient par le hook `dnd5e-combat.awaiting` (la liste, sans `shown`), sur chaque client.
   */
  awaiting: awaitingState,
  budget, wards, movableZone, clickAttackAt, clickAttacks, movement, issues, cost, cell, ritual, multiattackLeft: multiattack, light: lightState, globalLight: globalLightState,
  /**
   * Issue #31 : `potion(activity)` — la règle maison des potions de soins (réglage `potionHealing`) : null si elle ne s'applique pas
   * (réglage coupé, autre chose qu'une potion de soins en action Bonus) ; sinon `{ ask, mode, available: { bonus, action }, formula,
   * max }` — `ask` : proposer le choix (sinon le moteur prend `mode`). L'interface passe le choix à l'utilisation :
   * `activity.use({ "dnd5e-combat": { potionMode: "bonus" | "action" } })` — action : soin maximal (`max`), coût d'une action.
   */
  potion: activity => { try { return potionOptions(activity); } catch { return null; } },
  /** §41.4 : `tokenMenu(token)` — les entrées du menu contextuel de ce token pour le token en main (ui/pointer.mjs) ; #470: for the GM
   * with no token selected, those that need no acting creature. In the menu's order; `group` (absent when none): the entry's category,
   * the menu draws a line where it changes — the same for `doorMenu` and `groundMenu`. */
  tokenMenu: menuEntriesFor,
  /**
   * `showTokenMenu(token, { clientX, clientY }?)` — opens the engine's context menu of this token for the token in hand, as a
   * right-click on it does (without a point: on the token); returns the menu's element, or null when there is none. The GM with
   * no token selected gets the menu of what needs no acting creature (#470).
   */
  showTokenMenu,
  /**
   * `quickConditions(token)` — GM: the quick-conditions drawer of this token's menu, to offer it elsewhere: `{ cover, favourites,
   * others, toggle(id), favourite(id, on?) }`; each row `{ id, name, img, active, favourite? }`. `cover`: the cover conditions
   * (exclusive of each other); `favourites`: this GM's favourite conditions; `others`: every other status of
   * `CONFIG.statusEffects`. `toggle(id)` sets or removes the condition on the token; `favourite(id, on?)` adds a status to this
   * GM's favourites or removes it. Null for a player or a token without an actor.
   */
  quickConditions: quickConditionsFor,
  /**
   * `effectApplier(tokens?)` — GM: opens the effect applier (§628) on these tokens (tokens, token documents or uuids; none: the
   * selected tokens): the window where the GM searches any status or any effect of the world and its compendiums and applies it,
   * with a chosen duration. Returns the window (its `state` says what it holds), or null for a player.
   */
  effectApplier: openEffectApplier,
  /** `doorMenu(wall)`, `groundMenu({ x, y })` — le menu d'une porte, d'une case, pour le token en main (ui/pointer-menu.mjs). */
  doorMenu: doorMenuFor,
  groundMenu: groundMenuFor,
  /**
   * `showGroundMenu({ x, y }, { clientX, clientY }?)` — opens the engine's menu of a square of the viewed scene, as a right-click there does
   * (without a screen point: on the square); returns the menu's element, or null when there is none (MNU-72).
   */
  showGroundMenu,
  /**
   * §118 : `targeting()` — la visée que ce client attend (`{ token, activity, identifier }`, uuids), ou null. Tant qu'elle est
   * ouverte, le clic gauche est au moteur ; ses changements se publient par le hook `dnd5e-combat.targeting` (ui/pointer.mjs).
   * §119 : plus `kind`, `item`, `prompt` (consigne traduite) et `picked` / `total` (visée multiple) ; le hook part aussi à chaque
   * créature choisie ou retirée.
   */
  /** #33 : `cover(attacker, target, activity, { posA?, attackMode? })` — l'aperçu de l'abri pour ce client (voir plus haut). */
  cover,
  targeting: pendingTargeting,
  /**
   * §636: `usages()` — the uses open on this client, from the first `dnd5e.preUseActivity` of an activity to its card or its giving
   * up: `[{ id, kind, activity, item, actor, token, since }]` (uuids; `kind` `spell` / `attack` / `other`). Their beginning and end
   * are published by the hook `dnd5e-combat.usage` (runtime/engine/lifecycle.mjs).
   */
  usages: openUsages,
  /**
   * §121 : `carriedLights(actor)` — les sources de lumière portées de l'acteur : `{ uuid, name, img, lit, left, full, fuel }` (`left`,
   * `full` en secondes ou null ; `fuel` : `{ identifier, name, quantity }` ou null). `toggleLight(item, on?)` — allumer ou éteindre
   * (item ou uuid ; `on` absent : l'inverse), sur le client du porteur ; rend `{ changed, lit?, left?, refilled?, reason? }`.
   */
  carriedLights: actor => carriedLightsOf(actor).map(carriedLightState),
  /**
   * §554: the actor's active spell weapons (a spell that puts an attack in hand while it lasts: Flame Blade, Produce Flame) —
   * `[{ uuid, item, itemId, activityId, effect, name, img, level, favorite }]`, `uuid` the attack activity. Hook
   * `dnd5e-combat.spellWeapon` when one appears or goes.
   */
  spellWeapons: actor => spellWeapons(actor),
  /**
   * §588: `grip(item)` — the grip the next attack with this weapon (item or uuid) will take: `{ hands, mode, versatile }`, `hands` 2 for a
   * Two-Handed weapon or a Versatile one held with both hands (the engine's choice at Full automation, from what else is held; below Full,
   * the player's last choice in dnd5e's window), else 1. null if it is not a weapon. Hook `dnd5e-combat.spellWeapon`, item and effect
   * updates of the actor: read it again.
   */
  grip: item => gripOf(typeof item === "string" ? fromUuidSync(item, { strict: false }) : item),
  /**
   * L'état d'une source de lumière portée (item ou uuid) : `{ uuid, name, img, lit, left, full, fuel }`, ou null si l'item n'en est pas
   * une.
   */
  carriedLight: item => carriedLightState(typeof item === "string" ? fromUuidSync(item, { strict: false }) : item),
  /**
   * §121 : allume ou éteint une source portée (item ou uuid ; `on` absent : l'inverse), sur le client du porteur → `{ changed, lit?, left?,
   * refilled?, reason? }`.
   */
  toggleLight: (item, on=null, options={}) => toggleCarriedLight(typeof item === "string" ? fromUuidSync(item, { strict: false }) : item, on, options) };
