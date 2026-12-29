/**
 * §462 (ATLAS "movement" triage): self-teleport whose area hits the space LEFT, read from the creature text
 * (`teleport.area: "left"`). Spell arena: the Caster (NPC) receives the Lich's Deathly Teleport (Monster Manual: necrotic damage
 * within 3 m of the space left, activity range 60 ft). The Target is 1 cell away (inside the area), the neighboring Target 4 cells
 * away (outside).
 *  - using it outright places a fixed (non-attached) Emanation around the Caster, with no placement by mouse;
 *  - the Target takes damage, neither the neighboring Target nor the Caster does;
 *  - the Caster then teleports 4 cells (accepted), the area stays where it was; 14 cells (70 ft) refused.
 * The interactive aiming of the teleport is switched off for the scenario (setting `teleportPlanning`): the jump goes
 * through `teleportTo`, the same path as the player's click.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MODULE_ID = "dnd5e-combat";
const DEATHLY = "Compendium.dnd-monster-manual.actors.Actor.mmLich0000000000.Item.43ZbhFhGR7uIY1j6";

export default {
  name: "repasse-teleport-depart — téléportation avec zone sur l'espace quitté : Téléportation mortelle (Arène des sorts)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible", "Cible voisine"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-monster-manual.actors") ) { ctx.log("Monster Manual missing: not applicable"); return; }
    const [caster, near, far] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = ARENE_SORTS.grid;
    const homes = new Map();
    for ( const t of [caster, near, far] ) homes.set(t.id, await ctx.position(t));
    const casterHp = await ctx.hp(caster);
    const planning = await ctx.call("get-setting", { namespace: MODULE_ID, key: "teleportPlanning" }).then(r => r?.value ?? r).catch(() => true);
    await ctx.call("set-setting", { namespace: MODULE_ID, key: "teleportPlanning", value: false });
    const lent = [];
    const regions = [];
    ctx.restore(async () => {
      await ctx.call("set-setting", { namespace: MODULE_ID, key: "teleportPlanning", value: planning !== false }).catch(() => {});
      for ( const id of regions.splice(0) ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      for ( const t of [caster, near, far] ) { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: 0 }).catch(() => {}); }
      for ( const id of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: id }).catch(() => {});
      await ctx.setHp(caster, casterHp).catch(() => {});
      for ( const t of [near, far] ) await ctx.setHp(t, 999).catch(() => {});
    });

    const { data } = await ctx.call("get-compendium-entry", { uuid: DEATHLY });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    ((itemData.flags ??= {}).dnd5e ??= {}).sourceId = DEATHLY;
    const item = (await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: DEATHLY } })).id;
    lent.push(item);

    // Two rows below the Target: the Caster, the Target 1 cell away, the neighboring Target 4 cells away.
    const start = { x: homes.get(caster.id).x, y: homes.get(caster.id).y + 2 * grid };
    await ctx.call("move-token", { tokenId: caster.id, x: start.x, y: start.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: near.id, x: start.x + grid, y: start.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: far.id, x: start.x + 4 * grid, y: start.y, elevation: 0 });
    for ( const t of [near, far] ) await ctx.setHp(t, 999);
    await pause(1000);

    const used = await ctx.engine("use", { tokenId: caster.id, itemId: item, activityType: "damage" });
    regions.push(...(used.regions ?? []).map(r => r.id));
    ctx.expect(!used.dialog?.templateBox, "no « Placer le gabarit » button: the area is placed automatically");
    const region = used.regions?.[0] ?? null;
    ctx.expect(region?.shapes?.[0] === "emanation", `an emanation is placed around the Lanceur (${region?.shapes?.join(", ") ?? "no area"})`);
    ctx.expect(region && !region.attachedTo, "the area is not attached to the Lanceur (it stays on the space left)");
    if ( used.messageId ) await ctx.settle(used.messageId, { timeoutMs: 45000 }).catch(() => null);
    await pause(2500);
    const nearHp = await ctx.hp(near);
    ctx.expect(nearHp < 999, `the Cible, 1 square away, takes damage (${999 - nearHp})`);
    ctx.expect(await ctx.hp(far) === 999, "the neighbouring Cible, 4 squares away, is not hit");
    ctx.expect(await ctx.hp(caster) === casterHp, "the Lanceur does not take its own area");

    const go = { x: start.x, y: start.y + 4 * grid };
    const r = await ctx.engine("teleport", { tokenId: caster.id, itemId: item, ...go }).catch(err => ({ error: err.message }));
    await pause(1500);
    const at = await ctx.position(caster);
    ctx.expect(!r?.error, `the Téléportation mortelle is recognised as self teleport${r?.error ? ` (${r.error})` : ""}`);
    ctx.expect(r?.accepted && (at.x === go.x) && (at.y === go.y), "4 squares (20 ft, range 60 ft): teleported");
    const tooFar = await ctx.engine("teleport", { tokenId: caster.id, itemId: item, x: go.x + 14 * grid, y: go.y }).catch(err => ({ error: err.message }));
    await pause(1000);
    const still = await ctx.position(caster);
    ctx.expect(!tooFar?.accepted && (still.x === go.x), "14 squares (70 ft, range 60 ft): refused, stays in place");
  }
};
