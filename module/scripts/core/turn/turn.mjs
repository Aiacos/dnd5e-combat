/**
 * Économie d'actions d'un combattant (SPEC §6) : ce qu'il lui reste à dépenser ce tour-ci, ce
 * qu'une activité coûte, et ce qui cloche s'il la tente quand même. Le mode est souple : le
 * moteur signale, le joueur confirme, rien n'est jamais bloqué. Fonctions pures.
 */

import { fitMultiattack, attackCount } from "../monsters/multiattack.mjs";

/** Budget remis au début du tour du combattant (la réaction se récupère à ce moment-là). */
/**
 * Initiative d'une créature invoquée qui « partage votre initiative et joue juste après vous » (§16.13) : juste sous celle
 * de l'invocateur, et au-dessus de quiconque joue après lui — la moitié de l'écart avec le suivant, 0,01 au plus.
 * @param {number} summoner      Initiative de l'invocateur.
 * @param {number[]} others      Initiatives des autres combattants.
 * @returns {number}
 */
export function initiativeAfter(summoner, others) {
  const below = (others ?? []).filter(n => Number.isFinite(n) && (n < summoner));
  const next = below.length ? Math.max(...below) : -Infinity;
  const gap = Number.isFinite(next) ? (summoner - next) / 2 : 0.01;
  return Math.round((summoner - Math.min(0.01, gap)) * 10000) / 10000;
}

/**
 * Le combat vient-il de reculer (« tour précédent », « round précédent ») ? `combatTurnChange` passe dans les deux sens : en
 * arrière, `prior` est le tour qu'on quitte et `current` celui où l'on revient — aucun tour ne finit ni ne commence, le MJ
 * corrige un passage fait trop tôt. Au lancement du combat (`prior` sans round), rien n'a reculé.
 * @param {{round: number|null, turn: number|null}|null} prior
 * @param {{round: number|null, turn: number|null}|null} current
 * @returns {boolean}
 */
export function turnWentBack(prior, current) {
  if ( !Number.isFinite(prior?.round) || !Number.isFinite(current?.round) ) return false;
  if ( current.round !== prior.round ) return current.round < prior.round;
  return Number.isFinite(prior.turn) && Number.isFinite(current.turn) && (current.turn < prior.turn);
}

/**
 * @param {{reactions?: number}} [options]  §19.6 : réactions par round (« jusqu'à trois réactions par round, mais pas plus d'une
 *                                          par tour ») ; au-delà d'une, une seule par tour de jeu (`reactedAt`).
 */
export function freshBudget({ reactions=1 }={}) {
  return {
    action: 1, bonus: 1, reaction: reactions, attacks: { granted: 0, used: 0 },
    perTurnReaction: reactions > 1,   // plusieurs réactions par round : pas deux dans le même tour de jeu
    reactedAt: null,                  // le tour de jeu (combat.round.turn) de la dernière réaction
    onlyCantrips: null,   // §503 (B23) : après une capacité `afterUse.onlyCantrips` — { castTime, item } : plus de sort ce tour, sauf un sort mineur
    dashed: false, dashes: 0, disengaged: false, dodging: false, slotCast: false,   // §402 : `dashes`, les Foncer du tour
    lightAttack: false,
    spellsInAttack: [],   // §652: the features (spellsInAttack) whose one casting replaced attacks in the current Attack action
    loadedFired: false,   // O5a (§339) : une arme à Chargement a tiré dans l'action Attaquer en cours (« un seul projectile par action »)   // §15.2 : une attaque d'arme Légère faite dans l'action Attaquer ouvre l'attaque de la main secondaire
    nickUsed: false,      // Coup double : l'attaque de la main secondaire, sans action Bonus, une fois par tour
    offhandUsed: false,   // §532: the Light property's extra attack (off-hand) was made this turn, with Nick or with the Bonus Action
    struckWith: [],       // #464: the weapons (item ids) the turn's Action attacks were made with, one entry per attack
    readied: false,       // Intention (Ready) : une action préparée, jouée plus tard par la réaction
    multi: null,  // M1 (§18.6) : Attaques multiples ouvertes ce tour — { plan, used: [clés de chaque utilisation] }
    climbed: 0,  // P2 : hauteur franchie par un escalier ou une échelle, en unités de la grille (le cœur ne la retient pas : « displace »)
    stood: 0,    // §17.2 : déplacement dépensé pour se relever (la moitié de la vitesse), en unités de la grille
    jumped: 0,   // §208 : déplacement rendu par un saut fixe (sort Saut, Bottes : 9 m pour 3 m), en unités de la grille
    fixedJump: false,   // §208 : le saut fixe de ce tour est pris (« une fois à chacun de ses tours »)
    jumpDouble: false,  // §208 : distance de saut doublée pour le tour (Pas du vent)
    flurry: 0,      // §24 : frappes à mains nues gratuites ouvertes par le Déluge de coups
    flurryAny: false,   // §27 : … attaques d'arme comprises (Prêtre de guerre)
    bonusMove: 0,   // §20 : déplacement ouvert en plus ce tour (Repli du Roublard : la moitié de la Vitesse), unités de la grille
    limited: 0,     // §157 : action limitée (Hâte) — une seule attaque d'arme, Foncer, Se désengager ou Se cacher, quand l'action est prise
    stopped: false   // §16.59 : tour achevé par un ordre (Injonction) — plus de déplacement
  };
}

