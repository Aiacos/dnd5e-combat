/**
 * Heroes of Faerun F6, brick B1: Harper Agent (`harper-agent`, premium module `dnd-heroes-faerun` 2.1.1), `helpReach`, « Arène de test ».
 * Terms (term sheet F6, item 3): the Help action taken to distract an enemy for an ally's attack reaches 30 feet instead of touch, if the enemy
 * sees or hears the helper. The Guerrier is the helper (the Help item of the engine), the Clerc the ally, the Zombi the enemy.
 *  - without the feat: the Help reaches touch only (the range the engine applies, and the range check against an enemy 3 squares away);
 *  - with it: 30 feet; an enemy at 25 feet and at exactly 30 feet is in reach; at 35 feet it is not (a strict boundary);
 *  - the Help is used on an enemy at 25 feet WITHOUT the helper moving: the mark is laid, the ally's attack has Advantage and the mark is spent;
 *  - the enemy sees but cannot hear (Deafened): in reach; hears but cannot see (Blinded): in reach; neither (Blinded and Deafened) at 30 feet: out
 *    of reach, with the reason (the problem says the enemy does not perceive him); the same enemy at touch: in reach (the common rule);
 *  - the CLICK on the enemy (the engine's `engage`, as a click on a token does): an enemy at 15 ft that cannot see or hear the helper: the helper
 *    walks to touch (the ordinary Help), never a Help from 15 ft; an enemy at 15 ft that hears him (Blinded) with a wall that blocks his sight but not
 *    sound in between: no move at all, the Help is given from where he stands (he does not need to see the enemy);
 *  - an ability check's aid keeps its own reach: the helper 3 squares from the tester is not offered.
 * Restores: positions, statuses, lent items, marks, combat.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { freshTurn } from "../lib/faerun-f6.mjs";

const MODULE_ID = "dnd5e-combat";

export default {
  name: "faerun F6 B1 — Harper Agent: the Help on an attack reaches 30 feet if the enemy sees or hears the helper (helpReach)",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const helper = await ctx.token("Guerrier");
    const ally = await ctx.token("Clerc");
    const enemy = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const all = [helper, ally, enemy];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, await ctx.position(t));
    for ( const t of all ) ctx.restore(() => { const h = homes.get(t.id); return ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); });
    const hp0 = await ctx.hp(enemy);
    ctx.restore(() => ctx.setHp(enemy, hp0));
    const home = homes.get(helper.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const status = (t, id, on) => page(`await canvas.tokens.get(args.t).actor.toggleStatusEffect(args.id, { active: args.on }); return true;`, { t: t.id, id, on });
    for ( const s of ["blinded", "deafened"] ) ctx.restore(() => status(enemy, s, false).catch(() => {}));
    const marks = async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: enemy.id });
      return (data.delta?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.help);
    };
    ctx.restore(async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: enemy.id });
      const scene = (await ctx.scene()).sceneId;
      for ( const e of (data.delta?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.help) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Scene.${scene}.Token.${enemy.id}.Actor.${data.actorId}`, effectId: e._id }).catch(() => {});
      }
    });

    await place(helper, 0, 0); await place(ally, 0, 2); await place(enemy, 8, 0);   // the ally stays off the squares the enemy is tried on
    await ctx.startCombat([helper, ally, enemy]);
    const engineItem = async (token, kind) => ((await ctx.call("get-actor", { actorId: token.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === kind);
    let help = null;
    for ( let i = 0; (i < 15) && !help; i++ ) { help = await engineItem(helper, "help"); if ( !help ) await pause(400); }
    if ( !ctx.expect(!!help, `the Help item is on the Guerrier (${help?.name ?? "absent"})`) ) return;
    const reachOf = async () => ctx.engine("range", { tokenId: helper.id, itemId: help._id, activityType: "utility" });
    /** The enemy is put `cells` squares from the helper (and seen there: a move that stopped short would fool every check below); rends the range problems. */
    const problems = async (cells) => {
      await place(enemy, cells, 0);
      let at = null;
      for ( let i = 0; (i < 10) && (at !== cells); i++ ) { await pause(500); at = Math.round(((await ctx.position(enemy)).x - (await ctx.position(helper)).x) / grid); }
      ctx.expect(at === cells, `the enemy stands ${cells} square(s) away (${at})`);
      return ctx.engine("rangeCheck", { tokenId: helper.id, itemId: help._id, activityType: "utility", targetIds: [enemy.id] }); };

    // ---- Without the feat: touch ----------------------------------------------------------------------------------------------------------------
    let range = await reachOf();
    ctx.expect(range?.units === "touch", `without the feat the Help reaches touch (${JSON.stringify(range)})`);
    let found;

    // ---- With the feat: 30 feet, strict boundary ---------------------------------------------------------------------------------------------------
    await lend(ctx, helper, HOF("hofHarperAgent00"));
    await pause(1200);
    range = await reachOf();
    ctx.expect((range?.value === 30) && (range?.units === "ft"), `with Harper Agent the Help reaches 30 ft (${JSON.stringify(range)})`);
    for ( const [cells, ok] of [[1, true], [5, true], [6, true], [7, false]] ) {
      found = await problems(cells);
      ctx.expect((found.length === 0) === ok, `an enemy ${cells * 5} ft away: ${ok ? "in" : "out of"} reach (${JSON.stringify(found)})`);
    }

    // ---- Perception: sees or hears --------------------------------------------------------------------------------------------------------------------
    await status(enemy, "deafened", true);
    found = await problems(6);
    ctx.expect(found.length === 0, `Deafened (it still sees) at 30 ft: in reach (${JSON.stringify(found)})`);
    await status(enemy, "deafened", false); await status(enemy, "blinded", true);
    found = await problems(6);
    ctx.expect(found.length === 0, `Blinded (it still hears) at 30 ft: in reach (${JSON.stringify(found)})`);
    await status(enemy, "deafened", true);
    found = await problems(6);
    ctx.expect(found.length === 1 && found[0].issue === "outOfRange" && found[0].unheard === true, `Blinded and Deafened at 30 ft: out of reach, and the reason is that it does not perceive him (${JSON.stringify(found)})`);
    found = await problems(1);
    ctx.expect(found.length === 0, `Blinded and Deafened at touch: in reach, the common rule (${JSON.stringify(found)})`);
    await status(enemy, "blinded", false); await status(enemy, "deafened", false);

    // ---- The Help itself, from 25 feet, without moving --------------------------------------------------------------------------------------------------
    await place(enemy, 5, 0);
    await pause(900);
    const before = await ctx.position(helper);
    await ctx.use({ tokenId: helper.id, itemId: help._id, activityType: "utility", targetTokenIds: [enemy.id] });
    let laid = [];
    for ( let i = 0; (i < 15) && !laid.length; i++ ) { laid = await marks(); if ( !laid.length ) await pause(400); }
    ctx.expect(laid.length === 1, `the Help from 25 ft lays its mark on the enemy (${laid.map(e => e.name).join(", ") || "none"})`);
    const after = await ctx.position(helper);
    ctx.expect((after.x === before.x) && (after.y === before.y), "the helper did not move");
    const weapon = ((await ctx.call("get-actor", { actorId: ally.actorId })).items ?? []).find(i => (i.type === "weapon") && i.system?.equipped && Object.values(i.system?.activities ?? {}).some(a => a.type === "attack"));
    if ( ctx.expect(!!weapon, "the Clerc has an equipped weapon") ) {
      await place(ally, 4, 0);
      await pause(900);
      const used = await ctx.use({ tokenId: ally.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [enemy.id], confirmed: true });
      await ctx.settle(used.usageMessageId).catch(() => null);
      const attack = (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "attack");
      const adv = (attack?.flags?.[MODULE_ID]?.modifiers ?? attack?.flags?.modifiers)?.advantage ?? [];
      ctx.expect(adv.some(r => r.key === "helped"), `the ally's attack has Advantage from the Help (${adv.map(r => `${r.who}.${r.key}`).join(", ") || "none"})`);
      let left = laid;
      for ( let i = 0; (i < 15) && left.length; i++ ) { left = await marks(); if ( left.length ) await pause(400); }
      ctx.expect(!left.length, "the mark is spent by the attack");
    }

    // ---- The click: the engine's own entry (`engage`) with the Help item -----------------------------------------------------------
    const clearMarks = async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: enemy.id });
      const scene = (await ctx.scene()).sceneId;
      for ( const e of (data.delta?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.help) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Scene.${scene}.Token.${enemy.id}.Actor.${data.actorId}`, effectId: e._id }).catch(() => {});
      }
    };
    const squares = async () => Math.round(Math.hypot((await ctx.position(enemy)).x - (await ctx.position(helper)).x, (await ctx.position(enemy)).y - (await ctx.position(helper)).y) / grid);
    const click = async () => {
      await clearMarks();
      await freshTurn(ctx, helper);
      const r = await ctx.engine("reachCheck", { tokenId: helper.id, targetId: enemy.id, itemId: help._id, engage: true });
      await pause(1200);
      // The use opens the activity's own window (the click does not skip it): confirm it with its first non-cancel button.
      const win = ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).find(w => /Soutien/.test(w.title ?? ""));
      if ( win ) {
        const button = (win.buttons ?? []).find(b => b.action !== "cancel" && b.action !== "close");
        ctx.log(`window "${win.title}": buttons ${JSON.stringify((win.buttons ?? []).map(b => b.action))}`);
        if ( button ) await ctx.call("answer-dialog", { id: win.id, button: button.action }).catch(err => ctx.log(`answer: ${err.message}`));
      }      let laid = [];
      for ( let i = 0; (i < 20) && !laid.length; i++ ) { laid = await marks(); if ( !laid.length ) await pause(400); }
      return { r, marks: laid.length, gap: await squares() };
    };
    // Unperceived at 15 ft: the ordinary touch Help — the helper walks next to the enemy.
    await place(helper, 0, 0); await place(enemy, 3, 0); await pause(900);
    await status(enemy, "blinded", true); await status(enemy, "deafened", true);
    let c = await click();
    ctx.log(`engaged: ${JSON.stringify(c.r.engaged)}, windows: ${JSON.stringify(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.title))}`);
    ctx.expect(c.r.reach?.normal === 1, `click, enemy blind and deaf at 15 ft: the reach is touch (${JSON.stringify(c.r.reach)})`);
    ctx.expect(c.r.moved === true && c.gap === 1 && c.marks === 1, `... the helper walked to touch (${c.gap} square) and laid the mark (${c.marks}), not from 15 ft (moved ${c.r.moved})`);
    // Perceived at 15 ft: the Help from where he stands.
    await status(enemy, "blinded", false); await status(enemy, "deafened", false);
    await place(helper, 0, 0); await place(enemy, 3, 0); await pause(900);
    c = await click();
    ctx.expect(c.r.reach?.normal === 6 && c.r.moved === false && c.gap === 3 && c.marks === 1, `click, enemy that sees at 15 ft: no move (moved ${c.r.moved}, ${c.gap} squares), mark laid (${c.marks}), reach ${JSON.stringify(c.r.reach)}`);
    // Heard but not seen across a wall that stops sight, not sound: the helper does not need to see the enemy.
    await status(enemy, "blinded", true);
    await place(helper, 0, 0); await place(enemy, 3, 0); await pause(900);
    const screen = await page(`const g = args.grid; const x = args.x + 1.5 * g;
      const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [x, args.y - 3 * g, x, args.y + 4 * g], move: 0, sight: 20, light: 20, sound: 0 }]); return w.id;`, { grid, x: home.x, y: home.y });
    ctx.restore(() => page(`await canvas.scene.deleteEmbeddedDocuments("Wall", [args.id]); return true;`, { id: screen }).catch(() => {}));
    await pause(1500);
    c = await click();
    ctx.expect(c.r.moved === false && c.gap === 3 && c.marks === 1, `click, enemy that hears (Blinded) behind a wall that stops sight but not sound: no move (moved ${c.r.moved}), mark laid from 15 ft (${c.marks}, ${c.gap} squares)`);
    await page(`await canvas.scene.deleteEmbeddedDocuments("Wall", [args.id]); return true;`, { id: screen });
    await status(enemy, "blinded", false);
    await clearMarks();

    // ---- An ability check's aid keeps its own reach ---------------------------------------------------------------------------------------------------------
    await place(helper, 0, 0); await place(ally, 3, 0);
    await pause(900);
    const aids = await ctx.engine("skillAids", { tokenId: ally.id, skill: "ath" });
    ctx.expect(!aids.some(a => a.token === helper.id), `the aid to an ability check is not offered at 15 ft (${JSON.stringify(aids)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
