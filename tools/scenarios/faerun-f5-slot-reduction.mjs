/**
 * Heroes of Faerun F5, brick 1 — a reduction of one's own damage paid with a spell slot (`reduce.slot`): Song of Defense (Bladesinger,
 * 5 × the slot's level, only while the Bladesong is on) and Backlash (level 4 spell cast with the Reaction: one d6 per slot level plus the
 * spellcasting modifier; then, against a creature within 60 feet that dealt the damage, its Constitution save at the same level).
 * « Arène des sorts »: the Lanceur (slots 1 to 9) carries both; the Cible (20 feet away) and the Cible lointaine (150 feet) hit it with a
 * test feature (6d10 fire, Dexterity save forced to fail).
 *  1. in combat, Bladesong on: the window offers Song of Defense from level 1 and Backlash from level 4; Song at level 3: 15 off, one level
 *     3 slot spent, the Reaction spent;
 *  2. out of combat, Bladesong off: no Song of Defense button (Backlash only); Backlash at level 5: one level 5 slot spent, 5d6 + mod off;
 *     the second question about the Cible, « Yes »: the Cible makes its save and takes Force damage;
 *  3. the Cible lointaine (150 feet): Backlash at level 4 reduces, no second question;
 *  4. « Do not react »: the whole damage, no slot spent.
 * Puts back: slots, Hit Points, effects, lent and created items, combat, the « Reactions » setting.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { lend, answerChoice } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const pause = ms => new Promise(r => setTimeout(r, ms));

/** A save feature: 6d10 fire to one creature within 200 feet, Dexterity save DC 15, nothing on a success. */
const blastCode = `
  const actor = canvas.tokens.get(args.tokenId).actor;
  const id = "faerunSlotBlast0";
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Slot Test Blast", type: "feat",
    system: { identifier: "slot-test-blast", activities: { [id]: { _id: id, type: "save", activation: { type: "action", value: 1 },
      range: { value: 200, units: "ft" }, target: { affects: { type: "creature", count: "1", choice: false } },
      save: { ability: ["dex"], dc: { calculation: "", formula: "15" } },
      damage: { onSave: "none", parts: [{ number: 6, denomination: 10, types: ["fire"] }] } } } } }]);
  return item.id;`;

