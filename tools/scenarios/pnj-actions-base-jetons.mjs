/**
 * §15.2, issue #420 (draft row TRN-N04): an unlinked token gets the base actions on its own token actor only, world `dnd-6`.
 * Mode "in combat": twenty unlinked tokens of one imported Goblin start a combat with the Wizard. Each token carries the ten base
 * actions; the Goblin in the Actors directory carries none. Also measured (logged, not judged): the time until every token has
 * them, and what they add to the scene's data.
 * Fixes `provideBasicActions` (on) and `npcBasicActions`; the tokens and the imported actor are removed at the end.
 */
const MODULE_ID = "dnd5e-combat";
const GOBLIN = "mmGoblinWarrior0";
const COUNT = 20;
const TEN = ["dash", "disengage", "dodge", "escape", "help", "hide", "improvised", "ready", "search", "unarmed"];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SCENE_SIZE = "return JSON.stringify(canvas.scene.toObject()).length;";

export default {
  name: "NPC base actions — twenty unlinked tokens of one actor: on each token, never on the directory actor",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    for ( const [key, value] of [["provideBasicActions", true], ["npcBasicActions", "combat"]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }
    const { "Goblin Horde": first } = await ctx.cast({ "Goblin Horde": GOBLIN }, { near: "Magicien", disposition: -1 });
    if ( !first ) { ctx.log("Goblin sheet missing (Monster Manual / SRD): not applicable"); return; }
    const grid = await ctx.gridSize();
    const { sceneId } = await ctx.scene();
    const at = await ctx.position(first);
    const placed = [];
    ctx.restore(async () => {
      for ( const id of placed ) await ctx.call("delete-scene-object", { type: "Token", objectId: id }).catch(() => {});
    });
    for ( let i = 1; i < COUNT; i++ ) {
      const r = await ctx.call("place-token", { actorId: first.actorId, sceneId, x: at.x + ((i % 5) * grid), y: at.y + (Math.floor(i / 5) * grid) + grid });
      const id = r?.tokenId ?? r?.id ?? r?.token?.id ?? null;
      if ( id ) placed.push(id);
    }
    const horde = [first, ...placed.map(id => ({ id, actorId: first.actorId }))];
    ctx.expect(horde.length === COUNT, `${COUNT} unlinked tokens of one actor on the scene (${horde.length})`);
    await sleep(1500);
    const size0 = (await ctx.call("run-script", { code: SCENE_SIZE, waitMs: 10000 }))?.result ?? null;

    const t0 = Date.now();
    await ctx.startCombat([mage, ...horde]);
    const basicsOf = async token => (await ctx.engine("familiar", { tokenId: token.id })).basics ?? [];
    let done = [];
    for ( const until = Date.now() + 60000; Date.now() < until; await sleep(500) ) {
      done = [];
      for ( const t of horde ) done.push(await basicsOf(t));
      if ( done.every(b => b.length >= TEN.length) ) break;
    }
    const elapsed = Date.now() - t0;
    const full = done.filter(b => TEN.every(k => b.includes(k))).length;
    ctx.expect(full === COUNT, `each token carries the ten base actions (${full} of ${COUNT})`);
    ctx.expect(done.every(b => new Set(b).size === b.length), "none given twice on a token");
    const directory = ((await ctx.call("get-actor", { actorId: first.actorId })).items ?? []).filter(i => i.flags?.[MODULE_ID]?.basicAction);
    ctx.expect(directory.length === 0, `the Goblin in the Actors directory carries none (${directory.length})`);
    await sleep(1000);
    const size1 = (await ctx.call("run-script", { code: SCENE_SIZE, waitMs: 10000 }))?.result ?? null;
    ctx.log(`measure: ${COUNT} tokens given their base actions in ${(elapsed / 1000).toFixed(1)} s (combat start included); scene data ${size0} → ${size1} characters (+${Math.round(((size1 ?? 0) - (size0 ?? 0)) / 1024)} KB)`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.join(" | ").slice(0, 300)}` : ""}`);
  }
};
