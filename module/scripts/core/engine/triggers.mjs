/**
 * Le registre de déclencheurs (SPEC §13, S3) : UN mécanisme pour tout ce qui « s'accroche à un
 * moment » — réactions, zones qui durent, dégâts bonus, et demain les déclencheurs de tour.
 *
 * Une DÉCLARATION vient d'un item (contenu livré avec le module, ou flag de l'item) :
 *   { on: moment | moment[], if?: condition, do: étape[] }
 *
 * Un MOMENT est un nom (voir MOMENTS). Le runtime le publie en `Hooks.callAll("dnd5e-combat.<moment>")`
 * pour les consommateurs passifs, et demande au cœur quelles déclarations s'y accrochent.
 *
 * Une CONDITION est une structure, pas une expression : pas d'eval, rien à parser, et une
 * clé inconnue rend la condition fausse (jamais de silence heureux). Les FAITS sont fournis par
 * l'adaptateur : une valeur (comparée strictement) ou une fonction (appelée avec l'argument).
 *   { "activity.isAttack": true }                      fait = valeur
 *   { "target.hasEffectFrom": "hex" }                  fait = fonction, appelée avec "hex"
 *   { "activity.type": ["attack", "save"] }            valeur dans une liste
 *   { "target.hasStatus": ["prone", "restrained"] }    fait = fonction qui accepte une liste : l'un de ces états
 *   { all: [...] } · { any: [...] } · { not: ... }     combinaisons ; un objet à plusieurs clés = all
 *
 * Fonctions pures, aucune dépendance à Foundry.
 */

import { factionRelation } from "../table/factions.mjs";

/**
 * Issue #40 : les dégâts qu'un effet inflige à son porteur à un moment de tour (Frappe piégeuse : « au début de chacun de ses
 * tours ») ne valent plus pour une créature morte. Une créature à 0 PV qui fait des jets contre la mort n'est pas morte : elle les
 * subit (un échec au jet contre la mort). Un soin porté par le même chemin (Héroïsme) n'est pas écarté ici.
 * @param {{dead: boolean, heals: boolean}} state
 */
export const spareBearer = ({ dead, heals }) => !!dead && !heals;

