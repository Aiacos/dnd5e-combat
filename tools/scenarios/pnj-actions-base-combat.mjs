/**
 * §15.2, issue #420 (draft rows TRN-N01, TRN-N02, TRN-N04): base actions given to NPCs in combat, world `dnd-6`.
 *  1. Mode "in combat": a combat starts with the Wizard and an unlinked Goblin; a second Goblin, linked to its actor, joins the
 *     running combat. Both carry the ten base actions: the first on its token's actor, the second on its (linked) actor.
 *  2. Opposite, mode "never": the same, nothing given to either NPC (the Wizard still gets his, as before).
 * Fixes `provideBasicActions` (on) and `npcBasicActions`; the Goblins are imported for the scenario and removed with their actors.
 */
const MODULE_ID = "dnd5e-combat";
const GOBLIN = "mmGoblinWarrior0";
const TEN = ["dash", "disengage", "dodge", "escape", "help", "hide", "improvised", "ready", "search", "unarmed"];
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "NPC base actions — in combat: at the start and when joining; never: none",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    for ( const [key, value] of [["provideBasicActions", true], ["npcBasicActions", "combat"]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }
    const basicsOf = async token => (await ctx.engine("familiar", { tokenId: token.id })).basics ?? [];
    const directoryBasics = async actorId => ((await ctx.call("get-actor", { actorId })).items ?? [])
      .filter(i => i.flags?.[MODULE_ID]?.basicAction).map(i => i.flags[MODULE_ID].basicAction);
    const waitBasics = async (token, n=TEN.length, ms=8000) => {
      let b = [];
      for ( const until = Date.now() + ms; Date.now() < until; await sleep(400) ) {
        b = await basicsOf(token);
        if ( b.length >= n ) break;
      }
      return b;
    };
    const endCombat = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
    };

    /** Two fresh Goblins: A unlinked, B linked to its own (imported) actor. */
    const castPair = async suffix => {
      const cast = await ctx.cast({ [`Goblin A${suffix}`]: GOBLIN, [`Goblin B${suffix}`]: GOBLIN }, { near: "Magicien", disposition: -1 });
      const a = cast[`Goblin A${suffix}`], b = cast[`Goblin B${suffix}`];
      if ( !a || !b ) return null;
      await ctx.call("update-actor", { actorId: b.actorId, actorData: { "prototypeToken.actorLink": true } });
      await ctx.call("update-scene-object", { type: "Token", objectId: b.id, data: { actorLink: true } });
      await sleep(500);
      return { a, b };
    };

    // 1. Mode "in combat".
    const p1 = await castPair("1");
    if ( !p1 ) { ctx.log("Goblin sheet missing (Monster Manual / SRD): not applicable"); return; }
    await ctx.startCombat([mage, p1.a]);
    const a1 = await waitBasics(p1.a);
    ctx.expect(TEN.every(k => a1.includes(k)), `unlinked Goblin at the combat start: the ten base actions (${a1.join(", ") || "none"})`);
    ctx.expect((await directoryBasics(p1.a.actorId)).length === 0, "its directory actor carries none");
    ctx.expect((await basicsOf(p1.b)).length === 0, "the linked Goblin, outside the combat: none yet");
    await ctx.call("add-combatants", { combatId: ctx.ownCombat, tokenIds: [p1.b.id] });
    const b1 = await waitBasics(p1.b);
    ctx.expect(TEN.every(k => b1.includes(k)), `linked Goblin joining the running combat: the ten base actions (${b1.join(", ") || "none"})`);
    const linked = await directoryBasics(p1.b.actorId);
    ctx.expect(TEN.every(k => linked.includes(k)), `linked: given on its actor (${linked.length} items)`);
    ctx.expect(new Set(a1).size === a1.length, "no base action given twice");
    await endCombat();

    // 2. Opposite: mode "never".
    await ctx.engine("setting", { key: "npcBasicActions", value: "never" });
    const p2 = await castPair("2");
    if ( !p2 ) return;
    await ctx.startCombat([mage, p2.a]);
    await ctx.call("add-combatants", { combatId: ctx.ownCombat, tokenIds: [p2.b.id] });
    await sleep(3000);
    ctx.expect((await basicsOf(p2.a)).length === 0, "mode never: the unlinked Goblin gets none");
    ctx.expect((await basicsOf(p2.b)).length === 0, "mode never: the linked Goblin gets none");
    const mageBasics = await basicsOf(mage);
    ctx.expect(TEN.every(k => mageBasics.includes(k)), `the Wizard (character) still carries his (${mageBasics.length})`);
    await endCombat();

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.join(" | ").slice(0, 300)}` : ""}`);
  }
};
