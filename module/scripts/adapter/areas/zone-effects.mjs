/**
 * §37.4 : effets portés tant qu'on est dans la zone d'un sort (clé de contenu `zoneEffects`, Silence : Assourdi, `silenced`, immunité
 * au tonnerre). Le cœur V14 le fait seul, une fois son comportement de région `applyActiveEffect` posé : copie des effets sur l'acteur
 * d'un token qui entre, retrait à sa sortie (client/data/region-behaviors/apply-active-effect.mjs, `origin` = uuid du comportement).
 * Vu en jeu le 2026-09-29 : les créatures déjà dans la zone à sa naissance « entrent » aussi, et la zone supprimée retire ses copies —
 * le moteur n'ajoute que le comportement. MJ actif.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../content/content.mjs";
import { dataBringsDifficultTerrain, fromPulseReached, carriedFollowsSave, carriedEffectTakes } from "../../core/areas/area.mjs";
import { areaReachesAt } from "../movement/space.mjs";
import { areaAffects } from "../rolls/saves.mjs";
import { sideOf } from "../table/factions.mjs";
import { hasVanillaFlag } from "../table/vanilla-state.mjs";
import { readAreaState } from "./areas.mjs";
import { isChoiceZone } from "./zone-choice.mjs";

/** L'activité qui a posé la région (`flags.dnd5e.activity`), ou null. */
const activityOf = region => {
  const uuid = region.getFlag?.("dnd5e", "activity");
  return uuid ? fromUuidSync(uuid, { strict: false }) : null;
};

/**
 * §69 : la zone d'un sort `difficultTerrain` vient de naître sans comportement de terrain difficile (les données du Manuel des
 * joueurs premium l'ont perdu ; celles du SRD de dnd5e l'ont : spells24/1st-level/entangle.yml, `behaviors`) — on le pose, magique
 * (c'est un sort), avec ses types (data/region-behavior/difficult-terrain.mjs : `magical`, `types`). Rien si la région en a un.
 * @returns {Promise<RegionBehavior|null>}
 */
export async function holdDifficultTerrain(region) {
  const activity = activityOf(region);
  const rule = contentOf(activity?.item).entry?.difficultTerrain;
  if ( !rule ) return null;
  const ownOf = () => region.behaviors.filter(b => ["dnd5e.difficultTerrain", "modifyMovementCost"].includes(b.type));
  let own = ownOf();
  // Bench C5: the data's behavior is laid by dnd5e on the same `createRegion` — waited for (3 s at most), never doubled by ours.
  if ( !own.length && dataBringsDifficultTerrain(activity?.applicableBehaviors) ) {
    for ( let i = 0; (i < 30) && !own.length && region.parent?.regions.has(region.id); i++ ) {
      await new Promise(resolve => setTimeout(resolve, 100));
      own = ownOf();
    }
  }
  // `fromPulse` (Tempête vengeresse : « tours 5 à 10 ») : pas encore — le comportement que la donnée porterait déjà est suspendu ;
  // le moment venu (runtime/areas/areas.mjs, au rejeu du lanceur), il est rétabli, ou posé ci-dessous.
  if ( rule.fromPulse ) {
    const due = fromPulseReached(rule, region.getFlag?.(MODULE_ID, "area")?.pulses);
    for ( const behavior of own ) if ( behavior.disabled === due ) await behavior.update({ disabled: !due });
    if ( !due ) return null;
  }
  // Arcana lot 7 (F11): the data already brings the behavior (an activity behavior of dnd5e 6, Grave Ground) — `enemiesOnly` still
  // spares the caster's side (`ignoredDispositions`, as below).
  if ( own.length && rule.enemiesOnly ) {
    const caster = activity.actor?.token ?? activity.actor?.getActiveTokens?.(false, true)?.[0] ?? null;
    for ( const behavior of own ) {
      const ignored = Array.from(behavior.system?.ignoredDispositions ?? []);
      if ( (behavior.type !== "dnd5e.difficultTerrain") || !caster || ignored.includes(caster.disposition) ) continue;
      await behavior.update({ "system.ignoredDispositions": [...ignored, caster.disposition] });
    }
  }
  if ( own.length ) return null;
  // §172 : un autre multiplicateur que ×2 (Mur d'épines : ×4) — le comportement « coût de déplacement » du cœur V14
  // (client/data/region-behaviors/increase-movement-cost.mjs, `difficulties`). Tous les modes : le schéma ne garde que les siens (il
  // est bâti avant que dnd5e retouche `CONFIG.Token.movement.actions` — filtrer comme lui n'en laissait aucun).
  if ( rule.cost ) {
    const difficulties = Object.fromEntries(Object.keys(CONFIG.Token.movement.actions).map(action => [action, rule.cost]));
    const [behavior] = await region.createEmbeddedDocuments("RegionBehavior", [{ type: "modifyMovementCost", name: activity.item.name, system: { difficulties } }]);
    return behavior;
  }
  // §403 : `enemiesOnly` — « terrain difficile pour vos ennemis » (Invocation d'élémentaires mineurs) : la disposition du lanceur
  // passe sans frais (`ignoredDispositions` du comportement de dnd5e, data/region-behavior/difficult-terrain.mjs:27).
  const caster = rule.enemiesOnly ? (activity.actor?.token ?? activity.actor?.getActiveTokens?.(false, true)?.[0] ?? null) : null;
  const ignoredDispositions = caster ? [caster.disposition] : [];
  const [behavior] = await region.createEmbeddedDocuments("RegionBehavior", [{
    type: "dnd5e.difficultTerrain", name: activity.item.name, system: { magical: true, types: rule.types ?? [], ignoredDispositions }
  }]);
  return behavior;
}