/** Les moments connus. Un moment de réaction ouvre une fenêtre ; les autres agissent d'eux-mêmes. */
export const MOMENTS = Object.freeze({
  isHit: "an attack just hit the creature (Shield: before damage; riposte, B9: on application)",
  isDamaged: "the creature just took damage (Hellish Rebuke; via an effect: Sleep ending, Dominate replaying its save)",
  leavesReach: "a hostile creature leaves reach (Opportunity Attack)",
  // §133 : une créature hostile vient de prendre l'action Se désengager (Sentinelle : attaque d'opportunité). Faits : le réacteur en
  // `self`, celle qui se désengage en `source`. Fenêtre sans attente, comme « blessé ».
  enemyDisengages: "a hostile creature just took the Disengage action (Sentinel: reaction window; it is the source)",
  enter: "a creature enters the area, or the area moves onto it",
  turnStart: "the creature starts its turn in the area",
  turnEnd: "the creature ends its turn in the area",
  moves: "the creature moves within the area (per square traveled: Spike Growth; not on placement)",
  preDamageRoll: "the actor is about to roll an activity's damage (bonus damage: Hex)",
  // Issues d'une résolution (SPEC §16, brique « déplacement forcé », « état posé ») : à l'application,
  // sur chaque cible atteinte. `hit` : une attaque de l'item l'a touchée ; `failedSave` : elle a raté
  // la sauvegarde de l'item (ou celle qu'une attaque touchée impose).
  hit: "an attack from the item just hit the target (on application: push, condition)",
  failedSave: "the target just failed the item's saving throw (on application: push, condition)",
  // K1 (§334) : une réussite à la sauvegarde de l'item (marque d'immunité temporaire : « immune to this … for 24 hours »).
  savedSave: "the target just succeeded on the item's saving throw (on application: temporary immunity mark)",
  // Le tour de la créature elle-même, où qu'elle soit (brique « sauvegarde répétée ») : une déclaration
  // `via: "effect"` s'y accroche pour toute créature portant un effet de l'item (Immobilisation de personne).
  startOfTurn: "the creature starts its turn (declaration carried by an effect)",
  endOfTurn: "the creature ends its turn (declaration carried by an effect)",
  // §334 : la créature qui a posé l'effet commence son tour (Submersion, Tourbillon : « at the start of each of the elemental's turns »).
  originTurnStart: "the creature that placed the effect starts its turn (declaration carried by the effect: its bearer takes damage)",
  // §594: the bearer of the effect moves of its own accord, `distance` or more in all while it carries the effect (pushed, pulled,
  // carried or teleported: no) — it takes the damage, then the effect usually ends (core/movement/willing-move.mjs).
  movesWillingly: "the bearer of the effect has moved willingly the declaration's distance in all while carrying it (declaration carried by the effect: damage, then remove)",
  // Brique « avantage conditionnel » (§16, B6) : sur le client de l'attaquant, avant le jet, pour chaque cible.
  // Consultées : les items de l'attaquant, et les effets portés par l'attaquant ET par la cible (`via: "effect"`).
  preAttackRoll: "the actor is about to make an attack roll against the target (advantage, disadvantage)",
  // Portes (§16, B5 bis) : une utilisation est suspendue avant d'avoir lieu.
  castsSpell: "a hostile creature casts a spell within range and in sight (Counterspell: reaction window)",
  // §19.6 : fenêtres sans attente, comme « blessé ».
  isMissed: "an attack just missed the creature (Riposte, Disarming Attack: reaction window)",
  enemyTurnEnd: "a hostile creature ends its turn (reaction window; it is the source)",
  // Heroes of Faerun F8 C: any other creature starts its turn (Boon of Terror: reaction window for the bearer, who sees it is Frightened and near).
  // Facts: the reactor in `self` and `target`, the creature whose turn starts in `source`. Opened by runtime/characters/terror.mjs.
  creatureStartsTurn: "another creature starts its turn (Boon of Terror: reaction window; it is the source)",
  // §157 : avant une utilisation SANS jet d'attaque qui la vise (chaque projectile de Projectile magique est une utilisation) — la
  // créature visée peut réagir (Bouclier). Faits : le réacteur en `target` et `actor`, l'utilisateur en `source`.
  isTargeted: "a hostile creature is about to use an activity without attack roll that targets the creature (Shield against Magic Missile: reaction window)",
  isAttacked: "a creature is about to attack the bearer (Sanctuary: the attacker's saving throw, via an effect; §34: the target's reaction window, before the roll — Shadowy Dodge)",
  // §34 : une créature hostile au réacteur s'apprête à faire un jet d'attaque, contre lui ou un allié : fenêtre de réaction avant le
  // jet (Éclat protecteur). Les faits voient le réacteur en `self`, l'attaquant en `source`, la créature visée en `target`.
  enemyAttacks: "a hostile creature is about to make an attack roll (Warding Flare: reaction window, before the roll)",
  // Le pendant : une créature alliée du réacteur (autre que lui) s'apprête à attaquer une créature qui lui est hostile (Présage
  // cosmique, Fortune : un dé ajouté au jet). Mêmes faits : le réacteur en `self`, l'attaquant en `source`, la cible en `target`.
  allyAttacks: "an allied creature is about to make an attack roll against an enemy (Cosmic Omen, Weal: reaction window, before the roll)",
  // Arcana lot 9: the attacker's own window before its attack roll (Martialist's Quarterstaff, Trip: a charge for Advantage). Facts: the
  // attacker in `self` and `source`, the creature attacked in `target`.
  attacks: "the creature is about to make an attack roll (Trip: its own window before the roll, Advantage paid with a use)",
  // Arcana lot 9: before a creature's saving throw the engine requests, a creature allied (allySaves) or hostile (enemySaves) to it may
  // react (Divination Adept, Prescient Intervention: Advantage or Disadvantage). Facts: the reactor in `self`, the creature saving in
  // `source` and `target`, the save's author's activity in `activity`.
  allySaves: "an allied creature is about to make a saving throw the engine requests (Prescient Intervention: reaction window, before the roll)",
  enemySaves: "a hostile creature is about to make a saving throw the engine requests (Prescient Intervention: reaction window, before the roll)",
  // §19.8 : fenêtre sans attente, comme « blessé » ; le fait `condition.gained` dit quel état.
  gainsCondition: "the creature just gained a condition (reflexive shape-change: reaction window)",
  // Domaine de la Tombe : une AUTRE créature que celle qui réagit vient d'être touchée, avant les dégâts. Les faits voient
  // la réactrice en `self`, la créature touchée en `target`, l'attaquant en `source`.
  allyIsHit: "another creature was just hit (Sentinel at Death's Door: reaction window, before damage)",
  // §38 : une AUTRE créature que le réacteur va subir des dégâts, montant connu, avant leur application (Égide projetée : la réserve
  // du magicien les absorbe). Mêmes faits que `allyIsHit` : le réacteur en `self`, la créature en `target`, l'auteur en `source`.
  allyIsDamaged: "another creature is about to take damage (Projected Ward: reaction window, before application)",
  // §236 : une créature hostile au réacteur vient de faire un jet d'attaque, touché ou raté, contre qui que ce soit (Âme de la vengeance).
  // Les faits voient le réacteur en `target`, l'attaquant en `source`. Fenêtre sans attente, comme « raté ».
  enemyAttacked: "a hostile creature just made an attack roll, hit or miss, against anyone (Soul of Vengeance: reaction window; it is the source)",
  // §301 : la créature va subir les dégâts d'une chute (carte de chute de dnd5e, avant leur application) — Chute ralentie : le réacteur
  // est la créature qui tombe (`self` = `target`). `allyFalls` : une AUTRE créature non hostile tombe (Feuille morte) — le réacteur en
  // `self`, celle qui tombe en `target`.
  falls: "the creature is about to take falling damage (Slow Fall: reaction window, before application)",
  allyFalls: "another creature is about to take falling damage (Feather Fall: reaction window, before application)",
  // §487 : la créature vient de RÉUSSIR la sauvegarde imposée par l'activité d'une créature qui lui est hostile (Représailles du mage :
  // « contre un sort » se filtre par `activity.isSpell`). Les faits voient le réacteur en `target`, l'auteur en `source`. Fenêtre sans
  // attente, comme « raté » ; une Résistance légendaire compte comme une réussite. À ne pas confondre avec `savedSave` (issue de la
  // sauvegarde de l'item lui-même, à l'application, sans réaction).
  savesAgainst: "the creature just succeeded on a saving throw against a hostile creature's activity (Mage's Retaliation: reaction window; it is the source)",
  // §493 (B13) : la créature, prise dans la zone d'une activité d'une AUTRE créature (cône, ligne… : `activity.areaShape`), va en subir
  // les dégâts, montant connu, avant leur application. Les faits voient le réacteur en `target` et `self`, l'auteur en `source`. Une
  // réaction peut alors les annuler pour elle seule (`cancelForSelf`), au besoin seulement si l'auteur rate la sauvegarde qu'elle impose.
  inArea: "the creature, caught in another creature's area activity, is about to take its damage (Insect Shield: reaction window, before application; the author is the source)",
  // Arcana lot 8 (F12): attacker-side and hit-point moments, all windows opened after the fact, without waiting (as isMissed).
  attackHits: "the creature's own attack just hit (Spell Duelist's Trophy: window for the attacker; the creature hit is the source)",
  attackMisses: "the creature's own attack just missed (Curving Shot: window for the attacker; the creature missed is the source)",
  dealsDamage: "the creature just dealt damage with an activity the engine resolved (Blood Amulet: window for the author; the creature damaged is the source)",
  becomesBloodied: "the creature's Hit Points just fell to half its maximum or less without dropping to 0, any cause (Harvest Undead: reaction window)",
  // Heroes of Faerun F8-A: a creature the reactor sees takes damage and is Bloodied afterwards, not killed outright (Bloodthirst: hostile creatures only).
  seesBloodied: "a hostile creature the creature can see took damage and is Bloodied after it, not killed outright, at every wound (Bloodthirst: reaction window; it is the source)",
  seesDrop: "another creature the creature can see just dropped to 0 Hit Points, any cause (Death's Master: reaction window; it is the source)",
  // Heroes of Faerun F3: the same drop, for the creatures that need not see it (Boon of the Soul Drinker: « within 120 feet »).
  dropsNear: "another creature just dropped to 0 Hit Points, any cause, seen or not (Boon of the Soul Drinker: reaction window; it is the source)",
  helpsCheck: "the creature just gave the Help action to an ally's ability check (Arcane Safeguard: window for the helper; the ally is the source)",
  // Arcana lot 9 (6b): the creature itself is about to take damage the engine applies, amount known, before application (Heat Tolerant:
  // a Reaction reduces Fire damage). Facts: the creature in `self` and `target`, the author in `source`. Declarations may come from an
  // effect the creature carries (`via: "effect"`); `damageTypes` filters on the damage's types.
  takesDamage: "the creature itself is about to take damage, before application (Heat Tolerant: reaction window for itself; via an effect too)",
  // Heroes of Faerun F8 (B1): the source of a fear — the creature an effect carrying Frightened comes from — reacts; the frightened creature is the source.
  frightens: "the creature just made another Frightened (Inspired by Fear: reaction window)",
  // Heroes of Faerun F8 (Mythal Touched): the counterpart of `savesAgainst` — the creature just FAILED the saving throw an activity requests
  // (« against a spell »: `activity.isSpell`), whoever its author. Facts: the reactor in `target` and `self`, the author in `source`. Window
  // without waiting; the resolution's carrier travels with it (`carrier`) for what the reaction does to the spell afterwards.
  failsAgainst: "the creature just failed a saving throw an activity requests (Mythal Ward: reaction window; the author is the source)"
});

