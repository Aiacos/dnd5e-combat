/**
 * Validation d'une étape (`do`), d'une déclaration (`triggers`) et d'une aura. Fonctions pures, aucune dépendance à Foundry.
 */

import { CREATURE_TYPES } from "../engine/eligibility.mjs";
import { MOMENTS, SILENT_MOMENTS, OUTCOME_MOMENTS, RESAVE_MOMENTS, BEARER_MOMENTS, BEARER_DAMAGE_MOMENTS, TURN_MOMENTS, unknownFacts, normalize, PRE_ATTACK_WINDOWS, PRE_SAVE_WINDOWS, DAMAGED_BY } from "../engine/triggers.mjs";
import { validateReactor, validateDamageTypes, validateCarriedAura, CARRIED_AURA_KEYS } from "../summons/summon-source.mjs";
import { DAMAGE_TYPES, ABILITIES, ATTACK_STEPS, AURA_AFFECTS, DAMAGE_ON_SAVE, DAMAGE_TO, FALL_WINDOWS, HIT_WINDOWS, MOVE_DIRECTIONS, MOVE_IF_BLOCKED, MOVE_MODES, OUTCOME_STEPS, RESAVE_ON_FAIL, STEP_TYPES, VIA } from "./enums.mjs";
import { isId, isObject } from "./shared.mjs";
import { oncePerTurnScope } from "../damage/once-per-target.mjs";
import { isRetaliation } from "../turn/once-per-turn.mjs";
import { SAME_DAMAGE } from "../damage/damage-return.mjs";
import { WILLING_MOVE_MOMENT, distanceErrors } from "../movement/willing-move.mjs";
import { slotStepErrors } from "../spells/slot-choice.mjs";
import { maximizeStepErrors, maximizePlacementErrors } from "../damage/maximize.mjs";
import { resistStepErrors } from "../damage/typed-resistance.mjs";
import { inspireStepErrors } from "./steps-f8.mjs";

/** §485 : `resave.own` — la sauvegarde d'un effet porté par le réacteur, que son joueur choisit (Indomptable). */
export const RESAVE_OWN = Object.freeze(["choose"]);
/** §485 : les fenêtres où `resave.own` se joue (runtime/rolls/resave-choice.mjs). */
export const RESAVE_OWN_MOMENTS = Object.freeze(["enemyTurnEnd"]);

