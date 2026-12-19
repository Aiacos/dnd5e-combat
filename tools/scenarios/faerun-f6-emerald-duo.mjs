/**
 * Heroes of Faerun F6, brick B2: Emerald Enclave Fledgling (`emerald-enclave-fledgling`, premium module `dnd-heroes-faerun` 2.1.1), Duo (`helpSwap`),
 * « Arène de test ». Terms (term sheet F6, item 2): when the bearer takes the Help action he may swap places with a willing ally within 5 feet; the
 * ally accepts or refuses; the swap costs no movement and provokes no opportunity attack; an Incapacitated ally is not offered (greyed, forceable).
 * The Guerrier is the bearer (the engine's Help item on the Zombi, or the Help given to a check), the Clerc the ally, the Zombi the enemy that touches
 * the bearer only. Nobody plays the two creatures here (the GM answers both), so the pick is the consent; the ally's own window, its refusal and its
 * player are played in faerun-f6-emerald-duo-joueur.
 *  - the Clerc belongs to a player who is not connected: nothing is asked, nobody moves;
 *  - accepted: each stands on the other's square, the cost is the Action alone, no movement is spent by either; the same move made as a plain walk
 *    WOULD open an opportunity attack (the engine's own list names the Zombi) and the swap opens none (Reaction kept, no line);
 *  - the bearer says « No », or closes his window: nobody moves and nobody answers in his place (not the GM either);
 *  - an ally at 10 feet (the limit) is greyed: « give up » moves nobody and writes no forced line; « do it anyway » swaps and the GM writes the forced line;
 *  - an ally 15 feet away is not listed at all; a Stunned ally next to him is greyed the same way, and when it is forced the GM answers for it;
 *  - the Help given to an ability check offers the same swap; a creature without the feat that takes the Help action: nothing is offered.
 * Restores: positions, statuses, ownership, lent items, marks, combat.
 */
import { lend, answerChoice, buttonLike } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { clearLog, waitLine, linesLike, freshTurn } from "../lib/faerun-f6.mjs";

const MODULE_ID = "dnd5e-combat";
const SWAP = /swap places with an ally within reach|échanger sa place avec un allié/i;
const FORCE = /cannot be swapped with|Échange impossible/i;
const ASK_ALLY = /Duo — |offers to swap places|propose d'échanger sa place/i;

