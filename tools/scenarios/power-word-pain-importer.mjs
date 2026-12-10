/**
 * Power Word Pain brought by D&D Beyond Importer (issue #333): Xanathar's copy carries the identifier `power-word-pain` with ids of
 * its own (a save activity `savePoweWordPain` that places the effect `zZ96n2pATqQe1y8v`, none of the Arcana Unleashed item's ids).
 * The entry's repeated save named the official effect, so on this copy the bearer never saved at the end of its turns. It now names
 * no effect: the Constitution save is declared.
 * The item is built here with that shape (no premium module needed) and lent to the Magicien; the Guerrier is the target:
 *  1. the save activity, failed (d20 forced to 1): the effect is on the Guerrier;
 *  2. in combat, the end of the Guerrier's turn, save failed (1): the effect stays;
 *  3. the end of his next turn, save made (20): the effect ends.
 * Then, when `dnd-arcana-unleashed` is active (`ACTIVER=dnd-arcana-unleashed`), the same three checks on the official item lent from
 * the module's spells pack: its damage activity on the Guerrier (under the 100 Hit Points of `hpTiers`; Temporary Hit Points take the
 * damage, so he stays up) places the effect.
 * Restores the items, the effect, the dice, Hit Points and the combat.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const IDENTIFIER = "power-word-pain";
const SAVE = "savePoweWordPain";
const EFFECT = "zZ96n2pATqQe1y8v";
const OFFICIAL = { uuid: aun("spells", "aunPowerWordPaww"), cast: "ac0OI2jWxjQy6Rji" };
// Name as a constant: the bench and the reference take the first two-space indented "name:" as the scenario's title.
const ITEM_NAME = "Power Word Pain";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The importer's item: a 7th-level spell, one Constitution save activity that places the item's only effect on a failure. */
const SETUP = `
const actor = canvas.tokens.get(args.token).actor;
const had = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.toObject());
if ( had.length ) await actor.deleteEmbeddedDocuments("Item", had.map(i => i._id));
const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "spell", img: "icons/magic/unholy/strike-body-life-soul-purple.webp",
  flags: { ddbimporter: { dndbeyond: {}, is2014: true, is2024: false } },
  system: { identifier: args.identifier, level: 7, school: "enc", method: "spell", prepared: 2,
    description: { value: "<p>A creature in crippling pain saves at the end of each of its turns to end it.</p>" },
    activation: { type: "action", value: 1 }, range: { value: "60", units: "ft" }, duration: { units: "inst" },
    target: { affects: { count: "1", type: "creature" } },
    activities: { [args.save]: { _id: args.save, type: "save", activation: { type: "action" }, save: { ability: ["con"], dc: { calculation: "spellcasting" } },
      damage: { onSave: "half", parts: [] }, effects: [{ _id: args.effect, onSave: false }], target: { affects: { type: "creature" } } } } },
  effects: [{ _id: args.effect, name: "Crippling Pain", img: "icons/magic/unholy/strike-body-life-soul-purple.webp", transfer: false,
    duration: { value: 60, units: "seconds" } }] }], { keepId: true });
return { itemId: item.id, effects: item.effects.map(e => e.id), activities: item.system.activities.map(a => a.id), had };
`;
const CLEANUP = `
const actor = canvas.tokens.get(args.token)?.actor;
if ( !actor ) return false;
const ids = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
if ( args.had?.length ) await actor.createEmbeddedDocuments("Item", args.had, { keepId: true });
return true;
`;

