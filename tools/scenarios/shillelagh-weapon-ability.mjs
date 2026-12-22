/**
 * Discord report of 2026-12-18 (thread 1583421462927114260): a weapon whose attacks use the spellcasting ability (Shillelagh, Pact of the
 * Blade) must keep that ability in what follows from the weapon. « Arène des frappes », the Frappeur is lent a Quarterstaff (Topple), Shillelagh,
 * Pact of the Blade and Polearm Master (Player's Handbook). Strength 14 (+2), Wisdom 18 (+4), Charisma 20 (+5): every modifier is told apart.
 *  - plain staff: attack, Topple DC and Pole Strike (Polearm Master's Bonus Action attack) use Strength (control);
 *  - Shillelagh: the three use Wisdom; with Wisdom 8, they use Strength ("can use": the higher of the two);
 *  - Pact of the Blade: the three use Charisma, whatever the sheet's spellcasting ability; with Charisma 8, Strength. The weapon keeps its name.
 *  - Pole Strike: the feat's d4 with the held weapon's modifier, magic bonus, mastery and added damage type; two polearms: the player is asked
 *    which one; a Monk's Dexterity when it is the higher; none: Strength, no mastery.
 * The attack is read from its message (total minus the d20), the DC from the save's own card, the Pole Strike damage from its roll. The d20
 * is forced to 15. Restores: scores, spellcasting ability, weapon masteries, lent items, HP, Prone.
 */
import { ARENE_FRAPPES } from "../lib/stages.mjs";
import { lend } from "../lib/arcana.mjs";
import { askTheGm } from "../lib/push-question.mjs";