/** Une réaction est-elle disponible dans ce tour de jeu ? (Plusieurs par round : pas deux dans le même tour.) */
export function reactionAvailable(budget, turnKey=null) {
  if ( !budget ) return true;
  if ( budget.reaction < 1 ) return false;
  return !(budget.perTurnReaction && turnKey && (budget.reactedAt === turnKey));
}

/** Ce que coûte un type d'activation dnd5e. Tout le reste (minute, légendaire, spécial…) est hors budget. */
export function costOf(activationType) {
  return ["action", "bonus", "reaction"].includes(activationType) ? activationType : null;
}

/**
 * Ce que coûte le déplacement d'une zone déplaçable (`movable`, §16.14) : l'activation de l'activité du sort (Rayon de lune : une
 * action Magie), ou rien quand la règle la fait suivre le déplacement du lanceur (`cost: "none"`, Invocation de céleste : « quand
 * vous vous déplacez à votre tour, vous pouvez aussi déplacer le Cylindre »).
 * @param {{cost?: "none"}|null} rule  la déclaration `movable`
 * @param {string} activationType      l'activation de l'activité
 * @returns {"action"|"bonus"|"reaction"|null}
 */
export function zoneMoveCost(rule, activationType) {
  return (rule?.cost === "none") ? null : costOf(activationType);
}

/**
 * @typedef {object} UseRequest
 * @property {"action"|"bonus"|"reaction"|"free"|null} cost   `free` : un geste que l'intention déclare gratuit (§16.27).
 * @property {boolean} weaponAttack   Attaque d'arme ou à mains nues : relève de l'action Attaquer (attaques multiples).
 * @property {boolean} usesSpellSlot  Dépense un emplacement de sort (règle 2024 : un seul par tour).
 * @property {number} [attackCost]    §298 : attaques de l'action Attaquer que l'utilisation prend (défaut 1 ; Magie de guerre améliorée : 2).
 * @property {string} [spellInAttack] §652: the feature (identifier) through which a spell replaces attacks — one casting per Attack action.
 * @property {boolean} [spellInAttackLevel] §652: the spell is below that feature's level (a cantrip through Improved War Magic).
 * @property {boolean} [lightWeapon]  Arme à la propriété Légère.
 * @property {string|null} [weapon]   #464: the weapon item's id, for what a second attack with that same weapon may cost.
 * @property {boolean} [offhand]      Attaque de la main secondaire (mode `offhand` de dnd5e) : coûte l'action Bonus.
 * @property {boolean} [nick]         Le combattant maîtrise la botte Coup double de cette arme.
 * @property {object} [multiattack]    M1 : plan d'Attaques multiples du monstre (core/monsters/multiattack.mjs), s'il se lit.
 * @property {string[]} [keys]         M1 : clés de cette utilisation (id, nom anglais, activité, sort d'origine).
 * @property {boolean} [opensMultiattack]  M1 : c'est l'item Attaques multiples lui-même.
 * @property {string|null} [basic]     §157 : l'action de base que prend cette utilisation (`dash`, `hide`…).
 * @property {boolean} [utilize]       B10 (§157) : l'action Utiliser (un objet non magique), que permet l'action limitée de Hâte.
 */