/**
 * La zone d'un sort `zoneEffects` vient de naître : le comportement du cœur, avec les effets de l'activité.
 * @returns {Promise<{behavior: RegionBehavior, effects: string[]}|null>}
 */
export async function holdZoneEffects(region) {
  const activity = activityOf(region);
  const item = activity?.item;
  if ( contentOf(item).entry?.zoneEffects !== true ) return null;
  if ( region.behaviors.some(b => b.type === "applyActiveEffect") ) return null;
  // §126 : `getEffect()` de dnd5e 6 (le getter `effect` est déprécié) ; asynchrone pour un profil qui porte un `uuid`.
  const effects = (await Promise.all((activity.effects ?? []).map(e => e.getEffect?.() ?? item.effects.get(e._id)))).filter(Boolean);
  if ( !effects.length ) return null;
  const [behavior] = await region.createEmbeddedDocuments("RegionBehavior", [{
    type: "applyActiveEffect", name: item.name, system: { effects: effects.map(e => e.uuid) }
  }]);
  return { behavior, effects: effects.map(e => e.name) };
}

/**
 * §191 : les effets portés par la zone, remis en accord avec la position du token. Le comportement du cœur ne les retire qu'à une
 * sortie qu'il voit : un token téléporté (`blink`, Pas brumeux) ou déplacé de force (`displace`) hors de la Tempête radieuse de
 * Jallarzi restait Aveuglé, et en y revenant en recevait une seconde copie (vu le 2026-10-18). Pour chaque zone `zoneEffects` du
 * moteur : hors de la zone, ses copies (origine = le comportement) partent ; dedans, il en faut une par effet — les doublons partent,
 * les manquantes sont recréées comme le cœur les crée (apply-active-effect.mjs, `#getEffectsToCreate`). MJ actif.
 * @param {TokenDocument} token
 * @returns {Promise<number>}  Le nombre de zones corrigées.
 */
/**
 * Issue #380, step 2: the carried-effect behaviors kept in step with the token — the core's, and dnd5e's (the Player's Handbook 3.0.0
 * Silence carries its own, dnd5e.mjs:14039; before, the sync skipped it).
 */
export const CARRIERS = Object.freeze(["applyActiveEffect", "dnd5e.applyActiveEffect"]);

/** A copy this behavior made: the core and dnd5e note it in `origin`, dnd5e in `system.origin.behavior` when the effect has one. */
const madeBy = (effect, behavior) => (effect.origin === behavior.uuid) || (effect.system?.origin?.behavior === behavior.uuid);

