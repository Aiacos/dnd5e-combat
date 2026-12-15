/**
 * Issue #435 (PR #450): a summon that vanishes with its dead caster is removed once (runtime/summons/pilot.mjs, `onCasterDead`
 * serialised per caster). A kill creates several effects on the caster in a row; each one ran the removal, so the summon was
 * deleted twice ("Token does not exist" in the GM console, a second notice).
 * Find Steed (Player's Handbook, `vanishesWithCaster`) is lent to the "Lanceur" and its steed placed in the combat; the caster is
 * then killed outright. Expected: the steed token is gone, no console error, exactly one "vanishes" notice for it (counted
 * on the engine's public `dnd5e-combat.notice` hook, installed here and removed at the end).
 * Arène des sorts: Lanceur.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const PHB = "Compendium.dnd-players-handbook";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue #435 — a summon that vanishes with its dead caster is removed once (one notice, no console error)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Lanceur") ) { ctx.log("Lanceur required (tools/arene-sorts.mjs): not applicable"); return; }
    const phb = await ctx.call("run-script", { code: `return !!game.modules.get("dnd-players-handbook")?.active;` });
    if ( phb?.result !== true ) { ctx.log("dnd-players-handbook inactive: not applicable"); return; }
    const caster = await ctx.token("Lanceur");
    const grid = ARENE_SORTS.grid;
    const home = await ctx.position(caster);
    const hp0 = await ctx.hp(caster);
    const summoned = [];
    let lent = null;
    const revive = async () => {
      for ( const s of ["dead", "unconscious", "prone"] ) {
        await ctx.removeStatusEffects(caster, s).catch(() => {});
        await ctx.call("set-status", { tokenId: caster.id, statusId: s, active: false }).catch(() => {});
      }
      await ctx.setHp(caster, hp0);
    };
    ctx.restore(async () => {
      await ctx.call("run-script", { code: `if ( window.__das435 ) { Hooks.off("dnd5e-combat.notice", window.__das435.id); delete window.__das435; }` }).catch(() => {});
      for ( const id of summoned ) await ctx.call("delete-scene-object", { type: "Token", objectId: id }).catch(() => {});
      if ( lent ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: lent }).catch(() => {});
      await revive();
      await ctx.call("move-token", { tokenId: caster.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
    });

    const uuid = `${PHB}.spells.Item.phbsplFindSteed0`;
    const { data } = await ctx.call("get-compendium-entry", { uuid });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
    itemData.system = { ...itemData.system, method: "atwill" };
    lent = (await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } })).id;
    const s = await ctx.engine("summonAt", { tokenId: caster.id, itemId: lent, x: home.x + 2 * grid, y: home.y });
    const steed = s.tokens?.[0];
    if ( !ctx.expect(!!steed, "the steed is summoned") ) return;
    summoned.push(steed.id);
    await pause(1500);
    await ctx.startCombat([caster, steed]);
    await pause(800);
    await ctx.clientErrors();   // drains the buffer: only what the kill produces is judged below

    // Counts the notices the engine draws on the steed's token.
    const counter = await ctx.call("run-script", { code: `const token = canvas.scene.tokens.get(args.id);
      window.__das435 = { uuid: token?.uuid ?? null, count: 0 };
      window.__das435.id = Hooks.on("dnd5e-combat.notice", d => { if ( d?.token === window.__das435?.uuid ) window.__das435.count++; });
      return window.__das435.uuid;`, args: { id: steed.id } });
    ctx.expect(!!(counter?.result ?? counter), "the notice counter is installed");

    await ctx.engine("hurt", { tokenId: caster.id, amount: 5000 });
    const gone = async () => !(await ctx.call("get-scene-object", { type: "Token", objectId: steed.id }).catch(() => null))?.data;
    let removed = false;
    for ( let i = 0; (i < 20) && !removed; i++ ) { removed = await gone(); if ( !removed ) await pause(500); }
    ctx.expect(removed, "the caster dead, the steed token is removed");
    await pause(2500);   // late second passes would land here
    const count = (await ctx.call("run-script", { code: `return window.__das435?.count ?? null;` }))?.result ?? null;
    ctx.expect(count === 1, `exactly one "vanishes" notice for the steed (${count})`);
    const errors = await ctx.clientErrors();
    const doubled = errors.filter(e => /does not exist|summon: not removed/i.test(String(e.message ?? e.text ?? e)));
    ctx.expect(doubled.length === 0, `no "Token does not exist" error in the console (${doubled.length})`);
  }
};