export default {
  name: "Power Word Pain from D&D Beyond Importer — the Constitution save at the end of the bearer's turns",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const script = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 15000 }).then(r => r?.result);
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async face => { await unrig(); await ctx.engine("rigD20", { face, count: 1 }); };
    const bears = async () => (await ctx.effectsFrom(fighter, IDENTIFIER)).some(e => !e.disabled);
    let had = [];
    ctx.restore(async () => {
      await unrig();
      await ctx.removeEffectsFrom(fighter, IDENTIFIER).catch(() => {});
      await script(CLEANUP, { token: mage.id, identifier: IDENTIFIER, had }).catch(() => {});
    });

    const made = await script(SETUP, { token: mage.id, identifier: IDENTIFIER, save: SAVE, effect: EFFECT, name: ITEM_NAME });
    had = made?.had ?? [];
    ctx.log(`importer-shaped item: ${JSON.stringify({ itemId: made?.itemId, activities: made?.activities, effects: made?.effects })}`);
    if ( !ctx.expect(made?.activities?.includes(SAVE) && made?.effects?.includes(EFFECT), "the item has the importer's ids: its own save activity and effect") ) return;
    await pause(2000);

    /** The three checks on one copy of the spell (`tag`: which copy); `card`: the activity waits for its damage click. */
    const play = async (tag, itemId, activityId, card) => {
      // 1. The cast: the save failed (if any), the effect placed.
      await rig(1);
      const used = await ctx.use({ tokenId: mage.id, itemId, activityId, targetTokenIds: [fighter.id], consume: false });
      if ( card && used?.usageMessageId ) await ctx.engine("rollCard", { messageId: used.usageMessageId }).catch(() => null);
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await unrig();
      await pause(2500);
      if ( !ctx.expect(await bears(), `${tag} 1. the cast: the effect is on the Guerrier`) ) return;

      await ctx.startCombat([fighter, mage]);
      const cid = ctx.ownCombat;
      const current = () => script(`return game.combats.get(args.cid)?.combatant?.tokenId ?? null;`, { cid });
      const turnOf = async token => {
        for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(2500); }
        return (await current()) === token.id;
      };
      /** Ends the Guerrier's turn with the d20 forced, then says whether he still bears the effect (waits up to 15 s for it to end). */
      const endTurn = async face => {
        await rig(face);
        await ctx.nextTurn();
        let still = true;
        for ( const stop = Date.now() + 15000; still && (Date.now() < stop); ) { await pause(1000); still = await bears(); }
        await unrig();
        return still;
      };

      // 2. The end of his turn, save failed: the effect stays.
      if ( ctx.expect(await turnOf(fighter), `${tag} the Guerrier's turn`) ) {
        ctx.expect((await endTurn(1)) === true, `${tag} 2. end of his turn, Constitution save failed: the effect stays`);
        // 3. The end of his next turn, save made: the effect ends.
        if ( ctx.expect(await turnOf(fighter), `${tag} the Guerrier's next turn`) ) {
          ctx.expect((await endTurn(20)) === false, `${tag} 3. end of his next turn, Constitution save made: the effect ends`);
        }
      }
      await ctx.call("end-combat", { combatId: cid }).catch(() => {});
      ctx.ownCombat = null;
      await ctx.removeEffectsFrom(fighter, IDENTIFIER).catch(() => {});
    };

    await play("[importer]", made.itemId, SAVE, false);

    // The official item: the importer's copy removed first (same identifier), the module's spell lent by its uuid.
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: official item not played (ACTIVER=dnd-arcana-unleashed)"); return; }
    await script(CLEANUP, { token: mage.id, identifier: IDENTIFIER, had: [] });
    const official = (await lend(ctx, mage, OFFICIAL.uuid)).itemId;
    await pause(2000);
    // The damage would drop the Guerrier (his Hit Points are under the damage): Temporary Hit Points take it, he stays up.
    const tempOf = () => script(`return canvas.tokens.get(args.t)?.actor?.system?.attributes?.hp?.temp ?? 0;`, { t: fighter.id }).then(Number);
    const setTemp = value => script(`await canvas.tokens.get(args.t)?.actor?.update({ "system.attributes.hp.temp": args.value }); return true;`, { t: fighter.id, value });
    const hp0 = await ctx.hp(fighter), temp0 = (await tempOf()) || 0;
    ctx.restore(async () => { await ctx.setHp(fighter, hp0).catch(() => {}); await setTemp(temp0).catch(() => {}); });
    await setTemp(80);
    await play("[Arcana Unleashed]", official, OFFICIAL.cast, true);
  }
};
