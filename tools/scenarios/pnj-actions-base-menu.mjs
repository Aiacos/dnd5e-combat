/**
 * §15.2, issue #420 (draft row TRN-N05): the GM gives the base actions to an NPC from its token's menu, world `dnd-6` (needs the
 * player client: `players: true`).
 *  1. Mode "on request": the GM's menu of an unlinked Goblin offers « Give the basic actions »; run, the token carries the ten,
 *     the directory actor none, and the entry is gone (nothing missing).
 *  2. Mode "in combat": the entry is offered too (out of combat).
 *  3. Opposites: mode "never", no entry; the Wizard's token (a character), no entry; on the player's client the hook adds no entry
 *     and `api.basics.give` is refused, nothing given.
 * Fixes `provideBasicActions` (on) and `npcBasicActions`; the Goblins are imported for the scenario and removed with their actors.
 */
const MODULE_ID = "dnd5e-combat";
const GOBLIN = "mmGoblinWarrior0";
const TEN = ["dash", "disengage", "dodge", "escape", "help", "hide", "improvised", "ready", "search", "unarmed"];
const ENTRY = /basic actions|actions de base/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "NPC base actions — the GM's token-menu entry; not in mode never, not for a character, not for a player",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const setMode = value => ctx.engine("setting", { key: "npcBasicActions", value });
    for ( const [key, value] of [["provideBasicActions", true], ["npcBasicActions", "request"]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }
    const cast = await ctx.cast({ "Goblin R": GOBLIN, "Goblin C": GOBLIN, "Goblin N": GOBLIN }, { near: "Magicien", disposition: -1 });
    if ( Object.values(cast).some(t => !t) ) { ctx.log("Goblin sheet missing (Monster Manual / SRD): not applicable"); return; }
    const { "Goblin R": r, "Goblin C": c, "Goblin N": n } = cast;
    const basicsOf = async token => (await ctx.engine("familiar", { tokenId: token.id })).basics ?? [];
    const entriesOf = async token => ((await ctx.engine("menu", { tokenId: token.id, targetId: token.id })).labels ?? []).filter(l => ENTRY.test(l));
    const give = async token => {
      const [label] = await entriesOf(token);
      if ( !label ) return false;
      await ctx.engine("menu", { tokenId: token.id, targetId: token.id, run: label });
      for ( const until = Date.now() + 6000; Date.now() < until; await sleep(400) ) if ( (await basicsOf(token)).length >= TEN.length ) break;
      return true;
    };

    // 1. On request.
    ctx.expect(await give(r), "mode on request: the GM's menu of the Goblin offers the entry");
    const b1 = await basicsOf(r);
    ctx.expect(TEN.every(k => b1.includes(k)), `run: the token carries the ten base actions (${b1.join(", ") || "none"})`);
    const directory = ((await ctx.call("get-actor", { actorId: r.actorId })).items ?? []).filter(i => i.flags?.[MODULE_ID]?.basicAction);
    ctx.expect(directory.length === 0, `its directory actor carries none (${directory.length})`);
    ctx.expect(!(await entriesOf(r)).length, "nothing missing: the entry is gone");

    // 2. In combat mode, out of combat.
    await setMode("combat");
    ctx.expect(await give(c), "mode in combat: the entry is offered too");
    ctx.expect((await basicsOf(c)).length >= TEN.length, "and gives them");

    // 3. Opposites.
    ctx.expect(!(await entriesOf(mage)).length, "the Wizard's token (a character): no entry");
    await setMode("never");
    ctx.expect(!(await entriesOf(n)).length, "mode never: no entry");
    await setMode("request");
    const { sceneId } = await ctx.scene();
    const player = await ctx.asPlayer(`
      const doc = game.scenes.get(args.scene)?.tokens.get(args.token);
      if ( !doc ) return { error: "token not found" };
      const entries = [];
      Hooks.callAll("${MODULE_ID}.tokenMenu", entries, { token: doc, target: doc, aggressive: false });
      const given = await game.modules.get("${MODULE_ID}").api.basics.give(doc);
      return { isGM: game.user.isGM, labels: entries.map(e => e.label), given };
    `, { scene: sceneId, token: n.id });
    ctx.expect(player && !player.error && player.isGM === false, `the player's client answers (${JSON.stringify(player)})`);
    ctx.expect(!(player?.labels ?? []).some(l => ENTRY.test(l)), "the player's menu: no entry");
    ctx.expect(player?.given === false, "api.basics.give from the player: refused");
    await sleep(1000);
    ctx.expect(!(await basicsOf(n)).length, "nothing given to the Goblin");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.join(" | ").slice(0, 300)}` : ""}`);
  }
};
