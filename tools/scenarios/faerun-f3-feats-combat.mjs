/**
 * Heroes of Faerun F3, three combat feats (premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts », in combat. The Lanceur carries them.
 *  - Purple Dragon Commandant: Advantage on attack rolls while Bloodied (half the Hit Points or fewer): the attack roll rolls two d20 when
 *    Bloodied and one when not;
 *  - Zhentarim Tactics: a melee hit on the Lanceur from within 5 feet offers a Reaction attack, the weapon chosen in a window (Dagger / Longsword),
 *    the Reaction spent; a MISS offers nothing (the opposite);
 *  - Boon of Bloodshed, Killer's Fortune: an enemy dropping to 0 seen by the Lanceur: its next attack roll has Advantage, with no window, and the
 *    mark is spent by that roll (the following one rolls one d20); an ALLY dropping gives nothing (the opposite);
 *  - (the Ennemi au contact is moved away for the ranged attacks, as a hostile within 5 feet gives them Disadvantage, and brought back for Zhentarim Tactics)
 *  - Boon of Bloodshed, Power from Pain: once per turn, an attack roll made while Bloodied that hits: asked before the damage; accepted, the
 *    damage carries the proficiency bonus more; not Bloodied: not asked; a second hit the same turn: not asked.
 * Restores: lent items, effects, Hit Points, statuses, combat, dice, settings.
 */
import { lend, answerChoice, buttonLike } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, watchWindows, yes, aimFor, hitFace, unrig, combatWith, lastAttack, damageRolls } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const EQ24 = "Compendium.dnd5e.equipment24.Item.";