/**
 * Ce que coûte vraiment cette utilisation, compte tenu du tour : l'attaque de la main secondaire
 * avec Coup double se fait dans l'action Attaquer (gratuite), une fois par tour ; sinon l'action Bonus.
 */
export function effectiveCost(budget, request) {
  // §532: Nick moves the single Light extra attack into the Attack action; once made (either way), any further one costs the Bonus Action.
  if ( request.offhand ) return (request.nick && !budget.nickUsed && !budget.offhandUsed) ? null : "bonus";
  // §236 : Pas véloce — Pas du vent offert par une action Bonus prise plus tôt ce tour-ci.
  if ( (request.fleetStep === "free") && budget.fleetStep ) return null;
  return request.cost;
}

/**
 * §157 : ce que l'action limitée de Hâte permet — « une attaque (une seule), Foncer, Se désengager, Se cacher, Utiliser ». Les
 * actions de base par leur nom ; l'attaque se lit dans `weaponAttack`, Utiliser (un objet non magique) dans `utilize`.
 */
export const LIMITED_ACTION_KINDS = Object.freeze(["dash", "disengage", "hide"]);

/** §157 : l'action limitée (Hâte) couvre-t-elle cette utilisation, l'action du tour étant prise ? */
function coveredByLimitedAction(budget, request) {
  if ( !((budget.limited ?? 0) >= 1) || (budget.action >= 1) || (request.cost !== "action") ) return false;
  return request.weaponAttack || (request.utilize === true) || LIMITED_ACTION_KINDS.includes(request.basic);
}

/** Cette attaque d'arme est-elle couverte par une action Attaquer déjà payée ? */
function coveredByAttackAction(budget, request) {
  // #439: with Multiattack open, the plan alone decides (`granted` there is the longest option, not the one that holds).
  if ( budget.multi && request.keys ) return false;
  // §298 : `attackCost` — un sort lancé à la place de deux attaques (Magie de guerre améliorée) en demande deux.
  return request.weaponAttack && (request.cost === "action") && (budget.attacks.used + (request.attackCost ?? 1) <= budget.attacks.granted);
}

/**
 * M1 : cette utilisation tient-elle dans des Attaques multiples déjà ouvertes ? Rend le nombre d'attaques comptées.
 * @returns {{attacks: number}|null}
 */
function coveredByMultiattack(budget, request) {
  if ( !budget.multi || !request.keys || (request.cost !== "action") ) return null;
  return fitMultiattack(budget.multi.plan, [...budget.multi.used, request.keys]);
}

/**
 * Ce qui cloche si le combattant tente cette utilisation. Liste vide = tout va bien.
 * @param {object} budget
 * @param {UseRequest} request
 * @param {{isOwnTurn: boolean}} context
 * @returns {Array<"notYourTurn"|"noAction"|"noBonus"|"noReaction"|"slotAlreadyCast"|"noLightAttack"|"lightExtraUsed"|"loading"|"spellInAttackUsed"|"spellInAttackLevel">}
 */
