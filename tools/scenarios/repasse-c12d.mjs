/**
 * §312, sub-batch C12-d of the term-by-term pass: turn budget, costs. Spell arena (Caster, Ally).
 *  - Dragon's Breath: cast by the Caster on the Ally (in contact), the Ally gets "Exhale" on its sheet — at the Caster's
 *    spell save DC, at the level cast; once the Caster's Concentration ends, the copy goes.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "repasse-c12d — Souffle du dragon donné à l'Allié (Arène des sorts)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, ally] = await Promise.all(names.map(n => ctx.token(n)));
    const granted = async () => ((await ctx.call("get-actor", { actorId: ally.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.granted);
    const concentration = async () => (await ctx.effects(caster)).filter(e => (e.statuses ?? []).includes("concentrating"));
    ctx.restore(async () => {
      const g = await granted();
      if ( g ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: ally.actorId, itemId: g._id }).catch(() => {});
      for ( const e of await concentration() ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: caster.actorId, effectId: e._id }).catch(() => {});
    });
    const spell = await ctx.ensureItem(caster, `${PHB}.spells.Item.phbsplDragonsBre`, { system: { method: "atwill" } });
    const used = await ctx.use({ tokenId: caster.id, itemId: spell, activityId: "dnd5eactivity000", targetTokenIds: [ally.id], consume: false });
    ctx.log(`cast: ${used.used ? "yes" : "no"}`);
    let g = null;
    for ( let n = 0; (n < 20) && !g; n++ ) { await pause(500); g = await granted(); }
    if ( !ctx.expect(!!g, "the Allié receives « Exhale » on its sheet") ) return;
    const exhale = Object.values(g.system?.activities ?? {})[0];
    // The Caster's computed spell save DC (the connector's reading of the sheet only returns the source data).
    const dc = (await ctx.engine("stats", { tokenId: caster.id }))?.spellDc ?? null;
    ctx.expect(Object.keys(g.system?.activities ?? {}).length === 1, "a single activity: Exhale");
    ctx.expect((dc === null) ? (Number(exhale?.save?.dc?.formula) >= 10) : (exhale?.save?.dc?.formula === String(dc)),
      `a fixed DC, the Lanceur's (${exhale?.save?.dc?.formula}; Lanceur ${dc ?? "not read"})`);
    ctx.log(`dice: ${JSON.stringify((exhale?.damage?.parts ?? []).map(p => `${p.number}d${p.denomination}`))}`);
    ctx.expect(exhale?.activation?.type === "action", `through an action of the Allié (${exhale?.activation?.type})`);
    const conc = await concentration();
    if ( !ctx.expect(conc.length > 0, "the Lanceur concentrates") ) return;
    for ( const e of conc ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: caster.actorId, effectId: e._id }).catch(() => {});
    let gone = false;
    for ( let n = 0; (n < 20) && !gone; n++ ) { await pause(500); gone = !(await granted()); }
    ctx.expect(gone, "concentration over, the copy leaves");
  }
};