export default {
  name: "faerun F3 — Purple Dragon Commandant, Zhentarim Tactics, Boon of Bloodshed: Advantage while Bloodied, the Reaction attack, the mark of a drop, Power from Pain",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const foe = await ctx.token("Cible");
    const pal = await ctx.token("Cible voisine");
    const enemy = await ctx.token("Ennemi au contact");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const start = {};
    for ( const t of [lead, ally, foe, pal, enemy] ) {
      start[t.id] = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, start[t.id]));
      for ( const s of ["dead", "unconscious", "prone"] ) ctx.restore(() => ctx.removeStatusEffects(t, s));
      ctx.restore(() => ctx.removeEffectsFrom(t, "boon-of-bloodshed", "purple-dragon-commandant", "zhentarim-tactics"));
    }
    for ( const t of [enemy] ) { const pos = await ctx.position(t); ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {})); }
    const lp = await ctx.position(lead);
    const grid = await ctx.gridSize();
    const away = () => ctx.call("move-token", { tokenId: enemy.id, x: lp.x + 12 * grid, y: lp.y + 6 * grid, elevation: lp.elevation });
    const beside = () => ctx.call("move-token", { tokenId: enemy.id, x: lp.x, y: lp.y - grid, elevation: lp.elevation });
    await away();
    await pause(1200);
    const max = await script(`return canvas.tokens.get(args.t).actor.system.attributes.hp.max;`, { t: lead.id });
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    const pdc = (await lend(ctx, lead, HOF("hofPurpleDragonC"))).itemId;
    const tactics = (await lend(ctx, lead, HOF("hofZhentarimTact"))).itemId;
    const bloodshed = (await lend(ctx, lead, HOF("hofBoonofBloodsh"))).itemId;
    const bolt = (await lend(ctx, lead, await phbSpell(ctx, "fire-bolt"))).itemId;
    const dagger = (await lend(ctx, lead, `${EQ24}phbwepDagger0000`, { ready: true })).itemId;
    const sword = (await lend(ctx, lead, `${EQ24}phbwepLongsword0`, { ready: true })).itemId;
    const aimFoe = await aimFor(ctx, lead, foe);
    const face = hitFace(aimFoe.ac, aimFoe.spell);
    const setHp = (t, v) => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.v }); return true;`, { t: t.id, v });
    const marks = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => !e.disabled && /Killer/i.test(e.name)).length;`, { t: lead.id });
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": args.v, "system.attributes.hp.max": args.m }); return true;`, { t: lead.id, v: 40, m: 40 });
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.max": args.m }); return true;`, { t: lead.id, m: max }));

    /** An attack of the Lanceur on the Cible with Fire Bolt, the d20 forced to `dice`; windows answered by `answer`. */
    const strike = async (dice, answer=() => null, target=foe) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      const watch = watchWindows(ctx, answer);
      const used = await ctx.use({ tokenId: lead.id, itemId: bolt, activityType: "attack", consume: false, targetTokenIds: [target.id], usageConfig: { "dnd5e-combat": { autoReact: true } } }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2500);
      const windows = await watch.stop();
      await unrig(ctx);
      return { since, windows, attack: await lastAttack(ctx, since, lead.name) };
    };
    const asksAbout = (windows, re) => windows.filter(w => re.test(`${w.title} ${w.text}`));

    // ---- Purple Dragon Commandant -------------------------------------------------------------------------------------------------
    await setHp(lead, 40);
    const decline = (w, b) => /Bloodshed|Extra damage/i.test(`${w.title} ${w.text}`) ? (b.find(x => /None/i.test(x.label ?? ""))?.action ?? null) : null;
    let s = await strike([face, face, face], decline);
    ctx.expect(s.attack?.d20s === 1, `Purple Dragon Commandant, not Bloodied (40/40): one d20 (${JSON.stringify(s.attack)})`);
    await setHp(lead, 20);
    s = await strike([face, face, face], decline);
    ctx.expect(s.attack?.d20s === 2 && s.attack?.mode === 1, `Bloodied (20/40): Advantage, two d20 (${JSON.stringify(s.attack)})`);
    await setHp(lead, 21);
    s = await strike([face, face, face], decline);
    ctx.expect(s.attack?.d20s === 1, `21/40, just above half: no Advantage (${JSON.stringify(s.attack)})`);

    // ---- Boon of Bloodshed: Killer's Fortune --------------------------------------------------------------------------------------
    await setHp(lead, 40);
    ctx.expect((await marks()) === 0, "before any drop: no mark");
    await script(`await canvas.tokens.get(args.t).actor.applyDamage([{ value: 99999, type: "bludgeoning" }]); return true;`, { t: ally.id });
    await pause(2500);
    ctx.expect((await marks()) === 0, "an ALLY drops to 0: no mark");
    await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 1 }); return true;`, { t: ally.id });
    const watchDrop = watchWindows(ctx, () => null);
    await script(`await canvas.tokens.get(args.t).actor.applyDamage([{ value: 99999, type: "bludgeoning" }]); return true;`, { t: pal.id });
    await pause(3500);
    const dropWindows = await watchDrop.stop();
    ctx.expect((await marks()) === 1, `an ENEMY seen drops to 0: the mark is placed (${await marks()})`);
    ctx.expect(!dropWindows.length, `... with no window (${JSON.stringify(dropWindows.map(w => w.title))})`);
    s = await strike([face, face, face], decline);
    ctx.expect(s.attack?.d20s === 2 && s.attack?.mode === 1, `the next attack roll has Advantage (${JSON.stringify(s.attack)})`);
    ctx.expect((await marks()) === 0, "the mark is spent by that roll");
    s = await strike([face, face, face], decline);
    ctx.expect(s.attack?.d20s === 1, `the following roll has none (${JSON.stringify(s.attack)})`);

    // ---- Boon of Bloodshed: Power from Pain, and the combat for « once per turn » -----------------------------------------------
    const fight = await combatWith(ctx, [[lead, 20], [enemy, 15], [foe, 10]]);
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn");
    await setHp(lead, 40);
    const pain = /Bloodshed|Extra damage/i;
    const label = re => buttons => buttons.find(b => re.test(b.label ?? ""))?.action ?? null;
    const confirm = (w, b) => pain.test(`${w.title} ${w.text}`) ? label(/Confirm/i)(b) : null;
    s = await strike([face, face, face], confirm);
    ctx.expect(!asksAbout(s.windows, pain).length, `not Bloodied: Power from Pain is not asked (${JSON.stringify(s.windows.map(w => w.title))})`);
    const plainDamage = await damageRolls(ctx, s.since);
    await setHp(lead, 15);
    s = await strike([face, face, face], confirm);
    ctx.log(`Power from Pain windows: ${JSON.stringify(s.windows)}`);
    ctx.expect(asksAbout(s.windows, pain).length === 1, "Bloodied, an attack that hits: Power from Pain is asked once");
    const boosted = await damageRolls(ctx, s.since);
    ctx.log(`damage: plain ${JSON.stringify(plainDamage)} / boosted ${JSON.stringify(boosted)}`);
    const length = list => list.reduce((n, r) => n + String(r.formula).length, 0);
    ctx.expect(boosted.length >= 1 && length(boosted) > length(plainDamage), "accepted: the damage roll carries one more part");
    s = await strike([face, face, face], confirm);
    ctx.expect(!asksAbout(s.windows, pain).length, "a second hit the same turn: not asked again (once per turn)");

    // ---- Zhentarim Tactics --------------------------------------------------------------------------------------------------------
    await setHp(lead, 40);
    await beside();
    await pause(1200);
    ctx.expect(await fight.turnOf(enemy), "the Ennemi's turn");
    const clubId = (await lend(ctx, enemy, `${EQ24}phbwepDagger0000`, { ready: true })).itemId;
    if ( !ctx.expect(!!clubId, "the Ennemi has a weapon") ) { await ctx.endCombat(); return; }
    const hitBy = async dice => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      const watch = watchWindows(ctx, (w, b) => /Tactics|Opportunity|Zhentarim/i.test(`${w.title} ${w.text}`) ? yes(b) : null);
      const used = await ctx.use({ tokenId: enemy.id, itemId: clubId, activityType: "attack", consume: false, targetTokenIds: [lead.id], usageConfig: { "dnd5e-combat": { autoReact: true } } }).catch(err => ({ error: err.message }));
      // The weapon window (a choice between the dagger and the sword) is answered as it opens.
      const picked = await answerChoice(ctx, /Dagger|Longsword|weapon|arme/i, buttonLike(/Longsword/i), { ms: 8000 });
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(3500);
      const windows = await watch.stop();
      await unrig(ctx);
      // The Reaction attack: an attack roll card of the Lanceur (the opponent's own card is the Ennemi's), the weapon read from the card.
      const cards = (await ctx.messagesSince(since)).filter(m => (m.type === "attack") && (m.alias === lead.name));
      const strikes = [];
      for ( const m of cards ) strikes.push({ id: m.id, weapon: await script(`return game.messages.get(args.id)?.getAssociatedItem?.()?.name ?? null;`, { id: m.id }) });
      return { windows, picked, strikes, spent: (await fight.budgetOf(lead)).reaction };
    };
    const before = (await fight.budgetOf(lead)).reaction;
    let h = await hitBy([2, 2, 2, 2]);
    ctx.expect(!asksAbout(h.windows, /Tactics|Opportunity|Zhentarim/i).length && !h.strikes.length, `a melee MISS: nothing offered (${JSON.stringify(h.windows.map(w => w.title))})`);
    h = await hitBy([19, 19, 19, 19]);
    ctx.log(`Zhentarim windows: ${JSON.stringify(h.windows)}, weapon window: ${JSON.stringify(h.picked)}, strikes ${h.strikes.length}`);
    ctx.expect(asksAbout(h.windows, /Tactics|Opportunity|Zhentarim/i).length === 1, "a melee HIT from 5 feet: the Reaction attack is offered");
    ctx.expect(!!h.picked, `the weapon is chosen in a window (${h.picked?.options?.join(", ") ?? h.picked?.buttons?.join(", ") ?? "none"})`);
    ctx.expect(h.strikes.length >= 1, "the Reaction attack is made");
    ctx.expect(h.strikes.some(s => /Longsword/i.test(s.weapon ?? "")), `with the weapon chosen in the window (${JSON.stringify(h.strikes.map(s => s.weapon))})`);
    ctx.expect(before !== undefined && h.spent !== undefined && h.spent <= before, `the Reaction is spent (${before} -> ${h.spent})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