function validateStep(step, at, errors) {
  if ( !isObject(step) ) return errors.push(`${at}: a step is an object`);
  if ( !STEP_TYPES.includes(step.type) ) return errors.push(`${at}.type: unknown "${step.type}" (${STEP_TYPES.join(", ")})`);
  if ( step.type === "damage" ) {
    if ( ("to" in step) && !DAMAGE_TO.includes(step.to) ) errors.push(`${at}.to: ${DAMAGE_TO.join(", ")}`);
    if ( ("onSave" in step) && !DAMAGE_ON_SAVE.includes(step.onSave) ) errors.push(`${at}.onSave: ${DAMAGE_ON_SAVE.join(", ")}`);
    // Une riposte (ou les dégâts du porteur) peut rejouer l'activité de dégâts de l'item ; un partage (to: "origin") sans
    // formule reprend le montant subi.
    const fromActivity = ["source", "bearer", "self"].includes(step.to) && ("activity" in step);
    const same = (step.to === "origin") && !("formula" in step);
    // §499 (B19) : `same` — la riposte renvoie le montant subi (au moment isDamaged), du type reçu ou de `damageType`.
    const returned = (step.to === "source") && ("same" in step);
    if ( "same" in step ) {
      if ( step.to !== "source" ) errors.push(`${at}.same: only for a riposte (to: "source")`);
      if ( !SAME_DAMAGE.includes(step.same) ) errors.push(`${at}.same: true or "resisted"`);
      if ( ("formula" in step) || ("activity" in step) ) errors.push(`${at}.same: without formula or activity`);
      if ( ("damageType" in step) && ((typeof step.damageType !== "string") || !step.damageType) ) errors.push(`${at}.damageType: a damage type`);
    }
    if ( !fromActivity && !same && !returned ) {
      if ( (typeof step.formula !== "string") || !step.formula.trim() ) errors.push(`${at}.formula: formula required`);
      // §161 : une liste de types au choix pour des dégâts bonus (`preDamageRoll`).
      const typeOk = t => (typeof t === "string") && !!t;
      if ( !(typeOk(step.damageType) || (Array.isArray(step.damageType) && step.damageType.length && step.damageType.every(typeOk))) ) errors.push(`${at}.damageType: damage type required`);
    }
  }
  // §74 : `spends` — des dégâts bonus qui dépensent un effet de l'item porté par l'auteur (Frappe du zéphyr : « une fois »).
  if ( (step.type === "damage") && ("spends" in step) && !isId(step.spends) ) errors.push(`${at}.spends: item effect id (16 characters) expected`);
  // §133 : "target" — la créature visée par l'attaque qui ouvre la fenêtre (Protection : l'effet « Protégé » sur l'allié).
  if ( (step.type === "use") && ("target" in step) && !["source", "self", "target"].includes(step.target) ) errors.push(`${at}.target: "source", "self" or "target"`);
  if ( (step.type === "use") && ("advantage" in step) && (step.advantage !== true) ) errors.push(`${at}.advantage: true or absent`);
  if ( (step.type === "use") && ("consume" in step) && (step.consume !== false) ) errors.push(`${at}.consume: false or absent`);
  // Core#452: the AC the reaction gives, for the window to say whether the hit will miss.
  if ( (step.type === "use") && ("acBonus" in step) && (!Number.isInteger(step.acBonus) || (step.acBonus < 1)) ) errors.push(`${at}.acBonus: positive integer`);
  // §489 : une utilisation qui ne coûte rien au budget (la riposte d'une Parade, partie de la réaction déjà prise).
  if ( (step.type === "use") && ("free" in step) && (step.free !== true) ) errors.push(`${at}.free: true or absent`);
  // Arcana lot 8 (F12): a window's use paid with another part of the budget than the Reaction (Curving Shot: a Bonus Action).
  if ( (step.type === "use") && ("cost" in step) && (!["action", "bonus"].includes(step.cost) || (step.free === true)) ) errors.push(`${at}.cost: "action" or "bonus", without free`);
  // Arcana lot 8 (F12): `retarget` — the missed attack again, against another creature within `within` of the one missed.
  if ( (step.type === "retarget") && !(Number.isFinite(step.within) && (step.within > 0) && (typeof step.units === "string") && step.units
    && Object.keys(step).every(k => ["type", "within", "units"].includes(k))) ) errors.push(`${at}: "retarget" takes { within, units }`);
  // Arcana family 4: `withdraw` — the reactor moves away from the source, up to `fraction` of its Speed, without provoking Opportunity
  // Attacks (Masterful Shots: "half your Speed").
  if ( (step.type === "withdraw") && !(Number.isFinite(step.fraction) && (step.fraction > 0) && (step.fraction <= 1)
    && Object.keys(step).every(k => ["type", "fraction"].includes(k))) ) errors.push(`${at}: "withdraw" takes { fraction } (0 < fraction ≤ 1)`);
  // Arcana family 4: `strike` — then a free weapon attack of that kind against the source, if it is within the weapon's range.
  if ( (step.type === "strike") && !(["ranged", "melee"].includes(step.attack) && Object.keys(step).every(k => ["type", "attack"].includes(k))) ) {
    errors.push(`${at}: "strike" takes { attack: "ranged"|"melee" }`);
  }
  // Arcana family 4: `deflect` — the attack made to miss lands on another creature within its range, with the same roll. No option.
  if ( (step.type === "deflect") && Object.keys(step).some(k => k !== "type") ) errors.push(`${at}: "deflect" takes no option`);
  // Arcana family 5: `crit` — a hit the author chooses (before the damage roll) to turn into a Critical Hit (Namer's Needle). No option.
  if ( (step.type === "crit") && Object.keys(step).some(k => k !== "type") ) errors.push(`${at}: "crit" takes no option`);
  // Heroes of Faerun F7: `maximize` — the author takes the maximum of the dice of the damage roll (core/damage/maximize.mjs).
  if ( step.type === "maximize" ) errors.push(...maximizeStepErrors(step, at));
  if ( step.type === "resist" ) errors.push(...resistStepErrors(step, at));
  // Arcana lot 9 (Taisus): the target's highest unexpended spell slot is expended (outcome moments).
  if ( (step.type === "drainSlot") && Object.keys(step).some(k => k !== "type") ) errors.push(`${at}: "drainSlot" takes no option`);
  // Arcana lot 9 (Death's Master): the source explodes — the item's activity played around it (its template radius), scaled by its Hit Dice.
  if ( (step.type === "explode") && !(isId(step.activity) && Object.keys(step).every(k => ["type", "activity"].includes(k))) ) errors.push(`${at}: "explode" takes { activity } (id, 16 characters)`);
  // Arcana family 4: `miss.ifSourceFails` — the attack misses only if the attacker fails the reaction's saving throw.
  if ( (step.type === "miss") && ("ifSourceFails" in step) && (step.ifSourceFails !== true) ) errors.push(`${at}.ifSourceFails: true or absent`);
  if ( (step.type === "miss") && Object.keys(step).some(k => !["type", "ifSourceFails"].includes(k)) ) errors.push(`${at}: "miss" takes only ifSourceFails`);
  // §489 : la relance forcée n'a pas d'option.
  // Arcana lot 9: `keep: "lower"` — the reactor's choice between the two rolls is the lower one (Defensive Divination: a hit on an ally).
  if ( (step.type === "reroll") && (Object.keys(step).some(k => !["type", "keep"].includes(k)) || (("keep" in step) && (step.keep !== "lower"))) ) {
    errors.push(`${at}: "reroll" takes only keep: "lower"`);
  }
  if ( (step.type === "use") && ("approach" in step) && ((step.approach !== true) || (step.target !== "source")) ) errors.push(`${at}.approach: true, with target: "source"`);
  // §88 : attaque avec une arme de corps à corps de l'acteur (Riposte).
  if ( (step.type === "use") && ("weapon" in step) && ((step.weapon !== true) || (step.target !== "source")) ) errors.push(`${at}.weapon: true, with target: "source"`);
  // Heroes of Faerun F3: `choose` — the player picks the weapon among the melee attacks at hand (an Opportunity Attack, Zhentarim Tactics).
  if ( (step.type === "use") && ("choose" in step) && ((step.choose !== true) || (step.weapon !== true)) ) errors.push(`${at}.choose: true, with weapon: true`);
  if ( "margin" in step ) {
    const mg = step.margin;
    const ok = (typeof mg === "object") && mg && Object.keys(mg).length && Object.entries(mg).every(([k, v]) => ["min", "max"].includes(k) && Number.isFinite(v) && (v >= 0));
    if ( !ok ) errors.push(`${at}.margin: { min?, max? } (numbers ≥ 0)`);
  }
  if ( ["use", "replay", "ward", "damage"].includes(step.type) && ("activity" in step) && !isId(step.activity) ) errors.push(`${at}.activity: activity id (16 characters) expected`);
  if ( (step.type === "damage") && ("activity" in step) && !["source", "bearer", "self"].includes(step.to) ) errors.push(`${at}.activity: only for a riposte (to: "source") or the bearer (to: "bearer", "self")`);
  if ( step.type === "move" ) {
    if ( !MOVE_MODES.includes(step.mode) ) errors.push(`${at}.mode: ${MOVE_MODES.join(", ")}`);
    const formula = (typeof step.distance === "string") && step.distance.trim();
    if ( !formula && !(Number.isFinite(step.distance) && (step.distance > 0)) ) errors.push(`${at}.distance: positive number or formula`);
    if ( (typeof step.units !== "string") || !step.units ) errors.push(`${at}.units: unit required`);
    if ( ("follow" in step) && (typeof step.follow !== "boolean") ) errors.push(`${at}.follow: boolean`);
    // §401 : « jusqu'à » — l'auteur choisit la distance (Fouet épineux : « vous pouvez la tirer jusqu'à 3 m »).
    if ( ("upTo" in step) && (step.upTo !== true) ) errors.push(`${at}.upTo: true or absent`);
    // §466 : `toward: "area"` — une traction vers le centre de la zone de l'activité (Implosion), pas vers l'auteur.
    // §502 (B22) : `toward: "summon"` — vers l'invocation de l'auteur (la liane de Liane avide).
    if ( ("toward" in step) && !(["area", "summon"].includes(step.toward) && (step.mode === "pull")) ) errors.push(`${at}.toward: "area" or "summon" (with mode "pull") or absent`);
    // §497 : déplacement aléatoire (Infestation) — directions tirées au dé, case bloquée, Vitesse minimale.
    const random = step.mode === "random";
    if ( ("directions" in step) && !(random && Array.isArray(step.directions) && step.directions.length
      && step.directions.every(d => MOVE_DIRECTIONS.includes(d)) && (new Set(step.directions).size === step.directions.length)) ) {
      errors.push(`${at}.directions: distinct directions among ${MOVE_DIRECTIONS.join(", ")} (with mode "random")`);
    }
    if ( ("ifBlocked" in step) && !(random && MOVE_IF_BLOCKED.includes(step.ifBlocked)) ) errors.push(`${at}.ifBlocked: ${MOVE_IF_BLOCKED.join(", ")} (with mode "random")`);
    if ( ("minSpeed" in step) && !(random && Number.isFinite(step.minSpeed) && (step.minSpeed > 0)) ) errors.push(`${at}.minSpeed: positive number, in units (with mode "random")`);
    if ( (random || (step.mode === "choose")) && (("upTo" in step) || ("follow" in step)) ) errors.push(`${at}: mode "${step.mode}" takes neither upTo nor follow`);
  }
  if ( (step.type === "status") && ((typeof step.status !== "string") || !step.status) ) errors.push(`${at}.status: condition required`);
  // §345 : `save` — l'état seulement si la cible rate cette sauvegarde (Tueuse de géants : Force DD 15 ou À terre).
  if ( (step.type === "status") && ("save" in step) && !(isObject(step.save) && (typeof step.save.ability === "string") && /^[a-z]{3}$/.test(step.save.ability)
    && Number.isFinite(step.save.dc) && (step.save.dc > 0)) ) errors.push(`${at}.save: { ability, dc }`);
  // §352 : `around` — aussi chaque créature à cette distance de la cible, l'auteur excepté (Marteau de tonnerre).
  if ( (step.type === "status") && ("around" in step) && !(isObject(step.around) && Number.isFinite(step.around.radius) && (step.around.radius > 0)
    && (typeof step.around.units === "string") && step.around.units) ) errors.push(`${at}.around: { radius, units }`);
  if ( (step.type === "lift") && !(Number.isFinite(step.height) && (step.height > 0) && (typeof step.units === "string") && step.units) ) errors.push(`${at}.height, units: elevation required`);
  // §86 : riposte par une sauvegarde — vers l'attaquant, une activité de l'item.
  if ( step.type === "save" ) {
    if ( step.to !== "source" ) errors.push(`${at}.to: "source"`);
    if ( !isId(step.activity) ) errors.push(`${at}.activity: activity id (16 characters) expected`);
  }
  if ( step.type === "mark" ) {
    if ( (typeof step.mark !== "string") || !step.mark ) errors.push(`${at}.mark: mark name required`);
    if ( (typeof step.label !== "string") || !step.label ) errors.push(`${at}.label: translation key required`);
    if ( ("seconds" in step) && !(Number.isFinite(step.seconds) && (step.seconds > 0)) ) errors.push(`${at}.seconds: positive number`);
    // §594: the mark's origin is the item that declares the step (the spell that enchanted the weapon), not the weapon.
    if ( ("ofItem" in step) && (step.ofItem !== true) ) errors.push(`${at}.ofItem: true or absent`);
  }
  // C12-b : `disarm` — l'effet de l'item posé à la place quand la cible n'a rien à lâcher (Métal brûlant).
  if ( (step.type === "disarm") && ("elseEffect" in step) && !isId(step.elseEffect) ) errors.push(`${at}.elseEffect: effect id`);
  if ( (step.type === "consume") && !["target", "source"].includes(step.side) ) errors.push(`${at}.side: "target" or "source"`);
  if ( (step.type === "resave") && ("keep" in step) && (step.keep !== true) ) errors.push(`${at}.keep: true or absent`);
  if ( (step.type === "resave") && ("unlessSeesOrigin" in step) && (step.unlessSeesOrigin !== true) ) errors.push(`${at}.unlessSeesOrigin: true or absent`);
  if ( (step.type === "resave") && ("ifCompelled" in step) && (step.ifCompelled !== true) ) errors.push(`${at}.ifCompelled: true or absent`);
  if ( (step.type === "resave") && ("advantage" in step) && (step.advantage !== true) ) errors.push(`${at}.advantage: true or absent`);
  if ( (step.type === "resave") && ("tally" in step) ) {
    const t = step.tally;
    const count = n => Number.isInteger(n) && (n > 0);
    const condition = k => !(k in t) || ((typeof t[k] === "string") && !!t[k]);
    // #349 (§658): `replaces` — the condition the settled `status` takes the place of ("Petrified instead of Restrained").
    if ( !isObject(t) || !count(t.successes) || !count(t.failures) || !condition("status") || !condition("replaces") || (("replaces" in t) && !("status" in t))
      || (("effect" in t) && (!isId(t.effect) || !("status" in t) || ("replaces" in t)))
      || !Object.keys(t).every(k => ["successes", "failures", "status", "replaces", "effect"].includes(k)) ) errors.push(`${at}.tally: { successes, failures, status?, replaces?, effect? } (positive integers, conditions, effect id; replaces and effect need status, not together)`);
    if ( step.keep === true ) errors.push(`${at}.tally: not applicable with keep`);
  }
  // §495 (brique B15) : échelle d'états — `stages: [{ effect?, status? }]`, `onSuccess`, `critEnds`.
  if ( (step.type === "resave") && ("stages" in step) ) {
    const s = step.stages;
    const stageOk = x => isObject(x) && (("effect" in x) || ("status" in x)) && Object.keys(x).every(k => ["effect", "status"].includes(k))
      && (!("effect" in x) || isId(x.effect)) && (!("status" in x) || ((typeof x.status === "string") && !!x.status));
    if ( !Array.isArray(s) || !s.length || (s.length > 5) || !s.every(stageOk) ) errors.push(`${at}.stages: [{ effect?: effect id, status?: condition }] (1 to 5 stages)`);
    if ( ("tally" in step) || (step.keep === true) ) errors.push(`${at}.stages: not applicable with tally or keep`);
  }
  if ( (step.type === "resave") && ("onSuccess" in step) && (!("stages" in step) || !["down", "end"].includes(step.onSuccess)) ) errors.push(`${at}.onSuccess: "down" or "end", with stages`);
  if ( (step.type === "resave") && ("critEnds" in step) && (!("stages" in step) || (step.critEnds !== true)) ) errors.push(`${at}.critEnds: true or absent, with stages`);
  // C12-e : une sauvegarde que la donnée n'a pas (Mot de pouvoir étourdissant : activité utilitaire) — sa caractéristique, au DD de
  // sorts du lanceur.
  if ( (step.type === "resave") && ("ability" in step) && !ABILITIES.includes(step.ability) ) errors.push(`${at}.ability: ${ABILITIES.join(", ")}`);
  if ( (step.type === "resave") && ("onFail" in step) && !RESAVE_ON_FAIL.includes(step.onFail) ) errors.push(`${at}.onFail: ${RESAVE_ON_FAIL.join(", ")}`);
  // Arcana family 3: `exhaustion` — each failed repeated save adds that many levels of Exhaustion (Vision of Elapsing Eons).
  if ( (step.type === "resave") && ("exhaustion" in step) && !(Number.isInteger(step.exhaustion) && (step.exhaustion >= 1) && (step.exhaustion <= 6)) ) {
    errors.push(`${at}.exhaustion: integer 1–6`);
  }
  // §485 : `own: "choose"` — le réacteur rejoue la sauvegarde d'un effet qu'il porte, choisi par son joueur (Indomptable). Seule
  // `advantage` l'accompagne : le reste (compteur, caractéristique déclarée, issue) appartient à l'effet, pas à la réaction.
  if ( (step.type === "resave") && ("own" in step) ) {
    if ( !RESAVE_OWN.includes(step.own) ) errors.push(`${at}.own: ${RESAVE_OWN.join(", ")}`);
    const extra = Object.keys(step).filter(k => !["type", "own", "advantage"].includes(k));
    if ( extra.length ) errors.push(`${at}.own: no ${extra.join(", ")} with own (advantage only)`);
  }
  if ( (step.type === "attackBonus") && ((typeof step.formula !== "string") || !step.formula.trim()) ) errors.push(`${at}.formula: formula required`);
  // §31 : ce qui s'ajoute au jet de l'activité de réduction (Endurance de la pierre : « ajoutez votre modificateur de Constitution »).
  // §33 : un dé retiré au jet d'attaque (Mots cinglants : « soustrayez le résultat du jet ») — l'attaque est rejugée.
  if ( ["penalty", "bonus"].includes(step.type) && ((typeof step.formula !== "string") || !step.formula.trim()) ) errors.push(`${at}.formula: formula required`);
  if ( (step.type === "reduce") && ("bonus" in step) && ((typeof step.bonus !== "string") || !step.bonus.trim()) ) errors.push(`${at}.bonus: formula`);
  // Arcana lot 9 (6b): `formula` — the reduction rolled without an activity, paid with the Reaction alone (Heat Tolerant, takesDamage).
  if ( (step.type === "reduce") && ("formula" in step) && ((typeof step.formula !== "string") || !step.formula.trim()) ) errors.push(`${at}.formula: formula`);
  // §493 (B13) : `cancelForSelf` — les dégâts de la zone ne sont pas appliqués au réacteur ; `ifSourceFails` : seulement si l'auteur
  // rate la sauvegarde que la réaction lui impose.
  if ( step.type === "cancelForSelf" ) {
    if ( ("ifSourceFails" in step) && (step.ifSourceFails !== true) ) errors.push(`${at}.ifSourceFails: true or absent`);
    const extra = Object.keys(step).filter(k => !["type", "ifSourceFails"].includes(k));
    if ( extra.length ) errors.push(`${at}: unknown key ${extra.join(", ")} (ifSourceFails only)`);
  }
}

