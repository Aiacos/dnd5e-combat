/**
 * Heroes of Faerun F5, brick 4 — Alustriel's Mooncloak, Liberation: while the spell lasts, a failed save to avoid or end the Frightened,
 * Grappled or Restrained condition may become a success with the caster's Reaction, which ends the spell (`rollBonus.succeed` with
 * `reaction` and `statuses`; `endsOnUse`).
 * Arène de test: the Magicien casts the Mooncloak (lent, no slot spent); the Mage uses two test features on him, a Wisdom save DC 15
 * with the d20 forced to 1: one that frightens, one that poisons.
 *  1. the poisoning save fails — nothing offered;
 *  2. the frightening save fails — the question, « No »: the save stays failed, the spell kept;
 *  3. again, « Yes »: the save succeeds (card), the spell ends, the Magicien's Reaction spent.
 * The aura of the spell (Half Cover, Resistances) is not checked here.
 * Puts back: lent and created items, positions, Hit Points, effects, the dice, combat.
 */
import { answerChoice, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const MOONCLOAK = "Compendium.dnd-heroes-faerun.options.Item.hofAlustrielsMoo";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const QUESTION = /Mooncloak|Manteau lunaire/i;
const yes = buttons => buttons[1]?.action ?? null;
const no = buttons => buttons[0]?.action ?? null;

/** A Wisdom save DC 15 against one creature within 60 feet, whose failure applies an effect with the status `status`. */
const featureCode = `
  const actor = canvas.tokens.get(args.t).actor;
  const id = "faerunMoonSave00", eff = "faerunMoonEff000";
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Moon Test " + args.status, type: "feat",
    effects: [{ _id: eff, name: "Moon Test " + args.status, transfer: false, statuses: [args.status], duration: { rounds: 1 } }],
    system: { identifier: "moon-test-" + args.status, activities: { [id]: { _id: id, type: "save", activation: { type: "action", value: 1 },
      range: { value: 60, units: "ft" }, target: { affects: { type: "creature", count: "1", choice: false } },
      effects: [{ _id: eff, onSave: false }], save: { ability: ["wis"], dc: { calculation: "", formula: "15" } } } } } }], { keepId: true });
  return item.id;`;

export default {
  name: "faerun F5 — Alustriel's Mooncloak, Liberation: a failed save against Frightened made a success with the Reaction, ending the spell",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Mage"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Mage required: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const mage = await ctx.token("Mage");
    const all = [wizard, mage];
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(wizard.id);
    const script = async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const cleanTests = () => ctx.removeEffectsNamed(wizard, /^Moon Test/i).catch(() => {});
    ctx.restore(async () => {
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {}).catch(() => {});
      await cleanTests();
      await script(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(e => e.statuses.has("concentrating")) ) await e.delete();`,
        { t: wizard.id }).catch(() => {});
      await ctx.removeEffectsNamed(wizard, /Mooncloak|Manteau|Moonlight|Clair de lune/i).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });

    const cloak = (await lend(ctx, wizard, MOONCLOAK, { system: { method: "spell", uses: { spent: 0 } } })).itemId;
    const created = {};
    for ( const status of ["frightened", "poisoned"] ) created[status] = await script(featureCode, { t: mage.id, status });
    ctx.restore(async () => { for ( const id of Object.values(created) ) await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, { t: mage.id, i: id }).catch(() => {}); });
    if ( !ctx.expect(!!cloak && !!created.frightened && !!created.poisoned, "Mooncloak lent to the Magicien, two test features on the Mage") ) return;

    await ctx.call("move-token", { tokenId: mage.id, x: home.x + (4 * grid), y: home.y, elevation: 0 });
    await pause(1000);
    await ctx.startCombat(all);
    const reactionLeft = async () => (await ctx.engine("budget", { tokenId: wizard.id }).catch(() => null))?.reaction;
    const state = () => script(`const a = canvas.tokens.get(args.t).actor; const i = a.items.get(args.i);
      return { concentrating: a.effects.some(e => e.statuses.has("concentrating") && (e.origin ?? "").includes(args.i)) || !!a.concentration?.effects?.size,
        spent: i?.system.uses?.spent ?? null, statuses: [...a.statuses] };`, { t: wizard.id, i: cloak });

    const cast = await ctx.use({ tokenId: wizard.id, itemId: cloak, activityId: "ZUsvcO7aXBD8Z9xs", consume: false, targetTokenIds: [wizard.id] });
    if ( cast?.usageMessageId ) await ctx.settle(cast.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
    await pause(1500);
    const s0 = await state();
    ctx.log(`cast: ${JSON.stringify(s0)}`);
    if ( !ctx.expect(s0?.concentrating === true, "the Magicien concentrates on the Mooncloak") ) return;

    /** The Mage's test feature `status` on the Magicien, every d20 forced to 1; the question (answered by `pick`) and the cards. */
    const saveAgainst = async (status, pick, ms=12000) => {
      await cleanTests();
      await pause(500);
      const known = await openDialogs(ctx);
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {});
      await ctx.engine("rigD20", { face: 1, count: 4 });
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: mage.id, itemId: created[status], targetTokenIds: [wizard.id] });
      const asked = await answerChoice(ctx, QUESTION, pick, { ms, known });
      await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
      await pause(2000);
      const msgs = await ctx.messagesSince(since);
      const freed = msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus?.item === "mooncloak")?.flags[MODULE_ID].rollBonus ?? null;
      const after = await state();
      ctx.log(`${status}: ${JSON.stringify({ asked: asked && { title: asked.title, buttons: asked.buttons }, freed, after })}`);
      return { asked, freed, after };
    };

    // 1. Poisoned: not one of the three conditions.
    const p = await saveAgainst("poisoned", yes, 8000);
    ctx.expect(!p.asked && !p.freed, "a failed save against Poisoned: nothing offered");

    // 2. Frightened, « No ».
    const f1 = await saveAgainst("frightened", no);
    ctx.expect(!!f1.asked, "a failed save against Frightened: Liberation offered");
    ctx.expect(!f1.freed && (f1.after?.concentrating === true) && ((await reactionLeft()) === 1), "« No »: the save stays failed, the spell and the Reaction kept");

    // 3. Frightened, « Yes ».
    const f2 = await saveAgainst("frightened", yes);
    ctx.expect(f2.freed?.succeed === true, "« Yes »: the save becomes a success");
    ctx.expect(!(f2.after?.statuses ?? []).includes("frightened"), "the Magicien is not Frightened");
    ctx.expect(f2.after?.concentrating === false, "the spell ends (concentration dropped)");
    ctx.expect((await reactionLeft()) === 0, "the Magicien's Reaction is spent");
  }
};