export default {
  name: "faerun F6 B2 — Emerald Enclave Fledgling: the Duo, a swap of places with a willing ally when the bearer takes the Help action (helpSwap)",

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
    const home = homes.get(helper.id);
    const spot = (dx, dy) => ({ x: home.x + (dx * grid), y: home.y + (dy * grid) });
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: spot(dx, dy).x, y: spot(dx, dy).y, elevation: 0 });
    const status = (t, id, on) => page(`await canvas.tokens.get(args.t).actor.toggleStatusEffect(args.id, { active: args.on }); return true;`, { t: t.id, id, on });
    for ( const t of [helper, ally] ) ctx.restore(() => status(t, "stunned", false).catch(() => {}));
    const marks = async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: enemy.id });
      return (data.delta?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.help);
    };
    const clearMarks = async () => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: enemy.id });
      const scene = (await ctx.scene()).sceneId;
      for ( const e of (data.delta?.effects ?? []).filter(e => e.flags?.[MODULE_ID]?.help) ) {
        await ctx.call("remove-embedded-effect", { uuid: `Scene.${scene}.Token.${enemy.id}.Actor.${data.actorId}`, effectId: e._id }).catch(() => {});
      }
    };
    ctx.restore(clearMarks);
    const hp0 = await ctx.hp(enemy);
    ctx.restore(() => ctx.setHp(enemy, hp0));
    const at = async t => { const p = await ctx.position(t); return { x: p.x, y: p.y }; };
    const same = (a, b) => (a.x === b.x) && (a.y === b.y);
    const snapshot = async () => ({ helper: await at(helper), ally: await at(ally), enemy: await at(enemy) });
    const spent = async t => (await ctx.engine("movement", { tokenId: t.id })).combat?.spent ?? null;
    const budgetOf = async t => { const b = await ctx.engine("budget", { tokenId: t.id }); return { action: b.action, bonus: b.bonus, reaction: b.reaction }; };

    // The enemy touches the bearer only (at his left): after a swap the bearer is out of its reach, so a plain walk to the ally's square would provoke.
    await place(helper, 0, 0); await place(ally, 1, 0); await place(enemy, -1, 0);
    await ctx.startCombat([helper, ally, enemy]);
    const engineItem = async (token, kind) => ((await ctx.call("get-actor", { actorId: token.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === kind);
    let help = null;
    for ( let i = 0; (i < 15) && !help; i++ ) { help = await engineItem(helper, "help"); if ( !help ) await pause(400); }
    if ( !ctx.expect(!!help, `the Help item is on the Guerrier (${help?.name ?? "absent"})`) ) return;
    const allyHelp = await engineItem(ally, "help");
    ctx.expect(!!allyHelp, `the Help item is on the Clerc too (${allyHelp?.name ?? "absent"})`);
    await lend(ctx, helper, HOF("hofEmeraldEnclav"));
    await pause(1500);

    /**
     * One Help by `who` (the bearer unless told otherwise), on the enemy or, with `check`, given to `check`'s ability check, with the answers given:
     * `helperAnswer` (a label pattern, "close", or null when no window is expected), `insist` (a label pattern for the second question), `allyAnswer`.
     */
    const duo = async ({ helperAnswer=null, insist=null, allyAnswer=null, who=helper, item=help, check=null, signal }) => {
      await clearMarks(); await freshTurn(ctx, helper); await freshTurn(ctx, ally); await freshTurn(ctx, enemy);
      await clearLog(ctx);
      const start = await snapshot();
      const before = { helper: await spent(helper), ally: await spent(ally) };
      if ( check ) await ctx.engine("skillAid", { tokenId: check.id, helperTokenId: who.id, kind: "help", skill: "ath" });
      else await ctx.use({ tokenId: who.id, itemId: item._id, activityType: "utility", targetTokenIds: [enemy.id] });
      const out = { start, asked: null, forced: null, askedAlly: null };
      if ( helperAnswer ) {
        out.asked = await answerChoice(ctx, SWAP, helperAnswer === "close" ? null : buttonLike(helperAnswer), { ms: 20000 });
        if ( insist && out.asked?.answered ) out.forced = await answerChoice(ctx, FORCE, buttonLike(insist), { ms: 20000 });
        if ( allyAnswer ) out.askedAlly = await answerChoice(ctx, ASK_ALLY, allyAnswer === "close" ? null : buttonLike(allyAnswer), { ms: 6000 });
      }
      out.line = signal ? await waitLine(ctx, signal) : null;
      await pause(1500);
      out.end = await snapshot();
      out.budget = { helper: await budgetOf(helper), enemy: await budgetOf(enemy) };
      out.moved = { helper: before.helper !== (await spent(helper)), ally: before.ally !== (await spent(ally)) };
      out.lines = await linesLike(ctx, /./);
      return out;
    };
    const stayed = r => same(r.end.helper, r.start.helper) && same(r.end.ally, r.start.ally);
    const swapped = r => same(r.end.helper, r.start.ally) && same(r.end.ally, r.start.helper);
    const forcedLine = r => r.lines.filter(l => /rule overridden by/i.test(l));
    const noWindow = async re => !(await answerChoice(ctx, re, null, { ms: 3000 }));
    const reset = async (dx = 1) => { await place(ally, 0, 4); await place(helper, 0, 0); await place(ally, dx, 0); await pause(800); };
    const ally1 = new RegExp(ally.name, "i");
    let r;

    // ---- The ally's player is not connected: nothing is asked, nobody moves, the GM is told ---------------------------------------------------
    const owned = await page(`return game.actors.get(args.a).hasPlayerOwner;`, { a: ally.actorId });
    ctx.expect(owned === true, `the Clerc belongs to a player of the world, who is not connected (${owned})`);
    r = await duo({ helperAnswer: ally1, signal: /nothing asked of .* \(absent\)/i });
    ctx.expect(!!r.line && stayed(r) && await noWindow(ASK_ALLY), `an ally whose player is absent is not asked: nobody moves (${r.line ?? "no line"})`);
    // From here nobody owns the two creatures: the GM answers their windows.
    const own = await page(`const saved = {};
      for ( const id of [args.a, args.b] ) { const actor = game.actors.get(id); saved[id] = foundry.utils.deepClone(actor.toObject().ownership);
        const upd = {}; for ( const u of game.users ) if ( !u.isGM ) upd["ownership." + u.id] = 0; await actor.update(upd); }
      return saved;`, { a: ally.actorId, b: helper.actorId });
    ctx.restore(() => page(`for ( const [id, o] of Object.entries(args.saved) ) { const a = game.actors.get(id); const now = a.toObject().ownership; const upd = {}; for ( const k of Object.keys(now) ) if ( !(k in o) ) upd["ownership.-=" + k] = null; for ( const [k, v] of Object.entries(o) ) upd["ownership." + k] = v; await a.update(upd); } return true;`, { saved: own }).catch(() => {}));
    await pause(1000);

    // ---- Accepted, and no opportunity attack -----------------------------------------------------------------------------------------------------
    const walk = await ctx.engine("threats", { tokenId: helper.id, point: { x: spot(1, 0).x + (grid / 2), y: spot(1, 0).y + (grid / 2) } });
    ctx.expect(walk.includes("Zombi"), `control: the same move as a plain walk WOULD provoke the Zombi's opportunity attack (${JSON.stringify(walk)})`);
    r = await duo({ helperAnswer: ally1, signal: /swap places$/i });
    ctx.expect(!!r.asked && !r.askedAlly && await noWindow(ASK_ALLY), `the same person answers for both: the bearer's window only (${r.asked?.title ?? "none"}), no second window`);
    ctx.expect(r.lines.some(l => /the pick is the consent/i.test(l)), "the engine says the pick is the consent");
    ctx.expect(swapped(r), `accepted: each stands on the other's square (${JSON.stringify(r.end)} from ${JSON.stringify(r.start)})`);
    ctx.expect(r.budget.helper.action === 0 && r.budget.helper.bonus === 1 && r.budget.helper.reaction === 1, `accepted: the cost is the Action alone (${JSON.stringify(r.budget.helper)})`);
    ctx.expect(!r.moved.helper && !r.moved.ally, `accepted: no movement spent by either (${JSON.stringify(r.moved)})`);
    ctx.expect(same(r.end.enemy, r.start.enemy) && r.budget.enemy.reaction === 1 && !r.lines.some(l => /opportunity/i.test(l)), `accepted: no opportunity attack, though the bearer left the enemy's reach (Reaction ${r.budget.enemy.reaction})`);
    ctx.expect((await marks()).length === 1, "accepted: the Help's own mark is laid on the enemy");
    await reset();

    // ---- « No », closed ---------------------------------------------------------------------------------------------------------------------------
    r = await duo({ helperAnswer: /^No/i, signal: /keeps its place \(none\)/i });
    ctx.expect(!!r.asked && !!r.line && stayed(r), `the bearer says « No »: nobody moves (${r.line ?? "no line"})`);
    r = await duo({ helperAnswer: "close", signal: /keeps its place \(none\)/i });
    ctx.expect(!!r.asked && !!r.line && stayed(r), `the bearer's window is closed: nobody moves, and nobody answers in his place (${r.line ?? "no line"})`);

    // ---- Greyed: the limit, forceable ---------------------------------------------------------------------------------------------------------------
    await reset(2);
    r = await duo({ helperAnswer: ally1, insist: /Give up|Renoncer/i, signal: /gives up the swap/i });
    ctx.expect(!!r.forced && !!r.line && stayed(r) && !forcedLine(r).length, `an ally at 10 feet: the reasons are shown, « give up »: nobody moves, no forced line (${r.line ?? "no line"})`);
    r = await duo({ helperAnswer: ally1, insist: /Do it anyway|Le faire quand même/i, signal: /swap places \(forced: far\)/i });
    ctx.expect(!!r.forced && swapped(r) && forcedLine(r).length === 1, `an ally at 10 feet, « do it anyway »: they swap, the GM writes ONE forced line (${forcedLine(r).length}; ${r.line ?? "no line"})`);
    await reset(3);
    // Other creatures of the arena may stand within 10 feet: the bearer's window then opens (and is answered « No »), but the Clerc is not in it.
    r = await duo({ helperAnswer: /^No/i, signal: /keeps its place \(none\)|no ally within reach/i });
    ctx.expect(!!r.line && stayed(r) && !(r.asked?.buttons ?? []).includes(ally.name), `an ally 15 feet away is not listed at all (${r.line ?? "no line"}; window: ${JSON.stringify(r.asked?.buttons ?? null)})`);

    // ---- Greyed: Incapacitated ----------------------------------------------------------------------------------------------------------------------
    await reset(1);
    await status(ally, "stunned", true); await pause(800);
    r = await duo({ helperAnswer: ally1, insist: /Give up|Renoncer/i, signal: /gives up the swap/i });
    ctx.expect(!!r.forced && !!r.line && stayed(r) && !forcedLine(r).length, `a Stunned ally: the reason is shown, « give up »: nobody moves, no forced line (${r.line ?? "no line"})`);
    r = await duo({ helperAnswer: ally1, insist: /Do it anyway|Le faire quand même/i, signal: /swap places \(forced: incapacitated\)/i });
    ctx.expect(!!r.forced && !r.askedAlly && swapped(r) && forcedLine(r).length === 1, `a Stunned ally, « do it anyway »: no window for it, they swap, ONE forced line (${forcedLine(r).length}; ${r.line ?? "no line"})`);
    ctx.expect(r.lines.some(l => /cannot consent \(Incapacitated\), the GM answers for it/i.test(l)), "the GM says it answers for the Stunned ally");
    await status(ally, "stunned", false); await reset();

    // ---- The Help given to an ability check ---------------------------------------------------------------------------------------------------------
    r = await duo({ check: ally, helperAnswer: ally1, signal: /swap places$/i });
    ctx.expect(!!r.asked && swapped(r), `the Help given to the Clerc's check offers the same swap, and it happens (${r.line ?? "no line"})`);
    await reset();
    if ( ctx.expect(!!allyHelp, "the Clerc has a Help item") ) {
      r = await duo({ who: ally, check: helper, signal: /helps .* with their .* check/i });
      ctx.expect(!!r.line && await noWindow(SWAP) && stayed(r) && !r.lines.some(l => /keeps its place|no ally within reach|swap places/i.test(l)), `a creature without the feat that helps a check: nothing is offered (${r.line ?? "no line"})`);
      r = await duo({ who: ally, item: allyHelp, signal: /distracts/i });
      ctx.expect(!!r.line && await noWindow(SWAP) && stayed(r) && !r.lines.some(l => /keeps its place|no ally within reach|swap places/i.test(l)), `a creature without the feat that takes the Help action: nothing is offered (${r.line ?? "no line"})`);
    }
  }
};