export function validateTrigger(declaration, at, facts, errors) {
  if ( !isObject(declaration) ) return errors.push(`${at}: a declaration is an object`);
  const d = normalize(declaration);
  if ( !d.on.length ) errors.push(`${at}.on: at least one moment`);
  for ( const m of d.on ) if ( !(m in MOMENTS) ) errors.push(`${at}.on: unknown moment "${m}" (${Object.keys(MOMENTS).join(", ")})`);
  if ( (d.via !== null) && !VIA.includes(d.via) ) errors.push(`${at}.via: ${VIA.join(", ")}`);
  // `fromEffect` : la déclaration ne vaut que pour l'effet de l'item de cet id (Bouclier de feu : chaud OU froid).
  if ( "fromEffect" in declaration ) {
    if ( !isId(declaration.fromEffect) ) errors.push(`${at}.fromEffect: effect id (16 characters)`);
    if ( d.via !== "effect" ) errors.push(`${at}.fromEffect: requires via: "effect"`);
  }
  // §594: `distance` — the willing movement that sets off `movesWillingly`, cumulated over the effect's life; that moment needs it.
  // `fromMark` — the declaration is carried only by the engine's mark of that name (an item whose data has no effect of its own).
  if ( d.on.includes(WILLING_MOVE_MOMENT) || ("distance" in declaration) ) {
    if ( (d.on.length !== 1) || (d.on[0] !== WILLING_MOVE_MOMENT) || (d.via !== "effect") ) errors.push(`${at}: ${WILLING_MOVE_MOMENT} is the only moment, with via: "effect" and a distance`);
    errors.push(...distanceErrors(declaration.distance, at));
  }
  if ( "fromMark" in declaration ) {
    if ( (typeof declaration.fromMark !== "string") || !declaration.fromMark ) errors.push(`${at}.fromMark: mark name`);
    if ( d.via !== "effect" ) errors.push(`${at}.fromMark: requires via: "effect"`);
  }
  // §65 : `by: "originSide"` — l'effet ne réagit qu'aux dégâts du lanceur ou de ses alliés (Suggestion) ; §294 `by: "otherActivity"` —
  // pas à ceux de l'activité qui l'a posé (Calcination des morts-vivants).
  if ( "by" in declaration ) {
    if ( !DAMAGED_BY.includes(declaration.by) ) errors.push(`${at}.by: ${DAMAGED_BY.join(", ")}`);
    if ( (d.via !== "effect") || (d.on.length !== 1) || (d.on[0] !== "isDamaged") ) errors.push(`${at}.by: requires via: "effect" and isDamaged as the only moment`);
  }
  // `oncePerTurn` : une part de dégâts bonus qui ne vaut qu'une fois par tour (Attraction de la mort : « une fois par tour »).
  // `"target"`: each target takes the part once per turn (Dreadful Strikes), not only once per turn for the attacker (core/damage/once-per-target.mjs).
  // Heroes of Faerun F5: `passive` — a reduction of one's own damage that needs no window and no Reaction (Spellfire Spark), applied
  // before the reaction window, at most once per turn with `oncePerTurn: true`.
  const passive = declaration.passive === true;
  const onlyTakesDamage = (d.on.length === 1) && (d.on[0] === "takesDamage");
  if ( "passive" in declaration ) {
    const reduces = Array.isArray(d.do) && d.do.length && d.do.every(s => isObject(s) && (s.type === "reduce") && (typeof s.formula === "string") && !("slot" in s));
    if ( !passive || !onlyTakesDamage || !reduces ) errors.push(`${at}.passive: true, with takesDamage as the only moment and "reduce" steps with a formula only`);
  }
  // Heroes of Faerun F4: a retaliation (`isHit` with a `damage` or `save` step aimed `to: "source"`) may also be limited to once per turn
  // (Death Armor); the mark lives on the effect that carries it (core/turn/once-per-turn.mjs).
  const oncePerTurnOk = passive ? (declaration.oncePerTurn === true) && onlyTakesDamage
    : isRetaliation(d) ? (declaration.oncePerTurn === true)
      : (!!oncePerTurnScope(declaration.oncePerTurn) && (d.on.length === 1) && (d.on[0] === "preDamageRoll"));
  if ( ("oncePerTurn" in declaration) && !oncePerTurnOk ) {
    errors.push(passive ? `${at}.oncePerTurn: true, with passive on takesDamage` : isRetaliation(d) ? `${at}.oncePerTurn: true on a retaliation`
      : `${at}.oncePerTurn: true or "target", with preDamageRoll as the only moment`);
  }
  // §223 (#12) : `ask` — une part de dégâts bonus que l'auteur choisit de mettre ou non avant le jet (Frappe effroyable) ; `uses` :
  // l'activité de l'item dont elle dépense une utilisation, et sans laquelle elle n'est pas proposée.
  if ( "ask" in declaration ) {
    const a = declaration.ask;
    // §438 : `uses` peut lister plusieurs activités (Manuel 3.0.0 : une par palier de niveau) — la première que la fiche montre compte.
    const ids = ("uses" in (isObject(a) ? a : {})) ? [a.uses].flat() : [];
    const ok = (a === true) || (isObject(a) && Object.keys(a).every(k => k === "uses") && (!("uses" in a) || (ids.length > 0 && ids.every(isId))));
    if ( !ok ) errors.push(`${at}.ask: true or { uses?: activity id (16 characters) or a list of them }`);
    if ( (d.on.length !== 1) || (d.on[0] !== "preDamageRoll") ) errors.push(`${at}.ask: preDamageRoll as the only moment`);
  }
  // Core#358 (DAM-11): `oneTarget` — a bonus part for one target only of the roll.
  if ( ("oneTarget" in declaration) && ((declaration.oneTarget !== true) || (d.on.length !== 1) || (d.on[0] !== "preDamageRoll")) ) {
    errors.push(`${at}.oneTarget: true, with preDamageRoll as the only moment`);
  }
  // §129 : `free` — une fenêtre de réaction qui ne coûte pas la Réaction (Chanceux : un point de chance), proposée même si elle est prise.
  if ( ("free" in declaration) && (declaration.free !== true) ) errors.push(`${at}.free: true or absent`);
  // Heroes of Faerun F3: `silent` — the declaration plays without a window: a free use on the creature itself, at a moment where nothing
  // is a choice (core/engine/triggers.mjs, SILENT_MOMENTS).
  if ( "silent" in declaration ) {
    const uses = Array.isArray(d.do) && d.do.every(s => isObject(s) && (s.type === "use") && ((s.target === "self") || ((s.target === "source") && d.on.every(m => m === "allyIsDamaged"))) && (s.free === true));
    if ( (declaration.silent !== true) || !d.on.length || !d.on.every(m => SILENT_MOMENTS.includes(m)) || (declaration.free !== true) || !uses ) {
      errors.push(`${at}.silent: true, with only ${SILENT_MOMENTS.join(" / ")} moments, free: true and only free "use" steps on target "self" ("source" with allyIsDamaged only)`);
    }
  }
  // §334 : `defends` — une déclaration `preAttackRoll` de l'item de la cible (Déplacement).
  if ( ("defends" in declaration) && ((declaration.defends !== true) || !(declaration.on ?? []).includes?.("preAttackRoll") && (declaration.on !== "preAttackRoll")) ) errors.push(`${at}.defends: true, with preAttackRoll`);
  if ( !Array.isArray(d.do) || !d.do.length ) errors.push(`${at}.do: at least one step`);
  else {
    d.do.forEach((s, i) => validateStep(s, `${at}.do[${i}]`, errors));
    // Chaque étape va avec ses moments : une poussée n'a de sens qu'à une issue, une sauvegarde répétée qu'au tour.
    const outcome = d.on.some(m => OUTCOME_MOMENTS.includes(m));
    const resave = d.on.length && d.on.every(m => RESAVE_MOMENTS.includes(m));
    const bearer = d.on.length && d.on.every(m => BEARER_MOMENTS.includes(m));
    for ( const s of d.do ) {
      if ( isObject(s) && OUTCOME_STEPS.includes(s.type) && !outcome ) errors.push(`${at}.do: "${s.type}" requires an outcome moment (${OUTCOME_MOMENTS.join(", ")})`);
      // §485 : `own` — une réaction de l'item lui-même (pas `via`), à la fin du tour d'un ennemi, avec son étape `use`.
      if ( isObject(s) && (s.type === "resave") && ("own" in s) ) {
        if ( (d.on.length !== 1) || !RESAVE_OWN_MOMENTS.includes(d.on[0]) || (d.via !== null) || !d.do.some(x => isObject(x) && (x.type === "use")) ) {
          errors.push(`${at}.do: "resave" with own requires ${RESAVE_OWN_MOMENTS.join(", ")} as the only moment, no via, and a "use" reaction`);
        }
        continue;
      }
      if ( isObject(s) && (s.type === "resave") && (!resave || (d.via !== "effect")) ) errors.push(`${at}.do: "resave" requires moments among ${RESAVE_MOMENTS.join(", ")} and via: "effect"`);
      if ( isObject(s) && (s.type === "remove") && (!bearer || (d.via !== "effect")) ) errors.push(`${at}.do: "remove" requires bearer moments (${BEARER_MOMENTS.join(", ")}) and via: "effect"`);
      // #351: `currentTurn` — the effect ends with the turn it was placed in, not the next one; only at the end of a turn.
      if ( isObject(s) && (s.type === "remove") && ("currentTurn" in s) && ((s.currentTurn !== true) || !d.on.includes("endOfTurn")) ) {
        errors.push(`${at}.do: "remove" currentTurn must be true, with endOfTurn among the moments`);
      }
      // §34 : le Désavantage peut aussi venir d'une réaction avant le jet (Esquive des ombres, Éclat protecteur).
      const preAttackReaction = d.on.some(m => PRE_ATTACK_WINDOWS.includes(m)) && d.do.some(x => isObject(x) && (x.type === "use"));
      // Arcana lot 9: Advantage given by a reaction before an attack roll (Prescient Intervention on an ally, Trip on one's own attack),
      // and Advantage or Disadvantage before a saving throw (allySaves, enemySaves).
      const preSaveReaction = d.on.some(m => PRE_SAVE_WINDOWS.includes(m)) && d.do.some(x => isObject(x) && (x.type === "use"));
      const reactionRollMode = ["disadvantage", "advantage"].includes(s?.type) && (preAttackReaction || preSaveReaction);
      if ( isObject(s) && ATTACK_STEPS.includes(s.type) && !d.on.includes("preAttackRoll") && !reactionRollMode ) errors.push(`${at}.do: "${s.type}" requires the preAttackRoll moment`);
      if ( preSaveReaction && isObject(s) && !["use", "advantage", "disadvantage"].includes(s.type) ) errors.push(`${at}.do: before a saving throw (${PRE_SAVE_WINDOWS.join(", ")}), only "use", "advantage" and "disadvantage"`);
      if ( isObject(s) && (s.type === "consume") && (!d.on.includes("preAttackRoll") || (d.via !== "effect")) ) errors.push(`${at}.do: "consume" requires the preAttackRoll moment and via: "effect"`);
      if ( isObject(s) && (s.type === "ward") && (!d.on.includes("isAttacked") || (d.via !== "effect")) ) errors.push(`${at}.do: "ward" requires the isAttacked moment and via: "effect"`);
      if ( isObject(s) && (s.type === "damage") && (s.to === "source") && !("same" in s) && ((d.on.length !== 1) || (d.on[0] !== "isHit")) ) errors.push(`${at}.do: a riposte (to: "source") requires isHit as the only moment`);
      // §499 : le montant subi n'est connu qu'une fois les dégâts appliqués — isDamaged, sur un effet porté.
      if ( isObject(s) && (s.type === "damage") && (s.to === "source") && ("same" in s) && ((d.on.length !== 1) || (d.on[0] !== "isDamaged") || (d.via !== "effect")) ) errors.push(`${at}.do: a riposte of the same amount (same) requires isDamaged as the only moment and via: "effect"`);
      if ( isObject(s) && (s.type === "damage") && (s.to === "origin") && ((d.on.length !== 1) || (d.on[0] !== "isDamaged") || (d.via !== "effect")) ) errors.push(`${at}.do: a damage share (to: "origin") requires isDamaged as the only moment and via: "effect"`);
      if ( isObject(s) && (s.type === "damage") && (s.to === "bearer") && (!d.on.length || !d.on.every(m => BEARER_DAMAGE_MOMENTS.includes(m)) || (d.via !== "effect")) ) errors.push(`${at}.do: the bearer's damage (to: "bearer") requires moments among ${BEARER_DAMAGE_MOMENTS.join(", ")} and via: "effect"`);
      // §484 : les dégâts d'un trait à son porteur (`to: "self"`, Hypersensibilité au soleil) — à son tour, porté par l'item lui-même.
      if ( isObject(s) && (s.type === "damage") && (s.to === "self") && (!d.on.length || !d.on.every(m => TURN_MOMENTS.includes(m)) || (d.via !== null)) ) errors.push(`${at}.do: a trait's damage to its bearer (to: "self") requires moments among ${TURN_MOMENTS.join(", ")}, without via`);
      if ( isObject(s) && (s.type === "damage") && ("onSave" in s) && ((d.on.length !== 1) || (d.on[0] !== "failedSave") || ("to" in s)) ) errors.push(`${at}.do: "onSave" requires failedSave as the only moment, without "to"`);
      // §301 : `reduce` aussi aux fenêtres de chute (Chute ralentie), comme `cancel` (Feuille morte).
      const fallReaction = d.on.some(m => FALL_WINDOWS.includes(m)) && d.do.some(x => isObject(x) && (x.type === "use"));
      // Arcana lot 9 (6b): `reduce` before one's own damage (takesDamage) — with a "use" reaction, or rolled from its own `formula`.
      const selfDamage = (d.on.length === 1) && (d.on[0] === "takesDamage") && (d.do.some(x => isObject(x) && (x.type === "use")) || (isObject(s) && !!s.formula));
      if ( isObject(s) && ["halve", "uncrit", "reduce", "miss", "penalty", "reroll", "resist"].includes(s.type) && !((s.type === "penalty") && preAttackReaction) && !((s.type === "reduce") && (fallReaction || selfDamage)) && !((s.type === "resist") && selfDamage && ("effects" in s)) && (!d.on.some(m => HIT_WINDOWS.includes(m)) || !d.do.some(x => isObject(x) && (x.type === "use"))) ) errors.push(`${at}.do: "${s.type}" requires the isHit or allyIsHit moment and a "use" reaction`);
      if ( isObject(s) && (s.type === "resist") && ("effects" in s) && !selfDamage ) errors.push(`${at}.do: "resist" with effects requires takesDamage as the only moment, with a use`);
      if ( isObject(s) && (s.type === "reduce") && ("formula" in s) && !selfDamage ) errors.push(`${at}.do: "reduce" with a formula requires takesDamage as the only moment`);
      // Heroes of Faerun F5 brick 1: `slot` — the reduction paid with a spell slot, and its `then` (core/spells/slot-choice.mjs).
      if ( isObject(s) && (s.type === "reduce") ) errors.push(...slotStepErrors(s, `${at}.do`, facts));
      // §344 : `cancel` aussi à la fenêtre `isTargeted` (Sceptre d'absorption : le sort qui vise le porteur est annulé).
      const targetedReaction = d.on.includes("isTargeted") && d.do.some(x => isObject(x) && (x.type === "use"));
      if ( isObject(s) && (s.type === "cancel") && !fallReaction && !targetedReaction ) errors.push(`${at}.do: "cancel" requires the falls, allyFalls or isTargeted moment and a "use" reaction`);
      // §493 (B13) : `cancelForSelf` — à la fenêtre `inArea`, avec sa réaction `use` ; `ifSourceFails` veut une réaction qui vise la source
      // (l'activité dont la sauvegarde, imposée à l'auteur, décide).
      if ( isObject(s) && (s.type === "cancelForSelf") ) {
        const uses = d.do.filter(x => isObject(x) && (x.type === "use"));
        if ( !d.on.includes("inArea") || !uses.length ) errors.push(`${at}.do: "cancelForSelf" requires the inArea moment and a "use" reaction`);
        else if ( (s.ifSourceFails === true) && !uses.some(x => x.target === "source") ) errors.push(`${at}.do: "cancelForSelf" with ifSourceFails requires a "use" reaction with target: "source"`);
      }
      // O8d (§347) : `intercept` — le réacteur devient la cible de l'attaque (Bouclier antiprojectiles), avant le jet.
      if ( isObject(s) && (s.type === "intercept") && !(d.on.includes("enemyAttacks") && preAttackReaction) ) errors.push(`${at}.do: "intercept" requires the enemyAttacks moment and a "use" reaction`);
      if ( isObject(s) && (s.type === "absorb") && !(d.on.includes("allyIsDamaged") && d.do.some(x => isObject(x) && (x.type === "use"))) ) errors.push(`${at}.do: "absorb" requires the allyIsDamaged moment and a "use" reaction`);
      // §375 : `redirect` — sur un coup raté, l'attaquant refait la même attaque contre une créature que le réacteur agrippe.
      if ( isObject(s) && (s.type === "redirect") && !(d.on.includes("isMissed") && d.do.some(x => isObject(x) && (x.type === "use"))) ) errors.push(`${at}.do: "redirect" requires the isMissed moment and a "use" reaction`);
      // Arcana family 4: `withdraw` and `strike` follow a reaction taken when an attack misses the reactor (Masterful Shots).
      if ( isObject(s) && ["withdraw", "strike"].includes(s.type) && !(d.on.includes("isMissed") && d.do.some(x => isObject(x) && (x.type === "use"))) ) errors.push(`${at}.do: "${s.type}" requires the isMissed moment and a "use" reaction`);
      // Arcana family 4: `deflect` sends the attack the reaction made miss onto another creature (Instinctive Charm).
      // Arcana family 5: `crit` is chosen by the author before its damage roll (`ask`), alone in its declaration (the use it spends is
      // spent with the choice, not with a bonus damage part).
      if ( isObject(s) && (s.type === "crit") && !(("ask" in declaration) && (d.on.length === 1) && (d.on[0] === "preDamageRoll")
        && d.do.every(x => isObject(x) && (x.type === "crit"))) ) errors.push(`${at}.do: "crit" requires preDamageRoll as the only moment, "ask", and no other step`);
      if ( isObject(s) && (s.type === "maximize") ) errors.push(...maximizePlacementErrors(declaration, at));
      if ( isObject(s) && (s.type === "inspire") ) errors.push(...inspireStepErrors(s, d, `${at}.do`));
      if ( isObject(s) && (s.type === "deflect") && !(d.on.includes("isHit") && d.do.some(x => isObject(x) && (x.type === "miss"))) ) errors.push(`${at}.do: "deflect" requires the isHit moment and a "miss" step`);
      if ( isObject(s) && (s.type === "miss") && (s.ifSourceFails === true) && !d.do.some(x => isObject(x) && (x.type === "use") && (x.target === "source")) ) errors.push(`${at}.do: "miss" with ifSourceFails requires a "use" reaction with target: "source"`);
      if ( isObject(s) && (s.type === "retarget") && !(d.on.includes("attackMisses") && d.do.some(x => isObject(x) && (x.type === "use"))) ) errors.push(`${at}.do: "retarget" requires the attackMisses moment and a "use" step`);
      if ( isObject(s) && (s.type === "interpose") && !(d.on.includes("allyIsDamaged") && d.do.some(x => isObject(x) && (x.type === "use"))) ) errors.push(`${at}.do: "interpose" requires the allyIsDamaged moment and a "use" reaction`);
      if ( isObject(s) && (s.type === "bonus") && !(d.on.includes("allyAttacks") && preAttackReaction) ) errors.push(`${at}.do: "bonus" requires the allyAttacks moment and a "use" reaction`);
      if ( isObject(s) && (s.type === "endCondition") && (!d.on.includes("gainsCondition") || !d.do.some(x => isObject(x) && (x.type === "use"))) ) errors.push(`${at}.do: "endCondition" requires the gainsCondition moment and a "use" reaction`);
      if ( isObject(s) && (s.type === "explode") && ((d.on.length !== 1) || (d.on[0] !== "seesDrop") || (d.via !== null)) ) errors.push(`${at}.do: "explode" requires seesDrop as the only moment, without via`);
    }
  }
  // Arcana lot 9 (6b): `reactor` — a summon of the item's actor takes the reaction; `damageTypes` — takesDamage only for these types.
  const reactionWindow = Array.isArray(d.do) && d.do.some(x => isObject(x) && ((x.type === "use") || ((x.type === "reduce") && !!x.formula) || (x.type === "explode")));
  errors.push(...validateReactor(declaration, at, { reactionWindow }));
  errors.push(...validateDamageTypes(declaration, at, { moments: d.on, damageTypes: DAMAGE_TYPES }));
  if ( ("reactor" in declaration) && d.do.some(x => isObject(x) && (x.type === "reduce") && x.formula) ) errors.push(`${at}.reactor: a "use" reaction, not a formula`);
  for ( const key of unknownFacts(d.if, facts) ) errors.push(`${at}.if: unknown fact "${key}"`);
}

