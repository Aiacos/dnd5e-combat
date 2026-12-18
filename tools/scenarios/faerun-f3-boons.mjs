/**
 * Heroes of Faerun F3, two epic boons and the shapechanger (premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts ». The Lanceur carries them.
 *  - Boon of the Soul Drinker: an enemy within 120 feet drops to 0: the Reaction offer to regain 50 Hit Points; accepted, the Hit Points come
 *    back (the maximum caps them); declined: nothing; an ALLY dropping and an enemy beyond 120 feet (150 ft): no offer (the opposites);
 *    the offer needs no sight: with the Lanceur Blinded it opens all the same, while the mark of Boon of Bloodshed (which asks to see the drop)
 *    is not placed; the use spent (a second drop after an accept) and the Reaction spent (turn budget): no offer;
 *  - Boon of Fortune's Favor: a failed saving throw (a Charm Person, the die forced to 1) offers a reroll; accepted, the new roll is kept
 *    (forced to 20: the Lanceur is not Charmed); the use spent, a second failed save offers nothing;
 *  - Boon of Fluid Forms: the proficiencies with gear are in the transformation's retained list (data fix), the other entries are kept.
 * Not played here: the concentration save of Fortune's Favor, the end of the Shapechanger after one hour (the Game Master's).
 * Restores: lent items, effects, Hit Points, statuses, dice, settings.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, PHB, pause, hasHeroes, watchWindows, yes, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const CHARM = "phbsplCharmPerso";

export default {
  name: "faerun F3 — Boon of the Soul Drinker (Reaction heal), Boon of Fortune's Favor (reroll a failed save), Boon of Fluid Forms (data)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const near = await ctx.token("Cible voisine");
    const far = await ctx.token("Cible lointaine");
    const enemy = await ctx.token("Ennemi au contact");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const hp0 = {};
    for ( const t of [lead, ally, near, far, enemy] ) {
      hp0[t.id] = await script(`const h = canvas.tokens.get(args.t).actor.system.attributes.hp; return { value: h.value, max: h.max };`, { t: t.id });
      ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.max, "system.attributes.hp.value": args.value }); return true;`, { t: t.id, ...hp0[t.id] }));
      for ( const s of ["dead", "unconscious", "charmed", "blinded"] ) ctx.restore(() => ctx.removeStatusEffects(t, s));
      ctx.restore(() => ctx.removeEffectsFrom(t, "boon-of-the-soul-drinker", "boon-of-fortunes-favor", "charm-person", "boon-of-bloodshed"));
    }
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    const drinker = (await lend(ctx, lead, HOF("hofBoonoftheSoul"))).itemId;
    const fortune = (await lend(ctx, lead, HOF("hofBoonofFortune"))).itemId;
    const fluid = (await lend(ctx, lead, HOF("hofBoonofFluidFo"))).itemId;
    const charm = (await lend(ctx, enemy, PHB(CHARM), { system: { method: "atwill" } })).itemId;
    ctx.restore(() => ctx.removeEffectsNamed(enemy, /concentr/i));
    const hpOf = t => script(`return canvas.tokens.get(args.t).actor.system.attributes.hp.value;`, { t: t.id });
    const setLead = value => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": 100, "system.attributes.hp.value": args.v }); return true;`, { t: lead.id, v: value });
    const kill = t => script(`const a = canvas.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": 1 }); await a.applyDamage([{ value: 99999, type: "bludgeoning" }]); return true;`, { t: t.id });
    const revive = async t => { for ( const s of ["dead", "unconscious"] ) await ctx.removeStatusEffects(t, s); await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 50 }); return true;`, { t: t.id }); };
    const soulDrinker = /Soul Drinker|Drinker/i;
    const marks = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => !e.disabled && /Killer/i.test(e.name)).length;`, { t: lead.id });
    const offered = d => d.windows.some(w => soulDrinker.test(`${w.title} ${w.text}`));
    const resetUse = () => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { t: lead.id, i: drinker });

    // ---- Soul Drinker --------------------------------------------------------------------------------------------------------------
    /** One drop: the creature falls to 0; `accept` answers the offer. Gives the windows seen and the Hit Points after. */
    const drop = async (t, accept) => {
      const watch = watchWindows(ctx, (w, buttons) => soulDrinker.test(`${w.title} ${w.text}`) ? (accept ? yes(buttons) : (buttons.find(b => /not react|decline|no\b|non/i.test(`${b.action} ${b.label}`))?.action ?? null)) : null);
      await kill(t);
      await pause(4500);
      const windows = await watch.stop();
      return { windows, hp: await hpOf(lead) };
    };
    await setLead(10);
    let d = await drop(ally, true);
    ctx.expect(!d.windows.some(w => soulDrinker.test(`${w.title} ${w.text}`)) && d.hp === 10, `an ALLY drops: no offer, no heal (${d.hp})`);
    await revive(ally);
    d = await drop(far, true);
    ctx.expect(!d.windows.some(w => soulDrinker.test(`${w.title} ${w.text}`)) && d.hp === 10, `an enemy at 150 feet drops: no offer, no heal (${d.hp})`);
    await revive(far);
    d = await drop(near, false);
    ctx.log(`Soul Drinker windows (declined): ${JSON.stringify(d.windows)}`);
    ctx.expect(d.windows.some(w => soulDrinker.test(`${w.title} ${w.text}`)) && d.hp === 10, `an enemy within 120 feet drops, offer declined: no heal (${d.hp})`);
    await revive(near);
    // The offer asks for no sight (`dropsNear`): the Lanceur Blinded does not see the drop, the offer opens, the mark (`seesDrop`) is not placed.
    await lend(ctx, lead, HOF("hofBoonofBloodsh"));   // lent only here, for its mark, which asks to see the drop
    ctx.expect((await marks()) === 0, "Boon of Bloodshed lent: no mark yet");
    await ctx.call("set-status", { tokenId: lead.id, statusId: "blinded", active: true });
    await pause(1000);
    d = await drop(near, false);
    ctx.expect(offered(d) && d.hp === 10, `the Lanceur is Blinded (he does not see the drop): the offer opens all the same (${JSON.stringify(d.windows.map(w => w.title))})`);
    ctx.expect((await marks()) === 0, `... and the mark of Boon of Bloodshed, which asks for sight, is not placed (${await marks()})`);
    await revive(near);
    await ctx.call("set-status", { tokenId: lead.id, statusId: "blinded", active: false });
    await pause(1000);
    d = await drop(near, false);
    ctx.expect(offered(d) && (await marks()) === 1, `the Lanceur sees the drop: the offer opens and the mark is placed (${await marks()})`);
    await ctx.removeEffectsFrom(lead, "boon-of-bloodshed");
    await revive(near);
    await resetUse();
    d = await drop(near, true);
    ctx.expect(d.windows.some(w => soulDrinker.test(`${w.title} ${w.text}`)), "an enemy within 120 feet drops: the offer opens");
    ctx.expect(d.hp === 60, `accepted: 50 Hit Points regained (10 -> ${d.hp})`);
    await revive(near);
    d = await drop(near, true);
    ctx.expect(!offered(d) && d.hp === 60, `the use is spent: a second drop offers nothing, no heal (${d.hp})`);
    await revive(near);

    // ---- Fortune's Favor (in a combat: its use recovers at the start of the character's turn, a combat period) -----------------------------------------------------------------------------------------------------------
    await setLead(100);
    const fight = await combatWith(ctx, [[lead, 20], [enemy, 10]]);
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    ctx.expect(await fight.turnOf(lead), "Fortune's Favor: the Lanceur's turn");
    await script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { t: lead.id, i: fortune });
    // A penalty on the Lanceur's Wisdom saves, so that a die of 1 fails whatever the spell's save DC (the Lanceur's own bonus is high).
    await ctx.call("upsert-embedded-effect", { documentType: "Actor", id: lead.actorId, effectData: { name: "Essai : malus de sauvegarde", img: "icons/svg/upgrade.svg",
      transfer: false, disabled: false, changes: [{ key: "system.abilities.wis.bonuses.save", value: "-12", type: "add", phase: "initial" }] } });
    ctx.restore(() => ctx.removeEffectsNamed(lead, /Essai : malus/).catch(() => {}));
    const favor = /Fortune|Favor/i;
    const failedSave = async accept => {
      await ctx.removeStatusEffects(lead, "charmed"); await ctx.removeEffectsFrom(lead, "charm-person");
      const since = await ctx.lastMessageId();
      // Charm Person's save has Advantage while the caster fights the target: two dice at 1, then the reroll at 20.
      await ctx.engine("rigD20", { sequence: [1, 1, 20, 20, 20] });
      const watch = watchWindows(ctx, (w, buttons) => favor.test(`${w.title} ${w.text}`) ? (accept ? (yes(buttons) ?? buttons[1]?.action ?? null) : null) : null);
      const u = await ctx.use({ tokenId: enemy.id, itemId: charm, activityType: "save", consume: false, targetTokenIds: [lead.id] });
      await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
      await pause(3500);
      const windows = await watch.stop();
      await unrig(ctx);
      const charmed = await script(`return canvas.tokens.get(args.t).actor.statuses.has("charmed");`, { t: lead.id });
      const msgs = await ctx.messagesSince(since);
      const bonus = msgs.map(m => m.flags?.["dnd5e-combat"]?.rollBonus).filter(Boolean);
      const saveMsg = msgs.find(m => (m.type === "save") && (m.alias === lead.name));
      const save = saveMsg ? (await ctx.call("run-script", { args: { id: saveMsg.id }, code: `const roll = game.messages.get(args.id)?.rolls?.[0]; return roll ? { total: roll.total, formula: roll.formula, d20s: roll.dice?.find(d => d.faces === 20)?.results?.map(r => r.result) } : null;` }))?.result : null;
      const spent = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: lead.id, i: fortune });
      return { windows, charmed, bonus, save, spent };
    };
    let f = await failedSave(true);
    ctx.log(`Fortune's Favor windows: ${JSON.stringify(f.windows)} bonus ${JSON.stringify(f.bonus)} save ${JSON.stringify(f.save)} uses spent ${f.spent}`);
    ctx.expect(f.windows.some(w => favor.test(`${w.title} ${w.text}`)), "a failed save: the reroll is offered");
    ctx.expect(!f.charmed, `accepted: the new roll (20) is kept, the Lanceur is not Charmed (${f.charmed})`);
    f = await failedSave(true);
    ctx.expect(!f.windows.some(w => favor.test(`${w.title} ${w.text}`)) && f.charmed, `the use spent: a second failed save offers nothing, the Lanceur is Charmed (${f.charmed})`);
    await ctx.removeStatusEffects(lead, "charmed"); await ctx.removeEffectsFrom(lead, "charm-person");
    await script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.uses.spent": 0 }); return true;`, { t: lead.id, i: fortune });
    f = await failedSave(false);
    ctx.expect(f.windows.some(w => favor.test(`${w.title} ${w.text}`)) && f.charmed, `offer declined: the failed save stands (${f.charmed})`);

    await ctx.removeEffectsNamed(lead, /Essai : malus/).catch(() => {});
    // The next turn of the character: the use is back, a failed save is offered again.
    await ctx.removeStatusEffects(lead, "charmed"); await ctx.removeEffectsFrom(lead, "charm-person");
    ctx.expect(await fight.turnOf(enemy) && await fight.turnOf(lead), "round done: the Lanceur's turn again");
    ctx.expect((await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.spent;`, { t: lead.id, i: fortune })) === 0, "a new turn: the use of Fortune's Favor is back");
    // The Reaction: offered while the Lanceur has it, nothing once it is spent (turn budget).
    await resetUse();
    await setLead(10);
    const reactionOf = async () => (await fight.budgetOf(lead)).reaction;
    ctx.expect((await reactionOf()) === 1, `Soul Drinker: the Lanceur has his Reaction (${await reactionOf()})`);
    d = await drop(near, false);
    ctx.expect(offered(d), "an enemy drops, the Reaction available: the offer opens");
    await revive(near);
    await script(`return game.modules.get("dnd5e-combat").api.budget.spend(canvas.tokens.get(args.t).actor, "reaction");`, { t: lead.id });
    ctx.expect((await reactionOf()) === 0, `the Reaction is spent (${await reactionOf()})`);
    d = await drop(near, true);
    ctx.expect(!offered(d) && d.hp === 10, `the Reaction spent: an enemy drops, no offer, no heal (${d.hp})`);
    await revive(near);
    await ctx.endCombat();

    // ---- Fluid Forms: the data -----------------------------------------------------------------------------------------------------
    let keep = null;
    for ( let i = 0; (i < 12) && !keep?.includes("gearProf"); i++ ) {
      keep = await script(`return [...(canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get("tnz42h5Qh1tTK9dt")?.settings?.keep ?? [])];`, { t: lead.id, i: fluid });
      if ( !keep?.includes("gearProf") ) await pause(500);
    }
    ctx.expect(Array.isArray(keep) && keep.includes("gearProf"), `Fluid Forms: the proficiencies with gear are kept (${JSON.stringify(keep)})`);
    ctx.expect(["mental", "saves", "skills", "languages", "class", "spells", "type", "hp"].every(k => keep?.includes(k)), "Fluid Forms: the other retained entries are still there");
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