/**
 * Heroes of Faerun F3: the moments whose declaration may be `silent` — a free use on the creature itself that places a mark, with no window
 * (« when you damage a creature with the Attack action, you mark yourself »): nothing there is a choice, so nothing is asked.
 */
export const SILENT_MOMENTS = Object.freeze(["dealsDamage", "seesDrop", "allyIsDamaged"]);

/** Arcana lot 9 (6b): the moments whose declarations may also come from effects the creature carries, besides BEARER_MOMENTS. */
export const SELF_DAMAGE_WINDOWS = Object.freeze(["takesDamage"]);

/** Les moments dont les déclarations sont portées par les EFFETS de la créature concernée (`via: "effect"`). */
/** §34 : les fenêtres de réaction avant un jet d'attaque (Désavantage, dé retiré). */
export const PRE_ATTACK_WINDOWS = Object.freeze(["isAttacked", "enemyAttacks", "allyAttacks", "attacks"]);

/**
 * Arcana bench C3 (Martialist's Quarterstaff, Trip): does the attack wait for this reaction's own resolution before its roll? Only the
 * attacker's own window (`own`: the `attacks` moment) with a usage card — what the reaction places on the attacker (the Trip mark) must
 * be there when the attack's verdict opens the hit window, which reads it. Others' reactions are not waited for. Pure.
 * @param {{own: boolean, message?: string|null}} reaction
 */
