/**
 * Summons spec (prive/specs/SUMMONS.md), how a summon ends and when it joins the combat, GM side, Arène de test. Spells lent from the
 * Player's Handbook; creatures placed by the summon activity (a test placement instead of dnd5e's clicks).
 *  1. Find Steed out of combat, then in a combat not started: the steed is not added (SUM-27).
 *  2. Its copy on another scene (created under another origin, then given the steed's), then Find Steed again: the old steed and its copy
 *     are both removed (SUM-91).
 *  3. The combat started: a new steed joins it right after the Paladin (SUM-27); at 0 Hit Points it disappears and its combat entry
 *     goes with it (SUM-92).
 *  4. Phantom Steed hurt by 1 point disappears (SUM-88); Unseen Servant at 0 Hit Points disappears (SUM-89).
 *  5. Summon Beast (concentration) with a world override giving it 10 minutes: its end time is now + 600 s, and it goes when the clock
 *     passes it (SUM-83).
 *  6. Summon Beast again: 150 ft from the Druide it stays, same disposition; the concentration ended, it is removed, never left
 *     hostile (SUM-94).
 *  7. Find Steed cast on a target (the Zombi) with a neighbour that takes the summon over (`dnd5e-combat.summonOnTargets`, a test taker):
 *     the taker succeeds — nothing is placed; the taker fails — dnd5e's own placement places the steed (SUM-18).
 * Fixed: initiative, content overrides. Restored: combat, overrides, positions, effects, concentration, summoned tokens (every scene).
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Places the creatures of an item's summon activity at the given points, without consuming anything (GM page). */
const PLACE = `
const token = canvas.scene.tokens.get(args.caster);
const item = token?.actor?.items.get(args.item);
const activity = item?.system.activities.find(a => a.type === "summon");
if ( !activity ) return { error: "no summon activity" };
await activity.use({ consume: false, create: { summons: false }, "dnd5e-combat": { confirmed: true, autoReact: "none", placeSummons: false } },
  { configure: false });
activity.getPlacement = async () => args.points.map(p => ({ x: p.x, y: p.y, elevation: 0, rotation: 0 }));
try {
  const created = await activity.placeSummons({ profile: activity.profiles[0]?._id });
  return { tokens: (created ?? []).map(t => ({ id: t.id, name: t.name, disposition: t.disposition })) };
} finally { delete activity.getPlacement; }`;

/** Every token whose actor was summoned by the item `origin`, on every scene. */
/** GM page: Find Steed used on the Zombi, a test taker answering `args.ok`; dnd5e's placement given a fixed point. */
const HANDOVER = `
const caster = canvas.scene.tokens.get(args.caster);
const activity = caster.actor.items.get(args.item).system.activities.find(a => a.type === "summon");
const proto = Object.getPrototypeOf(activity);
const own = Object.prototype.hasOwnProperty.call(proto, "getPlacement") ? proto.getPlacement : undefined;
proto.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }];
let asked = 0;
const hook = Hooks.on("dnd5e-combat.summonOnTargets", takers => takers.push(async () => { asked++; return args.ok; }));
canvas.tokens.get(args.target)?.setTarget(true, { releaseOthers: true });
try {
  await activity.use({ consume: false, "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false });
  await new Promise(r => setTimeout(r, 2500));
} finally {
  Hooks.off("dnd5e-combat.summonOnTargets", hook);
  if ( own ) proto.getPlacement = own; else delete proto.getPlacement;
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
}
return { asked };`;

const BY_ORIGIN = `return game.scenes.contents.flatMap(s => s.tokens.filter(t => t.actor?.getFlag("dnd5e", "summon.origin") === args.origin)
  .map(t => ({ id: t.id, scene: s.id, disposition: t.disposition, expiresAt: t.getFlag("dnd5e-combat", "expiresAt") ?? null })));`;

