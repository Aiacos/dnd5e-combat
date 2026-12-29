/**
 * Helpers of the Heroes of Faerun F8 scenarios (`tools/scenarios/faerun-f8-*.mjs`): Elminster's Effulgent Spheres on the Lanceur of
 * the Arène des sorts, and a test feature that deals FIXED damage of chosen types (so a Resistance is read off the hit points exactly).
 */

import { lend, answerChoice, setSlots } from "./arcana.mjs";
import { HOF, pause } from "./faerun-f3.mjs";

export const MODULE_ID = "dnd5e-combat";
export const SPHERES = HOF("hofElminstersEff");
export const ACT = Object.freeze({ cast: "dKHRCjJ8LBPCCF72", absorb: "DgArj81LsdVxGk2q", blast: "waTx1EQN0rVbAgQs" });
export const ORBITING = "A9xO0s6vBbdsnF8i";
export const WINDOW = /about to take|allez subir/i;

/** The reasons a refusal can give (English and French clients): what the scenarios assert instead of "something was refused". */
export const REASON = Object.freeze({
  noUses: /no uses left|plus d.utilisation|aucune utilisation/i,
  needsEffect: /only possible under|possible seulement|seulement possible|uniquement possible/i,
  bonusSpent: /already used your Bonus Action|action bonus/i,
  range: /range|reach|too far|portée|trop loin|distance/i
});

/** Whether some line of a refusal list (`issues`) gives that reason. */
export const gives = (issues, re) => (issues ?? []).some(l => re.test(String(l)));

export const script = async (ctx, code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;

/** The Lanceur's Effulgent Spheres, lent with the slots the scenario needs; put back by the harness. */
export async function lendSpheres(ctx, caster) {
  return (await lend(ctx, caster, SPHERES, { system: { method: "spell" } })).itemId;
}

/** The spheres left (the item's uses). */
export const spheresLeft = (ctx, caster, itemId) => script(ctx,
  `return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.value;`, { t: caster.id, i: itemId });

/** Sets the spheres left (the item's uses spent = max - n). */
export const setSpheres = (ctx, caster, itemId, n) => script(ctx, `const it = canvas.tokens.get(args.t).actor.items.get(args.i);
  await it.update({ "system.uses.spent": Number(it.system.uses.max) - args.n }); return it.system.uses.value;`, { t: caster.id, i: itemId, n });

/** The names of the effects the Spheres put on the caster (the spell's own, and the Resistances). */
export const sphereEffects = (ctx, caster, itemId) => script(ctx, `return canvas.tokens.get(args.t).actor.effects
  .filter(e => (e.origin ?? "").includes(args.i)).map(e => e.name).sort();`, { t: caster.id, i: itemId });

/** Removes every effect the Spheres put on the caster (a clean start; `orbiting: false` keeps the spell's own). */
export const clearEffects = (ctx, caster, itemId, { orbiting=true }={}) => script(ctx, `const a = canvas.tokens.get(args.t).actor;
  const ids = a.effects.filter(e => (e.origin ?? "").includes(args.i) && (args.orbiting || (e.name !== "Orbiting Spheres"))).map(e => e.id);
  if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: caster.id, i: itemId, orbiting });

/** Casts the spell at a slot (the consumption is NOT waived: it is what sets the spheres). */
export async function cast(ctx, caster, itemId, slot) {
  await setSlots(ctx, caster, { spell6: 6, spell7: 6, spell8: 6 });   // a scenario casts many times: the slots are never what limits it
  const used = await ctx.use({ tokenId: caster.id, itemId, activityId: ACT.cast, targetTokenIds: [caster.id], consume: true, usageConfig: { spell: { slot: `spell${slot}` } } });
  if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(err => ctx.log(`cast settle: ${err.message}`));
  await pause(2500);
  ctx.log(`cast at ${slot}: uses=${JSON.stringify(await script(ctx, `const it = canvas.tokens.get(args.t).actor.items.get(args.i); return { spent: it.system.uses.spent, max: it.system.uses.max, value: it.system.uses.value, level: it.system.level };`, { t: caster.id, i: itemId }))}`);
  return used;
}

/** A feature on `attacker` dealing FIXED damage: `parts` = [[formula, [types]]], one Dexterity save (`dc` 30 by default: forced to fail by the d20; `onSave` "half" for a save-for-half spell). */
export async function fixedBlast(ctx, attacker, name, parts, { dc=30, onSave="none" }={}) {
  const id = await script(ctx, `const actor = canvas.tokens.get(args.t).actor;
    const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat", system: { identifier: "f8-" + args.name.toLowerCase().replace(/\\W+/g, "-"),
      activities: { f8blastactivity0: { _id: "f8blastactivity0", type: "save", activation: { type: "action", value: 1 }, range: { value: 200, units: "ft" },
        target: { affects: { type: "creature", count: "1", choice: false } }, save: { ability: ["dex"], dc: { calculation: "", formula: String(args.dc) } },
        damage: { onSave: args.onSave, parts: args.parts.map(([formula, types]) => ({ custom: { enabled: true, formula }, types })) } } } } }]);
    return item.id;`, { t: attacker.id, name, parts, dc, onSave });
  ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, { t: attacker.id, i: id }).catch(() => {}));
  return id;
}

/**
 * The attacker's feature lands on the victim (hit points set to 500 first). `pick`: the label pattern of the window's button, or null for
 * "Do not react"; `ms`: how long to wait for a window (short when none is expected). Returns what the window said and what was lost.
 */
export async function strike(ctx, attacker, featureId, victim, pick, { ms=20000, face=1 }={}) {
  await ctx.setHp(victim, 500);
  await ctx.engine("rigD20", { face, count: 3 });
  const used = await ctx.use({ tokenId: attacker.id, itemId: featureId, consume: false, targetTokenIds: [victim.id], usageConfig: { [MODULE_ID]: { autoReact: null } } });
  const asked = await answerChoice(ctx, WINDOW, buttons => (pick ? buttons.find(b => pick.test(b.label ?? "")) : buttons.find(b => b.action === "none"))?.action ?? "none", { ms });
  await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
  await pause(2500);
  return { asked, lost: 500 - (await ctx.hp(victim)), message: used.usageMessageId };
}

/**
 * The legality window the Core opens (setting « Action impossible » on `window`) when an activity is used from the sheet on a target the
 * Core refuses: its text, or null when no window opened. The window is closed (« cancel »): nothing is used. The setting is put back.
 */
export async function legalityWindow(ctx, token, itemId, activityId, targetId, { ms=8000 }={}) {
  const before = (await ctx.engine("setting", { key: "refusalMode" }))?.now ?? "level";
  await ctx.engine("setting", { key: "refusalMode", value: "window" });
  try {
    await script(ctx, `canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
      canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a).use(); return true;`, { t: token.id, i: itemId, a: activityId, target: targetId });
    for ( const stop = Date.now() + ms; Date.now() < stop; ) {
      const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000, details: true }).catch(() => null);
      const d = (r?.windows ?? []).find(w => (w.buttons ?? []).some(b => b.action === "go") && (w.buttons ?? []).some(b => b.action === "cancel"));
      if ( d ) {
        await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
        return `${d.title ?? ""} ${d.content ?? d.text ?? ""}`;
      }
    }
    return null;
  } finally {
    await ctx.engine("setting", { key: "refusalMode", value: before });
  }
}
