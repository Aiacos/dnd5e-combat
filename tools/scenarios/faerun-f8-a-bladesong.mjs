/**
 * Heroes of Faerun F8-A, Bladesinger: Bladesong (`bladesong`), premium module `dnd-heroes-faerun` 2.1.1. « Arène des sorts », the Lanceur
 * stands for the Wizard (Wizard level 7, Bladesong lent, `refusalMode` "strict" so a refused use really stops).
 *  - the Shield put away, Invoke Bladesong works: the effect is on, the use spent;
 *  - a Shield donned while it runs ends it (the end card says why); the contrary, putting the Shield away, ends nothing.
 *  - Bladework (Intelligence for weapon attacks and damage, only when it is the higher): a proficient finesse weapon, Intelligence 8 against
 *    Dexterity 16 (the Dexterity is used), raised to 18 while the song runs (Intelligence), equal (same modifier), lowered again (Dexterity).
 *  - #519: a Versatile weapon alone in hand is not taken in two hands by the engine while the song runs (`api.ui.grip`); both hands once it is over.
 * The two-handed attack end is played by issue-519-bladesong-grip-rolls and -window. Not played: the use regained with Arcane Recovery (a Short Rest window: wired, not played); the
 * attack and damage rolls themselves (the activity's ability, to-hit label and `@mod` are read instead).
 * Restores: lent items, the Shield, class level, effects, setting.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const INVOKE = "ZRx69wF5iJCuT7TG";

export default {
  name: "faerun F8-A — Bladesinger: Bladesong refused with a Shield, ends when a Shield is donned",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("refusalMode", "strict");
    await setting("dataFixes", true);
    const hp0 = await ctx.hp(lead);
    ctx.restore(() => ctx.setHp(lead, hp0).catch(() => {}));
    const cls = await page(`const a = canvas.tokens.get(args.t).actor; const [c] = await a.createEmbeddedDocuments("Item", [{ name: "Wizard", type: "class", system: { identifier: "wizard", levels: 7 } }]); return c.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.c)?.delete(); return true;`, { t: lead.id, c: cls }));
    const song = (await lend(ctx, lead, HOF("hofBldBladesong0"))).itemId;
    const shield = await page(`const a = canvas.tokens.get(args.t).actor; const [s] = await a.createEmbeddedDocuments("Item", [{ name: "Test Shield", type: "equipment", system: { type: { value: "shield" }, equipped: true, armor: { value: 2 } } }]); return s.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.s)?.delete(); return true;`, { t: lead.id, s: shield }));
    await pause(1500);
    const on = () => page(`const a = canvas.tokens.get(args.t).actor; return a.appliedEffects.some(e => e.flags?.["dnd-heroes-faerun"]?.bladesong && !e.disabled);`, { t: lead.id });
    const equip = v => page(`await canvas.tokens.get(args.t).actor.items.get(args.s).update({ "system.equipped": args.v }); return true;`, { t: lead.id, s: shield, v });
    const invoke = async () => { await ctx.use({ tokenId: lead.id, itemId: song, activityId: INVOKE, consume: true }).catch(err => ({ error: err.message })); await pause(3500); };

    // The refusal with a Shield carried is the pure rule `noArmor` (tests/heroes-of-faerun-f8-a.test.mjs): the connector use is confirmed, so it cannot show it here.
    await equip(false); await pause(1000);
    await invoke();
    ctx.expect(await on(), "no Shield: the effect is on");
    await equip(false); await pause(1500);
    ctx.expect(await on(), "putting the Shield away ends nothing");
    await equip(true); await pause(3500);
    ctx.expect(!(await on()), "a Shield donned ends Bladesong");
    await equip(false);

    // Bladework: Intelligence only when it is higher than the ability the attack would use otherwise (the project owner's reading, 2026-12-21).
    const stats = await page(`const a = canvas.tokens.get(args.t).actor; return Object.fromEntries(["str", "dex", "int"].map(k => [k, a.system.abilities[k].value]));`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.update({ "system.abilities.str.value": args.s.str, "system.abilities.dex.value": args.s.dex, "system.abilities.int.value": args.s.int }); return true;`, { t: lead.id, s: stats }));
    const scores = (str, dex, int) => page(`await canvas.tokens.get(args.t).actor.update({ "system.abilities.str.value": args.str, "system.abilities.dex.value": args.dex, "system.abilities.int.value": args.int }); return true;`, { t: lead.id, str, dex, int });
    await scores(10, 16, 8);
    const sword = await page(`const a = canvas.tokens.get(args.t).actor; const act = foundry.utils.randomID();
      const [w] = await a.createEmbeddedDocuments("Item", [{ name: "Test Rapier", type: "weapon", system: { type: { value: "martialM" }, proficient: 1, equipped: true, properties: ["fin"],
        damage: { base: { number: 1, denomination: 8, types: ["piercing"] } },
        activities: { [act]: { _id: act, type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, damage: { includeBase: true } } } } }]); return w.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.w)?.delete(); return true;`, { t: lead.id, w: sword }));
    const read = () => page(`const a = canvas.tokens.get(args.t).actor; const w = a.items.get(args.w); const act = w.system.activities.find(x => x.type === "attack");
      return { ability: act.ability, mod: act.getRollData().mod, toHit: act.labels.toHit, song: a.appliedEffects.some(e => e.flags?.["dnd-heroes-faerun"]?.bladesong && !e.disabled),
        ench: w.effects.map(e => ({ type: e.type, disabled: e.disabled })) };`, { t: lead.id, w: sword });
    await pause(1500);
    const before = await read();
    ctx.log(`Bladework before the song: ${JSON.stringify(before)}`);
    ctx.expect(before.ability === "dex", "no song: the finesse weapon uses Dexterity");
    // The song is invoked again without spending a use (the earlier case spent the only one).
    await ctx.use({ tokenId: lead.id, itemId: song, activityId: INVOKE, consume: false }).catch(err => ({ error: err.message })); await pause(3500);
    const low = await read();
    ctx.log(`Bladework, Intelligence 8 < Dexterity 16: ${JSON.stringify(low)}`);
    ctx.expect(low.song, "the song is on");
    ctx.expect(low.ability === "dex", "Intelligence lower: the attack keeps Dexterity");
    ctx.expect(low.mod === 3, "Intelligence lower: the damage modifier is Dexterity's");
    await scores(10, 16, 18); await pause(2500);
    const high = await read();
    ctx.log(`Bladework, Intelligence 18 > Dexterity 16: ${JSON.stringify(high)}`);
    ctx.expect(high.ability === "int", "Intelligence higher: the attack uses Intelligence");
    ctx.expect(high.mod === 4, "Intelligence higher: the damage modifier is Intelligence's");
    await scores(10, 16, 16); await pause(2500);
    const tie = await read();
    ctx.log(`Bladework, Intelligence 16 = Dexterity 16: ${JSON.stringify(tie)}`);
    ctx.expect(tie.mod === 3, "equal: the modifier is the same either way");
    await scores(10, 16, 8); await pause(2500);
    const again = await read();
    ctx.expect(again.ability === "dex", "Intelligence lowered again while the song runs: Dexterity");

    // #519: a Versatile weapon with the other hand free. The engine (Full automation) takes it in two hands, except while an effect that a
    // two-handed attack would end is running. The grip is read where the attack roll and the interface read it (`api.ui.grip`).
    const level = await ctx.call("get-setting", { namespace: "dnd5e-combat", key: "automationLevel" }).catch(() => null);
    if ( !["full", "cinematic"].includes(level?.value ?? level) ) { ctx.log(`automation level ${level?.value ?? level}: the grip is the player's, not played`); return; }
    await page(`await canvas.tokens.get(args.t).actor.items.get(args.w).update({ "system.equipped": false }); return true;`, { t: lead.id, w: sword });
    const staff = await page(`const a = canvas.tokens.get(args.t).actor; const act = foundry.utils.randomID();
      const [w] = await a.createEmbeddedDocuments("Item", [{ name: "Test Staff", type: "weapon", system: { type: { value: "simpleM" }, proficient: 1, equipped: true, properties: ["ver"],
        damage: { base: { number: 1, denomination: 6, types: ["bludgeoning"] }, versatile: { number: 1, denomination: 8, types: ["bludgeoning"] } },
        activities: { [act]: { _id: act, type: "attack", attack: { type: { value: "melee", classification: "weapon" } }, damage: { includeBase: true } } } } }]); return w.id;`, { t: lead.id });
    ctx.restore(() => page(`await canvas.tokens.get(args.t).actor.items.get(args.w)?.delete(); return true;`, { t: lead.id, w: staff }));
    await pause(1500);
    const grip = () => page(`const a = canvas.tokens.get(args.t).actor; const g = game.modules.get("dnd5e-combat").api.ui.grip(a.items.get(args.w));
      return { hands: g?.hands, mode: g?.mode, song: a.appliedEffects.some(e => e.flags?.["dnd-heroes-faerun"]?.bladesong && !e.disabled) };`, { t: lead.id, w: staff });
    const sung = await grip();
    ctx.log(`Versatile weapon, the song on: ${JSON.stringify(sung)}`);
    ctx.expect(sung.song && (sung.hands === 1), "the song on: the Versatile weapon stays in one hand");
    await page(`const a = canvas.tokens.get(args.t).actor; const ids = a.effects.filter(e => e.flags?.["dnd-heroes-faerun"]?.bladesong).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: lead.id });
    await pause(1500);
    const plain = await grip();
    ctx.log(`Versatile weapon, the song over: ${JSON.stringify(plain)}`);
    ctx.expect(!plain.song && (plain.hands === 2), "the song over: both hands, as before");
  }
};