export default {
  name: "summons spec — ends of a summon: joining the combat, replaced steed, at 0 HP, hurt, own duration, distance, concentration (SUM-27, 83, 88, 89, 91, 92, 94)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Paladin", "Magicien", "Druide", "Zombi"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [paladin, mage, druid, zombi] = await Promise.all(names.map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 })).result;
    const grid = await ctx.gridSize();
    const effects0 = new Map();
    for ( const t of [paladin, mage, druid] ) effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    const origins = [];
    const overrides = new Map();
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      for ( const [identifier, before] of overrides ) await ctx.engine("overrideContent", { identifier, entry: before }).catch(() => {});
      await gm(`for ( const id of args.ids ) { const a = canvas.scene.tokens.get(id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); }
        return true;`, { ids: [paladin.id, mage.id, druid.id] }).catch(() => {});
      await pause(1500);
      for ( const origin of origins ) {
        for ( const t of (await gm(BY_ORIGIN, { origin }).catch(() => [])) ?? [] ) {
          await gm(`await game.scenes.get(args.scene)?.tokens.get(args.id)?.delete(); return true;`, t).catch(() => {});
        }
      }
      for ( const t of [paladin, mage, druid] ) {
        const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
        for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { documentType: "Actor", id: data.actorId, effectId: e._id ?? e.id }).catch(() => {});
        }
      }
    });
    const override = async (identifier, entry) => {
      const { before } = await ctx.engine("overrideContent", { identifier, entry });
      if ( !overrides.has(identifier) ) overrides.set(identifier, before);
      await pause(500);
    };
    const lend = async (t, id) => {
      const itemId = await ctx.ensureItem(t, PHB + id);
      origins.push(await gm(`return canvas.scene.tokens.get(args.t).actor.items.get(args.i).uuid;`, { t: t.id, i: itemId }));
      return itemId;
    };
    const steed = await lend(paladin, "phbsplFindSteed0");
    const phantom = await lend(mage, "phbsplPhantomSte");
    const servant = await lend(mage, "phbsplUnseenServ");
    const beast = await lend(druid, "phbsplSummonBeas");
    const [steedOrigin, , , beastOrigin] = origins;
    const place = async (caster, item, dx, dy) => {
      const at = await ctx.position(caster);
      const r = await gm(PLACE, { caster: caster.id, item, points: [{ x: at.x + (dx * grid), y: at.y + (dy * grid) }] });
      await pause(2500);
      if ( r?.error ) ctx.log(`placement: ${r.error}`);
      return r?.tokens?.[0] ?? null;
    };
    const live = async id => (await ctx.liveTokens()).some(t => t.id === id);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const entryOf = async id => (await state()).combatants?.find(c => c.tokenId === id) ?? null;

    // 1. SUM-27: a combat that has not started does not take the steed.
    await ctx.startCombat([paladin, zombi]);
    await gm(`const c = game.combats.get(args.id); if ( c.started ) await c.update({ round: 0, turn: null }); return c.started;`, { id: ctx.ownCombat });
    const notStarted = await gm(`return game.combats.get(args.id).started;`, { id: ctx.ownCombat });
    const first = await place(paladin, steed, 1, 0);
    if ( !ctx.expect(!!first, `Find Steed places a steed (${first?.name ?? "nothing"})`) ) return;
    ctx.expect(!notStarted && !(await entryOf(first.id)), `SUM-27: a combat not started (started: ${notStarted}) does not take the steed`);

    // 2. SUM-91: a copy on another scene, then Find Steed again — both old ones go.
    const other = await gm(`const s = game.scenes.find(x => x.id !== canvas.scene.id && x.name === "Arène des refus") ?? game.scenes.find(x => x.id !== canvas.scene.id);
      return s ? { id: s.id, name: s.name } : null;`);
    let copy = null;
    if ( ctx.expect(!!other, `another scene for the copy (${other?.name ?? "none"})`) ) {
      // Created under another origin (so that the copy itself replaces nothing), then given the steed's origin back.
      copy = await gm(`const t = canvas.scene.tokens.get(args.id).toObject(); delete t._id; t.x = 0; t.y = 0;
        t.actorLink = false;
        t.delta = foundry.utils.mergeObject(t.delta ?? {}, { flags: { dnd5e: { summon: { origin: "Compendium.none.none.Item.none" } } } });
        const [c] = await game.scenes.get(args.scene).createEmbeddedDocuments("Token", [t]);
        await new Promise(r => setTimeout(r, 1000));
        await c?.update({ "delta.flags.dnd5e.summon.origin": args.origin });
        return c?.actor?.getFlag("dnd5e", "summon.origin") === args.origin ? c.id : null;`, { id: first.id, scene: other.id, origin: steedOrigin });
      await pause(1500);
      ctx.expect(!!copy && (await live(first.id)), `the copy is on ${other.name} and the first steed is still here`);
    }
    const second = await place(paladin, steed, 1, 1);
    const steeds = ((await gm(BY_ORIGIN, { origin: steedOrigin })) ?? []).map(t => t.id);
    ctx.expect(!!second && !steeds.includes(first.id) && !(copy && steeds.includes(copy)) && steeds.includes(second.id),
      `SUM-91: Find Steed again removes the previous steed here and its copy on the other scene (left: ${steeds.join(", ")})`);

    // 3. SUM-27, SUM-92: in a started combat the steed joins after the Paladin; at 0 HP it goes with its combat entry.
    await gm(`await game.combats.get(args.id).startCombat(); return true;`, { id: ctx.ownCombat });
    await pause(1500);
    const mine = await entryOf(paladin.id);
    await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: mine.id, value: 15 });
    await pause(800);
    const third = await place(paladin, steed, 2, 0);
    const joined = third ? await entryOf(third.id) : null;
    ctx.expect(!!joined && Number.isFinite(joined.initiative) && (joined.initiative < 15) && (joined.initiative > 14),
      `SUM-27: in a started combat the steed joins right after the Paladin (initiative ${joined?.initiative ?? "none"})`);
    if ( third ) {
      await ctx.engine("hurt", { tokenId: third.id, amount: 999, type: "force" });
      await pause(3000);
      ctx.expect(!(await live(third.id)) && !(await entryOf(third.id)), "SUM-92: the steed at 0 HP disappears and its combat entry goes with it");
    }
    await ctx.call("end-combat", { combatId: ctx.ownCombat });
    ctx.ownCombat = null;
    await pause(1500);

    // 4. SUM-88: Phantom Steed hurt by 1 point disappears. SUM-89: Unseen Servant at 0 HP disappears.
    const ghost = await place(mage, phantom, 1, 0);
    if ( ctx.expect(!!ghost, `Phantom Steed places its steed (${ghost?.name ?? "nothing"})`) ) {
      await ctx.engine("hurt", { tokenId: ghost.id, amount: 1, type: "slashing" });
      await pause(3000);
      ctx.expect(!(await live(ghost.id)), "SUM-88: Phantom Steed disappears as soon as it takes 1 damage");
    }
    const helper = await place(mage, servant, 0, 1);
    if ( ctx.expect(!!helper, `Unseen Servant places the servant (${helper?.name ?? "nothing"})`) ) {
      await ctx.engine("hurt", { tokenId: helper.id, amount: 999, type: "force" });
      await pause(3000);
      ctx.expect(!(await live(helper.id)), "SUM-89: Unseen Servant at 0 HP disappears");
    }

    // 5. SUM-83: an own duration given by the item's content, whatever the spell (Summon Beast is a concentration spell).
    await override("summon-beast", { summon: { initiative: "after", lasts: { value: 10, units: "minute" } } });
    const now = await gm(`return game.time.worldTime;`);
    const timed = await place(druid, beast, 1, 0);
    if ( ctx.expect(!!timed, `Summon Beast places the beast (${timed?.name ?? "nothing"})`) ) {
      const at = ((await gm(BY_ORIGIN, { origin: beastOrigin })) ?? []).find(t => t.id === timed.id)?.expiresAt;
      ctx.expect(at === now + 600, `SUM-83: the beast's end time is the content's 10 minutes (${at} − ${now} = ${at - now} s)`);
      await ctx.engine("advanceTime", { seconds: 601 });
      await pause(3000);
      ctx.expect(!(await live(timed.id)), "SUM-83: past its end time, the beast is dismissed");
    }
    await ctx.engine("overrideContent", { identifier: "summon-beast", entry: overrides.get("summon-beast") });
    await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: druid.id });
    await pause(1500);

    // 6. SUM-94: far from the Druide it stays and keeps its side; the concentration ended, it is removed, not turned hostile.
    const far = await place(druid, beast, 0, 1);
    if ( ctx.expect(!!far, `Summon Beast again (${far?.name ?? "nothing"})`) ) {
      // Raised rather than moved aside: the scene is not 150 ft wide everywhere (distances are measured in three dimensions).
      const fp = await ctx.position(far);
      await ctx.call("move-token", { tokenId: far.id, x: fp.x, y: fp.y, elevation: 150 });
      await pause(2500);
      const after = ((await gm(BY_ORIGIN, { origin: beastOrigin })) ?? []).find(t => t.id === far.id);
      ctx.expect(!!after && (after.disposition === far.disposition), `SUM-94: 150 ft from the Druide the beast stays, same disposition (${far.disposition} → ${after?.disposition})`);
      const conc = await gm(`return Array.from(canvas.scene.tokens.get(args.id)?.actor?.concentration?.effects ?? []).map(e => e.name);`, { id: druid.id });
      ctx.log(`Druide concentration: ${conc.join(", ") || "none"}`);
      await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: druid.id });
      await pause(3000);
      ctx.expect(conc.length > 0 && !(await live(far.id)), "SUM-94: the concentration ended, the beast is removed — not left on the scene, hostile or not");
    }
    // 7. SUM-18: a neighbour's take-over of a summon cast on a target; if it fails, dnd5e's placement.
    const pal = await ctx.position(paladin);
    const ids = async () => ((await gm(BY_ORIGIN, { origin: steedOrigin })) ?? []).map(t => t.id).sort().join(",");
    const n0 = await ids();
    const taken = await gm(HANDOVER, { caster: paladin.id, item: steed, target: zombi.id, ok: true, x: pal.x + grid, y: pal.y });
    const n1 = await ids();
    ctx.expect((taken?.asked === 1) && (n1 === n0), `SUM-18 contrary: the taker succeeds — dnd5e places nothing (asked ${taken?.asked}, steeds [${n0}] → [${n1}])`);
    const failed = await gm(HANDOVER, { caster: paladin.id, item: steed, target: zombi.id, ok: false, x: pal.x + grid, y: pal.y });
    const n2 = await ids();
    ctx.expect((failed?.asked === 1) && !!n2 && (n2 !== n1), `SUM-18: the taker fails — dnd5e's own placement places the steed (asked ${failed?.asked}, steeds [${n1}] → [${n2}])`);
    // The hand-made copy of step 2 (an unlinked token whose delta holds only a flag) fails dnd5e's data preparation on the GM's
    // client: that error is the scenario's own, not the engine's, and is left out by the copy's token id.
    const errors = (await ctx.clientErrors()).filter(e => !(copy && String(e.message ?? e.text).includes(`Token.${copy}.`)));
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