export function ownReactionSettlesFirst({ own=false, message=null }={}) {
  return (own === true) && (typeof message === "string") && (message.length > 0);
}

/**
 * Arcana bench C3 (Martialist's Quarterstaff, Trip Save): the context of a window fired for a creature about another one (`attackHits`,
 * `isMissed`, `savesAgainst`…): the creature that may react is the window's `target` and also its `self` — without `self`, a condition
 * on the reactor (`self.hasEffect`: the Trip mark on the attacker) never held. `extra` comes last (a window's own facts). Pure.
 */
export function targetWindowContext({ actor, token=null, source=null, sourceToken=null, activity=null, extra={} }) {
  return { source, target: actor, activity, sourceToken, targetToken: token, self: actor, selfToken: token, ...extra };
}

/** Arcana lot 9: the reaction windows before a saving throw (Advantage or Disadvantage given to the creature saving). */
export const PRE_SAVE_WINDOWS = Object.freeze(["allySaves", "enemySaves"]);

export const BEARER_MOMENTS = Object.freeze(["startOfTurn", "endOfTurn", "isAttacked", "isDamaged", "isHit", "originTurnStart", "movesWillingly"]);

/** §334 : les moments où le porteur d'un effet subit ses dégâts (`to: "bearer"`) — son tour, ou celui de l'origine de l'effet. */
export const BEARER_DAMAGE_MOMENTS = Object.freeze(["startOfTurn", "endOfTurn", "originTurnStart", "movesWillingly"]);

/** Les moments qui ne se publient qu'à l'application d'une résolution, par cible atteinte. */
export const OUTCOME_MOMENTS = Object.freeze(["hit", "failedSave", "savedSave"]);

/** Les moments du tour de la créature elle-même, sans zone. */
export const TURN_MOMENTS = Object.freeze(["startOfTurn", "endOfTurn"]);

/** Les moments où une créature rejoue la sauvegarde d'un effet qu'elle porte (§16, B4) : son tour, ou des dégâts subis. */
export const RESAVE_MOMENTS = Object.freeze([...TURN_MOMENTS, "isDamaged"]);

