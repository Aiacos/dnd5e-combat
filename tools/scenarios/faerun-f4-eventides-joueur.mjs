/**
 * Heroes of Faerun F4, step 3, seen from a PLAYER's client (« claude player », opened by the bench: `players: true`), « Arène des sorts »:
 * Eventide's Splendor, the ally Reaction window. The Lanceur stands in for a level 14 bard (the GM answers its offer: no player owns it), the
 * Cible voisine is the creature that receives the die and belongs to the player.
 *  1. the ally window opens at the PLAYER's client, never at the GM's;
 *  2. « Do not react » there: nothing happens, the Reaction is kept;
 *  3. « Use my Reaction » there: the player aims (a click on its canvas), a spot 20 feet away: the Reaction is spent (strictly), the creature is
 *     Invisible and stands on the spot, and the GM never saw a window;
 *  4. a spot 60 feet away at the player's client: the refusal with the reason is shown to the PLAYER (« use anyway » / cancel), cancelled: nothing
 *     spent; the window is not at the GM's.
 * Not played: a second player (the bard's own player is not distinguished from the ally's), a window left unanswered until the GM's delay (240 s).
 * Puts back: ownership, statuses, lent items, class level, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, combatWith } from "../lib/faerun-f3.mjs";
import { flushLog } from "../lib/faerun-f4.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

const PLAYER = "claude player";
const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
const BARD_ASK = /Moon's Inspiration|Inspiration lunaire/i;
const ASK = "gave .* a Bardic Inspiration die|Inspiration bardique";

export default {
  name: "faerun F4 — player's client: the ally Reaction window of Eventide's Splendor opens for the player of the creature that got the die",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { sceneId } = await ctx.scene();
    const bard = await ctx.token("Lanceur"); const ally = await ctx.token("Cible voisine"); const bandit = await ctx.token("Cible");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const invisible = t => script(`return canvas.tokens.get(args.t).actor.statuses.has("invisible");`, { t: t.id });
    const clean = async () => { for ( const t of [bard, ally] ) { await ctx.removeStatusEffects(t, "invisible").catch(() => {}); await ctx.removeEffectsNamed(t, /Invisible|Inspired/i).catch(() => {}); } };
    ctx.restore(clean);
    const homes = new Map();
    for ( const t of [bard, ally] ) homes.set(t.id, await ctx.position(t));
    for ( const t of [bard, ally] ) ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: homes.get(t.id).x, y: homes.get(t.id).y, elevation: homes.get(t.id).elevation }).catch(() => {}));
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));

    // Bard of level 14 (Shadow of the New Moon is shown from level 14 of the Bard class).
    const bardClass = await ctx.call("upsert-actor-item", { actorId: bard.actorId, itemData: { name: "Bard", type: "class", system: { identifier: "bard", levels: 14 } }, match: { path: "system.identifier", value: "bard" } }).catch(err => ({ error: err.message }));
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: bard.actorId, itemId: bardClass?.id }).catch(() => {}));
    const inspiration = (await lend(ctx, bard, `${CLASSES}phbbrdBardicInsp`, { system: { uses: { max: "4", spent: 0 } } })).itemId;
    await lend(ctx, bard, HOF("hofComMoonsInspi"));

    // Ownership: the ally belongs to the player alone; the bard to nobody (so the bard's own offer is the GM's).
    const own = await script(`const u = game.users.getName(args.user);
      if ( !u ) return { error: "no user" };
      const saved = {};
      for ( const id of [args.bard, args.ally] ) saved[id] = foundry.utils.deepClone(game.actors.get(id).toObject().ownership);
      const set = async (id, level) => { const a = game.actors.get(id); const upd = {}; for ( const x of game.users ) if ( !x.isGM ) upd["ownership." + x.id] = 0; upd["ownership." + u.id] = level; await a.update(upd); };
      await set(args.bard, 0); await set(args.ally, 3);
      return { userId: u.id, saved };`, { user: PLAYER, bard: bard.actorId, ally: ally.actorId });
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

    const fight = await combatWith(ctx, [[bard, 20], [ally, 15], [bandit, 5]]);
    ctx.expect(await fight.turnOf(bard), "combat: the bard's turn");
    const reactionOf = async t => (await ctx.engine("budget", { tokenId: t.id }))?.reaction;
    const cell = (dx, dy) => ({ x: homes.get(bard.id).x + (dx * grid), y: homes.get(bard.id).y + (dy * grid) });

    /** The player's window (or dialog) matching `ask` at the player's client: answered by `button`, and the aim clicked by `then`. */
    const atPlayer = (pattern, button) => ctx.asPlayer(`
      const re = new RegExp(args.pattern, "i");
      const w = [...foundry.applications.instances.values()].find(a => a.rendered && re.test(a.element?.textContent ?? ""));
      if ( !w ) return null;
      const buttons = [...w.element.querySelectorAll("button")].map(b => ({ action: b.dataset.action ?? "", text: b.textContent.trim() }));
      const pick = buttons.find(b => new RegExp(args.button, "i").test(b.text));
      const text = w.element.textContent.replace(/\\s+/g, " ").trim();
      if ( pick ) w.element.querySelector('button[data-action="' + pick.action + '"]')?.click();
      return { buttons: buttons.map(b => b.text), clicked: pick?.text ?? null, text: text.slice(0, 300) };`, { pattern, button });
    /** The player's click on the canvas, retried until its aim is open. */
    const playerClick = async (dx, dy) => {
      for ( let i = 0; i < 80; i++ ) {
        const ok = await ctx.asPlayer(`const m = await import("/modules/dnd5e-combat/scripts/runtime/movement/teleport.mjs"); return m.teleportClick({ x: args.x, y: args.y });`, { x: cell(dx, dy).x + (grid / 2), y: cell(dx, dy).y + (grid / 2) }).catch(() => false);
        if ( ok ) return true;
        await pause(250);
      }
      return false;
    };
    /** The die given; the bard's offer answered « Yes » at the GM; rends what the player's client showed (answered by `button`) and what the GM's showed. */
    const give = async (button, click=null) => {
      await clean();
      await ctx.call("run-script", { code: `const c = game.combats.get(args.c); const cb = c.combatants.find(x => x.tokenId === args.t); await cb.setFlag("dnd5e-combat", "turn", { ...cb.getFlag("dnd5e-combat", "turn"), action: 1, bonus: 1 }); return true;`, args: { c: ctx.ownCombat, t: bard.id } });
      await flushLog(ctx);
      const used = ctx.use({ tokenId: bard.id, itemId: inspiration, activityId: "dnd5eactivity000", targetTokenIds: [ally.id], consume: false }).catch(err => ({ error: err.message }));
      const bardAsked = await answerChoice(ctx, BARD_ASK, buttonLike(/^(Yes|Oui)$/i), { ms: 14000 });
      let seen = null; let atGm = [];
      for ( const stop = Date.now() + 30000; Date.now() < stop && !seen; await pause(700) ) {
        atGm = atGm.concat(((await ctx.call("list-dialogs", { dialogsOnly: true, details: true }).catch(() => null))?.windows ?? []).map(w => `${w.title ?? ""} ${w.content ?? w.text ?? ""}`).filter(t => new RegExp(ASK, "i").test(t)));
        seen = await atPlayer(ASK, button);
      }
      const clicked = (seen?.clicked && click) ? await playerClick(...click) : null;
      await used;
      return { bardAsked, seen, atGm, clicked };
    };

    await ctx.asPlayer(`const T = CONFIG.Token.objectClass.prototype; if ( !T.__planOrig ) { T.__planOrig = T.planMovement; T.planMovement = async function(...a) { const t0 = Date.now(); window.__plan = window.__plan ?? []; try { const r = await T.__planOrig.apply(this, a); window.__plan.push({ ms: Date.now() - t0, r: r?.destination ?? r ?? null }); return r; } catch(e) { window.__plan.push({ err: e.message, ms: Date.now() - t0 }); throw e; } }; } return true;`);
    ctx.restore(() => ctx.asPlayer(`const T = CONFIG.Token.objectClass.prototype; if ( T.__planOrig ) { T.planMovement = T.__planOrig; delete T.__planOrig; } return true;`).catch(() => {}));
    // 1. « Do not react » at the player's client.
    let r = await give("Do not react|Ne pas réagir");
    ctx.log(`« Do not react »: ${JSON.stringify(r)}`);
    ctx.expect(!!r.bardAsked, "the bard's offer is answered at the GM (no player owns the bard)");
    ctx.expect(!!r.seen, "the ally window opens at the player's client");
    ctx.expect(!r.atGm.length, `not at the GM while the player is connected${r.atGm.length ? ` (« ${r.atGm[0].slice(0, 80)} »)` : ""}`);
    ctx.expect(!!r.seen?.clicked, "the player answers « Do not react »");
    await pause(2500);
    ctx.expect((await reactionOf(ally)) === 1 && !(await invisible(ally)), "« Do not react »: the Reaction is kept, the ally is not Invisible");

    // 2. « Use my Reaction », a spot 20 feet away, clicked on the player's canvas.
    r = await give("Use my Reaction|Utiliser ma Réaction", [3, 2]);
    ctx.expect(!!r.seen?.clicked && !r.atGm.length, `« Use my Reaction » at the player's client, never at the GM (${r.atGm.length} at the GM)`);
    ctx.log(`player plan calls: ${JSON.stringify(await ctx.asPlayer("return { plan: window.__plan ?? null, controlled: canvas.tokens.controlled.map(t => t.name), scene: canvas.scene?.name };"))}`);
    ctx.expect(r.clicked === true, "the player's aim opens and the click is taken");
    await pause(4000);
    const at = await ctx.position(ally);
    ctx.expect((await reactionOf(ally)) === 0, "the ally's Reaction is spent (1 to 0)");
    ctx.expect(await invisible(ally), "the ally is Invisible");
    ctx.expect((at.x === cell(3, 2).x) && (at.y === cell(3, 2).y), `the ally stands on the chosen spot (${at.x},${at.y} ; expected ${cell(3, 2).x},${cell(3, 2).y})`);

    // 3. A spot 60 feet away: the refusal reaches the player, who cancels: nothing spent.
    ctx.expect(await fight.turnOf(ally), "the ally's turn"); ctx.expect(await fight.turnOf(bard), "the bard's next turn");
    await ctx.call("move-token", { tokenId: ally.id, x: homes.get(ally.id).x, y: homes.get(ally.id).y, elevation: homes.get(ally.id).elevation });
    r = await give("Use my Reaction|Utiliser ma Réaction", [12, 2]);
    ctx.expect(!!r.seen?.clicked, "third window at the player's client");
    ctx.expect(r.clicked === true, "the player clicks a spot 60 feet away");
    let refused = null;
    for ( let i = 0; i < 20 && !refused; i++ ) { refused = await atPlayer("too far|trop loin", "Cancel|Renoncer"); await pause(500); }
    ctx.expect(!!refused && /too far|trop loin/i.test(refused.text) && /Use anyway/.test(refused.buttons.join("|")), `the refusal is shown to the player with the reason and « use anyway » (${refused?.text?.slice(0, 120)})`);
    await pause(2500);
    ctx.expect((await reactionOf(ally)) === 1 && !(await invisible(ally)), "refused and cancelled at the player's client: nothing spent, nobody Invisible yet");
    // The aim reopens: a last valid click ends the window without leaving it open.
    ctx.expect(await playerClick(2, 2), "the aim reopens after the cancel: a valid spot closes it");
    await pause(3500);
    ctx.expect((await reactionOf(ally)) === 0 && (await invisible(ally)), "a valid spot after the refusal: Reaction spent, Invisible");
    // 4. Forged answers (the player's query handler is replaced for these steps): the GM decides on its own reasons and writes its own lines.
    const QUERY = "dnd5e-combat.allyReaction";
    const forge = answer => ctx.asPlayer(`if ( !CONFIG.queries.__allyOrig ) CONFIG.queries.__allyOrig = CONFIG.queries[args.q]; const a = args.answer; CONFIG.queries[args.q] = async () => a; return true;`, { q: QUERY, answer });
    ctx.restore(() => ctx.asPlayer(`if ( CONFIG.queries.__allyOrig ) { CONFIG.queries[args.q] = CONFIG.queries.__allyOrig; delete CONFIG.queries.__allyOrig; } return true;`, { q: QUERY }).catch(() => {}));
    const fresh = async () => {
      ctx.expect(await fight.turnOf(ally), "the ally's turn"); ctx.expect(await fight.turnOf(bard), "the bard's next turn");
      await ctx.call("move-token", { tokenId: ally.id, x: homes.get(ally.id).x, y: homes.get(ally.id).y, elevation: homes.get(ally.id).elevation });
    };
    const forgedGive = async () => {
      await clean();
      await ctx.call("run-script", { code: `const c = game.combats.get(args.c); const cb = c.combatants.find(x => x.tokenId === args.t); await cb.setFlag("dnd5e-combat", "turn", { ...cb.getFlag("dnd5e-combat", "turn"), action: 1, bonus: 1 }); return true;`, args: { c: ctx.ownCombat, t: bard.id } });
      await flushLog(ctx);
      const since = Date.now();
      const used = ctx.use({ tokenId: bard.id, itemId: inspiration, activityId: "dnd5eactivity000", targetTokenIds: [ally.id], consume: false }).catch(err => ({ error: err.message }));
      await answerChoice(ctx, BARD_ASK, buttonLike(/^(Yes|Oui)$/i), { ms: 14000 });
      await used; await pause(5000);
      return since;
    };
    const lines = since => script(`return game.messages.contents.filter(m => m.timestamp >= args.since).map(m => ({ key: m.flags?.["dnd5e-combat"]?.allyReaction ?? null, whisper: m.whisper.length, text: m.content.replace(/<[^>]+>/g, " ").replace(/\\s+/g, " ").slice(0, 300) }));`, { since });
    const FAR = { x: cell(12, 2).x, y: cell(12, 2).y };

    // 4a. A point outside the scene, forced: never moved to, nothing spent, the GM says so.
    await fresh(); await forge({ answer: "yes", destination: { x: -99999, y: -99999, forced: true } });
    let since = await forgedGive(); let out = await lines(since);
    ctx.expect((await reactionOf(ally)) === 1 && !(await invisible(ally)), "forged point outside the scene: refused, Reaction 1 to 1, nobody Invisible");
    ctx.expect(out.some(m => m.key === "AllyReaction.Refusee" && m.whisper > 0), `...and the GM is told by whisper (${JSON.stringify(out.map(m => m.key))})`);
    // 4b. A far point with forged « forced »: the creature may force it; the GM computes the reasons and writes the forced line itself (once).
    await fresh(); await forge({ answer: "yes", destination: { ...FAR, forced: true } });
    since = await forgedGive(); out = await lines(since);
    let pos = await ctx.position(ally);
    ctx.expect((await reactionOf(ally)) === 0 && pos.x === FAR.x && pos.y === FAR.y, "forged far + forced: the Reaction is spent and the token is on the far point");
    const forcedLines = out.filter(m => /too far/i.test(m.text) && !m.key);
    ctx.log(`forced lines: ${JSON.stringify(out)}`);
    ctx.expect(forcedLines.length === 1, `the GM wrote ONE forced line with its own reasons (${forcedLines.length})`);
    // 4c. A far point WITHOUT forced (a forged « ok »): refused by the GM's own distance check, nothing spent.
    await fresh(); await forge({ answer: "yes", destination: { ...FAR, forced: false } });
    since = await forgedGive(); out = await lines(since);
    pos = await ctx.position(ally);
    ctx.expect((await reactionOf(ally)) === 1 && pos.x === homes.get(ally.id).x && !(await invisible(ally)), "far point without forced: refused by the GM, Reaction 1 to 1, not moved");
    // 4d. « Yes » without a destination: Reaction spent, Invisible, and a public line says it stays in place.
    await fresh(); await forge({ answer: "yes", destination: null });
    since = await forgedGive(); out = await lines(since);
    ctx.expect((await reactionOf(ally)) === 0 && (await invisible(ally)), "yes without a destination: Reaction spent, Invisible");
    ctx.expect(out.some(m => m.key === "AllyReaction.SansDestination" && m.whisper === 0), `...and a public line says it stays in place (${JSON.stringify(out.map(m => m.key))})`);
    // 4e. A null answer (the client cannot answer): the GM writes the « no answer » line, nothing spent.
    await fresh(); await forge(null);
    since = await forgedGive(); out = await lines(since);
    ctx.expect((await reactionOf(ally)) === 1 && !(await invisible(ally)) && out.some(m => m.key === "AllyReaction.SansReponse" && m.whisper > 0), `null answer: nothing spent and the GM is told (${JSON.stringify(out.map(m => m.key))})`);
    // 4f. (#544) A point within range behind a wall, forced: the GM's client moves the token onto it, not in front of the wall.
    await fresh(); await forge({ answer: "yes", destination: { ...cell(4, 4), forced: true } });
    const wallIds = await script(`return (await canvas.scene.createEmbeddedDocuments("Wall", [{ c: args.c }])).map(w => w.id);`, { c: [cell(-8, 3).x, cell(0, 3).y, cell(12, 3).x, cell(0, 3).y] });
    const unwall = () => script(`await canvas.scene.deleteEmbeddedDocuments("Wall", args.ids.filter(id => canvas.scene.walls.has(id))); return true;`, { ids: wallIds });
    ctx.restore(unwall);
    await forgedGive();
    pos = await ctx.position(ally);
    ctx.expect((await reactionOf(ally)) === 0 && (pos.x === cell(4, 4).x) && (pos.y === cell(4, 4).y), `forced behind the wall, the ally stands on the chosen spot (${pos.x},${pos.y} ; expected ${cell(4, 4).x},${cell(4, 4).y})`);
    await unwall();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
