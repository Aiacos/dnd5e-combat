/**
 * Heroes of Faerun F8 B2: Street Justice (`street-justice`, `dnd-heroes-faerun` 2.1.1), « Arène de test ». The Guerrier bears the feat.
 * Headlock (content key `headlock`): the allies of a creature that grips a target have Advantage on attack rolls against it (a Grappled
 * effect whose origin is the bearer's activity). Sturdy Knot (`sturdyKnot`): the Proficiency Bonus of the one who binds is added to the
 * escape DC of a Rope (DC 15, adapter/effects/escape.mjs).
 *  - the Clerc, an ally, attacks the Zombi grappled by the Guerrier: more advantage than without the grip;
 *  - contrary: the Zombi grappled by a creature without the feat: no advantage from it; the Guerrier's own attack on it gets none either;
 *  - the Clerc bound with the Guerrier's Rope: escape DC 15 + proficiency; without the feat: 15.
 * Stays with the GM (partial): breaking the bonds (Burst) and Tough Talk. Restores: lent feat, effects, items, combat, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, hitFace, unrig, lastAttack } from "../lib/faerun-f3.mjs";

const ROPE = "Compendium.dnd5e.equipment24.Item.phbagRope0000000";

export default {
  name: "faerun F8 B2 — Street Justice: Headlock (allies' Advantage on the grappled), Sturdy Knot (proficiency on the escape DC)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const bearer = await ctx.token("Guerrier");
    const ally = await ctx.token("Clerc");
    const foe = await ctx.token("Zombi");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 20000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const hp0 = await ctx.hp(foe);
    ctx.restore(() => ctx.setHp(foe, hp0));
    const pos = await ctx.position(foe);
    ctx.restore(() => ctx.call("move-token", { tokenId: foe.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
    const grid = await ctx.gridSize();
    // The Zombi next to the Guerrier (a grip is broken beyond his reach), the Clerc diagonally next to the Zombi.
    const allyPos = await ctx.position(ally);
    ctx.restore(() => ctx.call("move-token", { tokenId: ally.id, x: allyPos.x, y: allyPos.y, elevation: allyPos.elevation }).catch(() => {}));
    const bearerPos = await ctx.position(bearer);
    ctx.restore(() => ctx.call("move-token", { tokenId: bearer.id, x: bearerPos.x, y: bearerPos.y, elevation: bearerPos.elevation }).catch(() => {}));
    await ctx.call("move-token", { tokenId: foe.id, x: bearerPos.x + grid, y: bearerPos.y, elevation: bearerPos.elevation });
    await ctx.call("move-token", { tokenId: ally.id, x: bearerPos.x + grid, y: bearerPos.y + grid, elevation: bearerPos.elevation });
    await pause(800);
    const cleanup = async () => {
      await script(`for ( const t of [args.f, args.a] ) { const actor = canvas.tokens.get(t).actor; const ids = actor.effects.filter(e => /^F8B2/.test(e.name) || /^Bound$/.test(e.name)).map(e => e.id); if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); } return true;`, { f: foe.id, a: ally.id });
      await ctx.removeStatusEffects(ally, "restrained");
    };
    ctx.restore(cleanup);
    await cleanup();
    const { itemId } = await lend(ctx, bearer, HOF("hofStreetJustice"));
    const weaponOf = async token => ((await ctx.call("get-actor", { actorId: token.actorId })).items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
    const bearerWeapon = await weaponOf(bearer);
    const allyWeapon = await weaponOf(ally);
    if ( !ctx.expect(!!bearerWeapon && !!allyWeapon, "the Guerrier and the Clerc have an equipped weapon") ) return;
    const activityUuid = await script(`const i = canvas.tokens.get(args.a).actor.items.get(args.i); return i.system.activities.contents[0].uuid;`, { a: bearer.id, i: bearerWeapon._id });
    const grip = (origin) => script(`const actor = canvas.tokens.get(args.f).actor; await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "F8B2 Grappled", img: "icons/svg/net.svg", statuses: ["grappled"], origin: args.o, disabled: false }]); return true;`, { f: foe.id, o: origin });
    const release = () => script(`const actor = canvas.tokens.get(args.f).actor; const ids = actor.effects.filter(e => /^F8B2/.test(e.name)).map(e => e.id); if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { f: foe.id });
    const aim = await script(`const a = canvas.tokens.get(args.a).actor, t = canvas.tokens.get(args.t).actor; return { ac: t.system.attributes.ac.value, bonus: 4 + a.system.attributes.prof };`, { a: ally.id, t: foe.id });
    const face = hitFace(aim.ac, aim.bonus);

    /** One attack of `who` on the Zombi; the advantage mode of its roll (1 advantage, -1 disadvantage, 0 none). */
    const attackMode = async (who, weapon) => {
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [face, face, 1, 1] });
      const used = await ctx.use({ tokenId: who.id, itemId: weapon._id, activityType: "attack", consume: false, targetTokenIds: [foe.id], confirmed: true }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(1500);
      await unrig(ctx);
      return (await lastAttack(ctx, since, null))?.mode ?? null;
    };
    const base = await attackMode(ally, allyWeapon);
    ctx.log(`Clerc's attack on the free Zombi: mode ${base}`);

    // Headlock.
    await grip(activityUuid);
    await pause(800);
    const held = await attackMode(ally, allyWeapon);
    ctx.expect(Number.isFinite(base) && Number.isFinite(held) && (held > base), `the ally has Advantage on the Zombi grappled by the Guerrier (${base} → ${held})`);
    const own = await attackMode(bearer, bearerWeapon);
    ctx.expect(own !== 1, `contrary: the Guerrier's own attack on its grip gets no Advantage from the feat (mode ${own})`);
    await release();
    await script(`await canvas.tokens.get(args.a).actor.items.get(args.i).delete(); return true;`, { a: bearer.id, i: itemId });
    await grip(activityUuid);
    await pause(800);
    const without = await attackMode(ally, allyWeapon);
    ctx.expect(without === base, `contrary: without the feat, the grip gives no Advantage (${base} → ${without})`);
    await release();

    // Sturdy Knot.
    const ropeId = await ctx.ensureItem(bearer, ROPE, { byUuid: true });
    const ropeDc = () => script(`const { escapableRestraintsOf } = await import("/modules/dnd5e-combat/scripts/adapter/effects/escape.mjs");
      const bearer = canvas.tokens.get(args.b).actor; const actor = canvas.tokens.get(args.a).actor;
      const rope = bearer.items.get(args.r);
      const effect = rope.effects.contents[0];
      if ( !effect ) return { error: "no effect on the rope" };
      const data = effect.toObject(); delete data._id; Object.assign(data, { origin: rope.uuid, disabled: false, transfer: false });
      const [created] = await actor.createEmbeddedDocuments("ActiveEffect", [data]);
      const found = escapableRestraintsOf(actor).find(r => r.effect.id === created.id);
      await created.delete();
      return { dc: found?.dc ?? null, prof: bearer.system.attributes.prof };`, { b: bearer.id, a: ally.id, r: ropeId });
    const lentAgain = await lend(ctx, bearer, HOF("hofStreetJustice"));
    const knot = await ropeDc();
    ctx.expect(knot?.dc === 15 + knot?.prof, `a Rope tied by the bearer: escape DC 15 + proficiency (${JSON.stringify(knot)})`);
    await script(`await canvas.tokens.get(args.a).actor.items.get(args.i).delete(); return true;`, { a: bearer.id, i: lentAgain.itemId });
    const plain = await ropeDc();
    ctx.expect(plain?.dc === 15, `contrary: without the feat the escape DC stays 15 (${JSON.stringify(plain)})`);
  }
};