export function validateAura(aura, at, errors) {
  if ( !isObject(aura) ) return errors.push(`${at}: an object`);
  if ( ("radius" in aura) && !(Number.isFinite(aura.radius) && (aura.radius > 0)) ) errors.push(`${at}.radius: positive number`);
  if ( ("units" in aura) && (typeof aura.units !== "string") ) errors.push(`${at}.units: string`);
  if ( ("affects" in aura) && !AURA_AFFECTS.includes(aura.affects) ) errors.push(`${at}.affects: ${AURA_AFFECTS.join(", ")}`);
  if ( ("includeSelf" in aura) && (typeof aura.includeSelf !== "boolean") ) errors.push(`${at}.includeSelf: boolean`);
  if ( ("effect" in aura) && !isId(aura.effect) ) errors.push(`${at}.effect: effect id (16 characters)`);
  if ( ("radiusFormula" in aura) && (typeof aura.radiusFormula !== "string") ) errors.push(`${at}.radiusFormula: string`);
  if ( ("whileActive" in aura) && (aura.whileActive !== true) ) errors.push(`${at}.whileActive: true or absent`);
  if ( ("pair" in aura) && (aura.pair !== true) ) errors.push(`${at}.pair: true or absent`);
  if ( "changes" in aura ) {
    const ok = Array.isArray(aura.changes) && aura.changes.length && aura.changes.every(c => isObject(c)
      && (typeof c.key === "string") && c.key && (typeof c.value === "string") && (typeof c.type === "string") && c.type);
    if ( !ok ) errors.push(`${at}.changes: list of { key, value (string), type }`);
  }
  if ( ("types" in aura) && (!Array.isArray(aura.types) || !aura.types.length || !aura.types.every(t => CREATURE_TYPES.includes(t))) ) {
    errors.push(`${at}.types: creature types (${CREATURE_TYPES.join(", ")})`);
  }
  // Arcana lot 9 (6b): an aura centred on a summon of the item's actor (`carrier`), and what it may do (core/summons/summon-source.mjs).
  errors.push(...validateCarriedAura(aura, at));
  for ( const key of Object.keys(aura) ) {
    if ( ![...["radius", "units", "affects", "includeSelf", "effect", "radiusFormula", "whileActive", "pair", "changes", "types", "chosenResistance"], ...CARRIED_AURA_KEYS].includes(key) ) errors.push(`${at}.${key}: unknown key`);
  }
}
