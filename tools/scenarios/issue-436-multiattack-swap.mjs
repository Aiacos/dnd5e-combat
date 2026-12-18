/**
 * Issue #436 (PR #451): the Multiattack reader and its swap. The 2024 Lion of the Monster Manual: two Rend attacks, and "It can
 * replace one attack with a use of Roar" (a save activity). Items are read from the installed creature by identifier; no text is
 * copied here. On the Lion's turn, in combat next to the Zombie:
 *  1. Multiattack opened, one Rend: 1 use of the plan;
 *  2. Roar swapped for the second attack: accepted inside the plan (2 uses), no "no action" refusal;
 *  3. a further Rend, beyond the plan: refused (`noAction`), the plan stays at 2 uses.
 * Lion moved back at the end (the cast creature is removed by the runner).
 */
const MODULE_ID = "dnd5e-combat";
const NO_ACTION = /already used your action|noAction/i;   // "Souci.noAction" in the English client of the bench
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "issue #436 — Multiattack swap: Roar replaces an attack inside the plan (Lion), an attack beyond the plan is refused",

  async run(ctx) {
    await ctx.cast({ "Lion": "mmLion0000000000" }, { near: "Zombi" });
    const { tokens } = await ctx.scene();
    if ( !["Lion", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Lion or Zombi missing: not applicable"); return; }
    const lion = await ctx.token("Lion");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const home = await ctx.position(zombi);
    const hp = await ctx.hp(zombi);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    ctx.restore(() => ctx.setHp(zombi, hp));
    ctx.restore(() => ctx.removeStatusEffects(zombi, "prone"));
    const at = await ctx.position(lion);
    await ctx.call("move-token", { tokenId: zombi.id, x: at.x + 2 * grid, y: at.y, elevation: at.elevation });
    const multi = await ctx.itemId(lion.id, "multiattack");
    const rend = await ctx.itemId(lion.id, "rend");
    const roar = await ctx.itemId(lion.id, "roar");

    await ctx.startCombat([lion, zombi]);
    for ( let i = 0; i < 4; i++ ) {
      const state = await ctx.combat();
      const combat = state.combat ?? state.combats?.[0] ?? state;
      if ( combat.combatants?.find(c => c.id === combat.currentCombatantId)?.tokenId === lion.id ) break;
      await ctx.nextTurn();
      await sleep(800);
    }
    const spentOn = async id => {
      for ( const until = Date.now() + 6000; Date.now() < until; await sleep(400) ) {
        const m = (await ctx.call("list-chat-messages", { limit: 30, flagScope: MODULE_ID })).messages?.find(x => x.id === id);
        const spent = m?.flags?.[MODULE_ID]?.spent ?? m?.flags?.spent;
        if ( spent ) return spent;
      }
      return null;
    };
    const play = async (itemId, activityType) => {
      await ctx.setHp(zombi, 100);
      const box = await ctx.box(lion);
      const used = await ctx.use({ tokenId: lion.id, itemId, activityType, targetTokenIds: [zombi.id],
        ...((activityType === "save") ? { area: { shape: "circle", x: box.x + box.width / 2, y: box.y + box.height / 2, radius: 4 * box.width } } : {}) });
      await ctx.settle(used.usageMessageId).catch(() => null);
      return spentOn(used.usageMessageId);
    };
    const issuesOf = async (itemId, activityType) => JSON.stringify(await ctx.engine("issues", { tokenId: lion.id, itemId, activityType }).catch(err => ({ error: err.message })));

    const opened = await play(multi, "utility");
    ctx.expect(!!opened?.after?.multi, `Multiattack opened (${JSON.stringify(opened?.after?.attacks)})`);
    const first = await play(rend, "attack");
    ctx.expect(first?.after?.multi?.used?.length === 1, `Rend: 1 use of the plan (${first?.after?.multi?.used?.length})`);

    const swap = await issuesOf(roar, "save");
    ctx.expect(!NO_ACTION.test(swap), `Roar in place of the second attack: no "no action" refusal (${swap})`);
    const swapped = await play(roar, "save");
    ctx.expect(swapped?.after?.multi?.used?.length === 2, `Roar accepted inside the plan: 2 uses (${swapped?.after?.multi?.used?.length})`);

    const beyond = await issuesOf(rend, "attack");
    ctx.expect(NO_ACTION.test(beyond), `a further Rend, beyond the plan: refused (${beyond})`);
  }
};