export function checkUse(budget, request, { isOwnTurn, turnKey=null }) {
  const issues = [];
  // Règle 2024 (propriété Légère) : il faut avoir attaqué avec une arme Légère dans l'action Attaquer ce tour-ci.
  if ( request.offhand && !budget.lightAttack ) issues.push("noLightAttack");
  // §532 (SRD 5.2, Light and Nick): one extra attack per turn — Nick only moves it into the Attack action, it does not add one.
  // Forceable like every budget issue (a feature granting a separate Bonus Action attack, e.g. Dual Wielder, is not modelled).
  if ( request.offhand && (budget.offhandUsed || budget.nickUsed) ) issues.push("lightExtraUsed");
  // O5a (§339) : Chargement — « un seul projectile quand vous utilisez une action […] pour tirer, quel que soit le nombre d'attaques ».
  if ( request.loading && budget.loadedFired && coveredByAttackAction(budget, request) ) issues.push("loading");
  // §652: War Magic, Valor and Bladesinger's Extra Attack, Mystic Fighting Style — "in place of ONE of those attacks": one casting
  // per feature in an Attack action. Forceable like every budget issue.
  if ( request.spellInAttack && (budget.spellsInAttack ?? []).includes(request.spellInAttack) && coveredByAttackAction(budget, request) ) {
    issues.push("spellInAttackUsed");
  }
  if ( request.spellInAttackLevel && coveredByAttackAction(budget, request) ) issues.push("spellInAttackLevel");
  // Un geste que l'intention déclare gratuit (§16.27 : un rayon enchaîné, un rebond) ne demande rien — ni action, ni tour, ni emplacement.
  if ( request.cost === "free" ) return issues;
  const cost = effectiveCost(budget, request);
  if ( !cost ) return (request.offhand && !isOwnTurn) ? ["notYourTurn", ...issues] : issues;
  if ( (cost !== "reaction") && !isOwnTurn ) issues.push("notYourTurn");
  if ( (cost === "action") && (budget.action < 1) && !coveredByAttackAction(budget, request) && !coveredByMultiattack(budget, request)
    && !coveredByLimitedAction(budget, request) ) issues.push("noAction");
  if ( (cost === "bonus") && (budget.bonus < 1) ) issues.push("noBonus");
  if ( (cost === "reaction") && !reactionAvailable(budget, turnKey) ) issues.push("noReaction");
  if ( request.usesSpellSlot && isOwnTurn && budget.slotCast ) issues.push("slotAlreadyCast");
  // §503 (B23) : « aucun autre sort ce tour, sauf un sort mineur d'une action » (après une capacité qui le dit).
  const only = (isOwnTurn && budget.onlyCantrips) ? onlyCantripsIssue(budget.onlyCantrips, request.spell, cost) : null;
  if ( only ) issues.push(only);
  return issues;
}

/**
 * §503 (B23) : le refus d'un sort après une capacité qui ne laisse que les sorts mineurs (`afterUse.onlyCantrips`), ou null. `spell` :
 * `{ level }` du sort utilisé (null : pas un sort) ; `cost` : son temps d'incantation (action, bonus, reaction), après Métamagie.
 * @param {{castTime?: "action"|"bonus"|null}} rule
 * @returns {"onlyCantrips"|"onlyCantripsAction"|"onlyCantripsBonus"|null}
 */
export function onlyCantripsIssue(rule, spell, cost) {
  if ( !rule || !spell ) return null;
  const key = rule.castTime ? `onlyCantrips${rule.castTime[0].toUpperCase()}${rule.castTime.slice(1)}` : "onlyCantrips";
  if ( (Number(spell.level) || 0) > 0 ) return key;
  if ( rule.castTime && (cost !== rule.castTime) ) return key;
  return null;
}

/**
 * Débite une utilisation. Une dépense au-delà du budget (confirmée par le joueur) ne descend pas
 * sous zéro : le budget dit ce qui reste, pas ce qui a été dû.
 * @param {object} budget
 * @param {UseRequest} request
 * @param {{isOwnTurn: boolean, attacksPerAction: number}} context
 */