const MODULE_ID = "dnd5e-combat";
const PHB = (pack, id) => `Compendium.dnd-players-handbook.${pack}.Item.${id}`;
const IMBUE = "B4nxtIzrCEGEzq1T", FORGE = "8MSXmrGSgc6xHotB", PACT_PROFILE = "QElum2XYhYUYQ5l2", POLE_STRIKE = "umIaWozmDA5alO5f";
const SCORES = { str: 14, dex: 10, wis: 18, cha: 20 };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "shillelagh-weapon-ability — Topple's DC and Pole Strike follow the ability of a Shillelagh or pact weapon",
  scene: ARENE_FRAPPES.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Frappeur", "Cible des frappes"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Frappeur and Cible des frappes required (tools/arene-frappes.mjs): not applicable"); return; }
    const hero = await ctx.token("Frappeur");
    const target = await ctx.token("Cible des frappes");
    const script = async (code, args={}) => (await ctx.call("run-script", { code: `const actor = canvas.tokens.get(args.t).actor; ${code}`, args: { t: hero.id, ...args }, waitMs: 20000 }))?.result;
    await askTheGm(ctx);

    // The hero: three distinct modifiers, trained in the Quarterstaff's mastery.
    const before = await script(`const s = actor._source.system; return { str: s.abilities.str.value, dex: s.abilities.dex.value, wis: s.abilities.wis.value, cha: s.abilities.cha.value,
      spellcasting: s.attributes.spellcasting ?? "", mastery: Array.from(s.traits.weaponProf.mastery?.value ?? []) };`);
    const write = v => script(`await actor.update({ "system.abilities.str.value": args.v.str, "system.abilities.dex.value": args.v.dex, "system.abilities.wis.value": args.v.wis, "system.abilities.cha.value": args.v.cha,
      "system.attributes.spellcasting": args.v.spellcasting, "system.traits.weaponProf.mastery.value": args.v.mastery }); return true;`, { v });
    ctx.restore(() => write(before));
    const set = more => write({ ...before, ...SCORES, mastery: [...new Set([...before.mastery, "quarterstaff"])], ...more });
    await set({ spellcasting: "wis" });

    const staff = (await lend(ctx, hero, PHB("equipment", "phbwepQuartersta"), { ready: true })).itemId;
    const shillelagh = (await lend(ctx, hero, PHB("spells", "phbsplShillelagh"))).itemId;
    const pact = (await lend(ctx, hero, PHB("classes", "phbinvPactBlade0"))).itemId;
    const feat = (await lend(ctx, hero, PHB("feats", "phbftPolearmMast"))).itemId;
    await pause(1000);
    const prof = await script("return actor.system.attributes.prof;");
    ctx.log(`proficiency bonus +${prof}; Strength +2, Wisdom +4, Charisma +5`);

    /** Every window that opens while `run` plays: Topple's question is answered "force", another is confirmed by its first button. */
    const watching = async (run, prefer=null) => {
      const known = ((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id);
      const titles = [];
      let done = false;
      const watch = (async () => {
        while ( !done ) {
          const w = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000, details: true }).catch(() => null);
          for ( const d of w?.windows ?? [] ) {
            known.push(d.id);
            titles.push(d.title);
            const button = test => (d.buttons ?? []).find(x => test(x.label ?? ""));
            const b = (prefer ? button(l => l.includes(prefer)) : null) ?? button(l => /Force|Forcer/i.test(l)) ?? d.buttons?.[0];
            await ctx.call("answer-dialog", { id: d.id, ...(b ? { button: b.action ?? b.label } : { close: true }) }).catch(() => {});
          }
        }
      })();
      try { return { ...(await run()), titles }; }
      finally { done = true; await watch; }
    };

    /** One attack (d20 forced to 15): its ability, its bonus, the DC of the Topple save if there is one, the flat part of the damage. */
    const strike = (itemId, activityId=null, prefer=null) => watching(async () => {
      await ctx.setHp(target, 999);
      await ctx.removeStatusEffects(target, "prone");
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: 15, count: 1 });
      // A question at the use suspends it: the connector would not follow the relaunch, dnd5e's own chain (use, attack) does.
      if ( prefer ) {
        await script(`canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
          actor.items.get(args.i).system.activities.get(args.a).use({ "${MODULE_ID}": { confirmed: true } }, { configure: false }, {}).catch(err => console.error(err)); return true;`,
          { target: target.id, i: itemId, a: activityId });
        for ( let n = 0; (n < 30) && !(await ctx.messagesSince(since)).some(m => m.type === "damage"); n++ ) await pause(1000);
      }
      const u = prefer ? null : await ctx.use({ tokenId: hero.id, itemId, ...(activityId ? { activityId } : { activityType: "attack" }), targetTokenIds: [target.id] });
      const r = !u ? null : await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(err => { ctx.log(err.message); return null; });
      await pause(5000);   // the mastery's question and save come after the resolution
      const dc = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.mastery?.kind === "topple")?.flags[MODULE_ID].mastery.dc ?? null;
      const rolls = await script(`const from = game.messages.get(args.since)?.timestamp ?? 0;
        const own = game.messages.contents.filter(m => (m.timestamp > from) && (m.speaker?.token === args.t));
        // Savage Attacker rolls a pool ({1d8,1d8}kh): a pool is taken whole, not die by die; max(2,4) is not a pool.
        const flat = roll => roll.total - roll.terms.filter(x => x.faces || (x.rolls && !x.fn)).reduce((n, x) => n + x.total, 0);
        const attack = own.find(m => m.type === "attack"), damage = own.find(m => m.type === "damage");
        return { ability: attack?.system?.ability ?? null, mastery: attack?.system?.mastery ?? null, bonus: attack ? flat(attack.rolls[0]) : null,
          attackFormula: attack?.rolls[0]?.formula ?? null, damage: damage ? damage.rolls.reduce((n, x) => n + flat(x), 0) : null,
          damageFormula: damage?.rolls.map(x => x.formula).join(" | ") ?? null, damageTypes: damage?.rolls.map(x => x.options?.type) ?? [] };`, { since });
      return { hit: r?.targets?.find(t => t.name === target.name)?.hit ?? null, dc, ...rolls };
    }, prefer);

    /** Pole Strike: the feat's d4, with the weapon's modifier, magic bonus, mastery and (when asked) added damage type. */
    const expectPole = (label, pole, { mod, magic=0, dc=8 + mod + prof, type="bludgeoning" }) => {
      ctx.expect(pole.bonus === mod + prof + magic, `${label}: Pole Strike attacks with +${mod} and proficiency${magic ? ` and +${magic}` : ""} (${pole.bonus})`);
      ctx.expect(pole.damage === mod + magic, `${label}: Pole Strike's damage adds +${mod + magic} (${pole.damage})`);
      ctx.expect(/1d4/.test(pole.damageFormula ?? ""), `${label}: Pole Strike rolls the feat's d4 (${pole.damageFormula})`);
      ctx.expect(pole.damageTypes[0] === type, `${label}: Pole Strike deals ${type} damage (${pole.damageTypes})`);
      ctx.expect(pole.dc === dc, `${label}: Pole Strike's Topple DC is ${dc} (${pole.dc})`);
    };

    /** The things that must use the modifier `mod`. */
    const check = async (label, mod, { type="bludgeoning" }={}) => {
      const main = await strike(staff);
      ctx.log(`${label}, staff: ${JSON.stringify(main)}`);
      ctx.expect(main.bonus === mod + prof, `${label}: the staff attacks with +${mod} and proficiency (${main.bonus})`);
      ctx.expect(main.damage === mod, `${label}: the staff's damage adds +${mod} (${main.damage})`);
      ctx.expect(main.dc === 8 + mod + prof, `${label}: Topple's DC is 8 + ${mod} + ${prof} = ${8 + mod + prof} (${main.dc})`);
      const pole = await strike(feat, POLE_STRIKE);
      ctx.log(`${label}, Pole Strike: ${JSON.stringify(pole)}`);
      expectPole(label, pole, { mod, type });
    };

    const staffName = await script("return actor.items.get(args.i).name;", { i: staff });
    await check("plain staff", 2);

    const { effectId } = await ctx.engine("enchant", { tokenId: hero.id, itemId: shillelagh, activityId: IMBUE, targetItemId: staff });
    ctx.expect(!!effectId, "Shillelagh is on the staff");
    await pause(1000);
    await check("Shillelagh, Wisdom 18", 4, { type: "force" });
    await set({ spellcasting: "wis", wis: 8 });
    await check("Shillelagh, Wisdom 8 (Strength is higher)", 2, { type: "force" });
    await script(`await actor.items.get(args.i).effects.get(args.e)?.delete(); return true;`, { i: staff, e: effectId });

    await set({ spellcasting: "cha" });
    await ctx.use({ tokenId: hero.id, itemId: pact, activityId: FORGE,
      usageConfig: { enchantmentProfile: PACT_PROFILE, [MODULE_ID]: { enchantItem: `Actor.${hero.actorId}.Item.${staff}`, pactDamage: null } } });
    await pause(3000);
    const forged = await script(`const w = actor.items.get(args.i); return { name: w.name, effects: w.effects.map(e => e.name),
      attacks: w.system.activities.filter(a => a.type === "attack").map(a => ({ name: a.name, ability: a.ability })) };`, { i: staff });
    ctx.log(`pact weapon: ${JSON.stringify(forged)}`);
    ctx.expect(forged.effects.length === 1, "Pact of the Blade is on the staff");
    ctx.expect(forged.name.startsWith(staffName) && (forged.name !== staffName), `the pact weapon keeps its name and gets the suffix (${forged.name})`);
    await check("Pact of the Blade", 5);

    // A second spellcasting class: the pact is Charisma, not the sheet's spellcasting ability.
    await set({ spellcasting: "wis" });
    await check("Pact of the Blade, spellcasting ability Wisdom", 5);
    await set({ spellcasting: "cha", cha: 8 });
    await check("Pact of the Blade, Charisma 8 (Strength is higher)", 2);

    // An added damage type, chosen in the window.
    const necrotic = await strike(feat, POLE_STRIKE, "Necrotic");
    ctx.log(`pact, necrotic: ${JSON.stringify(necrotic)}`);
    ctx.expect(necrotic.damageTypes[0] === "necrotic", `Pact of the Blade: Pole Strike deals the necrotic damage chosen (${necrotic.damageTypes})`);

    // A Monk: Dexterity 18 beats the Charisma 16 the pact offers.
    await lend(ctx, hero, PHB("classes", "phbmnkMartialArt"));
    await set({ spellcasting: "cha", cha: 16, dex: 18 });
    // In armor or with a Shield, Martial Arts does not apply: Charisma. Then without.
    const worn = await script(`return actor.items.filter(i => (i.type === "equipment") && i.system.equipped
      && ["light", "medium", "heavy", "shield"].includes(i.system.type?.value)).map(i => i.id);`);
    const wear = equipped => script(`await actor.updateEmbeddedDocuments("Item", args.ids.map(_id => ({ _id, "system.equipped": args.equipped }))); return true;`, { ids: worn, equipped });
    ctx.log(`armor and Shield worn: ${worn.length}`);
    if ( worn.length ) {
      await check("Martial Arts in armor, the pact's Charisma", 3);
      ctx.restore(() => wear(true));
      await wear(false);
    }
    await check("Martial Arts, Dexterity over the pact's Charisma", 4);
    if ( worn.length ) await wear(true);
    await set({ spellcasting: "cha", cha: 8 });

    // Two polearms in hand: the question, then the chosen one's magic bonus and mastery (the hero is not trained in the spear's).
    await script(`await actor.items.get(args.i).update({ "system.magicalBonus": "1", "system.properties": [...actor.items.get(args.i)._source.system.properties, "mgc"] });
      await actor.update({ "system.traits.weaponProf.mastery.value": ["quarterstaff"] }); return true;`, { i: staff });
    const spear = (await lend(ctx, hero, PHB("equipment", "phbwepSpear00000"), { ready: true })).itemId;
    await pause(1000);
    const names = await script("return [actor.items.get(args.a).name, actor.items.get(args.b).name];", { a: staff, b: spear });
    const withStaff = await strike(feat, POLE_STRIKE, names[0]);
    ctx.log(`two polearms, ${names[0]}: ${JSON.stringify(withStaff)}`);
    ctx.expect(withStaff.titles.some(t => t.startsWith("Polearm Master")), "two polearms: the player is asked which one");
    expectPole("two polearms, the +1 staff", withStaff, { mod: 2, magic: 1 });
    const withSpear = await strike(feat, POLE_STRIKE, names[1]);
    ctx.log(`two polearms, ${names[1]}: ${JSON.stringify(withSpear)}`);
    expectPole("two polearms, the spear", withSpear, { mod: 2, dc: null });

    // Rolled again without its card (the card's own Attack button names none): still the weapon chosen last, not the first of the two.
    const again = await script(`const r = await actor.items.get(args.i).system.activities.get(args.a).rollAttack({}, { configure: false }, { create: false });
      return { formula: r?.[0]?.formula, mastery: r?.[0]?.options?.mastery ?? null };`, { i: feat, a: POLE_STRIKE });
    ctx.expect(!again?.mastery && !/\+ 1\b/.test(again?.formula ?? "+ 1"), `without its card: the spear chosen last, not the +1 staff (${JSON.stringify(again)})`);

    // No polearm in hand: dnd5e's own attack, Strength and no mastery.
    await script("for ( const i of [args.a, args.b] ) await actor.items.get(i).update({ 'system.equipped': false }); return true;", { a: staff, b: spear });
    const bare = await strike(feat, POLE_STRIKE);
    ctx.log(`no polearm: ${JSON.stringify(bare)}`);
    expectPole("no polearm in hand", bare, { mod: 2, dc: null });
    ctx.expect(!bare.mastery, `no polearm in hand: no mastery (${bare.mastery})`);
  }
};
