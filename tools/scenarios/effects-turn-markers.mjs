/**
 * Effects spec EFF-40 (journal §6, §15.2): the turn markers on a combatant's token follow its turn budget, in the Arène de test
 * (Magicien, a player character that gets the basic actions at the start of combat; Zombi).
 *  1. Before acting, the Magicien carries none of "Reaction used", "Dashing", "Disengaged", "Readied", Dodging.
 *  2. Its turn: Dash (basic action) → "Dashing"; its Reaction spent through `api.budget.spend` → "Reaction used". Opposite: the
 *     Zombi, which did nothing, carries none of them.
 *  3. Its next turn: the budget is fresh, "Dashing" and "Reaction used" are gone. Dodge → Dodging; a plan readied → "Readied".
 *  4. The combat ends: every marker is gone.
 *  5. A new combat, its turn: Disengage → "Disengaged"; the Magicien removed from the combat → "Disengaged" is gone.
 * Put back: the combats, the basic action items the engine placed.
 */
const MODULE_ID = "dnd5e-combat";
const MARKERS = ["reactionUsed", "dashing", "disengaged", "readied", "dodging"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "effects spec — turn markers (Reaction used, Dashing, Disengaged, Readied, Dodging) follow the budget and leave with the combat",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const script = async (code, args) => (await ctx.call("run-script", { code, args }))?.result;
    /** The turn markers a token's actor carries now. */
    const markersOf = token => script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      return args.markers.filter(s => actor?.statuses.has(s));`, { t: token.id, markers: MARKERS });
    /** Waits until the markers satisfy `test` (the active GM writes them after the budget). */
    const waitMarkers = async (token, test) => {
      let m = await markersOf(token);
      for ( let i = 0; (i < 24) && !test(m); i++ ) { await pause(250); m = await markersOf(token); }
      return m;
    };
    const basicItem = async kind => ((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? [])
      .find(i => i.flags?.[MODULE_ID]?.basicAction === kind) ?? null;
    const fight = async () => {
      await ctx.startCombat([mage, zombi]);
      const state = await ctx.combat();
      const c = state.combat ?? state.combats?.[0] ?? state;
      for ( const [t, v] of [[mage, 20], [zombi, 10]] ) {
        const id = c.combatants?.find(x => x.tokenId === t.id)?.id;
        if ( id ) await ctx.call("set-initiative", { combatantId: id, value: v, combatId: ctx.ownCombat });
      }
      return toMageTurn();
    };
    const toMageTurn = async () => {
      for ( let i = 0; i < 4; i++ ) {
        const state = await ctx.combat();
        const c = state.combat ?? state.combats?.[0] ?? state;
        if ( c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId === mage.id ) return true;
        await ctx.nextTurn();
        await pause(800);
      }
      return false;
    };
    const endFight = async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat });
      ctx.ownCombat = null;
    };
    const useBasic = async kind => {
      let item = null;
      for ( let i = 0; (i < 15) && !item; i++ ) { item = await basicItem(kind); if ( !item ) await pause(400); }
      if ( !ctx.expect(!!item, `the basic action « ${kind} » is on the Magicien`) ) return false;
      await ctx.use({ tokenId: mage.id, itemId: item._id, activityType: "utility" });
      return true;
    };

    // 1. Before acting.
    if ( !ctx.expect(await fight(), "combat: the Magicien's turn") ) return;
    await pause(800);
    const start = await markersOf(mage);
    ctx.expect(start.length === 0, `before acting, no turn marker on the Magicien (${JSON.stringify(start)})`);

    // 2. Dash and the Reaction spent.
    if ( !await useBasic("dash") ) return;
    const dashed = await waitMarkers(mage, m => m.includes("dashing"));
    ctx.expect(dashed.includes("dashing"), `Dash: « Dashing » on the token (${JSON.stringify(dashed)})`);
    await script(`
      const actor = canvas.tokens.get(args.t)?.actor;
      return game.modules.get("dnd5e-combat").api.budget.spend(actor, "reaction");`, { t: mage.id });
    const reacted = await waitMarkers(mage, m => m.includes("reactionUsed"));
    ctx.expect(reacted.includes("reactionUsed") && reacted.includes("dashing"),
      `Reaction spent: « Reaction used » on the token, « Dashing » still there (${JSON.stringify(reacted)})`);
    const idle = await markersOf(zombi);
    ctx.expect(idle.length === 0, `opposite: the Zombi, which did nothing, carries no turn marker (${JSON.stringify(idle)})`);

    // 3. The next turn: a fresh budget; Dodge and Ready.
    await ctx.nextTurn(); await pause(800);
    if ( !ctx.expect(await toMageTurn(), "the Magicien's next turn") ) return;
    const fresh = await waitMarkers(mage, m => !m.includes("dashing") && !m.includes("reactionUsed"));
    ctx.expect(!fresh.includes("dashing") && !fresh.includes("reactionUsed"),
      `next turn: « Dashing » and « Reaction used » are gone (${JSON.stringify(fresh)})`);
    if ( !await useBasic("dodge") ) return;
    const dodging = await waitMarkers(mage, m => m.includes("dodging"));
    ctx.expect(dodging.includes("dodging"), `Dodge: Dodging on the token (${JSON.stringify(dodging)})`);
    const ready = await ctx.engine("ready", { tokenId: mage.id });
    const option = (ready?.options ?? []).find(o => !o.spell);
    if ( option ) {
      const set = await ctx.engine("ready", { tokenId: mage.id, name: option.name });
      const readied = await waitMarkers(mage, m => m.includes("readied"));
      ctx.expect(!!set?.set && readied.includes("readied"), `${option.name} readied: « Readied » on the token (${JSON.stringify(readied)})`);
    } else ctx.log(`nothing but spells to ready (${JSON.stringify(ready?.options ?? [])}): « Readied » not checked`);

    // 4. The combat ends.
    await endFight();
    const after = await waitMarkers(mage, m => m.length === 0);
    ctx.expect(after.length === 0, `the combat ended: no turn marker left on the Magicien (${JSON.stringify(after)})`);

    // 5. A new combat: Disengage, then the Magicien leaves the combat.
    if ( !ctx.expect(await fight(), "second combat: the Magicien's turn") ) return;
    if ( !await useBasic("disengage") ) return;
    const out = await waitMarkers(mage, m => m.includes("disengaged"));
    ctx.expect(out.includes("disengaged"), `Disengage: « Disengaged » on the token (${JSON.stringify(out)})`);
    await script(`
      const combat = game.combats.get(args.c);
      const combatant = combat?.combatants.find(c => c.tokenId === args.t);
      await combatant?.delete();
      return !!combatant;`, { c: ctx.ownCombat, t: mage.id });
    const left = await waitMarkers(mage, m => m.length === 0);
    ctx.expect(left.length === 0, `removed from the combat: no turn marker left (${JSON.stringify(left)})`);
    await endFight();
  }
};
