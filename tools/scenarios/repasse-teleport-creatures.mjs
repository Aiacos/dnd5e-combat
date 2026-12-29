/**
 * §461 (ATLAS "movement" triage): the creatures' self-teleport, read from their text (`monsterSelfTeleport`) — the distance
 * is the activity's range, or the one the text gives when the activity has none. Spell arena: the Caster (NPC) receives the
 * ability lent from the compendium sheet.
 *  - Blink Dog's Teleport (Monster Manual, activity range 40 ft): 7 cells accepted; 10 cells refused (too far);
 *    the Target's cell refused (occupied);
 *  - Teleporting Lash of the Lesser Star Spawn Emissary (Ravenloft, range "self", "up to 30 feet" in the text): 6 cells accepted,
 *    8 refused.
 * The path is the player's click (`teleportTo`: `dnd5e.teleport` validation, then "blink"); only the core's interactive
 * planning is not played.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const BLINK_DOG = "Compendium.dnd-monster-manual.actors.Actor.mmBlinkDog000000.Item.mmTeleport000000";
const LASH = "Compendium.dnd-ravenloft-horrors-within.actors.Actor.rhwLesserStarSpa.Item.jL8ftBCKdxnfF6OL";

export default {
  name: "repasse-teleport — téléportation de soi des créatures à la portée de leur action (Arène des sorts)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-monster-manual.actors") ) { ctx.log("Monster Manual missing: not applicable"); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = ARENE_SORTS.grid;
    const home = await ctx.position(caster);
    const lent = [];
    const lend = async uuid => {
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      ((itemData.flags ??= {}).dnd5e ??= {}).sourceId = uuid;
      const r = await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      lent.push(r.id);
      return r.id;
    };
    ctx.restore(async () => {
      await ctx.call("move-token", { tokenId: caster.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      for ( const id of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: id }).catch(() => {});
    });
    // Start two rows below the Target: the row is free toward the east.
    const start = { x: home.x, y: home.y + 2 * grid };
    const jump = async (itemId, cells, label) => {
      const from = await ctx.position(caster);
      const to = { x: from.x + cells * grid, y: from.y };
      const r = await ctx.engine("teleport", { tokenId: caster.id, itemId, ...to }).catch(err => ({ error: err.message }));
      await pause(1500);
      const at = await ctx.position(caster);
      const arrived = (at.x === to.x) && (at.y === to.y);
      if ( r?.error ) ctx.log(`${label}: ${r.error}`);
      return { accepted: !!r?.accepted, arrived, still: (at.x === from.x) && (at.y === from.y), error: r?.error ?? null };
    };

    // Blink Dog: activity range 40 ft.
    const dog = await lend(BLINK_DOG);
    await ctx.call("move-token", { tokenId: caster.id, x: start.x, y: start.y, elevation: 0 });
    await pause(800);
    const near = await jump(dog, 7, "7 squares");
    ctx.expect(!near.error, "the Téléportation of the Chien clignotant is recognised as self teleport (range of the activity)");
    ctx.expect(near.accepted && near.arrived, "7 squares (35 ft, range 40 ft): teleported");
    const far = await jump(dog, 10, "10 squares");
    ctx.expect(!far.accepted && far.still, "10 squares (50 ft, range 40 ft): refused, stays in place");
    const t = await ctx.position(target);
    const busy = await ctx.engine("teleport", { tokenId: caster.id, itemId: dog, x: t.x, y: t.y }).catch(err => ({ error: err.message }));
    await pause(1000);
    const after = await ctx.position(caster);
    ctx.expect(!busy?.accepted && !((after.x === t.x) && (after.y === t.y)), "the Cible's square: refused (occupied)");

    // Lesser Star Spawn Emissary: range "self", 30 ft in the text.
    if ( !packs.includes("dnd-ravenloft-horrors-within.actors") ) { ctx.log("Ravenloft missing: Fouet téléporteur not played"); return; }
    const lash = await lend(LASH);
    await ctx.call("move-token", { tokenId: caster.id, x: start.x, y: start.y, elevation: 0 });
    await pause(800);
    const ok = await jump(lash, 6, "6 squares");
    ctx.expect(!ok.error, "the Fouet téléporteur is recognised (distance read from the text)");
    ctx.expect(ok.accepted && ok.arrived, "6 squares (30 ft): teleported");
    const tooFar = await jump(lash, 8, "8 squares");
    ctx.expect(!tooFar.accepted && tooFar.still, "8 squares (40 ft, limit 30 ft): refused, stays in place");
  }
};