export function spendUse(budget, request, { isOwnTurn, attacksPerAction, turnKey=null }) {
  if ( request.offhand ) {
    const cost = effectiveCost(budget, request);
    return cost ? { ...budget, bonus: Math.max(0, budget.bonus - 1), offhandUsed: true } : { ...budget, nickUsed: true, offhandUsed: true };
  }
  if ( !request.cost ) return budget;
  if ( (request.fleetStep === "free") && budget.fleetStep ) return { ...budget, fleetStep: false };
  const next = { ...budget, attacks: { ...budget.attacks } };
  if ( request.lightWeapon && request.weaponAttack && (request.cost === "action") ) next.lightAttack = true;
  if ( request.weapon && request.weaponAttack && (request.cost === "action") ) next.struckWith = [...(budget.struckWith ?? []), request.weapon];
  // M1 : Attaques multiples. Ouvertes par leur item (l'action payée, rien d'utilisé) ou par la première utilisation qui
  // tient dans le plan ; les suivantes passent sans action tant qu'elles y tiennent.
  const plan = request.multiattack ?? null;
  const covered = coveredByMultiattack(budget, request);
  const opening = !covered && plan && (request.cost === "action") && (budget.action >= 1)
    && (request.opensMultiattack ? { attacks: 0 } : (request.keys ? fitMultiattack(plan, [request.keys]) : null));
  if ( covered ) {
    next.multi = { ...budget.multi, used: [...budget.multi.used, request.keys] };
    next.attacks = { granted: budget.attacks.granted, used: covered.attacks };
  }
  else if ( opening ) {
    next.action = budget.action - 1;
    next.multi = { plan, used: request.opensMultiattack ? [] : [request.keys] };
    next.attacks = { granted: attackCount(plan), used: opening.attacks };
  }
  else if ( coveredByAttackAction(budget, request) ) {
    next.attacks.used += (request.attackCost ?? 1);
    if ( request.loading ) next.loadedFired = true;
    if ( request.spellInAttack ) next.spellsInAttack = [...(budget.spellsInAttack ?? []), request.spellInAttack];
  }
  // §157 : l'action limitée de Hâte — une seule attaque, même avec Attaque supplémentaire.
  else if ( coveredByLimitedAction(budget, request) ) {
    next.limited = 0;
    if ( request.weaponAttack ) next.attacks = { granted: 1, used: 1 };
  }
  else {
    next[request.cost] = Math.max(0, budget[request.cost] - 1);
    if ( request.cost === "reaction" ) next.reactedAt = turnKey;
    // Au-delà d'Attaques multiples ouvertes (confirmé malgré tout), leur compteur reste celui du plan.
    if ( request.cost === "action" ) next.loadedFired = !!(request.loading && request.weaponAttack);
    if ( request.weaponAttack && (request.cost === "action") && !budget.multi ) {
      next.attacks = { granted: Math.max(1, attacksPerAction), used: Math.min(Math.max(1, attacksPerAction), request.attackCost ?? 1) };
      // §652: a new Attack action (Action Surge) starts with no casting in it.
      next.spellsInAttack = request.spellInAttack ? [request.spellInAttack] : [];
    }
  }
  if ( request.usesSpellSlot && isOwnTurn ) next.slotCast = true;
  // §236 : Pas véloce — une action Bonus (pas Pas du vent lui-même) ouvre Pas du vent gratuit pour ce tour.
  if ( (request.fleetStep === "opens") && (request.cost === "bonus") ) next.fleetStep = true;
  return next;
}

/**
 * Rend une utilisation annulée avant tout jet (§15.1) : on rend l'ÉCART entre le budget d'avant et
 * celui d'après la dépense, appliqué au budget courant — ce qui a été dépensé depuis reste dépensé.
 * @param {object} current  Budget du moment.
 * @param {object} before   Budget juste avant la dépense.
 * @param {object} after    Budget juste après.
 */
