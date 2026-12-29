/**
 * §225: the GM's "Automated Ethereal Plane" switch (world setting `etherealPlane`). Arena, the Ethereal Zombie.
 *  1. On: movement action "ethereal", Fire Bolt does not affect him, the Fighter does not see him.
 *  2. Off: its previous action returns, Fire Bolt affects him, the Fighter sees him; nobody moved, no backlash damage.
 *  3. Back on: action "ethereal" again, unaffected.
 * Restores the setting, the condition, the HP.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "plan Éthéré — l'interrupteur du MJ coupe toute la gestion, sans rien déplacer",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Ensorceleur", "Guerrier", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur, Guerrier, Zombi required: not applicable"); return; }
    const [sorc, fighter, zombi] = await Promise.all(["Ensorceleur", "Guerrier", "Zombi"].map(n => ctx.token(n)));
    const hp0 = await ctx.hp(zombi);
    const home = await ctx.position(zombi);
    const was = await ctx.engine("setting", { key: "etherealPlane", value: true });
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "etherealPlane", value: was.before }).catch(() => {});
      await ctx.call("set-status", { tokenId: zombi.id, statusId: "ethereal", active: false }).catch(() => {});
      await pause(1200);
      await ctx.setHp(zombi, hp0);
    });
    const action = async () => (await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id })).data?.movementAction;
    const fireBolt = async () => {
      const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
      return (await ctx.settle(used.usageMessageId)).targets.find(t => t.name === "Zombi");
    };
    const sees = async () => (await ctx.engine("sees", { observerId: fighter.id, targetId: zombi.id })).sees;

    // 1. On.
    await ctx.call("set-status", { tokenId: zombi.id, statusId: "ethereal", active: true });
    await pause(1500);
    ctx.expect((await action()) === "ethereal", `on: « ethereal » action (${await action()})`);
    ctx.expect((await fireBolt())?.unaffected?.reason === "plane", "on: the Trait de feu does not affect the Éthéré Zombi");
    ctx.expect((await sees()) === false, "on: the Guerrier does not see it");

    // 2. Off.
    await ctx.engine("setting", { key: "etherealPlane", value: false });
    await pause(2000);
    const off = await action();
    ctx.expect(off !== "ethereal", `off: its previous action comes back (${off})`);
    const hpBefore = await ctx.hp(zombi);
    const t2 = await fireBolt();
    ctx.expect(!!t2 && !t2.unaffected, `off: the Trait de feu targets the Zombi (${t2 ? (t2.hit ? "hit" : "missed") : "—"})`);
    ctx.expect((await sees()) === true, "off: the Guerrier sees it");
    const pos = await ctx.position(zombi);
    ctx.expect((pos.x === home.x) && (pos.y === home.y), `off: nobody moved (${pos.x}, ${pos.y})`);
    if ( !t2?.hit ) ctx.expect((await ctx.hp(zombi)) === hpBefore, "off: no return damage");
    await ctx.setHp(zombi, hp0);

    // 3. Back on.
    await ctx.engine("setting", { key: "etherealPlane", value: true });
    await pause(2000);
    ctx.expect((await action()) === "ethereal", `back on: « ethereal » action again (${await action()})`);
    ctx.expect((await fireBolt())?.unaffected?.reason === "plane", "back on: not affected again");
  }
};
