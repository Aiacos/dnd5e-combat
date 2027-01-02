/**
 * §18.21 — complete Swallow / Engulf. `dnd-6` (Zombie, Fighter) or `ravenloft` (Zombie, Bramo): Monster Manual abilities
 * lent to the Zombie, a player character as target (it receives the basic Escape action in combat).
 *  1. Gelatinous Cube's Engulf: the action used, the Zombie walks through the PC's cell → a save card
 *     for it; failed: engulfed (in the Zombie's space); succeeded: it is not in the Zombie's space.
 *  2. Engulfed: Escape (basic action) → Athletics check against the cube's DC; succeeded: free, out of the Zombie, standing.
 *  3. Behir's Swallow on the PC who is NOT grappled by the Zombie: failed save, but the effect is refused.
 *  4. Blob of Annihilation's Engulf: engulfed, then at the end of its turn, a repeated save; succeeded → out.
 * Dice: every outcome this scenario reads is forced through `api.mcp.rigD20` (Core#26) on the try it needs it — the cube's save succeeds
 * on the first try (20) then fails (1), the escape check succeeds (20), the Behir and Blob saves fail (1), the Blob's repeated save
 * succeeds (20). The tries stay as a fallback (20 at most): a die rolled before the expected one leaves the next one to chance.
 */
const CUBE = "Compendium.dnd-monster-manual.actors.Actor.mmGelatinousCube";
const BEHIR = "Compendium.dnd-monster-manual.actors.Actor.mmBehir000000000";
const BLOB = "Compendium.dnd-monster-manual.actors.Actor.mmBlobOfAnnihila";
const MODULE_ID = "dnd5e-combat";
const sleep = ms => new Promise(r => setTimeout(r, ms));
/** The next d20 rolled on the GM client shows `face` (put back after one die or 20 s). */
const rig = (ctx, face) => ctx.engine("rigD20", { face, count: 1, ms: 20000 }).catch(() => null);