export function refundUse(current, before, after) {
  const next = { ...current, attacks: { ...current.attacks } };
  for ( const key of ["action", "bonus", "reaction", "limited"] ) {
    next[key] = Math.max(0, (current[key] ?? 0) + ((before[key] ?? 0) - (after[key] ?? 0)));
  }
  // §19.6 : la réaction rendue ne compte plus pour son tour de jeu — sauf si une autre a été prise depuis (elle a posé sa marque).
  const reactionBack = (before.reaction ?? 0) > (after.reaction ?? 0);
  if ( reactionBack && (current.reactedAt === after.reactedAt) ) next.reactedAt = before.reactedAt ?? null;
  const usedDelta = (after.attacks?.used ?? 0) - (before.attacks?.used ?? 0);
  next.attacks.used = Math.max(0, next.attacks.used - usedDelta);
  // La première attaque avait ouvert l'action Attaquer : si plus rien n'en est utilisé, on la referme.
  if ( (after.attacks?.granted !== before.attacks?.granted) && (next.attacks.used === 0) ) next.attacks.granted = before.attacks?.granted ?? 0;
  for ( const flag of ["slotCast", "nickUsed", "offhandUsed", "lightAttack", "fleetStep"] ) if ( !before[flag] && after[flag] ) next[flag] = false;
  if ( before.fleetStep && !after.fleetStep ) next.fleetStep = true;   // §236 : le Pas du vent offert est rendu
  // Song of Victory: the permission follows the card — given back with the attack that served it, taken back with the cast that laid it.
  if ( JSON.stringify(before.grantedStrike ?? null) !== JSON.stringify(after.grantedStrike ?? null) ) next.grantedStrike = before.grantedStrike ?? null;
  // §652: the casting given back leaves the Attack action (the Attack action it opened is closed above).
  if ( JSON.stringify(after.spellsInAttack ?? []) !== JSON.stringify(before.spellsInAttack ?? []) ) {
    const given = (after.spellsInAttack ?? []).at(-1);
    const kept = [...(current.spellsInAttack ?? [])];
    const at = kept.lastIndexOf(given);
    if ( at >= 0 ) kept.splice(at, 1);
    next.spellsInAttack = (next.attacks.used === 0) ? (before.spellsInAttack ?? []) : kept;
  }
  // #464: the attack given back was not made (one entry per attack: another one with the same weapon still counts).
  if ( (after.struckWith ?? []).length > (before.struckWith ?? []).length ) {
    next.struckWith = [...(current.struckWith ?? [])];
    const at = next.struckWith.lastIndexOf(after.struckWith.at(-1));
    if ( at >= 0 ) next.struckWith.splice(at, 1);
  }
  // M1 : l'utilisation rendue sort des Attaques multiples ; si c'est elle qui les avait ouvertes et qu'il n'en reste rien, on les referme.
  if ( after.multi && (JSON.stringify(after.multi) !== JSON.stringify(before.multi)) && current.multi ) {
    const added = after.multi.used.at(-1);
    const used = [...current.multi.used];
    const at = (after.multi.used.length > (before.multi?.used.length ?? 0)) ? used.findIndex(u => JSON.stringify(u) === JSON.stringify(added)) : -1;
    if ( at >= 0 ) used.splice(at, 1);
    next.multi = (!before.multi && !used.length) ? null : { ...current.multi, used };
    if ( !next.multi ) next.attacks = { ...(before.attacks ?? { granted: 0, used: 0 }) };
    else next.attacks.used = fitMultiattack(next.multi.plan, used)?.attacks ?? used.length;
  }
  return next;
}

/**
 * Arcana family 3 (`noDash`): does a use take the Dash action? `kinds`: the item's basic action and what the activity declares
 * (`basicActions`: a kind, a list of kinds, or `{ choose }` — a choice is judged once made, not here).
 */
export function takesDash(...kinds) {
  return takesBasic("dash", ...kinds);
}

/** Heroes of Faerun lot F8: the same for any basic action (`takesBasic("disengage", …)`). */
export function takesBasic(kind, ...kinds) {
  return kinds.some(k => (k === kind) || (Array.isArray(k) && k.includes(kind)));
}

/** L'état du tour que pose chaque action de base qui en pose un. */
export const BASIC_ACTION_FLAGS = Object.freeze({ dash: "dashed", disengage: "disengaged", dodge: "dodging", ready: "readied" });

/**
 * Une action de base prise par son item (§15.2 : Pointe, Désengagement, Esquive) : l'action est
 * dépensée et l'état du tour posé. Contrairement aux boutons du tracker, une utilisation confirmée
 * malgré un budget épuisé (mode souple) pose l'état quand même : le joueur a choisi.
 * @param {"dash"|"disengage"|"dodge"} kind
 */
export function basicAction(budget, kind) {
  const flag = BASIC_ACTION_FLAGS[kind];
  if ( !flag ) return budget;
  const mark = b => (kind === "dash") ? addDash(b) : { ...b, [flag]: true };
  // §157 : l'action prise, l'action limitée de Hâte paie Foncer ou Se désengager.
  if ( (budget.action < 1) && ((budget.limited ?? 0) >= 1) && LIMITED_ACTION_KINDS.includes(kind) ) return mark({ ...budget, limited: 0 });
  return mark({ ...budget, action: Math.max(0, budget.action - 1) });
}

/** §402 : combien de fois le tour a pris Foncer (un budget d'avant ce compte n'a que le drapeau `dashed`). */
export function dashCount(budget) {
  return (Number(budget?.dashes) > 0) ? Number(budget.dashes) : (budget?.dashed ? 1 : 0);
}

/**
 * §402 : un Foncer de plus — chacun ajoute la Vitesse au déplacement du tour (PHB 2024 : « gagnez un déplacement supplémentaire
 * égal à votre Vitesse » ; Repli expéditif en action Bonus puis Foncer avec l'action : trois fois la Vitesse).
 */
