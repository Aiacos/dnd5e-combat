/**
 * §164: spells that change a creature's elevation.
 *  - Levitate (`levitate: { effect, height, units }`): the bearer of the effect rises by `height` when it is placed; as long as
 *    it levitates, its effect carries the immunity to dnd5e's "Falling" (content/spell-rules.mjs, `effectChanges`). §195: the
 *    effect dropped, it "floats gently to the ground" — the ground under it (`groundUnder`), through a `fall` movement (without
 *    cost, without damage), then dnd5e re-evaluates its fall (`updateFalling`, which removes "Falling" if it had set it
 *    meanwhile).
 *  - Reverse Gravity (step `lift` on a failed saving throw, runtime/engine/engine.mjs): the target rises to the top of the area;
 *    when the area drops (concentration, duration), it falls — §195: the dnd5e fall (`fallLikeDnd5e`,
 *    runtime/movement/climb.mjs: `updateFalling` then `plummet`, 1d6 Bludgeoning per 3 m, 20d6 at most, Prone if it takes
 *    damage).
 * The token rises through `displace` (neither path, nor cost, nor Opportunity Attack, like `move-token`). Active GM.
 */

import { MODULE_ID } from "../../constants.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { originItemOf, comesFromItemEffect } from "../../adapter/engine/facts.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";
import { lengthIn } from "../../adapter/movement/units.mjs";
import { groundUnder } from "../../adapter/movement/altitude.mjs";
import { fallLikeDnd5e } from "../movement/climb.mjs";

/** A height in the unit of the scene's grid. */
const toGrid = (scene, value, units) => lengthIn(value, units, scene.grid.units);

/** Moves the token to this elevation, in place. */
async function setElevation(token, elevation) {
  const { x, y, level } = token._source;
  await token.move([{ x, y, elevation, level, action: "displace" }], { [MODULE_ID]: { cleared: true } });
}

/** The `levitate` rule of the item this effect comes from, if it is its effect. */
function levitationOf(effect) {
  const rule = contentOf(originItemOf(effect)).entry?.levitate;
  return (rule && comesFromItemEffect(effect, rule.effect)) ? rule : null;
}

async function onCreateEffect(effect) {
  const actor = effect.parent;
  if ( actor?.documentName !== "Actor" ) return;
  const rule = levitationOf(effect);
  if ( !rule ) return;
  for ( const token of actor.getActiveTokens(false, true) ) {
    const from = token._source.elevation ?? 0;
    await setElevation(token, from + toGrid(token.parent, rule.height, rule.units));
    await effect.setFlag(MODULE_ID, "levitate", { [token.id]: from });
    log(`${token.name}: levitates (${from} → ${token._source.elevation})`);
  }
}

/**
 * Levitation ended: the token settles on the ground under it (not at the elevation it had: it may have passed over a ditch or a
 * roof), gently — a `fall` move (dnd5e: no cost; no damage card, that one only comes from `plummet`) —, then dnd5e
 * re-evaluates its fall.
 */
async function onDeleteEffect(effect) {
  const actor = effect.parent;
  const from = effect.getFlag?.(MODULE_ID, "levitate");
  if ( (actor?.documentName !== "Actor") || !from ) return;
  for ( const token of actor.getActiveTokens(false, true) ) {
    if ( !(token.id in from) ) continue;
    const ground = groundUnder(token);
    const elevation = token._source.elevation ?? 0;
    if ( elevation > ground + 1e-6 ) {
      const { x, y, level } = token._source;
      await token.move([{ x, y, elevation: ground, level, action: "fall" }], { animate: false, [MODULE_ID]: { cleared: true } });
    }
    if ( typeof token.updateFalling === "function" ) await token.updateFalling();
    log(`${token.name}: Levitate ends, floats down to the ground (${elevation} → ${token._source.elevation})`);
  }
}

/** Step `lift` (runtime/engine/engine.mjs): the target rises; the area that lifted it is recorded on its token. */
export async function liftToken(token, step, region) {
  if ( !token ) return;
  const from = token._source.elevation ?? 0;
  const to = toGrid(token.parent, step.height, step.units);
  if ( to <= from ) return;
  await setElevation(token, to);
  await token.setFlag(MODULE_ID, "lifted", { region: region?.id ?? null, from });
  log(`${token.name}: lifted to ${to} (${region?.name ?? "area"})`);
}

/**
 * The area dropped: each of those it lifted falls — the dnd5e fall (§195), down to the surface under it; the dnd5e damage
 * card is applied by the engine (runtime/movement/climb.mjs, `onFallCard`), which makes Prone if the fall wounds.
 */
async function onDeleteRegion(region) {
  for ( const token of region.parent?.tokens ?? [] ) {
    const lifted = token.getFlag(MODULE_ID, "lifted");
    if ( !lifted || (lifted.region !== region.id) ) continue;
    await token.unsetFlag(MODULE_ID, "lifted");
    const from = token._source.elevation ?? 0;
    const fell = await fallLikeDnd5e(token);
    log(`${token.name}: ${region.name} ends, ${fell ? `falls ${from} → ${token._source.elevation}` : "does not fall (supported or flying)"}`);
  }
}

export function registerElevationSpells() {
  route("createActiveEffect", onCreateEffect, { executor: true, label: "Levitate: not lifted" });
  route("deleteActiveEffect", onDeleteEffect, { executor: true, label: "Levitate: not brought down" });
  route("deleteRegion", onDeleteRegion, { executor: true, label: "Reverse Gravity: fall not applied" });
}
