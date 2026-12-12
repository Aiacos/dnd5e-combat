/**
 * §628 — The GM's effect applier: the gesture itself (GM only, on the GM's own client — a GM writes any actor).
 *
 *  - a status goes the way every status does (`setStatus`: `Actor#toggleStatusEffect`), so implied statuses, exclusive groups and
 *    dnd5e's static effect ids hold; the chosen duration is then written on the effect it made;
 *  - an effect is copied bare (core/effects/effect-applier.mjs `bareCopy`): no origin, so none of the engine's item rules follows it. A copy
 *    the applier already placed from the same source is replaced, never stacked — and never an effect a real cast placed.
 * The name of the effect floats over each token on every client (ui/feedback.mjs listens to `createActiveEffect`).
 */
import { distinctActors, durationData, isApplicable, recipients } from "../../core/effects/effect-applier.mjs";
import { setStatus } from "../../adapter/effects/conditions.mjs";
import { appliedOn, copyOf, forgetEffectIndex, immuneTo, loadRowEffect } from "../../adapter/effects/effect-applier.mjs";
import { route } from "../router.mjs";
import { log, logQuiet } from "../shared.mjs";

/** The actors of these tokens, each once, with the token that stands for it. */
export function actorsOfTokens(tokens) {
  const docs = (tokens ?? []).map(t => t?.document ?? t).filter(t => t?.actor);
  const byToken = new Map(docs.map(t => [t.uuid, t]));
  return distinctActors(docs.map(t => ({ token: t.uuid, actor: t.actor.uuid })))
    .map(({ token }) => ({ token: byToken.get(token), actor: byToken.get(token).actor }));
}

/** Per actor of these tokens, the statuses of the row it is immune to: `[{ actor, token, immune: string[] }]`. */
export function immunitiesFor(tokens, row) {
  return actorsOfTokens(tokens).map(({ token, actor }) => ({ token, actor, immune: immuneTo(actor, row?.statuses ?? []) }));
}

/**
 * Applies a row to the actors of the tokens.
 * @param {object} options
 * @param {(Token|TokenDocument)[]} options.tokens
 * @param {object} options.row                 a row of `effectRows()`
 * @param {string} [options.preset]            a duration preset of `DURATION_PRESETS` (default: the effect's own)
 * @param {object} [options.custom]            `{ value, units, expiry }` for the preset `custom`
 * @param {boolean} [options.force]            also the actors immune to one of its statuses
 * @returns {Promise<{ applied: { actor: string, effect: string, name: string, created: boolean }[], skipped: string[],
 *   row: object }|null>}  null: nothing could be done (not a GM, no token, an enchantment, an effect that is gone)
 */
export async function applyEffectRow({ tokens, row, preset="own", custom={}, force=false }) {
  if ( !game.user.isGM || !isApplicable(row) ) return null;
  const targets = immunitiesFor(tokens, row);
  if ( !targets.length ) return null;
  const duration = (preset === "own") ? null : durationData(preset, custom);
  if ( (preset !== "own") && !duration ) return null;
  const loaded = row.status ? null : await loadRowEffect(row);
  if ( !row.status && !loaded ) return null;
  const { apply, skipped } = recipients(targets.map(t => ({ actor: t.actor.uuid, immune: t.immune })), force);
  const applied = [];
  for ( const { actor } of targets ) {
    if ( !apply.includes(actor.uuid) ) continue;
    if ( row.status ) {
      // Read from the effect, not from `actor.statuses`: dnd5e drops there the statuses the actor is immune to.
      const had = appliedOn(actor, row).length > 0;
      await setStatus(actor, row.status, true);
      const [effect] = appliedOn(actor, row);
      if ( !effect ) continue;
      if ( duration ) await effect.update({ duration, start: ActiveEffect.implementation.getEffectStart() });
      applied.push({ actor: actor.uuid, effect: effect.id, name: actor.name, created: !had });
      continue;
    }
    const old = appliedOn(actor, row).map(e => e.id);
    if ( old.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", old);
    const [created] = await actor.createEmbeddedDocuments("ActiveEffect", [copyOf(row, loaded, duration)]);
    if ( created ) applied.push({ actor: actor.uuid, effect: created.id, name: actor.name, created: true });
  }
  log(`effect applier: "${row.name}" on ${applied.map(a => a.name).join(", ") || "nobody"}${skipped.length ? ` (${skipped.length} immune, left out)` : ""}`);
  return { applied, skipped, row };
}

/**
 * Takes back what one application placed (`applyEffectRow()`'s result): the effects it created that are still there. A status the
 * actor already had before is left alone.
 * @returns {Promise<number>}  how many effects were removed
 */
export async function removeApplied(result) {
  if ( !game.user.isGM ) return 0;
  let removed = 0;
  for ( const entry of result?.applied ?? [] ) {
    if ( !entry.created ) continue;
    const actor = await fromUuid(entry.actor).catch(logQuiet);
    if ( !actor?.effects?.has(entry.effect) ) continue;
    await actor.deleteEmbeddedDocuments("ActiveEffect", [entry.effect]);
    removed++;
  }
  return removed;
}

export function registerEffectApplier() {
  // The index of the session is built from compendium indexes: forgotten when a compendium changes.
  route("updateCompendium", () => forgetEffectIndex(), { always: true, label: "effect applier: index not refreshed after a compendium change" });
}
