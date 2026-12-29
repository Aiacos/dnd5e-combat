/**
 * §464 ("movement" sort of the ATLAS): self-teleportation offered once the attack is judged, hit or miss (`teleport.after:
 * "attack"`, read in the text). Spell arena: the Caster (NPC) receives the Yugoloth Spirit's Claws (Player's Handbook,
 * Fiendish Spirit summon: "immediately after the attack hits or misses, the spirit can teleport up to 30 feet").
 *  - the attack's use does not teleport (no aiming at use);
 *  - the attack judged, the teleport aiming opens for the Caster;
 *  - a click on a cell 5 cells away (25 ft) teleports it there.
 * This is the player's gesture: engine aiming, click (`teleportPick`), `dnd5e.teleport` validation.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const CLAWS = "Compendium.dnd-players-handbook.actors.Actor.phbfisYugolothSp.Item.phbaoiClawsYugol";

export default {
  name: "repasse-teleport-apres-attaque — Griffes de l'Esprit yugoloth : téléportation offerte après l'attaque (Arène des sorts)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Cible"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-players-handbook.actors") ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = ARENE_SORTS.grid;
    const homes = new Map();
    for ( const t of [caster, target] ) homes.set(t.id, await ctx.position(t));
    const lent = [];
    ctx.restore(async () => {
      for ( const t of [caster, target] ) { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: 0 }).catch(() => {}); }
      for ( const id of lent.splice(0) ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: id }).catch(() => {});
      await ctx.setHp(target, 999).catch(() => {});
    });

    const { data } = await ctx.call("get-compendium-entry", { uuid: CLAWS });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    ((itemData.flags ??= {}).dnd5e ??= {}).sourceId = CLAWS;
    const claws = (await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: CLAWS } })).id;
    lent.push(claws);

    // Two rows below their place: the Target in contact with the Caster.
    const start = { x: homes.get(caster.id).x, y: homes.get(caster.id).y + 2 * grid };
    await ctx.call("move-token", { tokenId: caster.id, x: start.x, y: start.y, elevation: 0 });
    await ctx.call("move-token", { tokenId: target.id, x: start.x + grid, y: start.y, elevation: 0 });
    await ctx.setHp(target, 999);
    await pause(1000);

    const u = await ctx.use({ tokenId: caster.id, itemId: claws, activityType: "attack", targetTokenIds: [target.id], rollDamage: true });
    if ( !ctx.expect(u.used, "the Griffes are used") ) return;
    const before = await ctx.position(caster);
    ctx.expect((before.x === start.x) && (before.y === start.y), "using the attack does not teleport the Lanceur");
    if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 45000 }).catch(() => null);
    let state = null;
    for ( let i = 0; (i < 20) && (state?.teleporting !== caster.name); i++ ) { await pause(500); state = await ctx.engine("planning", {}).catch(() => null); }
    ctx.expect(state?.teleporting === caster.name, `attack judged, the teleport aiming opens for the Lanceur (${JSON.stringify(state)})`);

    const goal = { x: start.x, y: start.y + 5 * grid };
    const picked = await ctx.engine("teleportPick", { x: goal.x + grid / 2, y: goal.y + grid / 2 }).catch(err => ({ error: err.message }));
    ctx.expect(picked?.picked === true, `the square is chosen with a click (${JSON.stringify(picked)})`);
    await pause(2500);
    const pos = await ctx.position(caster);
    ctx.expect((pos.x === goal.x) && (pos.y === goal.y), `5 squares (25 ft, limit 30 ft): teleported (${pos.x},${pos.y}; expected ${goal.x},${goal.y})`);
  }
};
