/**
 * §15.2, issue #420 (draft row TRN-N07): at the end of a combat, the base actions the "in combat" mode gave to unlinked NPC tokens
 * are taken back, world `dnd-6`. Mode "in combat":
 *  - twenty unlinked tokens of one Goblin: the ten items each during the combat, none after it, the scene back to its weight
 *    (measured); one of them Dodged and another Readied an attack before the end: what is left on them is logged, no error;
 *  - a Goblin given them on request (token menu) before the combat keeps them;
 *  - a linked Goblin keeps them;
 *  - a Goblin in two combats keeps them when the first ends, loses them when the second ends;
 *  - taken out of the running combat (remove-combatant): one of the horde loses them at once; Goblin Twice, still in the second
 *    combat, keeps them; Goblin Linked keeps them.
 * Fixes `provideBasicActions` (on) and `npcBasicActions`; the Goblins are imported for the scenario and removed with their actors.
 */
const MODULE_ID = "dnd5e-combat";
const GOBLIN = "mmGoblinWarrior0";
const COUNT = 20;
const TEN = 10;
const ENTRY = /basic actions|actions de base/i;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SCENE_SIZE = "return JSON.stringify(canvas.scene.toObject()).length;";

export default {
  name: "NPC base actions — taken back from unlinked tokens at the end of the combat; kept on request, linked, in another combat",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    for ( const [key, value] of [["provideBasicActions", true], ["npcBasicActions", "combat"]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }));
    }
    const cast = await ctx.cast({ "Goblin Horde": GOBLIN, "Goblin Asked": GOBLIN, "Goblin Linked": GOBLIN, "Goblin Twice": GOBLIN },
      { near: "Magicien", disposition: -1 });
    if ( Object.values(cast).some(t => !t) ) { ctx.log("Goblin sheet missing (Monster Manual / SRD): not applicable"); return; }
    const { "Goblin Horde": first, "Goblin Asked": asked, "Goblin Linked": linked, "Goblin Twice": twice } = cast;
    await ctx.call("update-actor", { actorId: linked.actorId, actorData: { "prototypeToken.actorLink": true } });
    await ctx.call("update-scene-object", { type: "Token", objectId: linked.id, data: { actorLink: true } });
    const grid = await ctx.gridSize();
    const { sceneId } = await ctx.scene();
    const at = await ctx.position(first);
    const placed = [];
    ctx.restore(async () => {
      for ( const id of placed ) await ctx.call("delete-scene-object", { type: "Token", objectId: id }).catch(() => {});
    });
    for ( let i = 1; i < COUNT; i++ ) {
      const r = await ctx.call("place-token", { actorId: first.actorId, sceneId, x: at.x + ((i % 5) * grid), y: at.y + (Math.floor(i / 5) * grid) + grid });
      if ( r?.id ) placed.push(r.id);
    }
    const horde = [first, ...placed.map(id => ({ id, actorId: first.actorId, name: "Goblin Horde" }))];
    const basicsOf = async token => (await ctx.engine("familiar", { tokenId: token.id })).basics ?? [];
    const waitFor = async (test, ms=20000) => {
      for ( const until = Date.now() + ms; Date.now() < until; await sleep(500) ) if ( await test() ) return true;
      return false;
    };
    const counts = async tokens => Promise.all(tokens.map(async t => (await basicsOf(t)).length));
    const size = async () => (await ctx.call("run-script", { code: SCENE_SIZE, waitMs: 10000 }))?.result ?? null;

    // Given on request before the combat.
    const [label] = ((await ctx.engine("menu", { tokenId: asked.id, targetId: asked.id })).labels ?? []).filter(l => ENTRY.test(l));
    if ( label ) await ctx.engine("menu", { tokenId: asked.id, targetId: asked.id, run: label });
    ctx.expect(await waitFor(async () => (await basicsOf(asked)).length >= TEN, 6000), `Goblin Asked: given on request before the combat (${label ?? "no entry"})`);

    await sleep(1000);
    const size0 = await size();
    await ctx.startCombat([mage, ...horde, asked, linked, twice]);
    const main = ctx.ownCombat;
    const second = await ctx.call("start-combat", { tokenIds: [twice.id, mage.id], rollInitiative: false });
    const secondId = second?.id ?? null;
    ctx.restore(() => (secondId ? ctx.call("end-combat", { combatId: secondId }).catch(() => {}) : null));
    ctx.expect(!!secondId && (secondId !== main), "a second combat with Goblin Twice");
    const all = [...horde, linked, twice];
    ctx.expect(await waitFor(async () => (await counts(all)).every(n => n >= TEN)), "during the combat: the ten items on every NPC");
    const size1 = await size();

    // Taken out of the running combat before its end.
    const combatantOf = async (token, combatId) => {
      const r = await ctx.call("get-combat", { combatId });
      return ((r.combat ?? r.combats?.[0] ?? r).combatants ?? []).find(c => c.tokenId === token.id);
    };
    const leaver = horde[3];
    for ( const t of [leaver, twice, linked] ) {
      const cb = await combatantOf(t, main);
      ctx.expect(!!cb, `${t.name ?? t.id} is a combatant of the first combat`);
      if ( cb ) await ctx.call("remove-combatant", { combatantId: cb.id, combatId: main });
    }
    ctx.expect(await waitFor(async () => (await basicsOf(leaver)).length === 0, 8000), "taken out of the running combat: the horde's Goblin loses them at once");
    await sleep(1000);
    ctx.expect((await basicsOf(twice)).length >= TEN, "taken out of the first combat, Goblin Twice (still in the second) keeps them");
    ctx.expect((await basicsOf(linked)).length >= TEN, "taken out of the combat, Goblin Linked keeps them");

    // Before the end: one of the horde Dodges, another Readies (window answered on the GM's client).
    const deltaItems = async token => (await ctx.call("get-scene-object", { type: "Token", objectId: token.id })).data.delta?.items ?? [];
    const itemOf = async (token, kind) => (await deltaItems(token)).find(i => i.flags?.[MODULE_ID]?.basicAction === kind);
    const dodger = horde[1], readier = horde[2];
    await ctx.use({ tokenId: dodger.id, itemId: (await itemOf(dodger, "dodge"))?._id, activityType: "utility" }).catch(err => ctx.log(`dodge: ${err.message}`));
    const known = (await ctx.call("list-dialogs", {})).windows.map(w => w.id);
    const readyUse = ctx.use({ tokenId: readier.id, itemId: (await itemOf(readier, "ready"))?._id, activityType: "utility" }).catch(err => ({ error: err.message }));
    const win = (await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 6000 }).catch(() => null))?.windows?.[0];
    if ( win ) await ctx.call("answer-dialog", { id: win.id, button: "ready" });
    await readyUse;
    await sleep(1500);
    const statesBefore = { dodger: (await ctx.effects(dodger)).map(e => e.name ?? e), readier: (await ctx.effects(readier)).map(e => e.name ?? e) };

    // The first combat ends.
    const t0 = Date.now();
    await ctx.call("end-combat", { combatId: main });
    ctx.ownCombat = secondId;
    const gone = await waitFor(async () => (await counts(horde)).every(n => n === 0));
    ctx.log(`measure: ${COUNT} tokens emptied in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    ctx.expect(gone, `after the combat: the horde's items are taken back (${(await counts(horde)).join(",")})`);
    ctx.expect((await basicsOf(asked)).length >= TEN, "Goblin Asked (given on request) keeps them");
    ctx.expect((await basicsOf(linked)).length >= TEN, "Goblin Linked keeps them");
    ctx.expect((await basicsOf(twice)).length >= TEN, "Goblin Twice, still in the second combat, keeps them");
    await sleep(1000);
    const size2 = await size();
    ctx.log(`measure: scene data ${size0} before → ${size1} during → ${size2} after (Goblin Twice, Asked and the hand-placed effects still there)`);
    ctx.expect(Number.isFinite(size2) && (size2 - size0) < ((size1 - size0) / 5), `the scene is back near its weight (+${Math.round((size2 - size0) / 1024)} KB, was +${Math.round((size1 - size0) / 1024)} KB)`);
    const statesAfter = { dodger: (await ctx.effects(dodger)).map(e => e.name ?? e), readier: (await ctx.effects(readier)).map(e => e.name ?? e) };
    ctx.log(`effects before the end: ${JSON.stringify(statesBefore)}; after: ${JSON.stringify(statesAfter)}`);

    // The second combat ends.
    await ctx.call("end-combat", { combatId: secondId });
    ctx.ownCombat = null;
    ctx.expect(await waitFor(async () => (await basicsOf(twice)).length === 0), "the second combat ends: Goblin Twice loses them");
    ctx.expect((await ctx.engine("menu", { tokenId: twice.id, targetId: twice.id })).labels.some(l => ENTRY.test(l)), "and the GM's menu offers them again");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.join(" | ").slice(0, 300)}` : ""}`);
  }
};
