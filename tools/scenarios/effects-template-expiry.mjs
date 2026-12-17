/**
 * A timed effect carried by an item as a template (an effect an activity applies, parent = the Item) must not expire on the item.
 * Some premium items ship such a template with a non-null `start` (`{ time: 0, ... }`): V14's registry then tracks it
 * (`isExpiryTrackable`), marks it `duration.expired` on the next world-time advance or combat event, and dnd5e deletes it, so the item
 * permanently loses the effect it applies. The engine refuses that update (`runtime/effects/template-expiry.mjs`).
 *  - Strike Fear (Heroes of Faerun, lent to the Mage): the template survives a world-time advance and a combat start; the copy the
 *    activity puts on a target gets its own `start` (not time 0), lasts its minute, and then expires as it should.
 *  - A Monster Manual creature (Adult Silver Dragon, Paralyzing Breath: a timed enabled template with a `start`), as an unlinked token
 *    and as a linked world actor: the template survives both.
 *  - The copy on a target keeps expiring (the Clerc's Frightened ends after its minute); the self-enchantment and True Strike expiries
 *    are played by their own scenarios (the rule's contraries are in tests/template-expiry.test.mjs).
 * Restores: the lent items, the world time, the tokens and the world actor made, the combat, hit points, effects.
 */
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const DRAGON = "Compendium.dnd-monster-manual.actors.Actor.mmAdultSilverDra";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** In the GM client: what the registry and the effects of an item say (by the item's name). */
const READ = `
  const actor = args.token ? canvas.scene.tokens.get(args.token)?.actor : game.actors.get(args.actor);
  const item = actor?.items.find(i => (i.name === args.name) || (i.system.identifier === args.name));
  if ( !item ) return null;
  return { worldTime: game.time.worldTime, effects: item.effects.map(e => ({ id: e.id, name: e.name, start: e.start?.time ?? null,
    trackable: e.isExpiryTrackable, registered: ActiveEffect.registry.has(e), expired: e.duration.expired, units: e.duration.units,
    value: e.duration.value, transfer: e.transfer, disabled: e.disabled })) };`;

export default {
  name: "effects — a timed effect template on an item is not deleted by V14's expiry (Strike Fear, a Monster Manual creature)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    for ( const n of ["Mage", "Clerc"] ) if ( !tokens.some(t => t.name === n) ) { ctx.log(`${n} required: not applicable`); return; }
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const present = await page(`return !!game.packs.get("dnd-heroes-faerun.options") && !!game.packs.get("dnd-monster-manual.actors");`);
    if ( !present ) { ctx.log("dnd-heroes-faerun or dnd-monster-manual absent: not applicable"); return; }
    const mage = await ctx.token("Mage");
    const cleric = await ctx.token("Clerc");
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [mage, cleric] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(mage.id);
    let advanced = 0;
    const advance = async seconds => { await ctx.engine("advanceTime", { seconds }); advanced += seconds; await pause(3500); };
    const endCombat = async () => { if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; };
    const madeTokens = [];
    const madeActors = [];
    ctx.restore(async () => {
      await endCombat();
      if ( advanced ) await ctx.engine("advanceTime", { seconds: -advanced }).catch(() => {});
      for ( const id of madeTokens ) await ctx.call("delete-scene-object", { type: "Token", objectId: id }).catch(() => {});
      await page(`for ( const id of args.ids ) await game.actors.get(id)?.delete(); return true;`, { ids: madeActors }).catch(() => {});
      for ( const t of [mage, cleric] ) {
        const h = homes.get(t.id);
        await ctx.removeEffectsNamed(t, /Terrify|Strike Fear/i).catch(() => {});
        await ctx.removeStatusEffects(t, "frightened").catch(() => {});
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });

    // ---- Strike Fear lent to the Mage ------------------------------------------------------------------------------------
    const { lend } = await import("../lib/arcana.mjs");
    const fear = (await lend(ctx, mage, HOF("hofSotStrikeFear"))).itemId;
    await pause(1500);
    const mageOf = () => page(READ, { token: mage.id, name: "strike-fear" });
    const a0 = await mageOf();
    ctx.log(`Strike Fear template at the start: ${JSON.stringify(a0)}`);
    ctx.expect(a0?.effects?.length === 1 && a0.effects[0].start !== null, `the lent item carries its timed template with a start (${JSON.stringify(a0?.effects?.map(e => e.start))})`);
    await advance(120);
    const a1 = await mageOf();
    ctx.log(`Strike Fear template after 120 s: ${JSON.stringify(a1)}`);
    ctx.expect(a1?.effects?.length === 1 && a1.effects[0].expired !== true, `the template survives a world-time advance (${a1?.effects?.length} effect, expired ${a1?.effects?.[0]?.expired})`);
    await ctx.startCombat([mage, cleric]);
    await pause(2500);
    const a2 = await mageOf();
    ctx.expect(a2?.effects?.length === 1, `… and a combat start (${a2?.effects?.length} effect)`);
    await endCombat();

    // The copy the activity puts on a target: its own start, its own full minute, and it expires afterwards.
    await ctx.engine("rigD20", { sequence: [1, 1, 1] });
    const u = await ctx.use({ tokenId: mage.id, itemId: fear, activityType: "save", consume: false, targetTokenIds: [cleric.id] });
    await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    await pause(2500);
    const copyOf = () => page(`const a = canvas.tokens.get(args.t).actor;
      return { now: game.time.worldTime, frightened: a.statuses.has("frightened"), effects: a.effects.filter(e => e.statuses.has("frightened")).map(e => ({ name: e.name,
        start: e.start?.time ?? null, value: e.duration.value, units: e.duration.units, remaining: e.duration.secondsRemaining, expired: e.duration.expired })) };`, { t: cleric.id });
    const c0 = await copyOf();
    ctx.log(`the copy on the Clerc: ${JSON.stringify(c0)}`);
    ctx.expect(c0.frightened && c0.effects.length >= 1, `the Clerc is Frightened by the copy (${JSON.stringify(c0.effects)})`);
    const own = c0.effects[0];
    ctx.expect(!!own && own.start !== null && Math.abs(c0.now - own.start) <= 10, `the copy has its own start, not time 0 (start ${own?.start}, now ${c0.now})`);
    ctx.expect(!!own && own.remaining > 50, `… and a nearly full minute left (${own?.remaining})`);
    await advance(30);
    const c1 = await copyOf();
    ctx.expect(c1.frightened, `30 s later the copy is still there (${JSON.stringify(c1.effects)})`);
    await advance(40);
    const c2 = await copyOf();
    ctx.expect(!c2.frightened, `70 s after, the copy has expired and gone (${JSON.stringify(c2.effects)})`);

    // ---- A Monster Manual creature -----------------------------------------------------------------------------------------
    const actorId = await page(`const src = await fromUuid(args.u);
      const data = game.actors.fromCompendium(src, { keepId: false });
      const a = await Actor.create(data);
      return a.id;`, { u: DRAGON });
    madeActors.push(actorId);
    const placeToken = async linked => {
      const id = await page(`const a = game.actors.get(args.a);
        const doc = await a.getTokenDocument({ x: args.x, y: args.y, actorLink: args.linked });
        const [t] = await canvas.scene.createEmbeddedDocuments("Token", [doc.toObject()]);
        return t.id;`, { a: actorId, x: home.x + (args.n * grid), y: home.y + (4 * grid), linked });
      madeTokens.push(id);
      return id;
    };
    const args = { n: 3 };
    const unlinked = await placeToken(false);
    args.n = 6;
    const linked = await placeToken(true);
    await pause(2000);
    const dragonOf = (token, linkedActor) => page(READ, linkedActor ? { actor: actorId, name: "Paralyzing Breath" } : { token, name: "Paralyzing Breath" });
    const d0u = await dragonOf(unlinked);
    const d0l = await dragonOf(linked, true);
    ctx.log(`creature, unlinked token, before: ${JSON.stringify(d0u)}`);
    ctx.log(`creature, world actor, before: ${JSON.stringify(d0l)}`);
    const timed = r => (r?.effects ?? []).filter(e => (e.units === "seconds") && (e.value === 60) && e.start !== null && !e.transfer && !e.disabled && !e.expired);
    ctx.expect(timed(d0u).length === 1, `the unlinked creature carries a timed template with a start (${JSON.stringify(timed(d0u))})`);
    ctx.expect(timed(d0l).length === 1, `the world actor carries it too (${JSON.stringify(timed(d0l))})`);
    await advance(120);
    const d1u = await dragonOf(unlinked);
    const d1l = await dragonOf(linked, true);
    ctx.log(`creature, unlinked token, after 120 s: ${JSON.stringify(d1u)}`);
    ctx.log(`creature, world actor, after 120 s: ${JSON.stringify(d1l)}`);
    ctx.expect(timed(d1u).length === 1, `unlinked token: the template survives the time advance (${d1u?.effects?.length} effects)`);
    ctx.expect(timed(d1l).length === 1, `world actor: the template survives the time advance (${d1l?.effects?.length} effects)`);
    await ctx.startCombat([mage, cleric]);
    await pause(1500);
    await page(`const tokens = args.ids.map(id => canvas.scene.tokens.get(id)); await game.combat.createEmbeddedDocuments("Combatant", tokens.map(t => ({ tokenId: t.id, sceneId: canvas.scene.id, actorId: t.actorId })));`, { ids: [unlinked, linked] });
    await pause(2500);
    const d2u = await dragonOf(unlinked);
    const d2l = await dragonOf(linked, true);
    ctx.expect(timed(d2u).length === 1 && timed(d2l).length === 1, `both survive a combat start (${d2u?.effects?.length}, ${d2l?.effects?.length} effects)`);
    await endCombat();

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
