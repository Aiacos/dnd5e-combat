/**
 * §184: "BG3" Stealth. The Zombi faces down; the Fighter (heavy armor: Disadvantage on Stealth) in stealth mode:
 *  1. behind it: not seen, no check;
 *  2. in front of it in full light: spotted at once (the Zombi now sees the Fighter);
 *  3. in a darkness area (the core's "Adjust darkness" region), mode reset: on each entry into its view, a check;
 *     one failure = doubt, two = spotted — enter and leave until spotted (or fourteen entries without two failures,
 *     also consistent);
 *  4. leaving the mode clears the spottings.
 * Restores: settings, stealth mode, positions, rotation, region.
 */
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "furtivite-bg3 — BG3 : repéré en pleine lumière, tests à l'entrée dans le noir, doute puis repéré",

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Zombi", "Guerrier"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Zombi or Guerrier missing: not applicable"); return; }
    const zombi = await ctx.token("Zombi");
    const rogue = await ctx.token("Guerrier");
    const npc = await ctx.call("call-module-api", { moduleId: "darsh-npc", fn: "reglage", args: { key: "aiEnabled", value: false } }).catch(() => null);
    if ( npc?.result ) ctx.restore(() => ctx.call("call-module-api", { moduleId: "darsh-npc", fn: "reglage", args: { key: "aiEnabled", value: npc.result.before } }));
    for ( const [key, value] of [["visionCones", true], ["stealthRules", "bg3"]] ) {
      const r = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: r.before }));
    }
    // Only the Zombi (the enemy that looks), the Fighter and the Cleric (an ally): another enemy would spot the Fighter too.
    for ( const t of tokens.filter(t => !["Zombi", "Guerrier", "Clerc"].includes(t.name)) ) {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      if ( data.hidden ) continue;
      await ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { hidden: true } });
      ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { hidden: false } }));
    }
    const st = (op="state", extra={}) => ctx.engine("stealth", { op, tokenId: rogue.id, ...extra });
    ctx.restore(() => st("set", { on: false }));
    const { data: z } = await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id });
    ctx.restore(() => ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { rotation: z.rotation ?? 0 } }));
    await ctx.call("update-scene-object", { type: "Token", objectId: zombi.id, data: { rotation: 0 } });
    const grid = await ctx.gridSize();
    const behind = [z.x, z.y - (grid * 3)];
    const front = [z.x, z.y + (grid * 3)];
    await ctx.stage({ tokens: { Guerrier: behind } });
    const go = async ([x, y]) => { await ctx.call("move-token", { tokenId: rogue.id, x, y, elevation: 0 }); await pause(700); return st("check"); };

    // 1. Behind its back.
    await st("set", { on: true });
    let s = await go(behind);
    ctx.expect(s.hidden && !s.spottedBy.length, "hidden behind its back, without a roll: not spotted");
    const ally = await ctx.token("Clerc").catch(() => null);
    if ( ally ) ctx.expect((await ctx.engine("sees", { observerId: ally.id, targetId: rogue.id })).sees === true, "an ally (the Clerc) still sees them");
    ctx.expect((await ctx.engine("sees", { observerId: zombi.id, targetId: rogue.id })).sees === false, "the Zombi does not see them");

    // 2. In front, in full light.
    s = await go(front);
    if ( s.light !== 2 ) ctx.log(`light at the spot: ${s.light} (is the arena not in daylight?)`);
    else {
      ctx.expect(s.spottedBy.includes("Zombi"), "in front of it in bright light: spotted at once");
      ctx.expect((await ctx.engine("sees", { observerId: zombi.id, targetId: rogue.id })).sees === true, "the Zombi sees them from now on");
    }

    // 3. In the dark: a darkness region around the Rogue and the line of sight.
    const region = await ctx.call("create-region", { sceneId, name: "Obscurité (essai)", color: "#000000",
      shapes: [{ type: "rectangle", x: z.x - (grid * 3), y: z.y - (grid * 5), width: grid * 7, height: grid * 11 }],
      behaviors: [{ type: "adjustDarknessLevel", name: "Obscurité", system: { mode: 0, modifier: 1 } }] });
    const regionId = region?.id ?? region?.regionId ?? region?.region?.id;
    ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: regionId }).catch(() => {}));
    await pause(1000);
    await st("set", { on: false });
    await go(behind);
    await st("set", { on: true });
    s = await go(behind);
    ctx.expect(!s.spottedBy.length, "the mode reset: no longer spotted");
    let entries = 0, doubted = false;
    for ( ; (entries < 14) && !s.spottedBy.length; entries++ ) {
      s = await go(front);
      if ( s.light === 2 ) { ctx.log("still in bright light in the region: darkness not taken"); break; }
      if ( (s.views?.Zombi?.fails ?? 0) >= 1 ) doubted = true;
      if ( !s.spottedBy.length ) s = await go(behind);
    }
    ctx.log(`entries: ${entries}, light ${s.light}, state ${JSON.stringify(s.views)}`);
    if ( s.spottedBy.length ) {
      ctx.expect(doubted, "spotted only after a first doubt");
      ctx.expect((s.views?.Zombi?.fails ?? 0) >= 2, "two failed tests");
    }
    else ctx.expect((s.views?.Zombi?.fails ?? 0) <= 1, "not spotted: at most one failure");

    // 4. Attacking from stealth, from behind: Advantage (it does not see the attacker), then leave the mode.
    await st("set", { on: false });
    await st("set", { on: true });
    await go([z.x, z.y - grid]);
    const itemId = await ctx.itemId(rogue.id, "greatsword").catch(() => null);
    if ( itemId ) {
      const why = await ctx.engine("attackReasons", { attackerId: rogue.id, targetId: zombi.id, itemId });
      ctx.expect(why.advantage.length > 0, `Advantage from stealth (${why.advantage.join(", ")})`);
      const hp0 = await ctx.hp(zombi);
      ctx.restore(() => ctx.setHp(zombi, hp0));
      const used = await ctx.use({ tokenId: rogue.id, identifier: "greatsword", activityType: "attack", targetTokenIds: [zombi.id] });
      if ( used.usageMessageId ) await ctx.settle(used.usageMessageId).catch(() => null);
      await pause(800);
      ctx.expect((await st()).hidden === false, "after the attack: no longer hidden");
    }
    else ctx.log("no two-handed sword on the Guerrier: attack not checked");

    // 5. Leaving stealth mode.
    await st("set", { on: false });
    s = await st();
    ctx.expect(!s.hidden && !s.spottedBy.length, "no longer hidden: nothing left");
  }
};
