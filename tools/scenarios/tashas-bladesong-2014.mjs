/**
 * Tasha's Cauldron of Everything, the 2014 Bladesinger (issue #472), premium module `dnd-tashas-cauldron` 4.1.1. Its three songs have
 * the names of the 2024 Bladesinger of Heroes of Faerun; the Core binds the module's items to identifiers of their own by their
 * compendium source (`tce-bladesong`, `tce-song-of-defense`, `tce-song-of-victory`). « Arène des sorts », the Lanceur stands for the Wizard.
 *  1. the three lent items read as their own identifiers;
 *  2. Bladesong on: light armor donned does NOT end it (the 2024 entry did); the contrary: medium armor, heavy armor and a Shield each end it;
 *  3. Song of Defense: with the song on, the window offers it and a level 3 slot takes 15 off; the contrary: song off, it is not offered;
 *  4. Song of Victory: with the song on, a melee weapon hit adds the Intelligence modifier (18: 4) to the damage; the contrary: song off, nothing.
 * Without the module, stand-ins of the same shape are played (tools/lib/tashas-2014.mjs).
 * Not played: the two-handed weapon attack end, the Incapacitated end, the song from a player's client.
 * Puts back: lent and created items, ability scores, slots, Hit Points, effects, combat, the « Reactions » setting.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { answerChoice } from "../lib/arcana.mjs";
import { lendTashas, tashasPresent } from "../lib/tashas-2014.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(r => setTimeout(r, ms));

/** A save feature: 6d10 fire to one creature within 200 feet, Dexterity save DC 15, nothing on a success. */
const blastCode = `
  const actor = canvas.tokens.get(args.tokenId).actor;
  const id = "tashaSongBlast00";
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Song Test Blast", type: "feat",
    system: { identifier: "song-test-blast", activities: { [id]: { _id: id, type: "save", activation: { type: "action", value: 1 },
      range: { value: 200, units: "ft" }, target: { affects: { type: "creature", count: "1", choice: false } },
      save: { ability: ["dex"], dc: { calculation: "", formula: "15" } },
      damage: { onSave: "none", parts: [{ number: 6, denomination: 10, types: ["fire"] }] } } } } }]);
  return item.id;`;