/** The region behavior that made this effect (its uuid), or "". */
export const carrierOf = effect => {
  const from = String(effect?.system?.origin?.behavior ?? effect?.origin ?? "");
  return from.includes(".RegionBehavior.") ? from : "";
};

/** Issue #476: does the effect this area carries follow the choice of its save (`carriedFollowsSave`)? Never for an area cast without DAS. */
export function followsSave(region) {
  const activity = hasVanillaFlag(region) ? null : activityOf(region);
  if ( !activity?.item ) return false;
  const saves = !!activity.item.system.activities?.some(a => a.type === "save");
  return carriedFollowsSave({ choice: isChoiceZone(activity), affects: areaAffects(activity), saves });
}

/**
 * Issue #476: does the area spare this creature from the effect it carries, as it spares its side from its save? dnd5e gives the effect of a
 * « creatures of your choice » area to everybody inside, the caster and its allies included (`getDispositions`, dnd5e.mjs:14018, an empty
 * set for `affects.type` "creature"). The area's recorded state wins once it is written (the caster's side at the cast, its picks);
 * before that, what the region says. A window asking the caster whom to spare would write `spared` and `picked` in that state, then call
 * `syncZoneEffects(token, { sides: true })` for the creatures inside.
 */
export function sparedFromCarried(region, token) {
  if ( !followsSave(region) ) return false;
  const affects = "enemy";   // the only reading `followsSave` accepts
  const state = readAreaState(region);
  const origin = region.getFlag("dnd5e", "origin") ?? null;
  const caster = origin ? fromUuidSync(origin, { strict: false }) : null;
  const area = state?.usage
    ? { origin: state.source ?? origin, originDisposition: state.originDisposition ?? null, originSide: state.originSide ?? null, affects }
    : { origin, originDisposition: caster?.disposition ?? null, originSide: caster ? sideOf(caster) : null, affects };
  return !carriedEffectTakes({ ...sideOf(token), token: token.uuid }, area, state);
}

/**
 * Issue #476: must this effect, about to be created by dnd5e's region behavior, be refused? Asked on the client that writes it, so a
 * spared creature never gets it, not even for a moment. An actor with several linked tokens is judged on those inside the region.
 * @param {ActiveEffect} effect  The effect being created (`preCreateActiveEffect`).
 * @returns {boolean}
 */
export function refusesCarried(effect) {
  const actor = effect?.parent;
  const uuid = carrierOf(effect);
  if ( !uuid || (actor?.documentName !== "Actor") ) return false;
  const behavior = fromUuidSync(uuid, { strict: false });
  const region = behavior?.parent;
  if ( (behavior?.type !== "dnd5e.applyActiveEffect") || !region?.parent ) return false;
  const tokens = actor.token ? [actor.token] : region.parent.tokens.filter(t => t.actorLink && (t.actorId === actor.id));
  const inside = tokens.filter(t => region.tokens?.has(t));
  const judged = inside.length ? inside : tokens;
  return (judged.length > 0) && judged.every(t => sparedFromCarried(region, t));
}

/** dnd5e's behavior gives its effects only to the dispositions, sizes and creature types it lists (`_evaluateConditions`, dnd5e.mjs:14069). */
function behaviorAccepts(behavior, token) {
  if ( behavior.type !== "dnd5e.applyActiveEffect" ) return true;
  if ( sparedFromCarried(behavior.parent, token) ) return false;   // #476
  const { dispositions, sizes, types } = behavior.system;
  if ( token.disposition === CONST.TOKEN_DISPOSITIONS.SECRET ) return false;
  if ( dispositions?.size && !dispositions.has(token.disposition) ) return false;
  if ( sizes?.size && !sizes.has(token.actor.system.traits?.size) ) return false;
  return !(types?.size && !types.has(token.actor.system.details?.type?.value));
}

