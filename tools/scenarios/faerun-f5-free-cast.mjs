/**
 * Heroes of Faerun F5, brick 6 — a free cast from a closed list (`freeCast` with `spells`, `school`, `list`, `castTime`, `level`).
 * Arène de test: the Magicien (its wizard class set to level 12 for the scenario) carries Mind Magic and Genie Magic (lent) and the
 * spells below (lent, prepared); every feature is used without spending its own resource, out of combat.
 *  Mind Magic. The activity used: Command (on the domain's table, but Enchantment) costs its level 1 slot; Detect Magic (Divination,
 *    on the table) is then free: no slot spent.
 *  Genie Magic. The activity used: Cure Wounds (not on the Sorcerer list) costs its slot; Expeditious Retreat (Sorcerer list, but a
 *    Bonus Action) costs its slot; Magic Missile (Sorcerer list, an action) is free and cast as a level 2 spell (character level 12).
 * Puts back: lent items, class level, slots, Hit Points, effects.
 */
import { lend } from "../lib/arcana.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const PHB = id => `Compendium.dnd-players-handbook.spells.Item.${id}`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "faerun F5 — free cast from a closed list: Mind Magic (Divination of the table), Genie Magic (Sorcerer list, action, level 2 at 11)",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Mage"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Mage required: not applicable"); return; }
    const wizard = await ctx.token("Magicien");
    const mage = await ctx.token("Mage");
    const script = async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const hp0 = new Map();
    for ( const t of [wizard, mage] ) hp0.set(t, await ctx.hp(t));
    const slots0 = await script(`return foundry.utils.deepClone(canvas.tokens.get(args.t).actor.system.spells);`, { t: wizard.id });
    ctx.restore(async () => {
      await script(`const a = canvas.tokens.get(args.t).actor; await a.update(Object.fromEntries(Object.entries(args.s)
        .filter(([k]) => /^spell\\d$/.test(k)).map(([k, v]) => [\`system.spells.\${k}.value\`, v.value])));
        await a.unsetFlag("dnd5e-combat", "freeCast"); for ( const e of a.effects.filter(e => e.statuses.has("concentrating")) ) await e.delete();`,
        { t: wizard.id, s: slots0 }).catch(() => {});
      for ( const [t, hp] of hp0 ) await ctx.setHp(t, hp).catch(() => {});
    });
    const actor = await ctx.call("get-actor", { actorId: wizard.actorId });
    const cls = (actor.items ?? []).find(i => i.type === "class");
    if ( !ctx.expect(!!cls, "the Magicien has a class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: wizard.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    await setLevel(12);
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.spells.spell1.value": 4, "system.spells.spell2.value": 2 });`, { t: wizard.id });

    const prepared = { system: { method: "spell", prepared: 1 } };
    const ids = {};
    for ( const [key, uuid, opts] of [["mind", HOF("hofKdoMindMagic0")], ["genie", HOF("hofGenieMagic000")],
      ["command", PHB("phbsplCommand000"), prepared], ["detect", PHB("phbsplDetectMagi"), prepared], ["cure", PHB("phbsplCureWounds"), prepared],
      ["retreat", PHB("phbsplExpeditiou"), prepared], ["missile", PHB("phbsplMagicMissi"), prepared]] ) {
      ids[key] = (await lend(ctx, wizard, uuid, opts ?? {}))?.itemId;
    }
    if ( !ctx.expect(Object.values(ids).every(Boolean), `features and spells lent to the Magicien (${JSON.stringify(ids)})`) ) return;
    const level = await script(`return canvas.tokens.get(args.t).actor.system.details.level;`, { t: wizard.id });
    ctx.log(`character level: ${level}`);

    const slots = () => script(`const s = canvas.tokens.get(args.t).actor.system.spells; return { 1: s.spell1.value, 2: s.spell2.value };`, { t: wizard.id });
    const useFeature = async (itemId, activityId) => {
      const u = await ctx.use({ tokenId: wizard.id, itemId, activityId, consume: false, targetTokenIds: [wizard.id] });
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
      await pause(1000);
    };
    /** Casts a lent spell; what it cost in slots and the level it was cast at (dnd5e's scaling on the usage card). */
    const cast = async (key, targets) => {
      const before = await slots();
      // `consume: true`: a player's cast spends its slot (the connector's default spends nothing).
      const u = await ctx.use({ tokenId: wizard.id, itemId: ids[key], targetTokenIds: targets.map(t => t.id), consume: true })
        .catch(err => ({ error: err.message }));
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(1500);
      const after = await slots();
      const scaling = u?.usageMessageId ? await script(`return game.messages.get(args.m)?.system?.scaling ?? 0;`, { m: u.usageMessageId }) : null;
      const out = { spent1: before[1] - after[1], spent2: before[2] - after[2], scaling, used: !!u?.usageMessageId, error: u?.error ?? u?.reason ?? null };
      ctx.log(`${key}: ${JSON.stringify(out)}`);
      return out;
    };

    // Mind Magic.
    await useFeature(ids.mind, "Ts5TP2YdViveWsE5");
    const command = await cast("command", [mage]);
    ctx.expect(command.used && (command.spent1 === 1), "Mind Magic held: Command (Enchantment) still costs its level 1 slot");
    const detect = await cast("detect", [wizard]);
    ctx.expect(detect.used && (detect.spent1 === 0) && (detect.spent2 === 0), "Mind Magic: Detect Magic (Divination, on the table) costs no slot");
    await script(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(e => e.statuses.has("concentrating")) ) await e.delete();`, { t: wizard.id });

    // Genie Magic.
    await useFeature(ids.genie, "ZR8HE1j8bA1IO8JV");
    const cure = await cast("cure", [wizard]);
    ctx.expect(cure.used && (cure.spent1 === 1), "Genie Magic held: Cure Wounds (not on the Sorcerer list) costs its slot");
    const retreat = await cast("retreat", [wizard]);
    ctx.expect(retreat.used && (retreat.spent1 === 1), "Genie Magic held: Expeditious Retreat (a Bonus Action) costs its slot");
    await script(`const a = canvas.tokens.get(args.t).actor; for ( const e of a.effects.filter(e => e.statuses.has("concentrating")) ) await e.delete();`, { t: wizard.id });
    const missile = await cast("missile", [mage]);
    ctx.expect(missile.used && (missile.spent1 === 0) && (missile.spent2 === 0), "Genie Magic: Magic Missile (Sorcerer list, an action) costs no slot");
    ctx.expect(missile.scaling === 1, `Genie Magic at character level 12: Magic Missile cast as a level 2 spell (scaling ${missile.scaling})`);
  }
};
