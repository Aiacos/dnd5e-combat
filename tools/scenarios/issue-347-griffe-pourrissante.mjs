/**
 * #347 (§650): Rotting Claw of the Undead Spirit (Player's Handbook, Summon Undead, putrid spirit). Its text makes Paralyzed conditional
 * on the target ALREADY having the Poisoned condition; it never applies Poisoned itself. The monster-text reader used to take the
 * sentence's condition ("If the target has the Poisoned condition") as an effect: every hit applied Poisoned AND Paralyzed.
 * Spell Arena: the Caster (NPC) borrows the Rotting Claw from the compendium actor.
 *  - a hit on a target that is not Poisoned: no Poisoned, no Paralyzed;
 *  - a hit on a Poisoned target: Paralyzed (and Poisoned stays, it was there before);
 *  - a miss on a Poisoned target is not tested (no effect on a miss, the common path).
 * Restores the positions, hit points, statuses and the lent item.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const CLAW = "Compendium.dnd-players-handbook.actors.Actor.phbmobUndeadSpir.Item.phbaoiRottingCla";

export default {
  name: "issue-347 — Rotting Claw: Paralyzed only on an already Poisoned target, never Poisoned (Spell Arena)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-players-handbook.actors") ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = ARENE_SORTS.grid;
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);
    const statuses = async () => (await script(`return [...(canvas.scene.tokens.get("${target.id}").actor.statuses ?? [])];`)) ?? [];
    const clear = async () => {
      for ( const s of ["poisoned", "paralyzed"] ) await ctx.removeStatusEffects(target, s).catch(() => {});
      await pause(400);
    };
    const homes = new Map();
    for ( const t of [caster, target] ) homes.set(t.id, await ctx.position(t));
    const hp0 = await ctx.hp(target);
    const lent = [];
    ctx.restore(async () => {
      for ( const t of [caster, target] ) { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: 0 }).catch(() => {}); }
      for ( const id of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: id }).catch(() => {});
      await clear();
      await ctx.setHp(target, hp0).catch(() => {});
    });

    const { data } = await ctx.call("get-compendium-entry", { uuid: CLAW });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    ((itemData.flags ??= {}).dnd5e ??= {}).sourceId = CLAW;
    const claw = (await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: CLAW } })).id;
    lent.push(claw);

    // What the engine reads from the item: the effect gated on Poisoned, no Poisoned trigger.
    const layer = await script(`const a = canvas.scene.tokens.get("${caster.id}").actor; const it = a.items.get("${claw}");
      const c = game.modules.get("dnd5e-combat").api.content.of(it); return { effectsIf: c?.entry?.effectsIf ?? null,
      statusTriggers: (c?.entry?.triggers ?? []).filter(t => (t.do ?? []).some(d => d.type === "status")) };`);
    ctx.expect(JSON.stringify(layer?.effectsIf) === JSON.stringify({ "target.hasStatus": "poisoned" }),
      `the item's effect is gated on a Poisoned target (${JSON.stringify(layer?.effectsIf)})`);
    ctx.expect((layer?.statusTriggers?.length ?? 1) === 0, `no status is applied by the text layer (${JSON.stringify(layer?.statusTriggers)})`);

    // The Target in contact with the Caster, two rows below their places.
    const start = { x: homes.get(caster.id).x, y: homes.get(caster.id).y + 2 * grid };
    await ctx.call("move-token", { tokenId: caster.id, x: start.x, y: start.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: target.id, x: start.x + grid, y: start.y, elevation: 0 });
    await ctx.setHp(target, 999);
    await clear();
    await pause(1000);

    // One hit (up to 12 tries); returns the target's statuses after the hit.
    async function hit(label) {
      for ( let i = 0; i < 12; i++ ) {
        const u = await ctx.use({ tokenId: caster.id, itemId: claw, activityType: "attack", targetTokenIds: [target.id], rollDamage: true });
        if ( !u?.used ) { ctx.expect(false, `${label}: the Rotting Claw is used`); return null; }
        const r = u.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
        await ctx.setHp(target, 999);
        if ( r?.targets?.find(t => t.name === target.name)?.hit ) { await pause(1500); return statuses(); }
      }
      ctx.expect(false, `${label}: the Rotting Claw hits (12 tries)`);
      return null;
    }

    // 1. A target that is not Poisoned: nothing.
    const healthy = await hit("not Poisoned");
    if ( healthy ) {
      ctx.expect(!healthy.includes("poisoned"), `not Poisoned before the hit: the hit does not apply Poisoned (${healthy.join(", ") || "none"})`);
      ctx.expect(!healthy.includes("paralyzed"), `not Poisoned before the hit: no Paralyzed either (${healthy.join(", ") || "none"})`);
    }
    await clear();

    // 2. A Poisoned target: Paralyzed.
    await ctx.call("set-status", { tokenId: target.id, statusId: "poisoned", active: true });
    await pause(600);
    ctx.expect((await statuses()).includes("poisoned"), "the Target is Poisoned before the hit");
    const sick = await hit("Poisoned");
    if ( sick ) ctx.expect(sick.includes("paralyzed"), `Poisoned before the hit: the hit applies Paralyzed (${sick.join(", ")})`);
  }
};
