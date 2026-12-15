/**
 * Issue #439 (PR #449): with a Multiattack of two options of different lengths open, an attack that fits neither option is no
 * longer covered by the action (`coveredByAttackAction`, core/turn/turn.mjs). The Planetar of the Monster Manual: "three Radiant
 * Sword attacks or uses Holy Burst twice". Items are read from the installed creature by identifier; no text is copied here.
 *  1. Multiattack opened (plan options of 3 and 2), two Holy Burst used: a Radiant Sword attack now reports `noAction`
 *     (the forceable "no action" refusal), and the budget stays at 2 uses.
 *  2. Positive case, on a second turn: Multiattack opened, one Radiant Sword used: another Radiant Sword attack stays covered.
 * Planetar in the "Arène de test" next to the Zombie; moved back at the end.
 */
const MODULE_ID = "dnd5e-combat";
const NO_ACTION = /already used your action|noAction/i;   // "Souci.noAction" in the English client of the bench
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "issue #439 — Multiattack: an attack outside both options is refused (Planetar), one inside the plan stays covered",

  async run(ctx) {
    await ctx.cast({ "Planetar": "mmPlanetar000000" }, { near: "Zombi" });
    const { tokens } = await ctx.scene();
    if ( !["Planetar", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Planetar or Zombi missing: not applicable"); return; }
    const angel = await ctx.token("Planetar");
    const zombi = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const home = await ctx.position(zombi);
    const hp = await ctx.hp(zombi);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    ctx.restore(() => ctx.setHp(zombi, hp));
    const at = await ctx.position(angel);
    await ctx.call("move-token", { tokenId: zombi.id, x: at.x + 3 * grid, y: at.y, elevation: at.elevation });
    const multi = await ctx.itemId(angel.id, "multiattack");
    const sword = await ctx.itemId(angel.id, "radiant-sword");
    const burst = await ctx.itemId(angel.id, "holy-burst");

    await ctx.startCombat([angel, zombi]);
    const toAngel = async () => {
      for ( let i = 0; i < 4; i++ ) {
        const state = await ctx.combat();
        const combat = state.combat ?? state.combats?.[0] ?? state;
        if ( combat.combatants?.find(c => c.id === combat.currentCombatantId)?.tokenId === angel.id ) return;
        await ctx.nextTurn();
        await sleep(800);
      }
    };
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
      const box = await ctx.box(zombi);
      const used = await ctx.use({ tokenId: angel.id, itemId, activityType, targetTokenIds: [zombi.id],
        ...((activityType === "save") ? { area: { shape: "circle", x: box.x + box.width / 2, y: box.y + box.height / 2, radius: box.width } } : {}) });
      await ctx.settle(used.usageMessageId).catch(() => null);
      return spentOn(used.usageMessageId);
    };
    const refused = async () => JSON.stringify(await ctx.engine("issues", { tokenId: angel.id, itemId: sword, activityType: "attack" }).catch(err => ({ error: err.message })));

    // 1. Two Holy Burst, then a Radiant Sword attack.
    await toAngel();
    const opened = await play(multi, "utility");
    ctx.expect(!!opened?.after?.multi, `Multiattack opened (${JSON.stringify(opened?.after?.attacks)})`);
    await play(burst, "save");
    const second = await play(burst, "save");
    ctx.expect(second?.after?.multi?.used?.length === 2, `two Holy Burst inside the plan (${second?.after?.multi?.used?.length} use(s))`);
    const outside = await refused();
    ctx.expect(NO_ACTION.test(outside), `Radiant Sword after two Holy Burst: "no action" refusal (${outside})`);

    // 2. A second turn: one Radiant Sword, another one stays covered.
    await ctx.nextTurn(); await sleep(800); await toAngel();
    await play(multi, "utility");
    await play(sword, "attack");
    const inside = await refused();
    ctx.expect(!NO_ACTION.test(inside), `Radiant Sword after one Radiant Sword: inside the plan, still covered (${inside})`);
  }
};
