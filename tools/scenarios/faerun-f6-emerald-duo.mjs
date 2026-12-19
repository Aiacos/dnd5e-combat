/**
 * Heroes of Faerun F6, brick B2: Emerald Enclave Fledgling (`emerald-enclave-fledgling`, premium module `dnd-heroes-faerun` 2.1.1), Duo (`helpSwap`),
 * « Arène de test ». Terms (term sheet F6, item 2): when the bearer takes the Help action he may swap places with a willing ally within 5 feet; the
 * ally's player (else the GM) accepts or refuses; the swap costs no movement and provokes no opportunity attack; an Incapacitated ally is not offered.
 * The Guerrier is the bearer (the engine's Help item on the Zombi), the Clerc the ally, nobody owns them: the GM answers both windows.
 *  - accepted: the two stand exactly on each other's square, the Help's cost is the Action alone (Bonus Action and Reaction unchanged), the enemy that
 *    touches both has no opportunity attack (its Reaction is kept, no line);
 *  - the ally refuses, the ally's window is closed, the bearer says « No », the bearer's window is closed: nobody moves, each with its line;
 *  - the ally's player is not connected: nothing is asked, nobody moves (the GM is told); from then on nobody owns the two creatures;
 *  - an ally at 3 squares, an ally Stunned: not offered (the line says so, no window opens);
 *  - the bearer is Stunned while the ally is thinking: the GM reads again and nothing moves;
 *  - a creature without the feat that takes the Help action: nothing is offered.
 * Restores: positions, statuses, lent items, marks, combat.
 */
import { lend, answerChoice, buttonLike } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes } from "../lib/faerun-f3.mjs";
import { clearLog, waitLine, linesLike, freshTurn } from "../lib/faerun-f6.mjs";