export default {
  name: "Tasha's 2014 Bladesinger — Bladesong kept in light armor, Song of Defense and Song of Victory tied to it (issue #472)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const script = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 30000 }).then(r => r?.result);
    ctx.log((await tashasPresent(ctx)) ? "dnd-tashas-cauldron installed: its own items" : "dnd-tashas-cauldron absent: stand-ins of the same shape");
    const lead = await ctx.token("Lanceur");
    const foe = await ctx.token("Cible");
    const hp0 = new Map();
    for ( const t of [lead, foe] ) hp0.set(t, await ctx.hp(t));
    const slots0 = await script(`return foundry.utils.deepClone(canvas.tokens.get(args.t).actor.system.spells);`, { t: lead.id });
    const stats0 = await script(`const a = canvas.tokens.get(args.t).actor; return Object.fromEntries(["str", "dex", "int"].map(k => [k, a.system.abilities[k].value]));`, { t: lead.id });
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await script(`const a = canvas.tokens.get(args.t).actor; await a.update({ ...Object.fromEntries(Object.entries(args.s)
        .filter(([k]) => /^spell\\d$/.test(k)).map(([k, v]) => [\`system.spells.\${k}.value\`, v.value])),
        "system.abilities.str.value": args.a.str, "system.abilities.dex.value": args.a.dex, "system.abilities.int.value": args.a.int });`, { t: lead.id, s: slots0, a: stats0 }).catch(() => {});
      for ( const [t, hp] of hp0 ) await ctx.setHp(t, hp).catch(() => {});
    });

    // 1. The module's items, lent as dnd5e imports them (the compendium source is kept), read as identifiers of their own.
    const blade = await lendTashas(ctx, lead, "tcoeblaBladesong");
    const defense = await lendTashas(ctx, lead, "tcoeblaDefenseSo");
    const victory = await lendTashas(ctx, lead, "tcoeblaVictorySo");
    const ids = await script(`const { identifierOf } = await import("/modules/${MODULE_ID}/scripts/adapter/content/content.mjs");
      const a = canvas.tokens.get(args.t).actor; return args.items.map(i => identifierOf(a.items.get(i)).id);`, { t: lead.id, items: [blade, defense, victory] });
    ctx.log(`identifiers: ${JSON.stringify(ids)}`);
    if ( !ctx.expect(JSON.stringify(ids) === JSON.stringify(["tce-bladesong", "tce-song-of-defense", "tce-song-of-victory"]), "the three Tasha's songs read as identifiers of their own") ) return;

    const on = () => script(`const a = canvas.tokens.get(args.t).actor; return a.appliedEffects.some(e => !e.disabled && (e.origin ?? "").includes(args.i));`, { t: lead.id, i: blade });
    const songOn = async () => {
      const u = await ctx.use({ tokenId: lead.id, itemId: blade, consume: false, targetTokenIds: [lead.id] });
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
      await pause(2000);
    };
    const songOff = async () => {
      await script(`const a = canvas.tokens.get(args.t).actor;
        await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => (e.origin ?? "").includes(args.i)).map(e => e.id));`, { t: lead.id, i: blade });
      await pause(1000);
    };
    ctx.restore(() => songOff().catch(() => {}));

    // 2. What ends the song: a piece of each kind, created put away, then donned while the song runs.
    const pieces = await script(`const a = canvas.tokens.get(args.t).actor;
      const made = await a.createEmbeddedDocuments("Item", ["light", "medium", "heavy", "shield"].map(kind => ({ name: "Song Test " + kind, type: "equipment",
        system: { type: { value: kind }, equipped: false, armor: { value: (kind === "shield") ? 2 : 12 } } })));
      return Object.fromEntries(made.map(i => [i.system.type.value, i.id]));`, { t: lead.id });
    ctx.restore(() => script(`const a = canvas.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("Item", Object.values(args.p).filter(i => a.items.has(i)));`, { t: lead.id, p: pieces }).catch(() => {}));
    const equip = (kind, v) => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.equipped": args.v }); return true;`, { t: lead.id, i: pieces[kind], v });
    await songOn();
    if ( !ctx.expect(await on(), "Bladesong invoked: its effect is on the Lanceur") ) return;
    await equip("light", true); await pause(3500);
    ctx.expect(await on(), "light armor donned: the 2014 song goes on");
    await equip("light", false); await pause(1000);
    for ( const kind of ["medium", "heavy", "shield"] ) {
      if ( !(await on()) ) await songOn();
      await equip(kind, true); await pause(3500);
      ctx.expect(!(await on()), `opposite: ${kind === "shield" ? "a Shield" : `${kind} armor`} donned ends it`);
      await equip(kind, false); await pause(1000);
    }

    // 3. Song of Defense: offered only while the song is on; a level 3 slot takes 15 off.
    const blastId = await script(blastCode, { tokenId: foe.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, { t: foe.id, i: blastId }).catch(() => {}));
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    const slotLeft = level => script(`return canvas.tokens.get(args.t).actor.system.spells["spell" + args.l].value;`, { t: lead.id, l: level });
    const blast = async pick => {
      await ctx.setHp(lead, 500);
      await ctx.engine("rigD20", { face: 1, count: 3 });
      const u = await ctx.use({ tokenId: foe.id, itemId: blastId, consume: false, targetTokenIds: [lead.id], usageConfig: { [MODULE_ID]: { autoReact: null } } });
      const asked = await answerChoice(ctx, /about to take|Reaction/i,
        buttons => (pick ? buttons.find(b => pick.test(b.label ?? "")) : buttons.find(b => b.action === "none"))?.action ?? "none", { ms: 25000 });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      const damage = (await ctx.messagesSince(u.usageMessageId)).filter(m => m.type === "damage");
      const rolled = (damage[0]?.rolls ?? []).reduce((sum, roll) => sum + (roll.total ?? 0), 0);
      const lost = 500 - (await ctx.hp(lead));
      return { labels: (asked?.buttons ?? []).map(b => b.label ?? b), rolled, lost, cut: rolled - lost };
    };
    await songOn();
    await ctx.startCombat([lead, foe]);
    await pause(1500);
    const s3 = await slotLeft(3);
    let r = await blast(/Song of Defense.*level 3/);
    ctx.log(`song on, window: ${JSON.stringify(r.labels)}`);
    ctx.expect(r.labels.some(l => /Song of Defense.*level 1\b/.test(l)), "the song on: Song of Defense is offered from a level 1 slot");
    ctx.expect((r.rolled > 0) && (r.cut === Math.min(15, r.rolled)), `a level 3 slot: 15 off (${r.rolled} rolled, ${r.lost} lost)`);
    ctx.expect((await slotLeft(3)) === s3 - 1, "one level 3 slot spent");
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await songOff();
    r = await blast(null);
    ctx.log(`song off, window: ${JSON.stringify(r.labels)}`);
    ctx.expect(!r.labels.some(l => /Song of Defense/.test(l)), "opposite: the song off, Song of Defense is not offered");
    ctx.expect((r.rolled > 0) && (r.cut === 0), `and the whole damage is taken (${r.rolled} rolled, ${r.lost} lost)`);

    // 4. Song of Victory: Intelligence 18 against Strength 10, a melee weapon that is not finesse: the flat part of the damage is the song's.
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.abilities.str.value": 10, "system.abilities.dex.value": 10, "system.abilities.int.value": 18 }); return true;`, { t: lead.id });
    const sword = await script(`const a = canvas.tokens.get(args.t).actor; const act = foundry.utils.randomID();
      const [w] = await a.createEmbeddedDocuments("Item", [{ name: "Song Test Sword", type: "weapon", system: { type: { value: "martialM" }, proficient: 1, equipped: true,
        range: { reach: 200, units: "ft" }, damage: { base: { number: 1, denomination: 8, types: ["slashing"] } },
        activities: { [act]: { _id: act, type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, range: { override: true, value: 200, units: "ft" }, damage: { includeBase: true } } } } }]); return w.id;`, { t: lead.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.items.get(args.w)?.delete(); return true;`, { t: lead.id, w: sword }).catch(() => {}));
    const strike = async () => {
      await ctx.setHp(foe, 500);
      await ctx.engine("rigD20", { face: 19, count: 1 });
      const u = await ctx.use({ tokenId: lead.id, itemId: sword, consume: false, targetTokenIds: [foe.id] });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      // The flat part of the damage rolled: its total less its dice.
      return script(`const since = game.messages.get(args.m)?.timestamp ?? 0;
        const rolls = game.messages.contents.filter(m => (m.timestamp >= since) && m.rolls.some(x => x instanceof CONFIG.Dice.DamageRoll)).flatMap(m => m.rolls);
        return { formulas: rolls.map(x => x.formula), flat: rolls.reduce((s, x) => s + x.total - x.dice.reduce((d, die) => d + die.total, 0), 0), n: rolls.length };`, { m: u.usageMessageId });
    };
    await songOn();
    const withSong = await strike();
    ctx.log(`song on, damage: ${JSON.stringify(withSong)}`);
    ctx.expect((withSong.n > 0) && (withSong.flat === 4), `the song on: the Intelligence modifier (4) is added to the melee weapon's damage (${withSong.flat})`);
    await songOff();
    const without = await strike();
    ctx.log(`song off, damage: ${JSON.stringify(without)}`);
    ctx.expect((without.n > 0) && (without.flat === 0), `opposite: the song off, nothing is added (${without.flat})`);
  }
};
