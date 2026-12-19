/**
 * Heroes of Faerun F6, brick B2, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène de test »:
 * Emerald Enclave Fledgling's Duo. The Guerrier is the bearer, the Clerc the ally, the Zombi the enemy.
 * Phase A (the Clerc belongs to the player alone, nobody owns the Guerrier: the GM answers the bearer's window):
 *  1. the ally's window opens at the PLAYER's client, never at the GM's; « Swap places » there: the two stand on each other's square;
 *  2. « Stay where I am » there, and closing the window there: nobody moves;
 *  3. the Clerc moves out of reach while the window is open, then the player accepts: the GM reads again, nobody swaps;
 *  4. the Guerrier is Stunned while the window is open, then the player accepts: nobody swaps.
 * Phase B (the player owns both, so the same person answers for the bearer and the ally):
 *  5. the bearer's window opens at the player's client; picking the Clerc is the consent: no second window, they swap;
 *  6. the bearer's window is closed at the player's client: nothing moves, and the GM is not asked in his place;
 *  7. a client that answers with an id the GM never offered (a foe's) cannot swap anybody: the GM says « not offered ».
 * Not played: a window left unanswered until the GM's delay (240 s), a second player.
 * Puts back: ownership, positions, statuses, lent items, marks, combat, the client's query handler.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { clearLog, waitLine, freshTurn } from "../lib/faerun-f6.mjs";

const PLAYER = "claude player";
const MODULE_ID = "dnd5e-combat";
const SWAP = "swap places with an ally within reach|échanger sa place avec un allié";
const ASK_ALLY = "offers to swap places|propose d'échanger sa place";

export default {
  name: "faerun F6 B2 — player's client: the Duo windows open for the player of the ally and of the bearer, never in the GM's place",
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const helper = await ctx.token("Guerrier"); const ally = await ctx.token("Clerc"); const enemy = await ctx.token("Zombi");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const homes = new Map();
    for ( const t of [helper, ally, enemy] ) homes.set(t.id, await ctx.position(t));
    for ( const t of [helper, ally, enemy] ) ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: homes.get(t.id).x, y: homes.get(t.id).y, elevation: homes.get(t.id).elevation }).catch(() => {}));
    const home = homes.get(helper.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const at = async t => { const p = await ctx.position(t); return { x: p.x, y: p.y }; };
    const same = (a, b) => (a.x === b.x) && (a.y === b.y);
    const status = (t, id, on) => script(`await canvas.tokens.get(args.t).actor.toggleStatusEffect(args.id, { active: args.on }); return true;`, { t: t.id, id, on });
    ctx.restore(() => status(helper, "stunned", false).catch(() => {}));
    const clearMarks = async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: enemy.id });
      const scene = (await ctx.scene()).sceneId;
      for ( const e of (data.delta?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.help) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Scene.${scene}.Token.${enemy.id}.Actor.${data.actorId}`, effectId: e._id }).catch(() => {});
      }
    };
    ctx.restore(clearMarks);

    const own = await script(`const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const saved = {};
      for ( const id of [args.helper, args.ally] ) saved[id] = foundry.utils.deepClone(game.actors.get(id).toObject().ownership);
      return { userId: u.id, saved };`, { user: PLAYER, helper: helper.actorId, ally: ally.actorId });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`for ( const [id, o] of Object.entries(args.saved) ) { const a = game.actors.get(id); const now = a.toObject().ownership; const upd = {}; for ( const k of Object.keys(now) ) if ( !(k in o) ) upd["ownership.-=" + k] = null; for ( const [k, v] of Object.entries(o) ) upd["ownership." + k] = v; await a.update(upd); } return true;`, { saved: own.saved }).catch(() => {}));
    /** Who owns what: the player alone owns `owned` (an array of actor ids), nobody else does the others. */
    const ownership = ids => script(`const u = game.users.getName(args.user);
      for ( const id of [args.helper, args.ally] ) { const a = game.actors.get(id); const upd = {};
        for ( const x of game.users ) if ( !x.isGM ) upd["ownership." + x.id] = 0;
        if ( args.owned.includes(id) ) upd["ownership." + u.id] = 3;
        await a.update(upd); }
      return true;`, { user: PLAYER, helper: helper.actorId, ally: ally.actorId, owned: ids });
    await ownership([ally.actorId]);
    await pause(1000);
    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: ally.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the ally, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    await place(helper, 0, 0); await place(ally, 1, 0); await place(enemy, -1, 0);
    await ctx.startCombat([helper, ally, enemy]);
    const engineItem = async (token, kind) => ((await ctx.call("get-actor", { actorId: token.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === kind);
    let help = null;
    for ( let i = 0; (i < 15) && !help; i++ ) { help = await engineItem(helper, "help"); if ( !help ) await pause(400); }
    if ( !ctx.expect(!!help, `the Help item is on the Guerrier (${help?.name ?? "absent"})`) ) return;
    await lend(ctx, helper, HOF("hofEmeraldEnclav"));
    await pause(1500);

    /** The player's window matching `pattern` at the player's client: answered by the button `button` (a label pattern), or closed (`button` null). */
    const atPlayer = (pattern, button) => ctx.asPlayer(`
      const re = new RegExp(args.pattern, "i");
      const w = [...foundry.applications.instances.values()].find(a => a.rendered && re.test(a.element?.textContent ?? ""));
      if ( !w ) return null;
      const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
      if ( args.button === null ) { await w.close(); return { buttons: buttons.map(b => b.text), clicked: "closed" }; }
      const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
      if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
      return { buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };`, { pattern, button });
    /** Waits for the player's window and answers it; the GM's own windows are listed meanwhile (the answer must never be asked of him). */
    const answerAtPlayer = async (pattern, button, { before=null }={}) => {
      let seen = null; let atGm = [];
      for ( const stop = Date.now() + 30000; Date.now() < stop && !seen; await pause(700) ) {
        atGm = atGm.concat(((await ctx.call("list-dialogs", { dialogsOnly: true, details: true }).catch(() => null))?.windows ?? []).map(w => `${w.title ?? ""} ${w.content ?? w.text ?? ""}`).filter(t => new RegExp(pattern, "i").test(t)));
        if ( before && await ctx.asPlayer(`return [...foundry.applications.instances.values()].some(a => a.rendered && new RegExp(args.p, "i").test(a.element?.textContent ?? ""));`, { p: pattern }) ) await before();
        seen = await atPlayer(pattern, button);
      }
      return { seen, atGm };
    };

    /**
     * One Help on the enemy. `bearer`: how the bearer's window is answered (at the GM in phase A, with `bearerAt: "player"` at the player's client);
     * `ally`: a label pattern (or null: closed) for the ally's window at the player's client, or `false` when none is expected; `before`: run once the
     * ally's window is open.
     */
    const duo = async ({ bearer=null, bearerAt="gm", ally: allyButton=false, before=null }={}) => {
      await clearMarks(); await freshTurn(ctx, helper); await freshTurn(ctx, ally);
      await clearLog(ctx);
      const start = { helper: await at(helper), ally: await at(ally) };
      await ctx.use({ tokenId: helper.id, itemId: help._id, activityType: "utility", targetTokenIds: [enemy.id] });
      const out = { start, asked: null, seen: null, atGm: [], bearerAtGm: [] };
      if ( bearerAt === "gm" ) out.asked = await answerChoice(ctx, new RegExp(SWAP, "i"), buttonLike(/Clerc/i), { ms: 20000 });
      else {
        const r = await answerAtPlayer(SWAP, bearer === null ? null : "Clerc");
        out.asked = r.seen; out.bearerAtGm = r.atGm;
      }
      if ( allyButton !== false ) { const r = await answerAtPlayer(ASK_ALLY, allyButton, { before }); out.seen = r.seen; out.atGm = r.atGm; }
      await pause(2500);
      out.end = { helper: await at(helper), ally: await at(ally) };
      return out;
    };
    const stayed = r => same(r.end.helper, r.start.helper) && same(r.end.ally, r.start.ally);
    const swapped = r => same(r.end.helper, r.start.ally) && same(r.end.ally, r.start.helper);
    const reset = async () => { await place(ally, 0, 4); await place(helper, 0, 0); await place(ally, 1, 0); await pause(800); };

    // ---- Phase A ----------------------------------------------------------------------------------------------------------------------------------------
    let r = await duo({ ally: "Swap places|Échanger les places" });
    ctx.expect(!!r.asked, "the bearer's window is answered at the GM (no player owns the bearer)");
    ctx.expect(!!r.seen?.clicked, `the ally's window opens at the player's client and is answered (${r.seen?.buttons?.join(" | ") ?? "no window"})`);
    ctx.expect(!r.atGm.length, `not at the GM while the player is connected${r.atGm.length ? ` (« ${r.atGm[0].slice(0, 80)} »)` : ""}`);
    ctx.expect(swapped(r), `accepted by the player: each stands on the other's square (${JSON.stringify(r.end)} from ${JSON.stringify(r.start)})`);
    await reset();
    r = await duo({ ally: "Stay where I am|Rester à ma place" });
    ctx.expect(!!r.seen?.clicked && !r.atGm.length && stayed(r), `refused by the player at his own client: nobody moves (${JSON.stringify(r.end)})`);
    r = await duo({ ally: null });
    ctx.expect(r.seen?.clicked === "closed" && !r.atGm.length && stayed(r), `the ally's window closed by the player: nobody moves, and the GM is not asked in his place (${r.seen?.clicked})`);
    // The Clerc moves out of reach while the window is open, then the player accepts.
    r = await duo({ ally: "Swap places|Échanger les places", before: () => place(ally, 4, 0) });
    ctx.expect(same(r.end.helper, r.start.helper) && same(r.end.ally, { x: home.x + (4 * grid), y: home.y }), `the ally moved out of reach while answering: the GM reads again, nobody swaps (${JSON.stringify(r.end)})`);
    await reset();
    r = await duo({ ally: "Swap places|Échanger les places", before: () => status(helper, "stunned", true) });
    ctx.expect(stayed(r), `the bearer is Stunned while the ally answers: nobody swaps (${JSON.stringify(r.end)})`);
    await status(helper, "stunned", false); await reset();

    // ---- Phase B: the player owns both creatures ------------------------------------------------------------------------------------------------------
    await ownership([helper.actorId, ally.actorId]);
    await pause(1500);
    r = await duo({ bearerAt: "player", bearer: "Clerc" });
    ctx.expect(!!r.asked?.clicked && !r.bearerAtGm.length, `the bearer's window opens at the player's client, never at the GM's (${r.asked?.buttons?.join(" | ") ?? "no window"})`);
    ctx.expect(!(await atPlayer(ASK_ALLY, "Swap places")), "the same person answers for both: no second window at the player's client");
    ctx.expect(swapped(r), `the pick is the consent: each stands on the other's square (${JSON.stringify(r.end)} from ${JSON.stringify(r.start)})`);
    await reset();
    r = await duo({ bearerAt: "player", bearer: null });
    const gmWindow = (await ctx.call("list-dialogs", { dialogsOnly: true, details: true }).catch(() => null))?.windows?.some(w => new RegExp(SWAP, "i").test(`${w.title ?? ""} ${w.content ?? w.text ?? ""}`));
    ctx.expect(r.asked?.clicked === "closed" && !r.bearerAtGm.length && !gmWindow && stayed(r), `the bearer's window closed at the player's client: nothing moves, the GM is not asked in his place (${r.asked?.clicked})`);
    // A client that answers with an id the GM never offered.
    const QUERY = "dnd5e-combat.choice";
    const foe = await script(`return canvas.tokens.get(args.t).document.uuid;`, { t: enemy.id });
    await ctx.asPlayer(`if ( !CONFIG.queries.__choiceOrig ) CONFIG.queries.__choiceOrig = CONFIG.queries[args.q]; CONFIG.queries[args.q] = async () => ({ id: args.id }); return true;`, { q: QUERY, id: foe });
    ctx.restore(() => ctx.asPlayer(`if ( CONFIG.queries.__choiceOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__choiceOrig; delete CONFIG.queries.__choiceOrig; } return true;`, { q: QUERY }).catch(() => {}));
    await clearMarks(); await freshTurn(ctx, helper); await clearLog(ctx);
    const start = { helper: await at(helper), ally: await at(ally), enemy: await at(enemy) };
    await ctx.use({ tokenId: helper.id, itemId: help._id, activityType: "utility", targetTokenIds: [enemy.id] });
    const line = await waitLine(ctx, /keeps its place \(notOffered\)/i);
    ctx.expect(!!line && same(await at(helper), start.helper) && same(await at(ally), start.ally) && same(await at(enemy), start.enemy), `a forged answer naming a foe: the GM says it was not offered, nobody moves (${line ?? "no line"})`);
  }
};