export function addDash(budget) {
  return { ...budget, dashed: true, dashes: dashCount(budget) + 1 };
}

/** Foncer : une action contre un déplacement doublé. Sans action disponible, rien ne change. */
export function dash(budget) {
  if ( budget.dashed || (budget.action < 1) ) return budget;
  return addDash({ ...budget, action: budget.action - 1 });
}

/** Se désengager : une action, et le déplacement du tour ne provoque plus d'attaque d'opportunité. */
export function disengage(budget) {
  if ( budget.disengaged || (budget.action < 1) ) return budget;
  return { ...budget, action: budget.action - 1, disengaged: true };
}

/** Esquiver : une action ; l'état natif « Esquive » du système tient jusqu'au début du prochain tour. */
export function dodge(budget) {
  if ( budget.dodging || (budget.action < 1) ) return budget;
  return { ...budget, action: budget.action - 1, dodging: true };
}

/** Correction manuelle (clic sur une pastille) : dépensé ↔ disponible. */
export function toggleResource(budget, key) {
  if ( !["action", "bonus", "reaction"].includes(key) ) return budget;
  return { ...budget, [key]: budget[key] > 0 ? 0 : 1 };
}

/**
 * Se relever (PHB 2024, À terre : « dépenser un déplacement égal à la moitié de votre Vitesse pour vous relever »).
 * @param {{speed: number, remaining: number}} state  Vitesse et déplacement restant ce tour (Infinity hors combat).
 * @returns {{cost: number, issue: "noSpeed"|"noMovement"|null}}
 */
export function standUpCost({ speed, remaining, fixed=null }) {
  if ( !(speed > 0) ) return { cost: 0, issue: "noSpeed" };
  // §134 : Athlète, Bond — « vous pouvez vous relever avec seulement 1,50 m de déplacement » (`fixed`, dans l'unité de la vitesse).
  const cost = Number.isFinite(fixed) ? Math.min(speed / 2, fixed) : speed / 2;
  return { cost, issue: remaining + 1e-6 < cost ? "noMovement" : null };
}

/** Déplacement autorisé ce tour, dans l'unité de la vitesse : doublé par Foncer, plus ce qu'un effet ouvre (Repli, §20). */
export function movementAllowance(budget, speed) {
  return speed * (1 + dashCount(budget)) + (Number(budget.bonusMove) || 0);
}

/**
 * #464 — a weapon with two attacks, one for the Attack action and one for the Bonus Action (the Soulknife's Psychic Blade): which one a
 * click or a menu entry of that weapon makes.
 * @param {object} args
 * @param {object[]} args.others     The weapon's other attacks: `{ cost, melee, spends, issues }` — `spends`: it uses up something else
 *                                   than its cost (a charge, a limited use), which stays the player's choice; `issues`: its budget refusals.
 * @param {boolean} args.melee       Is the weapon's main attack a melee one? (The other one must be of the same kind.)
 * @param {string[]} args.issues     The main attack's budget refusals (core/turn/turn.mjs, `checkUse`).
 * @param {boolean} args.struck      Has the wielder attacked with this weapon, with the Attack action, this turn?
 * @returns {number}  The index in `others` of the Bonus Action attack to make, or -1: the main attack, as always — its refusal then shows.
 */
export function secondAttack({ others=[], melee=true, issues=[], struck=false }={}) {
  if ( !struck || !issues.includes("noAction") ) return -1;
  return others.findIndex(o => (o.cost === "bonus") && (o.melee === melee) && !o.spends && !o.issues.length);
}

/** Two clicks this close (ms) are one gesture, a double click. */
export const DOUBLE_CLICK_MS = 600;

/**
 * #464, #418 — is this click the end of a double click? Counted from click to click, whatever time the first attack takes: a click made
 * after a slow attack is a new one. `key`: who strikes whom with what — another token, target or weapon is another gesture.
 * @param {{ key: string, at: number }|null} last
 * @param {{ key: string, at: number }} click  `at`: from the same clock as `last`.
 */
export function isDoubleClick(last, click) {
  return !!last && (last.key === click.key) && ((click.at - last.at) <= DOUBLE_CLICK_MS);
}
