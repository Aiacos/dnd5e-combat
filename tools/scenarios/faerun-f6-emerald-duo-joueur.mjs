/**
 * Heroes of Faerun F6, brick B2, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène de test »:
 * Emerald Enclave Fledgling's Duo. The Guerrier is the bearer (nobody owns him: the GM answers his window), the Clerc is the ally and belongs to the
 * player alone.
 *  1. the ally's window opens at the PLAYER's client, never at the GM's; « Swap places » there: the two stand on each other's square;
 *  2. « Stay where I am » there: nobody moves;
 *  3. a client that would answer « yes » to everything cannot swap an ally the GM did not offer (an ally 3 squares away): the GM never asks, nobody moves.
 * Not played: a window left unanswered until the GM's delay (240 s), a second player.
 * Puts back: ownership, positions, statuses, lent items, marks, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { clearLog, waitLine, freshTurn } from "../lib/faerun-f6.mjs";

const PLAYER = "claude player";
const MODULE_ID = "dnd5e-combat";
const SWAP = /swap places with an ally within reach|échanger sa place avec un allié/i;
const ASK_ALLY = "offers to swap places|propose d'échanger sa place";

export default {
  name: "faerun F6 B2 — player's client: the Duo window opens for the player of the ally the bearer swaps with",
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
      const set = async (id, level) => { const a = game.actors.get(id); const upd = {}; for ( const x of game.users ) if ( !x.isGM ) upd["ownership." + x.id] = 0; upd["ownership." + u.id] = level; await a.update(upd); };
      await set(args.helper, 0); await set(args.ally, 3);
      return { userId: u.id, saved };`, { user: PLAYER, helper: helper.actorId, ally: ally.actorId });
    if ( !ctx.expect(!!own && !own.error, `the player account « ${PLAYER} » exists (${own?.error ?? "ok"})`) ) return;
    ctx.restore(() => script(`for ( const [id, o] of Object.entries(args.saved) ) { const a = game.actors.get(id); const now = a.toObject().ownership; const upd = {}; for ( const k of Object.keys(now) ) if ( !(k in o) ) upd["ownership.-=" + k] = null; for ( const [k, v] of Object.entries(o) ) upd["ownership." + k] = v; await a.update(upd); } return true;`, { saved: own.saved }).catch(() => {}));
    await pause(1000);
    const readWho = () => ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.lead)?.actor;
      return { gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner, active: !!game.modules.get("dnd5e-combat")?.api?.active };`, { scene: sceneId, lead: ally.id });
    let who = await readWho();
    for ( let i = 0; (i < 10) && !who?.owner; i++ ) { await pause(1500); who = await readWho(); }
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, `a player client owning the ally, an active GM, the Core active (${JSON.stringify(who)})`) ) return;

    await place(helper, 0, 0); await place(ally, 1, 0); await place(enemy, 0, 1);
    await ctx.startCombat([helper, ally, enemy]);
    const engineItem = async (token, kind) => ((await ctx.call("get-actor", { actorId: token.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === kind);
    let help = null;
    for ( let i = 0; (i < 15) && !help; i++ ) { help = await engineItem(helper, "help"); if ( !help ) await pause(400); }
    if ( !ctx.expect(!!help, `the Help item is on the Guerrier (${help?.name ?? "absent"})`) ) return;
    await lend(ctx, helper, HOF("hofEmeraldEnclav"));
    await pause(1500);

    /** The player's window matching `pattern` at the player's client, answered by `button` (a label pattern); null when none is open. */
    const atPlayer = (pattern, button) => ctx.asPlayer(`
      const re = new RegExp(args.pattern, "i");
      const w = [...foundry.applications.instances.values()].find(a => a.rendered && re.test(a.element?.textContent ?? ""));
      if ( !w ) return null;
      const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
      const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
      if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
      return { buttons: buttons.map(b => b.text), clicked: pick?.text ?? null };`, { pattern, button });

    /** One Help on the enemy; the GM answers the bearer's window (the Clerc), the player's client answers the ally's with `button`. */
    const duo = async (button, { expectWindow=true }={}) => {
      await clearMarks(); await freshTurn(ctx, helper); await freshTurn(ctx, ally);
      await clearLog(ctx);
      const start = { helper: await at(helper), ally: await at(ally) };
      await ctx.use({ tokenId: helper.id, itemId: help._id, activityType: "utility", targetTokenIds: [enemy.id] });
      let asked = null; let seen = null; let atGm = [];
      if ( expectWindow ) {
        asked = await answerChoice(ctx, SWAP, buttonLike(new RegExp(ally.name, "i")), { ms: 20000 });
        for ( const stop = Date.now() + 30000; Date.now() < stop && !seen; await pause(700) ) {
          atGm = atGm.concat(((await ctx.call("list-dialogs", { dialogsOnly: true, details: true }).catch(() => null))?.windows ?? []).map(w => `${w.title ?? ""} ${w.content ?? w.text ?? ""}`).filter(t => new RegExp(ASK_ALLY, "i").test(t)));
          seen = await atPlayer(ASK_ALLY, button);
        }
      }
      await pause(2500);
      return { start, end: { helper: await at(helper), ally: await at(ally) }, asked, seen, atGm };
    };

    // 1. Accepted at the player's client.
    let r = await duo("Swap places|Échanger les places");
    ctx.expect(!!r.asked, "the bearer's window is answered at the GM (no player owns the bearer)");
    ctx.expect(!!r.seen?.clicked, `the ally's window opens at the player's client and is answered (${r.seen?.buttons?.join(" | ") ?? "no window"})`);
    ctx.expect(!r.atGm.length, `not at the GM while the player is connected${r.atGm.length ? ` (« ${r.atGm[0].slice(0, 80)} »)` : ""}`);
    ctx.expect(same(r.end.helper, r.start.ally) && same(r.end.ally, r.start.helper), `accepted by the player: each stands on the other's square (${JSON.stringify(r.end)} from ${JSON.stringify(r.start)})`);
    await place(helper, 0, 0); await place(ally, 1, 0); await pause(800);

    // 2. Refused at the player's client.
    r = await duo("Stay where I am|Rester à ma place");
    ctx.expect(!!r.seen?.clicked && !r.atGm.length, "the player answers « Stay where I am » at his own client, never at the GM");
    ctx.expect(same(r.end.helper, r.start.helper) && same(r.end.ally, r.start.ally), `refused by the player: nobody moves (${JSON.stringify(r.end)})`);

    // 3. A client that says « yes » to everything cannot swap an ally the GM did not offer.
    const QUERY = "dnd5e-combat.allyReaction";
    await ctx.asPlayer(`if ( !CONFIG.queries.__allyOrig ) CONFIG.queries.__allyOrig = CONFIG.queries[args.q]; CONFIG.queries[args.q] = async () => ({ answer: "yes", destination: null }); return true;`, { q: QUERY });
    ctx.restore(() => ctx.asPlayer(`if ( CONFIG.queries.__allyOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__allyOrig; delete CONFIG.queries.__allyOrig; } return true;`, { q: QUERY }).catch(() => {}));
    await place(ally, 3, 0); await pause(1000);
    r = await duo(null, { expectWindow: false });
    const line = await waitLine(ctx, /no ally within reach/i);
    ctx.expect(!!line && same(r.end.helper, r.start.helper) && same(r.end.ally, r.start.ally), `an ally 3 squares away is never asked, whatever a client would answer: nobody moves (${line ?? "no line"})`);
  }
};
