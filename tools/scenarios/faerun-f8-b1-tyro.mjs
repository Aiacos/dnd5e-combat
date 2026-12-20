/**
 * Heroes of Faerun F8, lot B1, Tyro of the Gauntlet (`tyro-of-the-gauntlet`, premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts », the Lanceur.
 * Terms: Stand as One — when an ally within 5 ft who is not Incapacitated would be pushed or pulled, the character may take a Reaction to
 * prevent it. Vigilant — when the character takes the Ready action, the next attack roll against it before the start of its next turn has
 * Disadvantage.
 *  - Thunderwave on the Allié (5 ft from the Lanceur), the offer accepted: the Allié is not pushed, the Lanceur's Reaction is spent;
 *  - the offer declined: the Allié is pushed, the Reaction kept (the opposite);
 *  - the Allié Incapacitated: no offer, pushed;
 *  - the Allié moved three squares away (farther than 5 ft): no offer, pushed;
 *  - the Héros (a character) takes the Ready action: it carries the effect; the next attack roll against it has Disadvantage and uses the effect up;
 *    the attack after that has none.
 * Played in a combat (the Reaction is a budget of the turn). Restores: lent items, effects, statuses, positions, Hit Points, settings, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, watchWindows, aimFor, hitFace, unrig, combatWith, lastAttack } from "../lib/faerun-f3.mjs";
import { patchBudget } from "../lib/faerun-f6.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F8 B1 — Tyro of the Gauntlet: Stand as One stops an ally's push with a Reaction, Vigilant gives Disadvantage after Ready",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const tyro = await ctx.token("Lanceur");
    const foe = await ctx.token("Ennemi au contact");
    const ally = await ctx.token("Allié");
    const far = await ctx.token("Héros");   // only a bystander of the combat
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [tyro, foe, ally, far] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    for ( const t of [tyro, foe, ally, far] ) await script(`await canvas.tokens.get(args.t).actor.update({ "system.attributes.hp.value": 90, "system.attributes.hp.max": 90 }); return true;`, { t: t.id });
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); };
    await setting("reactionPrompts", "ask");

    await lend(ctx, tyro, HOF("hofTyrooftheGaun"));
    const waveUuid = await phbSpell(ctx, "thunderwave");
    if ( !ctx.expect(!!waveUuid, "Thunderwave is found") ) return;
    const wave = (await lend(ctx, foe, waveUuid)).itemId;
    // (the Lanceur needs no weapon here)
    const foeDagger = (await lend(ctx, foe, "Compendium.dnd5e.equipment24.Item.phbwepDagger0000", { ready: true })).itemId;
    ctx.restore(() => ctx.removeEffectsFrom(tyro, "tyro-of-the-gauntlet"));
    for ( const t of [ally, far, foe] ) { const home = await ctx.position(t); ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {})); }

    const fight = await combatWith(ctx, [[foe, 20], [tyro, 10], [ally, 5], [far, 4]]);
    ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
    if ( !ctx.expect(await fight.turnOf(foe), "the enemy's turn") ) return;

    const reaction = async () => (await fight.budgetOf(tyro)).reaction;
    const refill = () => patchBudget(ctx, tyro, { reaction: 1 });
    const incapacitated = (t, on) => script(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("incapacitated", { active: args.on }); return true;`, { t: t.id, on });
    ctx.restore(() => incapacitated(ally, false));

    /** Thunderwave from the enemy on `victim` (failed save forced); the offer is answered `prevent` (true) or declined (false). Rends what moved. */
    const push = async (victim, prevent) => {
      const before = await ctx.position(victim);
      await ctx.engine("rigD20", { face: 1, count: 6 });
      const watch = watchWindows(ctx, (w, buttons) => /pushed or pulled|Tyro/i.test(`${w.title} ${w.text}`)
        ? (buttons.find(b => (prevent ? /Prevent/i : /Keep/i).test(b.label ?? ""))?.action ?? null) : null);
      const used = await ctx.use({ tokenId: foe.id, itemId: wave, activityType: "save", consume: false, area: { shape: "rectangle", ...(await ctx.box(victim)) },
        usageConfig: { "dnd5e-combat": { confirmed: true } } }).catch(err => ({ error: err.message }));
      if ( used?.regionId ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: used.regionId }).catch(() => {}));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2500);
      const windows = await watch.stop();
      await unrig(ctx);
      const after = await ctx.position(victim);
      await ctx.call("move-token", { tokenId: victim.id, x: before.x, y: before.y, elevation: before.elevation });
      await pause(800);
      return { windows, moved: (Math.abs(after.x - before.x) + Math.abs(after.y - before.y)) > 1 };
    };
    const asked = r => r.windows.filter(w => /pushed or pulled/i.test(w.text));

    await refill();
    let r = await push(ally, true);
    ctx.log(`prevented: ${JSON.stringify(r.windows)}`);
    ctx.expect(asked(r).length >= 1, "an ally within 5 ft is to be pushed: the offer opens");
    ctx.expect(!r.moved, "accepted: the Allié is not pushed");
    ctx.expect((await reaction()) === 0, `... and the Lanceur's Reaction is spent (${await reaction()})`);
    await refill();
    r = await push(ally, false);
    ctx.expect((await reaction()) === 1, `declined: the Reaction is kept (${await reaction()})`);
    ctx.expect(asked(r).length >= 1 && r.moved, `declined: the Allié is pushed (offer ${asked(r).length}, moved ${r.moved})`);
    await incapacitated(ally, true);
    await refill();
    r = await push(ally, true);
    ctx.expect(!asked(r).length && r.moved, `the Allié Incapacitated: no offer, pushed (offer ${asked(r).length}, moved ${r.moved})`);
    await incapacitated(ally, false);
    await refill();
    // The Héros is a character whose saves may pass: the Allié is moved three squares away from the Lanceur instead (15 ft).
    const grid = await ctx.gridSize();
    const where = await ctx.position(ally);
    await ctx.call("move-token", { tokenId: ally.id, x: where.x, y: where.y + 3 * grid, elevation: where.elevation });
    await pause(1500);
    r = await push(ally, true);
    ctx.expect(!asked(r).length && r.moved, `the Allié farther than 5 ft: no offer, pushed (offer ${asked(r).length}, moved ${r.moved})`);

    ctx.restore(() => ctx.removeEffectsFrom(far, "tyro-of-the-gauntlet"));
    await lend(ctx, far, HOF("hofTyrooftheGaun"));
    // Vigilant.
    ctx.expect(await fight.turnOf(far), "the Héros's turn (a character: the engine places its basic actions)");
    let readyId = null;
    for ( let i = 0; (i < 15) && !readyId; i++ ) {
      readyId = await script(`return canvas.tokens.get(args.t).actor.items.find(i => i.getFlag("dnd5e-combat", "basicAction") === "ready")?.id ?? null;`, { t: far.id });
      if ( !readyId ) await pause(400);
    }
    if ( !ctx.expect(!!readyId, "the Ready action is on the Héros") ) return;
    // The enemy stands next to the Héros: a dagger thrown from afar would carry its own Disadvantage and hide the effect's.
    const farHome = await ctx.position(far);
    await ctx.call("move-token", { tokenId: foe.id, x: farHome.x + grid, y: farHome.y, elevation: farHome.elevation });
    await pause(1500);
    const vigilant = () => script(`return canvas.tokens.get(args.t).actor.effects.filter(e => /Vigilant/i.test(e.name) && !e.disabled).length;`, { t: far.id });
    ctx.expect((await vigilant()) === 0, "before Ready: no Vigilant effect");
    const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const readyUse = ctx.use({ tokenId: far.id, itemId: readyId, activityType: "utility" }).catch(err => ({ error: err.message }));
    const win = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 6000 }).catch(() => null))?.windows?.[0];
    if ( win ) await ctx.call("answer-dialog", { id: win.id, button: "cancel" }).catch(() => {});
    await readyUse;
    await pause(2000);
    ctx.expect((await vigilant()) === 1, `the Ready action taken: the Héros carries the Vigilant effect (${await vigilant()})`);
    ctx.expect(await fight.turnOf(foe), "the enemy's turn");
    const aim = await aimFor(ctx, foe, far);
    const attack = async () => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { face: hitFace(aim.ac, aim.prof + 3), count: 6 });
      const used = await ctx.use({ tokenId: foe.id, itemId: foeDagger, activityType: "attack", consume: false, targetTokenIds: [far.id], usageConfig: { "dnd5e-combat": { autoReact: true, confirmed: true } } }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2000);
      await unrig(ctx);
      return lastAttack(ctx, since, foe.name);
    };
    let a = await attack();
    ctx.expect(a?.mode === -1, `the next attack roll against the Héros has Disadvantage (mode ${a?.mode})`);
    ctx.expect((await vigilant()) === 0, "... and uses the effect up");
    a = await attack();
    ctx.expect(a?.mode === 0, `the attack after that has none (mode ${a?.mode})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