export default {
  name: "faerun F5 — slot-paid reductions: Song of Defense (5 × level, Bladesong only), Backlash (cast, d6 per level, save within 60 ft)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const near = await ctx.token("Cible");
    const far = await ctx.token("Cible lointaine");
    const script = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const hp0 = new Map();
    for ( const t of [caster, near, far] ) hp0.set(t, await ctx.hp(t));
    const slots0 = await script(`return foundry.utils.deepClone(canvas.tokens.get(args.t).actor.system.spells);`, { t: caster.id });
    const mode0 = (await ctx.engine("setting", { key: "reactionPrompts" }))?.now ?? "level";
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "reactionPrompts", value: mode0 }).catch(() => {});
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await script(`const a = canvas.tokens.get(args.t).actor; await a.update(Object.fromEntries(Object.entries(args.s)
        .filter(([k]) => /^spell\\d$/.test(k)).map(([k, v]) => [\`system.spells.\${k}.value\`, v.value])));`, { t: caster.id, s: slots0 }).catch(() => {});
      for ( const [t, hp] of hp0 ) await ctx.setHp(t, hp).catch(() => {});
    });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await lend(ctx, caster, HOF("hofBldSongofDefe"));
    // A spell of the Lanceur's own (dnd5e spends a slot only for a spell cast through spellcasting).
    await lend(ctx, caster, HOF("hofBacklash00000"), { system: { method: "spell" } });
    const blade = (await lend(ctx, caster, HOF("hofBldBladesong0"))).itemId;
    // The Bladesong started by its own activity; ended by removing what it put on the wizard. Each time, the effects are logged.
    const effectsLog = async when => ctx.log(`${when}: ${JSON.stringify(await script(`return canvas.tokens.get(args.t).actor.appliedEffects
      .map(e => ({ name: e.name, disabled: e.disabled, origin: e.origin, parent: e.parent?.documentName }));`, { t: caster.id }))}`);
    const bladesongOn = async () => {
      const u = await ctx.use({ tokenId: caster.id, itemId: blade, consume: false, targetTokenIds: [caster.id] });
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
      await pause(1500);
      await effectsLog("Bladesong on");
    };
    const bladesongOff = async () => {
      await script(`const a = canvas.tokens.get(args.t).actor;
        await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => (e.origin ?? "").includes(args.i)).map(e => e.id));
        for ( const e of a.items.get(args.i)?.effects ?? [] ) if ( !e.disabled ) await e.update({ disabled: true });`, { t: caster.id, i: blade });
      await pause(800);
      await effectsLog("Bladesong off");
    };
    ctx.restore(() => bladesongOff().catch(() => {}));
    const created = [];
    for ( const t of [near, far] ) created.push([t, await script(blastCode, { tokenId: t.id })]);
    ctx.restore(async () => { for ( const [t, id] of created ) await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, { t: t.id, i: id }).catch(() => {}); });
    if ( !ctx.expect(created.every(([, id]) => !!id), "a test feature was created on the Cible and the Cible lointaine") ) return;
    const slotLeft = level => script(`return canvas.tokens.get(args.t).actor.system.spells["spell" + args.l].value;`, { t: caster.id, l: level });
    const mod = await script(`return canvas.tokens.get(args.t).actor.system.attributes.spell?.mod ?? 0;`, { t: caster.id });

    /** One blast at the Lanceur; the reaction window is answered with `pick` (a button label pattern, or null for « Do not react »). */
    const blast = async (attacker, featureId, pick, { followUp=null }={}) => {
      await ctx.setHp(caster, 500);
      const nearHp = await ctx.hp(near);
      await ctx.engine("rigD20", { face: 1, count: 3 });
      const u = await ctx.use({ tokenId: attacker.id, itemId: featureId, consume: false, targetTokenIds: [caster.id],
        usageConfig: { [MODULE_ID]: { autoReact: null } } });
      const asked = await answerChoice(ctx, /about to take|Reaction/i,
        buttons => (pick ? buttons.find(b => pick.test(b.label ?? "")) : buttons.find(b => b.action === "none"))?.action ?? "none", { ms: 25000 });
      const second = followUp ? await answerChoice(ctx, /also use/i, buttons => buttons.find(b => followUp.test(b.label ?? ""))?.action ?? null, { ms: 15000 }) : null;
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(2500);
      const damage = (await ctx.messagesSince(u.usageMessageId)).filter(m => m.type === "damage");
      const rolled = (damage[0]?.rolls ?? []).reduce((sum, roll) => sum + (roll.total ?? 0), 0);
      const lost = 500 - (await ctx.hp(caster));
      return { asked, second, rolled, lost, cut: rolled - lost, nearLost: nearHp - (await ctx.hp(near)), since: u.usageMessageId };
    };

    // 1. In combat, Bladesong on: Song of Defense at level 3.
    await bladesongOn();
    await ctx.startCombat([caster, near, far]);
    await pause(1500);
    const s3 = await slotLeft(3);
    let r = await blast(near, created[0][1], /Song of Defense.*level 3/);
    const labels = r.asked?.buttons ?? [];
    ctx.log(`window: ${JSON.stringify(labels)}`);
    ctx.expect(labels.some(l => /Song of Defense.*level 1\b/.test(l)) && !labels.some(l => /Backlash.*level 3\b/.test(l)) && labels.some(l => /Backlash.*level 4\b/.test(l)),
      "the window: Song of Defense from level 1, Backlash from level 4");
    ctx.expect(r.rolled > 0 && r.cut === Math.min(15, r.rolled), `Song of Defense, level 3: 15 off (${r.rolled} rolled, ${r.lost} lost)`);
    ctx.expect((await slotLeft(3)) === s3 - 1, "one level 3 slot spent");
    const left = (await ctx.engine("budget", { tokenId: caster.id }).catch(() => null))?.reaction;
    ctx.expect(left === 0, `the Reaction is spent (${left})`);
    await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    ctx.ownCombat = null;
    await pause(1000);

    // 2. Out of combat, Bladesong off: Backlash at level 5, then its save against the Cible.
    await bladesongOff();
    await pause(800);
    const s5 = await slotLeft(5);
    r = await blast(near, created[0][1], /Backlash.*level 5/, { followUp: /^Yes$/ });
    ctx.expect(!(r.asked?.buttons ?? []).some(l => /Song of Defense/.test(l)), `Bladesong off: no Song of Defense (${JSON.stringify(r.asked?.buttons ?? [])})`);
    ctx.expect(r.rolled > 0 && r.cut >= Math.min(r.rolled, 5 + mod) && r.cut <= Math.min(r.rolled, 30 + mod), `Backlash, level 5: 5d6 + ${mod} off (${r.rolled} rolled, ${r.lost} lost)`);
    ctx.expect((await slotLeft(5)) === s5 - 1, "one level 5 slot spent, and only one");
    ctx.expect(!!r.second, `the second question about the Cible (${JSON.stringify(r.second?.buttons ?? null)})`);
    ctx.expect(r.nearLost >= 5, `the Cible fails its save and takes Force damage (${r.nearLost})`);

    // 3. From 150 feet: Backlash at level 4, no second question.
    const s4 = await slotLeft(4);
    r = await blast(far, created[1][1], /Backlash.*level 4/, { followUp: /^Yes$/ });
    ctx.expect(r.rolled > 0 && r.cut >= Math.min(r.rolled, 4 + mod) && (await slotLeft(4)) === s4 - 1, `Backlash, level 4, from 150 feet: reduced (${r.rolled} rolled, ${r.lost} lost)`);
    ctx.expect(!r.second, "no second question: the attacker is beyond 60 feet");

    // 4. « Do not react »: nothing off, nothing spent.
    const before = await script(`return Object.values(canvas.tokens.get(args.t).actor.system.spells).reduce((s, x) => s + (Number(x?.value) || 0), 0);`, { t: caster.id });
    r = await blast(near, created[0][1], null);
    const after = await script(`return Object.values(canvas.tokens.get(args.t).actor.system.spells).reduce((s, x) => s + (Number(x?.value) || 0), 0);`, { t: caster.id });
    ctx.expect(!!r.asked && r.rolled > 0 && r.cut === 0 && before === after, `Do not react: the whole damage, no slot spent (${r.rolled} rolled, ${r.lost} lost)`);
  }
};