export async function syncZoneEffects(token, { sides=false }={}) {
  const actor = token?.actor;
  if ( !actor || !token.parent ) return 0;
  let fixed = 0;
  for ( const region of token.parent.regions ) {
    // #476: `sides` — the areas whose carried effect follows their save too: a creature inside has changed side. Only the side is judged
    // again there: who is inside, and reached, stays dnd5e's own (its region events give and take the effect).
    const held = contentOf(activityOf(region)?.item).entry?.zoneEffects === true;
    if ( !held && !(sides && region.tokens?.has(token) && followsSave(region)) ) continue;
    for ( const behavior of region.behaviors ) {
      if ( !CARRIERS.includes(behavior.type) || behavior.disabled ) continue;
      const mine = actor.effects.filter(e => madeBy(e, behavior));
      const at = { x: token._source.x, y: token._source.y, elevation: token._source.elevation,
        width: token._source.width, height: token._source.height, shape: token._source.shape, level: token._source.level };
      // #380 step 2 (AOE-V04): inside means reached too — no floor or ceiling between the area's origin and it, its true ball.
      const inside = token.testInsideRegion(region, at) && behaviorAccepts(behavior, token) && (!held || areaReachesAt(region, token, at));
      const sources = (await Promise.all(Array.from(behavior.system.effects ?? []).map(uuid => fromUuid(uuid)))).filter(Boolean);
      if ( !inside ) {
        if ( !mine.length ) continue;
        await actor.deleteEmbeddedDocuments("ActiveEffect", mine.map(e => e.id));
        fixed++;
        continue;
      }
      const extra = [];
      const missing = [];
      for ( const source of sources ) {
        const copies = mine.filter(e => (e._stats?.duplicateSource === source.uuid) || (e._stats?.compendiumSource === source.uuid) || (e.name === source.name));
        extra.push(...copies.slice(1).map(e => e.id));
        if ( !copies.length ) missing.push(source);
      }
      if ( extra.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", extra);
      if ( missing.length ) {
        await actor.createEmbeddedDocuments("ActiveEffect", missing.map(effect => {
          const data = effect.toObject();
          delete data._id;
          data._stats = { ...(data._stats ?? {}), duplicateSource: effect.compendium ? null : effect.uuid,
            compendiumSource: effect.compendium ? effect.uuid : null, exportSource: null };
          // As dnd5e does (dnd5e.mjs:14176, `_getEffectsToCreate`): an effect with its own `system.origin` points there to the behavior.
          if ( (behavior.type === "dnd5e.applyActiveEffect") && data.system?.origin ) {
            delete data.origin;
            data.system.origin = { activity: region.flags.dnd5e?.activity, behavior: behavior.uuid, item: region.flags.dnd5e?.item };
          } else data.origin = behavior.uuid;
          return data;
        }));
      }
      if ( extra.length || missing.length ) fixed++;
    }
  }
  return fixed;
}

/**
 * §261 : une zone instantanée qui laisse un terrain difficile derrière elle (`difficultTerrain.lingers`, Tempête de grêle : « la zone
 * devient un terrain difficile jusqu'à la fin de votre prochain tour ») — une copie de sa forme, sans les drapeaux de dnd5e (le moteur
 * ne la prend pas pour une zone de sort), avec le comportement de terrain difficile, visible de tous, notée pour être retirée à la fin
 * du prochain tour du lanceur (runtime/areas/lingering.mjs). En combat seulement. MJ actif.
 * @returns {Promise<RegionDocument|null>}
 */
export async function leaveDifficultTerrain(region, activity, { caster, combat }) {
  const rule = contentOf(activity?.item).entry?.difficultTerrain;
  if ( !rule?.lingers || !caster || !combat?.started ) return null;
  const data = region.toObject();
  delete data._id;
  data.name = activity.item.name;
  data.visibility = CONST.REGION_VISIBILITY.ALWAYS;
  data.behaviors = [{ type: "dnd5e.difficultTerrain", name: activity.item.name, system: { magical: true, types: rule.types ?? [] } }];
  data.flags = { [MODULE_ID]: { lingering: { item: activity.item.uuid, caster: caster.uuid, combat: combat.id, round: combat.round, until: rule.lingers } } };
  const [created] = await region.parent.createEmbeddedDocuments("Region", [data]);
  return created ?? null;
}