const MODULE_ID = "dnd5e-combat";
const SWAP = /swap places with an ally within reach|échanger sa place avec un allié/i;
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

    await place(helper, 0, 0); await place(ally, 1, 0); await place(enemy, 0, 1);
    await ctx.startCombat([helper, ally, enemy]);
    const engineItem = async (token, kind) => ((await ctx.call("get-actor", { actorId: token.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === kind);
    let help = null;
    for ( let i = 0; (i < 15) && !help; i++ ) { help = await engineItem(helper, "help"); if ( !help ) await pause(400); }
    if ( !ctx.expect(!!help, `the Help item is on the Guerrier (${help?.name ?? "absent"})`) ) return;
    const allyHelp = await engineItem(ally, "help");
    await lend(ctx, helper, HOF("hofEmeraldEnclav"));
    await pause(1500);
    const budgetOf = async t => { const b = await ctx.engine("budget", { tokenId: t.id }); return { action: b.action, bonus: b.bonus, reaction: b.reaction }; };

    /**
     * One Help on the enemy by `who` (the bearer unless told otherwise) with the answers given: `helperAnswer` (a label pattern, "close", or null to leave
     * the window to nobody: only used when no window is expected), `allyAnswer` likewise, `meanwhile` run before the ally's answer. Rends what was seen.
     */
    const duo = async ({ helperAnswer=null, allyAnswer=null, meanwhile=null, who=helper, item=help, signal }) => {
      await clearMarks(); await freshTurn(ctx, helper); await freshTurn(ctx, ally); await freshTurn(ctx, enemy);
      await clearLog(ctx);
      const start = { helper: await at(helper), ally: await at(ally), enemy: await at(enemy) };
      await ctx.use({ tokenId: who.id, itemId: item._id, activityType: "utility", targetTokenIds: [enemy.id] });
      const out = { start, asked: null, askedAlly: null };
      if ( helperAnswer ) {
        out.asked = await answerChoice(ctx, SWAP, helperAnswer === "close" ? null : buttonLike(helperAnswer), { ms: 20000 });
        if ( allyAnswer && (helperAnswer !== "close") && !/^No/i.test(String(helperAnswer)) ) {
          out.askedAlly = await answerChoice(ctx, ASK_ALLY, allyAnswer === "close" ? null : buttonLike(allyAnswer), { ms: 20000, before: meanwhile });
        }
      }
      out.line = signal ? await waitLine(ctx, signal) : null;
      await pause(1500);
      out.end = { helper: await at(helper), ally: await at(ally), enemy: await at(enemy) };
      out.budget = { helper: await budgetOf(helper), enemy: await budgetOf(enemy) };
      out.lines = await linesLike(ctx, /./);
      return out;
    };
    const stayed = r => same(r.end.helper, r.start.helper) && same(r.end.ally, r.start.ally);

    let r;
    // ---- The ally's player is not connected: nothing is asked of him, nobody moves, the GM is told -----------------------------------------------------
    const owned = await page(`return game.actors.get(args.a).hasPlayerOwner;`, { a: ally.actorId });
    ctx.expect(owned === true, `the Clerc belongs to a player of the world, who is not connected (${owned})`);
    r = await duo({ helperAnswer: new RegExp(ally.name, "i"), allyAnswer: null, signal: /nothing asked of .* \(absent\)/i });
    ctx.expect(!!r.line && stayed(r) && !(await answerChoice(ctx, ASK_ALLY, null, { ms: 3000 })), `an ally whose player is absent is not asked: nobody moves (${r.line ?? "no line"})`);
    // From here nobody owns the two creatures: the GM answers their windows.
    const own = await page(`const saved = {};
      for ( const id of [args.a, args.b] ) { const actor = game.actors.get(id); saved[id] = foundry.utils.deepClone(actor.toObject().ownership);
        const upd = {}; for ( const u of game.users ) if ( !u.isGM ) upd["ownership." + u.id] = 0; await actor.update(upd); }
      return saved;`, { a: ally.actorId, b: helper.actorId });
    ctx.restore(() => page(`for ( const [id, o] of Object.entries(args.saved) ) { const a = game.actors.get(id); const now = a.toObject().ownership; const upd = {}; for ( const k of Object.keys(now) ) if ( !(k in o) ) upd["ownership.-=" + k] = null; for ( const [k, v] of Object.entries(o) ) upd["ownership." + k] = v; await a.update(upd); } return true;`, { saved: own }).catch(() => {}));
    await pause(1000);

    // ---- Accepted ------------------------------------------------------------------------------------------------------------------------------
    r = await duo({ helperAnswer: new RegExp(ally.name, "i"), allyAnswer: /Swap places|Échanger/i, signal: /swap places$/i });
    ctx.log(`lines: ${JSON.stringify(r.lines)}`);
    ctx.expect(!!r.asked && !!r.askedAlly, `both windows opened: the bearer's (${r.asked?.title ?? "none"}) then the ally's (${r.askedAlly?.title ?? "none"})`);
    ctx.expect(same(r.end.helper, r.start.ally) && same(r.end.ally, r.start.helper), `accepted: each stands on the other's square (${JSON.stringify(r.end)} from ${JSON.stringify(r.start)})`);
    ctx.expect(!!r.line, `accepted: the engine says so (${r.line ?? "no line"})`);
    ctx.expect(r.budget.helper.action === 0 && r.budget.helper.bonus === 1 && r.budget.helper.reaction === 1, `accepted: the cost is the Action alone (${JSON.stringify(r.budget.helper)})`);
    ctx.expect(same(r.end.enemy, r.start.enemy) && r.budget.enemy.reaction === 1 && !r.lines.some(l => /opportunity/i.test(l)), `accepted: no opportunity attack from the enemy that touches both (Reaction ${r.budget.enemy.reaction})`);
    ctx.expect((await marks()).length === 1, "accepted: the Help's own mark is laid on the enemy");
    await place(helper, 0, 0); await place(ally, 1, 0); await pause(800);

    // ---- Refused, closed, « No » ---------------------------------------------------------------------------------------------------------------
    r = await duo({ helperAnswer: new RegExp(ally.name, "i"), allyAnswer: /Stay where I am|Rester à ma place/i, signal: /refuses the swap/i });
    ctx.expect(!!r.askedAlly && !!r.line && stayed(r), `the ally refuses: nobody moves, the line says so (${r.line ?? "no line"}; ${JSON.stringify(r.end)})`);
    ctx.expect(r.budget.helper.action === 0 && r.budget.helper.bonus === 1, `the ally refuses: the Help itself is paid as usual (${JSON.stringify(r.budget.helper)})`);
    r = await duo({ helperAnswer: new RegExp(ally.name, "i"), allyAnswer: "close", signal: /refuses the swap/i });
    ctx.expect(!!r.askedAlly && !!r.line && stayed(r), `the ally's window is closed: nobody moves (${r.line ?? "no line"})`);
    r = await duo({ helperAnswer: /^No/i, signal: /keeps its place \(none\)/i });
    ctx.expect(!!r.asked && !r.askedAlly && !!r.line && stayed(r), `the bearer says « No »: the ally is not asked, nobody moves (${r.line ?? "no line"})`);
    r = await duo({ helperAnswer: "close", signal: /keeps its place \(none\)/i });
    ctx.expect(!!r.asked && !r.askedAlly && !!r.line && stayed(r), `the bearer's window is closed: nobody moves (${r.line ?? "no line"})`);

    // ---- Not offered -----------------------------------------------------------------------------------------------------------------------------
    await place(ally, 3, 0); await pause(800);
    r = await duo({ signal: /no ally within reach/i });
    ctx.expect(!!r.line && !(await answerChoice(ctx, SWAP, null, { ms: 3000 })) && stayed(r), `an ally 3 squares away is not offered: no window (${r.line ?? "no line"})`);
    await place(ally, 1, 0); await pause(800);
    await status(ally, "stunned", true); await pause(800);
    r = await duo({ signal: /no ally within reach/i });
    ctx.expect(!!r.line && !(await answerChoice(ctx, SWAP, null, { ms: 3000 })) && stayed(r), `a Stunned ally is not offered: no window (${r.line ?? "no line"})`);
    await status(ally, "stunned", false); await pause(800);

    // ---- The bearer is Stunned while the ally thinks -------------------------------------------------------------------------------------------------
    r = await duo({ helperAnswer: new RegExp(ally.name, "i"), allyAnswer: /Swap places|Échanger/i, meanwhile: () => status(helper, "stunned", true), signal: /no longer able to swap/i });
    ctx.expect(!!r.askedAlly && !!r.line && stayed(r), `the bearer is Stunned before the answer arrives: the GM reads again, nobody moves (${r.line ?? "no line"})`);
    await status(helper, "stunned", false); await pause(800);

    // ---- Without the feat -------------------------------------------------------------------------------------------------------------------------
    if ( allyHelp ) {
      r = await duo({ who: ally, item: allyHelp, signal: /distracts/i });
      ctx.expect(!!r.line && !(await answerChoice(ctx, SWAP, null, { ms: 3000 })) && !r.lines.some(l => /swap places|keeps its place/i.test(l)) && stayed(r), `a creature without the feat that takes the Help action: nothing offered (${r.line ?? "no line"})`);
    }
  }
};