export default {
  name: "engloutir — en marchant, s'échapper, cible non agrippée, sauvegarde répétée",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const pcName = ["Guerrier", "Bramo"].find(n => tokens.some(t => t.name === n));
    if ( !pcName || !tokens.some(t => t.name === "Zombi") ) { ctx.log("Zombi or character (Guerrier, Bramo) missing: not applicable"); return; }
    const zombi = await ctx.token("Zombi");
    const pc = await ctx.token(pcName);
    const grid = await ctx.gridSize();
    for ( const t of [zombi, pc] ) {
      const hp = await ctx.hp(t);
      ctx.restore(() => ctx.setHp(t, hp));
      for ( const s of ["prone", "restrained", "blinded", "grappled", "suffocation"] ) ctx.restore(() => ctx.removeStatusEffects(t, s));
    }
    // Enough HP to survive Engulf: at 13 HP, a roll of 13 put him at 0, Prone, and "escapes: standing"
    // failed on a die roll (seen on 2026-09-28). +30 max HP for the scenario's duration.
    const { data: pcTok } = await ctx.call("get-scene-object", { type: "Token", objectId: pc.id });
    if ( pcTok.actorLink ) {
      const bonus0 = (await ctx.call("get-actor", { actorId: pc.actorId })).system?.attributes?.hp?.bonuses?.overall ?? "";
      await ctx.call("update-actor", { actorId: pc.actorId, actorData: { "system.attributes.hp.bonuses.overall": "30" } });
      ctx.restore(() => ctx.call("update-actor", { actorId: pc.actorId, actorData: { "system.attributes.hp.bonuses.overall": bonus0 } }).catch(() => {}));
      await ctx.setHp(pc, (await ctx.hp(pc)) + 30);
    }
    const { data: zTok } = await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id });
    const lend = async (uuid, identifier) => {
      const { data: source } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = source.items.find(i => i.system?.identifier === identifier);
      const up = await ctx.call("upsert-actor-item", { actorId: zTok.actorId, itemData, match: { path: "system.identifier", value: identifier } });
      const itemId = up.itemId ?? up.id ?? up.item?._id ?? (await ctx.itemId(zombi.id, identifier));
      // Removing it from the base actor is not enough: once the engine has touched the item through the token, the delta keeps a
      // copy (same id) — which would keep Engulf on the Zombie for the rest of the scenario.
      const remove = async () => {
        await ctx.call("remove-embedded-item", { documentType: "Actor", id: zTok.actorId, itemId }).catch(() => {});
        await ctx.call("remove-embedded-item", { uuid: `Scene.${(await ctx.scene()).sceneId}.Token.${zombi.id}.Actor.${zTok.actorId}`, itemId }).catch(() => {});
      };
      ctx.restore(remove);
      return { itemId, remove, activities: Object.fromEntries(Object.entries(itemData.system.activities).map(([id, a]) => [a.type, id])) };
    };
    const swallowedEffect = async () => (await ctx.effects(pc)).find(e => !e.disabled && (e.statuses ?? []).some(s => ["coverTotal"].includes(s))) ?? null;
    const statuses = async () => new Set((await ctx.effects(pc)).filter(e => !e.disabled).flatMap(e => e.statuses ?? []));
    const inside = async () => {
      const z = await ctx.position(zombi), p = await ctx.position(pc);
      return (p.x >= z.x) && (p.x < z.x + grid) && (p.y >= z.y) && (p.y < z.y + grid);
    };
    const free = async () => {
      for ( const s of ["prone", "restrained", "blinded", "suffocation"] ) await ctx.removeStatusEffects(pc, s);
      const e = await swallowedEffect();
      if ( e ) await ctx.call("remove-embedded-effect", (await ctx.call("get-scene-object", { type: "Token", objectId: pc.id })).data.actorLink
        ? { documentType: "Actor", id: pc.actorId, effectId: e._id } : { uuid: `Scene.${(await ctx.scene()).sceneId}.Token.${pc.id}.Actor.${pc.actorId}`, effectId: e._id }).catch(() => {});
      await sleep(600);
    };

    await ctx.startCombat([zombi, pc]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const combat = await state();
    for ( const [token, value] of [[zombi, 20], [pc, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === token.id).id, value, combatId: ctx.ownCombat });
    }
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const turnOf = async token => { for ( let i = 0; (i < 3) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await sleep(1200); } return (await current()) === token.id; };
    const cards = async (since, event) => (await ctx.messagesSince(since)).filter(m => m.flags?.[MODULE_ID]?.areaTick?.event === event);

    // 1. Engulfing while moving.
    const cube = await lend(CUBE, "engulf");
    if ( !ctx.expect(await turnOf(zombi), "Zombi's turn") ) return;
    const at = await ctx.position(zombi);
    // A line of four cells where only the PC will be (the `dnd-6` scene has other creatures: the Bandit was in the way).
    const others = (await ctx.call("list-scene-objects", { types: ["Token"] })).objects.Token.filter(t => ![zombi.id, pc.id].includes(t.id));
    const occupied = (x, y) => others.some(t => (x < t.x + (t.width ?? 1) * grid) && (x + grid > t.x) && (y < t.y + (t.height ?? 1) * grid) && (y + grid > t.y));
    const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => [1, 2, 3, 4].every(k => !occupied(at.x + k * dx * grid, at.y + k * dy * grid))) ?? [1, 0];
    const cell = k => ({ x: at.x + k * dir[0] * grid, y: at.y + k * dir[1] * grid });
    let engulfed = false;
    for ( let i = 0; (i < 15) && !engulfed; i++ ) {
      await free();
      await ctx.call("move-token", { tokenId: pc.id, ...cell(2), elevation: at.elevation });
      await ctx.call("move-token", { tokenId: zombi.id, x: at.x, y: at.y, elevation: at.elevation });
      await sleep(600);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: zombi.id, itemId: cube.itemId, activityId: cube.activities.save, targetTokenIds: [] });
      await ctx.settle(used.usageMessageId).catch(() => null);
      // First try: the save succeeds (the « not engulfed » branch); then it fails (the « engulfed » branch).
      await rig(ctx, i === 0 ? 20 : 1);
      // `move-token` (displace): the engulfing follows the path, whatever the mode. A `walk` step by writing x/y
      // crashes in the core on Restored Keep ("setting 'last'", token.mjs:3831: all the intermediate points).
      await ctx.call("move-token", { tokenId: zombi.id, ...cell(4), elevation: at.elevation });
      await sleep(2500);
      const card = (await cards(since, "engulf"))[0];
      if ( i === 0 ) ctx.expect(!!card, "the Zombi crosses the PC's square: a save card for them");
      if ( !card ) break;
      const r = await ctx.settle(card.id).catch(() => null);
      const t = r?.targets?.find(x => x.token?.endsWith(pc.id));
      await sleep(1500);
      if ( t?.save?.success === false ) {
        engulfed = true;
        const eff = await swallowedEffect(), z = await ctx.position(zombi), q = await ctx.position(pc);
        ctx.expect(!!eff && (await inside()), `failed save (${t.save.total}): swallowed, in the Zombi's space (effect ${eff?.name ?? "none"}; Zombi ${z.x},${z.y}; ${pcName} ${q.x},${q.y})`);
      } else if ( t?.save?.success === true && (i === 0) ) {
        ctx.expect(!(await swallowedEffect()) && !(await inside()), `successful save (${t.save.total}): not swallowed, not in the Zombi's space`);
      }
    }
    if ( !ctx.expect(engulfed, "swallowed at least once") ) return;

    // 2. Escape, on the PC's turn.
    if ( !ctx.expect(await turnOf(pc), `${pcName}'s turn`) ) return;
    const actor = await ctx.call("get-actor", { actorId: pc.actorId });
    const escape = (actor.items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === "escape");
    if ( ctx.expect(!!escape, `${pcName} has the S'échapper base action`) ) {
      let out = false;
      for ( let i = 0; (i < 20) && !out; i++ ) {
        await rig(ctx, 20);
        const used = await ctx.use({ tokenId: pc.id, itemId: escape._id });
        await ctx.settle(used.usageMessageId).catch(() => null);
        await sleep(2000);
        out = !(await swallowedEffect());
      }
      ctx.expect(out && !(await inside()) && !(await statuses()).has("prone"), "escapes: free, out of the Zombi, standing");
    }
    await cube.remove();
    await sleep(800);

    // 3. Behir's Swallow on a target that is not grappled by the Zombie.
    await free();
    await ctx.call("move-token", { tokenId: pc.id, x: (await ctx.position(zombi)).x + grid, y: (await ctx.position(zombi)).y });
    const behir = await lend(BEHIR, "swallow");
    let refused = false;
    for ( let i = 0; (i < 20) && !refused; i++ ) {
      await rig(ctx, 1);
      const used = await ctx.use({ tokenId: zombi.id, itemId: behir.itemId, activityId: "YorssyWMumAsvzx3", targetTokenIds: [pc.id],
        usageConfig: { [MODULE_ID]: { legendary: "never" } } });
      const r = await ctx.settle(used.usageMessageId).catch(() => null);
      await sleep(1500);
      if ( r?.targets?.[0]?.save?.success === false ) refused = !(await swallowedEffect());
    }
    ctx.expect(refused, "Avalement of the Béhir, target not grappled: failed save, but not swallowed");
    await behir.remove();
    await sleep(800);

    // 4. Blob: repeated save at the end of the engulfed creature's turn.
    await free();
    const blob = await lend(BLOB, "engulf");
    let held = false;
    for ( let i = 0; (i < 20) && !held; i++ ) {
      await rig(ctx, 1);
      const used = await ctx.use({ tokenId: zombi.id, itemId: blob.itemId, activityId: blob.activities.save, targetTokenIds: [pc.id] });
      await ctx.settle(used.usageMessageId).catch(() => null);
      await sleep(1500);
      held = !!(await swallowedEffect());
    }
    if ( !ctx.expect(held, "Blob: swallowed") ) return;
    if ( !ctx.expect(await turnOf(pc), `${pcName}'s turn`) ) return;
    const since = await ctx.lastMessageId();
    // The repeated save succeeds: the « out of the Blob » branch.
    await rig(ctx, 20);
    await ctx.nextTurn(); await sleep(3000);
    const resave = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.resave);
    if ( ctx.expect(!!resave, `end of ${pcName}'s turn: save repeated`) ) {
      const r = await ctx.settle(resave.id).catch(() => null);
      const saved = r?.targets?.[0]?.save?.success;
      await sleep(1500);
      if ( saved === true ) ctx.expect(!(await swallowedEffect()) && !(await inside()), "succeeded: out of the Blob");
      else ctx.expect(!!(await swallowedEffect()), `failed (${r?.targets?.[0]?.save?.total}): still swallowed`);
    }
  }
};
