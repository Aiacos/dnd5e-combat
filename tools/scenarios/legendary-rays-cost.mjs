/**
 * A legendary action costs what it shows, once per use, however many rays it makes (report of 2026-12-27, Core 0.308.0:
 * Fiery Rays shows 1 and spends 3). Spell arena, the Monster Manual's Adult Red Dragon placed for the scenario, in combat with
 * « Cible », on Cible's turn:
 *  1. Fiery Rays (casts Scorching Ray, 3 rays) with dnd5e's own consumption, as a click does it: 1 legendary action spent;
 *  2. Fiery Rays with dnd5e's consumption off (the engine spends it): 1 spent;
 *  3. control, a one-attack legendary action (Pounce), and the Rend it announces: 1 spent;
 *  4. control, the same Pounce with a cost of 2 (shown and consumed): 2 spent.
 * The dragon's legendary actions and flags are reset between steps. Restored: the creature placed, the combat, the target's HP.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const NAME = "Legendary Red Dragon";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The dragon as new: nothing spent, nothing noted for the turn. */
const RESET = `
  const actor = canvas.tokens.get(args.token).actor;
  await actor.update({ "system.resources.legact.spent": 0 });
  for ( const key of ["legendaryTurn", "legendaryWindow", "legendaryLocked"] ) if ( actor.getFlag("${MODULE_ID}", key) ) await actor.unsetFlag("${MODULE_ID}", key);
  await new Promise(r => setTimeout(r, 700));
  return true;`;

/**
 * One use as a click on the sheet makes it: dnd5e's own consumption and subsequent attack roll (`args.consume` false turns the
 * consumption off), only the engine's legality windows and reaction offers skipped.
 */
const USE = `
  const actor = canvas.tokens.get(args.token).actor;
  const item = actor.items.get(args.item) ?? actor.items.find(i => i.system.identifier === args.identifier);
  const activity = args.activity ? item.system.activities.get(args.activity) : item.system.activities.find(a => a.type === "attack");
  canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
  activity.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none" }, ...(args.consume === false ? { consume: false } : {}) },
    { configure: false }, {}).catch(err => console.error(err));
  return true;`;

/** The dragon's legendary activities: item identifier, activity type and shown cost. */
const LIST = `
  return canvas.tokens.get(args.token).actor.items.contents.flatMap(i => Array.from(i.system.activities ?? [])
    .filter(a => a.activation?.type === "legendary")
    .map(a => ({ item: i.id, identifier: i.system.identifier, activity: a.id, type: a.type, cost: a.activation.value ?? 1 })));`;

export default {
  name: "a legendary action costs its shown amount once, however many rays it makes",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Cible"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Cible absent (tools/arene-sorts.mjs): not applicable"); return; }
    const target = await ctx.token("Cible");
    const dragon = (await ctx.cast({ [NAME]: "mmAdultRedDragon" }, { near: "Cible", disposition: -1 }))[NAME];
    if ( !dragon ) { ctx.log("Adult Red Dragon absent: not applicable"); return; }
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 25000 }))?.result;
    const legendary = await gm(LIST, { token: dragon.id });
    ctx.log(`legendary activities: ${legendary.map(a => `${a.identifier} (${a.type}, ${a.cost})`).join(", ")}`);
    const rays = legendary.find(a => a.identifier === "fiery-rays");
    const pounce = legendary.find(a => a.identifier === "pounce");
    if ( !ctx.expect(!!rays && !!pounce, "the dragon has Fiery Rays and Pounce") ) return;

    await ctx.startCombat([target, dragon]);
    const combatState = async () => { const c = await ctx.combat(); return c.combat ?? c.combats?.[0] ?? c; };
    const combat = await combatState();
    for ( const [t, v] of [[target, 20], [dragon, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    const current = async () => { const c = await combatState(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    for ( let i = 0; (i < 3) && ((await current()) !== target.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === target.id, "combat: on the target's turn") ) return;
    await pause(1000);

    const spent = () => gm(`return Number(canvas.tokens.get(args.token).actor.system.resources.legact.spent) || 0;`, { token: dragon.id });
    const fieryRays = async (consume, label) => {
      await gm(RESET, { token: dragon.id });
      await ctx.setHp(target, 500);
      const since = await ctx.lastMessageId();
      await gm(USE, { token: dragon.id, item: rays.item, activity: rays.activity, target: target.id, consume });
      let chained = [];
      for ( const until = Date.now() + 45000; Date.now() < until; await pause(1000) ) {
        chained = (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && (m.flags?.[MODULE_ID]?.projectileOf ?? m.flags?.projectileOf));
        if ( (chained.length >= 2) && chained.every(m => ["done", "missed"].includes((m.flags?.[MODULE_ID] ?? m.flags)?.resolution?.step)) ) break;
      }
      await pause(2000);
      ctx.expect(chained.length === 2, `${label}: 3 rays (${chained.length} chained after the first)`);
      const n = await spent();
      ctx.expect(n === 1, `${label}: one legendary action spent (spent: ${n})`);
    };
    await fieryRays(undefined, "Fiery Rays, as a click");
    await fieryRays(false, "Fiery Rays, dnd5e's consumption off");

    for ( const cost of [1, 2] ) {
      await gm(RESET, { token: dragon.id });
      await gm(`const item = canvas.tokens.get(args.token).actor.items.get(args.item);
        const targets = item.system.activities.get(args.activity).consumption.targets.map(t => t.toObject?.() ?? { ...t });
        for ( const t of targets ) if ( String(t.target).includes("legact") ) t.value = String(args.cost);
        await item.update({ ["system.activities." + args.activity + ".activation.value"]: args.cost,
          ["system.activities." + args.activity + ".consumption.targets"]: targets }); return true;`,
      { token: dragon.id, item: pounce.item, activity: pounce.activity, cost });
      await ctx.setHp(target, 500);
      await gm(USE, { token: dragon.id, item: pounce.item, activity: pounce.activity, target: target.id });
      await pause(3000);
      const since = await ctx.lastMessageId();
      await gm(USE, { token: dragon.id, identifier: "rend", target: target.id });
      await pause(6000);
      ctx.expect((await ctx.messagesSince(since)).some(m => m.type === "attack"), `Pounce shown at ${cost}: its Rend is rolled`);
      const n = await spent();
      ctx.expect(n === cost, `Pounce shown at ${cost}, then its Rend: ${cost} spent (spent: ${n})`);
    }
  }
};
