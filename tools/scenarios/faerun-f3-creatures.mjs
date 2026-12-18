/**
 * Heroes of Faerun F3, the two creatures (premium module `dnd-heroes-faerun` 2.1.1), « Arène des sorts ».
 *  - Domestic Wonder (the object's summon activity, in combat): the creature arrives awake (the data's « Unconscious until wound up » is
 *    switched off at the summoning), it joins the combat right after its owner in the initiative order, and when it drops to 0 it is destroyed
 *    (its token leaves the scene) instead of lying at 0;
 *  - Sled Dog: its Bite knocks a Medium target Prone on a hit, not a Large one (the opposite); Pack Tactics gives Advantage with a non-incapacitated
 *    friend of the dog within 5 feet of the target, none with the friend Incapacitated or far away.
 * Not carried: the winding of the Domestic Wonder, Mechanical Determination (lot F8), what the creature does with no order.
 * Restores: lent items, summoned and cast tokens, positions, statuses, combat, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF_ITEM, pause, hasHeroes, unrig, combatWith, lastAttack } from "../lib/faerun-f3.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const SLED_DOG = "Compendium.dnd-heroes-faerun.actors.Actor.hofSledDog000000";

export default {
  name: "faerun F3 — Domestic Wonder (awake, after its owner, destroyed at 0) and Sled Dog (Prone by size, Pack Tactics)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const big = await ctx.token("Grande cible");
    const enemy = await ctx.token("Ennemi au contact");
    const foe = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    for ( const t of [lead, ally, big, enemy, foe] ) {
      const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp));
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
      for ( const s of ["prone", "incapacitated", "dead", "unconscious"] ) ctx.restore(() => ctx.removeStatusEffects(t, s));
    }
    const startActors = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    ctx.restore(async () => { for ( const a of await ctx.call("list-actors", {}) ) if ( !startActors.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {}); });
    const tokensNow = async () => (await ctx.liveTokens()).map(t => t.id);

    // ---- Domestic Wonder -----------------------------------------------------------------------------------------------------------
    const wonder = (await lend(ctx, lead, HOF_ITEM("hofDomesticWonde"))).itemId;
    const fight = await combatWith(ctx, [[lead, 20], [foe, 10]]);
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn");
    const before = new Set(await tokensNow());
    const home = await ctx.position(lead);
    const summoned = await ctx.engine("summonAt", { tokenId: lead.id, itemId: wonder, x: home.x + 2 * grid, y: home.y }).catch(err => ({ error: err.message }));
    await pause(3500);
    const made = summoned?.tokens?.[0] ?? null;
    if ( !ctx.expect(!!made, `the Domestic Wonder is summoned (${summoned?.error ?? "ok"})`) ) { await ctx.endCombat(); return; }
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Token", objectId: made.id }).catch(() => {}));
    const state = await script(`const t = canvas.scene.tokens.get(args.t); const a = t?.actor; if ( !a ) return null;
      return { unconscious: a.statuses.has("unconscious"), hp: a.system.attributes.hp.value,
        sleeps: a.items.some(i => i.effects.some(e => !e.disabled && e.statuses.has("unconscious"))) };`, { t: made.id });
    ctx.log(`Domestic Wonder: ${JSON.stringify(state)}`);
    ctx.expect(state && !state.unconscious && !state.sleeps, `it arrives awake: no Unconscious (${JSON.stringify(state)})`);
    const order = (await script(`const c = game.combats.get(args.c); return c.turns.map(x => ({ token: x.tokenId, name: x.name, init: x.initiative }));`, { c: ctx.ownCombat })) ?? [];
    ctx.log(`turn order: ${JSON.stringify(order)}`);
    const at = id => order.findIndex(x => x.token === id);
    ctx.expect(at(made.id) >= 0 && at(made.id) === at(lead.id) + 1, `it joins the combat right after its owner (positions ${at(lead.id)} then ${at(made.id)})`);
    await script(`await canvas.scene.tokens.get(args.t).actor.applyDamage([{ value: 99999, type: "bludgeoning" }]); return true;`, { t: made.id });
    await pause(3500);
    ctx.expect(!(await tokensNow()).includes(made.id), "dropped to 0: the creature is destroyed, its token leaves the scene");
    await ctx.endCombat();

    // ---- Sled Dog ------------------------------------------------------------------------------------------------------------------
    const cast = await ctx.cast({ "Chien de traîneau": SLED_DOG }, { near: ally, disposition: -1 });
    const dog = cast["Chien de traîneau"];
    if ( !ctx.expect(!!dog, "the Sled Dog is placed on the scene") ) return;
    const bite = await script(`const a = canvas.tokens.get(args.t).actor; const w = a.items.find(i => i.type === "weapon" && /bite/i.test(i.name)); return w?.id ?? null;`, { t: dog.id });
    if ( !ctx.expect(!!bite, "its Bite is on the sheet") ) return;
    const move = (t, x, y) => ctx.call("move-token", { tokenId: t.id, x, y, elevation: 0 });
    const prone = t => script(`return canvas.tokens.get(args.t).actor.statuses.has("prone");`, { t: t.id });
    const biteAt = async (target, dice) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      const u = await ctx.use({ tokenId: dog.id, itemId: bite, activityType: "attack", consume: false, targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
      if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(2500);
      await unrig(ctx);
      return { attack: await lastAttack(ctx, since, dog.name), error: u?.error ?? null };
    };

    // Bite: Prone by size.
    const a = await ctx.position(ally);
    await move(dog, a.x - grid, a.y);
    await pause(1000);
    const sizes = await script(`return { ally: canvas.tokens.get(args.a).actor.system.traits.size, big: canvas.tokens.get(args.b).actor.system.traits.size };`, { a: ally.id, b: big.id });
    ctx.log(`sizes: ${JSON.stringify(sizes)}`);
    let r = await biteAt(ally, [19, 19, 19]);
    ctx.expect(!r.error && await prone(ally), `Bite hits a ${sizes.ally} target: Prone (${r.error ?? "ok"})`);
    await ctx.removeStatusEffects(ally, "prone");
    const b = await ctx.position(big);
    await move(dog, b.x - grid, b.y);
    await pause(1000);
    r = await biteAt(big, [19, 19, 19]);
    ctx.expect(!r.error && !(await prone(big)), `Bite hits a ${sizes.big} target: NOT Prone (${r.error ?? "ok"})`);

    // Pack Tactics: a friend of the dog within 5 feet of the target. The target is no longer Prone from the earlier Bite (a Prone target
    // gives Advantage to a melee attack, which would hide the rule).
    await ctx.removeStatusEffects(ally, "prone");
    await move(dog, a.x - grid, a.y);
    await move(enemy, a.x + grid, a.y);
    await pause(1000);
    r = await biteAt(ally, [10, 10, 10]);
    ctx.expect(r.attack?.d20s === 2 && r.attack?.mode === 1, `Pack Tactics: a friend within 5 feet of the target: Advantage (${JSON.stringify(r.attack)})`);
    await script(`await canvas.tokens.get(args.t).actor.toggleStatusEffect("incapacitated", { active: true }); return true;`, { t: enemy.id });
    await pause(1000);
    await ctx.removeStatusEffects(ally, "prone");
    r = await biteAt(ally, [10, 10, 10]);
    ctx.expect(r.attack?.d20s === 1, `the friend Incapacitated: no Advantage (${JSON.stringify(r.attack)})`);
    await ctx.removeStatusEffects(enemy, "incapacitated");
    await move(enemy, a.x + 6 * grid, a.y);
    await pause(1000);
    await ctx.removeStatusEffects(ally, "prone");
    r = await biteAt(ally, [10, 10, 10]);
    ctx.expect(r.attack?.d20s === 1, `the friend 30 feet away: no Advantage (${JSON.stringify(r.attack)})`);
    await ctx.removeStatusEffects(ally, "prone");
    // The bench's copy of the premium module has no artwork files: the token texture of the Sled Dog fails to load, which is not the Core's.
    const errors = (await ctx.clientErrors()).filter(e => !/Invalid Asset modules\/dnd-heroes-faerun\/assets\//.test(String(e.message ?? e.text ?? "")));
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