/**
 * Une déclaration sous forme canonique : `on` toujours en liste, `if` et `do` toujours présents,
 * `via` : null (les items de l'acteur) ou "effect" (les effets que l'item a posés sur la créature).
 */
/**
 * Les déclarations `via: "effect"` qu'on peut restreindre selon la source des dégâts (`by`) : §65 `originSide`, le lanceur ou ses
 * alliés (Suggestion) ; §294 `otherActivity`, pas l'activité qui a posé l'effet (Calcination : « ces dégâts ne mettent pas fin au
 * renvoi »).
 */
export const DAMAGED_BY = Object.freeze(["originSide", "otherActivity"]);

/**
 * §294 : deux références d'activité désignent-elles la même ? UUID complets, ou un UUID et un id nu (`system.origin.activity` d'un
 * effet peut être l'un ou l'autre). Inconnue d'un côté : non.
 */
export function sameActivity(a, b) {
  if ( !a || !b ) return false;
  return String(a).split(".").at(-1) === String(b).split(".").at(-1);
}

/**
 * §65 : des dégâts viennent-ils du lanceur de l'effet ou d'un de ses alliés ? Même acteur, ou tokens de même disposition
 * (amicale ou hostile ; une créature neutre n'est l'alliée de personne). Auteur inconnu : non.
 * @param {{damager: string|null, origin: string|null, damagerDisposition?: number|null, originDisposition?: number|null}} who
 */
export function damagedByOriginSide({ damager, origin, damagerDisposition=null, originDisposition=null, damagerSide=null, originSide=null }) {
  if ( !damager || !origin ) return false;
  if ( damager === origin ) return true;
  // §181 : quand les factions disent quelque chose de ce couple, elles l'emportent sur les dispositions.
  const relation = (damagerSide && originSide) ? factionRelation(damagerSide, originSide) : null;
  if ( relation ) return relation === "allied";
  return (damagerDisposition !== null) && (damagerDisposition === originDisposition) && [1, -1].includes(damagerDisposition);
}

export function normalize(declaration, extra={}) {
  const on = Array.isArray(declaration.on) ? declaration.on : [declaration.on];
  return { ...extra, ...declaration, on: on.filter(Boolean), if: declaration.if ?? null, do: declaration.do ?? [], via: declaration.via ?? null };
}

/** La condition tient-elle, au vu des faits ? */
export function holds(condition, facts={}) {
  if ( (condition === null) || (condition === undefined) || (condition === true) ) return true;
  if ( condition === false ) return false;
  if ( Array.isArray(condition) ) return condition.every(c => holds(c, facts));
  if ( typeof condition !== "object" ) return false;
  return Object.entries(condition).every(([key, arg]) => {
    if ( key === "all" ) return (arg ?? []).every(c => holds(c, facts));
    if ( key === "any" ) return (arg ?? []).some(c => holds(c, facts));
    if ( key === "not" ) return !holds(arg, facts);
    if ( !(key in facts) ) return false;
    const fact = facts[key];
    if ( typeof fact === "function" ) return fact(arg) === true;
    return Array.isArray(arg) ? arg.includes(fact) : fact === arg;
  });
}

/** Les clés de faits qu'une condition utilise et que les faits ne fournissent pas (pour valider du contenu). */
export function unknownFacts(condition, facts={}) {
  const out = new Set();
  const walk = c => {
    if ( !c || (typeof c !== "object") ) return;
    if ( Array.isArray(c) ) return c.forEach(walk);
    for ( const [key, arg] of Object.entries(c) ) {
      // `all` / `any` sans liste : la condition est mal formée, la clé est signalée plutôt que de lever une exception.
      if ( ["all", "any"].includes(key) ) {
        if ( Array.isArray(arg) ) arg.forEach(walk);
        else if ( (arg !== null) && (arg !== undefined) ) out.add(key);
      }
      else if ( key === "not" ) walk(arg);
      else if ( !(key in facts) ) out.add(key);
    }
  };
  walk(condition);
  return Array.from(out);
}

/** Les déclarations (canoniques) qui s'accrochent à ce moment et dont la condition tient. */
export function select(declarations, moment, facts={}) {
  return declarations.filter(d => d.on.includes(moment) && holds(d.if, facts));
}

/** Les étapes d'un type donné d'une déclaration. */
export function stepsOf(declaration, type) {
  return declaration.do.filter(s => s.type === type);
}
