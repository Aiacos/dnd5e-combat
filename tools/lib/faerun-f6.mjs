/**
 * Helpers of the Heroes of Faerun F6 scenarios (`tools/scenarios/faerun-f6-*.mjs`): the engine's own log lines as the SIGNAL that a
 * decision was taken (an absence check waits for the line that says "not offered / not allowed", never for a delay).
 */
import { pause } from "./faerun-f3.mjs";

/** Empties the GM console's log buffer: the lines read afterwards belong to the use about to be made. */
export async function clearLog(ctx) {
  await ctx.call("get-client-errors", { levels: ["log", "warn"], clear: true, limit: 200 });
  const left = await ctx.engineLog();
  ctx.expect(left.length === 0, `log flushed before the use (${left.length} engine line(s) left: ${left.slice(0, 2).join(" | ").slice(0, 200)})`);
}

/** Waits for an engine log line that matches `re`; rends the line, or null when it did not come in time. */
export async function waitLine(ctx, re, { ms=25000 }={}) {
  for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) {
    const line = (await ctx.engineLog()).find(l => re.test(l));
    if ( line ) return line;
  }
  return null;
}

/** The engine lines that match `re`, in order. */
export async function linesLike(ctx, re) {
  return (await ctx.engineLog()).filter(l => re.test(l));
}

/** The uuid of an item of any item compendium by its dnd5e identifier (a weapon, the Unarmed Strike), or null. */
export async function packItem(ctx, identifier) {
  const r = await ctx.call("run-script", { args: { identifier }, waitMs: 30000, code: `
    for ( const pack of game.packs.filter(p => p.documentName === "Item") ) {
      const index = await pack.getIndex({ fields: ["system.identifier"] });
      const found = index.find(e => e.system?.identifier === args.identifier);
      if ( found ) return found.uuid;
    }
    return null;` });
  return r?.result ?? null;
}

/** Writes the fields of a combatant's turn budget (merged into the flag: only the fields given change). */
export async function patchBudget(ctx, token, fields) {
  const budget = await ctx.engine("budget", { tokenId: token.id });
  await ctx.call("run-script", { args: { id: budget.combatantId, fields }, waitMs: 15000, code: `
    const combatant = game.combat?.combatants.get(args.id);
    await combatant.update({ "flags.dnd5e-combat.turn": args.fields });
    return true;` });
}

/** A fresh Action, Bonus Action and Reaction, no attack used, no mark: the budget of a turn that just began (the combatant stays on its turn). */
export const freshTurn = (ctx, token) => patchBudget(ctx, token, {
  action: 1, bonus: 1, reaction: 1, attacks: { granted: 0, used: 0 }, slotCast: false, spellsInAttack: [], lightAttack: false, loadedFired: false,
  grantedStrike: null, onlyCantrips: null });
