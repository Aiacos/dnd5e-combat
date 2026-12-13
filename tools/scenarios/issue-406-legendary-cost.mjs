/**
 * Issue #406 — a legendary action costs its listed amount once. Spell arena: the Caster (NPC, three legendary actions for the
 * scenario) receives the Aboleth's Lash (a legendary activity, cost 1, no consumption target of its own); combat with the
 * « Ennemi au contact ».
 *  - on the Enemy's turn, the Lash is used as a click does, with dnd5e's own consumption on (`consume: true`): dnd5e spends the
 *    activation cost itself; the engine must not spend it a second time — one legendary action spent, not two;
 *  - the same use with consumption off (`consume: false`, dnd5e spends nothing) is covered by `repasse-k5`: the engine spends it.
 * Put back: the Caster's legendary actions and flags, the lent item, the combat.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const LASH = "Compendium.dnd-monster-manual.actors.Actor.mmAboleth0000000.Item.ko31Vae4lE8qo5Ez";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue #406 — a legendary action used with dnd5e's consumption costs its amount once",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Ennemi au contact"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-monster-manual.actors") ) { ctx.log("Monster Manual absent: not applicable"); return; }
    const [caster, target] = await Promise.all(names.map(n => ctx.token(n)));
    const before = (await ctx.call("get-actor", { actorId: caster.actorId })).system?.resources?.legact ?? {};
    await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.resources.legact.max": 3, "system.resources.legact.spent": 0 } });
    let lent = null;
    ctx.restore(async () => {
      if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; }
      await ctx.call("update-actor", { actorId: caster.actorId, actorData: { "system.resources.legact.max": before.max ?? 0, "system.resources.legact.spent": before.spent ?? 0,
        [`flags.${MODULE_ID}.-=legendaryTurn`]: null, [`flags.${MODULE_ID}.-=legendaryWindow`]: null, [`flags.${MODULE_ID}.-=legendaryLocked`]: null } }).catch(() => {});
      if ( lent ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId: lent }).catch(() => {});
    });
    const { data } = await ctx.call("get-compendium-entry", { uuid: LASH });
    const { _id, folder, ownership, _stats, ...itemData } = data;
    itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: LASH } };
    const activity = Object.values(itemData.system?.activities ?? {}).find(a => a.type === "utility") ?? {};
    ctx.log(`Lash: activation ${activity.activation?.type} ${activity.activation?.value ?? 1}, consumption targets ${(activity.consumption?.targets ?? []).length}`);
    lent = (await ctx.call("upsert-actor-item", { actorId: caster.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: LASH } })).id;
    const spent = async () => Number((await ctx.call("get-actor", { actorId: caster.actorId })).system?.resources?.legact?.spent) || 0;

    // Combat: the Enemy first.
    await ctx.startCombat([caster, target]);
    const s = await ctx.combat();
    const combat = s.combat ?? s.combats?.[0] ?? s;
    for ( const [t, v] of [[target, 20], [caster, 10]] ) await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: v, combatId: ctx.ownCombat });
    const current = async () => { const c = (await ctx.combat()); const cc = c.combat ?? c.combats?.[0] ?? c; return cc.combatants?.find(x => x.id === cc.currentCombatantId)?.tokenId; };
    for ( let i = 0; (i < 3) && ((await current()) !== target.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === target.id, "combat: on the Enemy's turn") ) return;
    await pause(1000);

    // The Lash, as a click uses it: dnd5e's consumption on.
    await ctx.use({ tokenId: caster.id, itemId: lent, activityType: "utility", consume: true });
    await pause(2500);
    const after = await spent();
    ctx.expect(after === 1, `the Lash (cost 1) spends one legendary action, not two (spent: ${after})`);
  }
};
