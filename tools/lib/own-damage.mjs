/**
 * Helpers of the issue #533 scenarios: a caster standing in its own Hunger of Hadar with Hellish Rebuke at will, and the Zombi's hit for the
 * contrary case.
 */
import { script, pause, besideOf, MODULE_ID } from "./turn-end-reaction.mjs";

const PHB = "Compendium.dnd-players-handbook.spells.Item";
const ACTIVITY = "testProtect00001";

/** A Reaction that protects its bearer (nothing targeted), as Absorb Elements. */
export const PROTECT = Object.freeze({ identifier: "test-protect-reaction", activity: ACTIVITY, name: "Test: protection",
  entry: { triggers: [{ on: "isDamaged", if: { "damage.hasType": ["cold", "acid"] }, do: [{ type: "use", activity: ACTIVITY }] }] } });

/**
 * Lends the two spells and makes the caster hold its Concentration. Returns the sphere's item and Hellish Rebuke's name. `concentration` false:
 * the sphere lasts without it (a player is asked for each Concentration save, and the reaction window comes after).
 */
export async function lendOwnSpells(ctx, caster, { concentration=true }={}) {
  const hp = await ctx.hp(caster);
  ctx.restore(() => ctx.setHp(caster, hp));
  const bonus = await script(ctx, `return canvas.tokens.get(args.t).actor.system._source.attributes.concentration?.bonuses?.save ?? "";`, { t: caster.id });
  // The damage must not break the Concentration that holds the sphere.
  await script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.attributes.concentration.bonuses.save": "+40" }); return true;`, { t: caster.id });
  ctx.restore(() => script(ctx, `await canvas.tokens.get(args.t).actor.update({ "system.attributes.concentration.bonuses.save": args.b }); return true;`, { t: caster.id, b: bonus }));
  const atWill = { system: { method: "atwill" } };
  const hadar = await ctx.ensureItem(caster, `${PHB}.phbsplHungerofHa`, concentration ? atWill : { system: { method: "atwill", properties: ["vocal", "somatic", "material"] } });
  const rebuke = await ctx.ensureItem(caster, `${PHB}.phbsplHellishReb`, atWill);
  const rebukeName = await script(ctx, `return canvas.tokens.get(args.t).actor.items.get(args.i).name;`, { t: caster.id, i: rebuke });
  return { hadar, rebukeName };
}

/**
 * Places the sphere on the caster's own cell; returns the function that removes it. To cast once the combat is under way, on another
 * creature's turn: setting the order of a new combat begins and ends turns, which would hurt the caster beforehand.
 */
export async function standInOwnHadar(ctx, caster, hadar) {
  const box = await ctx.box(caster);
  const used = await ctx.use({ tokenId: caster.id, itemId: hadar, activityType: "utility",
    area: { shape: "circle", x: box.x + (box.width / 2), y: box.y + (box.height / 2), radius: box.width / 2 } });
  if ( !used.regionId ) throw new Error("Hunger of Hadar: no area placed");
  let ended = false;
  const end = async () => {
    if ( ended ) return;
    ended = true;
    await script(ctx, `const a = canvas.tokens.get(args.t).actor;
      for ( const e of [...a.effects].filter(e => e.statuses.has("concentrating")) ) await a.endConcentration(e);
      await new Promise(r => setTimeout(r, 1500));   // the end of the Concentration removes the sphere
      await canvas.scene.regions.get(args.r)?.delete(); return true;`, { t: caster.id, r: used.regionId });
    await pause(1000);
  };
  ctx.restore(end);
  await pause(1500);
  return end;
}

/** The next turn begins; waits until the creature loses Hit Points (put back to `full` first), then returns what `collect` finds. */
export async function hurtByNextTurn(ctx, token, full, collect) {
  await ctx.setHp(token, full);
  await pause(1500);
  await ctx.nextTurn();
  let hp = full;
  for ( const stop = Date.now() + 40000; (hp >= full) && (Date.now() < stop); await pause(500) ) hp = await ctx.hp(token);
  return { hurt: hp < full, hp, labels: await collect() };
}

/** The Zombi beside its victim hits it, windows open as for a person's attack; returns what `collect` finds then. */
export async function zombiHits(ctx, zombi, victim, full, collect) {
  if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }); ctx.ownCombat = null; }
  await ctx.setHp(victim, full);
  await besideOf(ctx, zombi, victim);
  const weapon = await script(ctx, `return canvas.tokens.get(args.t).actor.items.find(i => (i.type === "weapon") && i.system.activities.some(a => a.type === "attack"))?.id ?? null;`,
    { t: zombi.id });
  await ctx.engine("rigD20", { face: 20, count: 2 });
  await ctx.use({ tokenId: zombi.id, itemId: weapon, activityType: "attack", targetTokenIds: [victim.id], usageConfig: { [MODULE_ID]: { autoReact: null } } });
  let hp = full;
  for ( const stop = Date.now() + 40000; (hp >= full) && (Date.now() < stop); await pause(500) ) hp = await ctx.hp(victim);
  return { hurt: hp < full, hp, labels: await collect() };
}
