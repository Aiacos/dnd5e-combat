/**
 * Heroes of Faerun F4, step 3: Eventide's Splendor, the ally Reaction window (premium module `dnd-heroes-faerun` 2.1.1), brick `afterItem` with
 * `ally`. « Arène de test »: the Clerc stands in for a level 14 bard (Bardic Inspiration and Moon's Inspiration lent), the Paladin (played by the GM:
 * no player owns it here) is the creature that receives the die.
 * Terms: right after the die (Bonus Action), the bard takes Shadow of the New Moon; the creature that received the die may then use ITS Reaction to
 * become Invisible until the start of ITS next turn (its attacks do not end it) and teleport up to 30 feet to an unoccupied space it sees.
 *  - "No": nothing, the Reaction kept, nobody moves;
 *  - "Yes" and a spot 20 feet away: the Reaction is spent (strictly: 1 to 0), the Paladin is Invisible and stands on the spot;
 *  - "Yes" and a spot 60 feet away: refused with the reason and « use anyway »; cancelled, the Paladin aims again; nothing was spent before it
 *    chose; « use anyway » on a far spot: done, forced;
 *  - the Paladin without a Reaction: nothing is asked (the engine's line says why), nothing changes;
 *  - the die paid by an Action: the bard's offer is not made, so no window at all;
 *  - the Invisible of the ally ends at the start of ITS turn, not at the bard's, and its attack does not break it.
 * Not played: a window answered after the GM's delay (240 s) and the player's side (faerun-f4-eventides-joueur).
 * Restores: lent items, effects, positions, class level, combat.
 */
import { answerChoice, buttonLike, lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, combatWith } from "../lib/faerun-f3.mjs";
import { flushLog, offersSettled } from "../lib/faerun-f4.mjs";

const MODULE_ID = "dnd5e-combat";
const CLASSES = "Compendium.dnd-players-handbook.classes.Item.";
const BARD_ASK = /Moon's Inspiration|Inspiration lunaire/i;
const ALLY_ASK = /gave Paladin a Bardic Inspiration die|Inspiration bardique/i;

export default {
  name: "faerun F4 — Eventide's Splendor: the Reaction window of the creature that received the die (ally), spent strictly, Invisible, teleport, no Reaction",

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const { tokens } = await ctx.scene();
    if ( ["Clerc", "Paladin", "Bandit"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Clerc, Paladin, Bandit required: not applicable"); return; }
    const bard = await ctx.token("Clerc"); const pal = await ctx.token("Paladin"); const bandit = await ctx.token("Bandit");
    const grid = await ctx.gridSize();
    const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const homes = new Map();
    for ( const t of [bard, pal, bandit] ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    for ( const t of [bard, pal, bandit] ) ctx.restore(async () => { const h = homes.get(t.id); await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {}); await ctx.setHp(t, h.hp).catch(() => {}); });
    const home = homes.get(bard.id);
    const cell = (dx, dy) => ({ x: home.x + (dx * grid), y: home.y + (dy * grid) });
    const put = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: cell(dx, dy).x, y: cell(dx, dy).y, elevation: 0 });
    const actor = await ctx.call("get-actor", { actorId: bard.actorId });
    const cls = (actor.items ?? []).find(i => (i.type === "class") && (i.system?.identifier === "cleric"));
    if ( !ctx.expect(!!cls, "the Clerc has a Cleric class") ) return;
    const setLevel = n => ctx.call("upsert-actor-item", { actorId: bard.actorId, itemData: { "system.levels": n }, match: { path: "_id", value: cls._id } });
    ctx.restore(() => setLevel(cls.system.levels).catch(() => {}));
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));
    const clean = async () => { for ( const t of [bard, pal] ) { await ctx.removeStatusEffects(t, "invisible").catch(() => {}); await ctx.removeEffectsNamed(t, /Invisible|Inspired/i).catch(() => {}); } };
    ctx.restore(clean);
    const invisible = t => page(`return canvas.tokens.get(args.t).actor.statuses.has("invisible");`, { t: t.id });

    await put(bard, 0, 0); await put(pal, 1, 1); await put(bandit, 2, 5);
    await setLevel(14);
    const inspiration = (await lend(ctx, bard, `${CLASSES}phbbrdBardicInsp`, { system: { uses: { max: "4", spent: 0 } } })).itemId;
    await lend(ctx, bard, HOF("hofComMoonsInspi"));
    // Shadow of the New Moon is shown from level 14 of the class the activity names (dnd5e relevantLevel): a Bard class at 14 makes the Clerc a level 14 bard.
    const bardClass = await ctx.call("upsert-actor-item", { actorId: bard.actorId, itemData: { name: "Bard", type: "class", system: { identifier: "bard", levels: 14 } }, match: { path: "system.identifier", value: "bard" } }).catch(err => ({ error: err.message }));
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: bard.actorId, itemId: bardClass?.itemId ?? bardClass?._id ?? bardClass?.id }).catch(() => {}));
    await pause(1500);
    const levels = await page(`const a = canvas.tokens.get(args.t).actor; const m = a.items.find(i => /Moon/.test(i.name) && i.system.activities); return m.system.activities.contents.map(x => ({ id: x.id, name: x.name, vis: x.visibility?.level ?? null, rel: x.relevantLevel, hidden: x.isHidden ?? null }));`, { t: bard.id });
    ctx.log(`Moon activities: ${JSON.stringify(levels)} ; class result: ${JSON.stringify(bardClass).slice(0, 160)}`);

    const fight = await combatWith(ctx, [[bard, 20], [pal, 15], [bandit, 5]]);
    ctx.expect(await fight.turnOf(bard), "combat: the bard's turn");
    const setBudget = async (t, patch) => {
      const { combatantId, cap, ...turn } = await ctx.engine("budget", { tokenId: t.id });
      await ctx.call("run-script", { code: `await game.combats.get(args.c).combatants.get(args.cb).setFlag("dnd5e-combat", "turn", { ...args.turn, ...args.patch });`, args: { c: ctx.ownCombat, cb: combatantId, turn, patch } });
    };
    const setReaction = (t, n) => setBudget(t, { reaction: n });
    const reactionOf = async t => (await ctx.engine("budget", { tokenId: t.id }))?.reaction;
    const where = async t => ctx.position(t);
    const aimOf = async (t, tries=12) => { for ( let i = 0; i < tries; i++ ) { const s = await ctx.engine("planning", {}).catch(() => null); if ( s?.teleporting === t.name ) return true; await pause(500); } return false; };
    const waitAim = () => aimOf(pal, 30);
    const pick = (dx, dy) => ctx.engine("teleportPick", { x: cell(dx, dy).x + (grid / 2), y: cell(dx, dy).y + (grid / 2) }).catch(err => ({ error: err.message }));

    /** The die given by the bard (a Bonus Action); the bard says yes; rends the ally's window (answered by `answer`) or null. */
    const give = async (answer, { usageConfig=undefined, ms=14000 }={}) => {
      await clean();
      await setBudget(bard, { action: 1, bonus: 1 });   // one Bonus Action per turn: each die is given on a fresh one
      await flushLog(ctx);
      const used = await ctx.use({ tokenId: bard.id, itemId: inspiration, activityId: "dnd5eactivity000", targetTokenIds: [pal.id], consume: false, ...(usageConfig ? { usageConfig } : {}) }).catch(err => ({ error: err.message }));
      const bardAsked = await answerChoice(ctx, BARD_ASK, buttonLike(/^(Yes|Oui)$/i), { ms: 12000 });
      const bardAim = bardAsked ? await aimOf(bard) : false;
      if ( bardAim ) await ctx.engine("teleportPick", { x: cell(-2, 0).x + (grid / 2), y: cell(-2, 0).y + (grid / 2) }).catch(() => null);
      const window = bardAsked ? await answerChoice(ctx, ALLY_ASK, answer, { ms }) : null;
      if ( bardAsked && !window ) ctx.log(`no ally window; engine: ${JSON.stringify((await ctx.engineLog()).slice(-8))}`);
      return { used, bardAsked, window };
    };
    const no = buttonLike(/Do not react|Ne pas réagir/i);
    const yes = buttonLike(/Use my Reaction|Utiliser ma Réaction/i);

    let r;
    // 0. The Paladin belongs to a player who is not connected: nothing is asked, nothing is spent, and the GM is told in the chat.
    const owners = await page(`const a = game.actors.get(args.id); return { owned: a.hasPlayerOwner, ownership: a.toObject().ownership };`, { id: pal.actorId });
    ctx.restore(() => page(`const a = game.actors.get(args.id); const keys = Object.keys(a.toObject().ownership); const upd = {}; for ( const k of keys ) upd[k === 'default' ? 'ownership.default' : 'ownership.-=' + k] = k === 'default' ? args.o.default : null; for ( const [k, v] of Object.entries(args.o) ) if ( k !== 'default' ) upd['ownership.' + k] = v; if ( args.o.default !== undefined ) upd['ownership.default'] = args.o.default; await a.update(upd); return true;`, { id: pal.actorId, o: owners.ownership }).catch(() => {}));
    ctx.log(`Paladin owned by a player: ${owners.owned}`);
    if ( owners.owned ) {
      r = await give(no, { ms: 3000 });
      ctx.expect(!!r.bardAsked && !r.window, "player absent: the bard's offer opens, the Paladin's window does not");
      await pause(2000);
      const told = await page(`return game.messages.contents.slice(-12).filter(m => m.flags?.['dnd5e-combat']?.allyReaction).map(m => ({ key: m.flags['dnd5e-combat'].allyReaction, whisper: m.whisper.length, text: m.content.replace(/<[^>]+>/g, '') }));`);
      ctx.expect(told?.some(m => m.key === 'AllyReaction.Absent' && m.whisper > 0 && /not connected/.test(m.text)), `player absent: the GM is told in the chat, by whisper (${JSON.stringify(told)})`);
      ctx.expect((await reactionOf(pal)) === 1 && !(await invisible(pal)), 'player absent: nothing spent, nobody Invisible');
      // From here the Paladin is played by the GM: its player ownership is taken off for the scenario.
      await page(`const a = game.actors.get(args.id); const upd = {}; for ( const u of game.users ) if ( !u.isGM && (a.ownership[u.id] ?? 0) >= 3 ) upd['ownership.' + u.id] = 0; await a.update(upd); return true;`, { id: pal.actorId });
    }

    // 1. "No": the window opens for the Paladin (played by the GM), nothing happens, the Reaction is kept.
    r = await give(no);
    ctx.expect(!!r.used?.usageMessageId, `the die is given (${r.used?.error ?? "card made"})`);
    ctx.expect(!!r.bardAsked, "the bard's offer opens (Shadow of the New Moon at level 14)");
    ctx.expect(!!r.window, "the Paladin's window opens");
    ctx.expect(/Do not react/.test((r.window?.buttons ?? []).join("|")) && /Use my Reaction/.test((r.window?.buttons ?? []).join("|")), `the window has « Use my Reaction » and « Do not react » (${JSON.stringify(r.window?.buttons)})`);
    await pause(2500);
    ctx.expect((await reactionOf(pal)) === 1, "« No »: the Reaction is kept");
    ctx.expect(!(await invisible(pal)), "« No »: the Paladin is not Invisible");
    ctx.expect(await invisible(bard), "the bard himself is Invisible (his own offer, yes)");
    let at = await where(pal);
    ctx.expect((at.x === cell(1, 1).x) && (at.y === cell(1, 1).y), "« No »: the Paladin did not move");
    ctx.expect((await offersSettled(ctx, /Bardic Inspiration|Inspiration bardique/i, { ms: 20000 })) === 1, "the offer is settled once (the Eclipse is hidden at 14, the New Moon is the one offered)");

    // 2. "Yes" and a spot 20 feet away: Reaction spent strictly, Invisible, moved.
    await put(pal, 1, 1);
    r = await give(yes);
    ctx.expect(!!r.window, "the window opens again");
    ctx.expect(await waitAim(), "« Use my Reaction »: the Paladin aims its teleport");
    ctx.expect((await reactionOf(pal)) === 1, "nothing is spent while the Paladin is still aiming");
    ctx.log(`pick near: ${JSON.stringify(await pick(4, 2))}`);
    await pause(3500);
    ctx.expect((await reactionOf(pal)) === 0, "the Paladin's Reaction is spent (1 to 0)");
    ctx.expect(await invisible(pal), "the Paladin is Invisible");
    at = await where(pal);
    ctx.expect((at.x === cell(4, 2).x) && (at.y === cell(4, 2).y), `the Paladin stands on the spot 20 feet away (${at.x},${at.y} ; expected ${cell(4, 2).x},${cell(4, 2).y})`);
    const flagged = await page(`const e = canvas.tokens.get(args.t).actor.effects.find(e => e.statuses.has("invisible") || /Invisible/i.test(e.name)); return e?.getFlag("dnd5e-combat", "allyEffect") ?? null;`, { t: pal.id });
    ctx.expect(flagged?.ends === "bearerTurnStart", `the Invisible carries its own end: the start of the Paladin's turn (${JSON.stringify(flagged)})`);

    // 3. Its attack does not break the Invisible (attacks out of turn go through « use anyway »).
    const weapon = (await ctx.call("get-actor", { actorId: pal.actorId })).items?.find(i => (i.type === "weapon") && i.system?.equipped);
    if ( weapon ) {
      const p = ctx.use({ tokenId: pal.id, itemId: weapon._id, activityType: "attack", targetTokenIds: [bandit.id] }).catch(() => null);
      await answerChoice(ctx, /./, buttonLike(/Use anyway|Utiliser quand même/i), { ms: 6000 });
      const made = await Promise.race([p, pause(12000)]);
      await pause(3000);
      if ( made?.usageMessageId ) ctx.expect(await invisible(pal), "the Paladin's attack does not end its Invisible");
      else ctx.log("NOT PLAYED: the Paladin's out-of-turn attack was not made, the « attack does not break it » term is not proved here");
    }
    else ctx.log("NOT PLAYED: the Paladin has no equipped weapon");

    // 4. The Invisible ends at the start of the Paladin's own turn, not at the bard's (the bard's own ends at his turn).
    ctx.expect(await fight.turnOf(pal), "the Paladin's turn");
    await pause(2500);
    ctx.expect(!(await invisible(pal)), "at the start of the Paladin's turn its Invisible is gone");

    // 5. A spot 60 feet away: refused with the reason; cancelled, the Paladin aims again; nothing spent before the Paladin has chosen.
    ctx.expect(await fight.turnOf(bard), "the bard's next turn");
    await setReaction(pal, 1); await put(pal, 1, 1);
    r = await give(yes);
    ctx.expect(await waitAim(), "the Paladin aims (second window)");
    await pick(12, 2);
    const refusal = await answerChoice(ctx, /./, buttonLike(/Cancel|Renoncer/i), { ms: 8000 });
    ctx.expect(!!refusal && /too far|trop loin/i.test(refusal.text), `a spot 60 feet away: the reason is shown (${(refusal?.text ?? "").slice(0, 120)})`);
    ctx.expect(!!refusal && /Use anyway/.test((refusal.buttons ?? []).join("|")), "the refusal offers « use anyway »");
    ctx.expect((await reactionOf(pal)) === 1 && !(await invisible(pal)), "refused and cancelled: nothing spent, nobody Invisible yet");
    ctx.expect(await waitAim(), "cancelled: the Paladin aims again");
    await pick(3, 2);
    await pause(3500);
    ctx.expect((await reactionOf(pal)) === 0 && (await invisible(pal)), "a valid spot after the refusal: Reaction spent, Invisible");

    // 6. « Use anyway » on a far spot: done, forced, and the GM is told.
    ctx.expect(await fight.turnOf(pal), "the Paladin's turn (clean)");
    ctx.expect(await fight.turnOf(bard), "the bard's third turn");
    await setReaction(pal, 1); await put(pal, 1, 1);
    r = await give(yes);
    ctx.expect(await waitAim(), "the Paladin aims (third window)");
    await pick(12, 2);
    await answerChoice(ctx, /./, buttonLike(/Use anyway|Utiliser quand même/i), { ms: 8000 });
    await pause(3500);
    at = await where(pal);
    ctx.expect((await reactionOf(pal)) === 0 && (at.x === cell(12, 2).x) && (at.y === cell(12, 2).y), `forced: the Paladin stands on the far spot (${at.x},${at.y})`);

    // 7. No Reaction left: nothing is asked.
    ctx.expect(await fight.turnOf(pal), "the Paladin's turn (clean 2)");
    ctx.expect(await fight.turnOf(bard), "the bard's fourth turn");
    await setReaction(pal, 0); await put(pal, 1, 1);
    r = await give(yes, { ms: 4000 });
    ctx.expect(!!r.bardAsked && !r.window, "no Reaction: the bard's offer opens, the Paladin's window does not");
    const settled = await offersSettled(ctx, /Bardic Inspiration|Inspiration bardique/i, { ms: 20000 });
    const lines = await ctx.engineLog();
    ctx.expect(lines.some(l => /nothing asked of the creature that received the die \(noReaction\)/.test(l)), "the engine says why nothing was asked (noReaction)");
    ctx.expect(settled === 1 && !(await invisible(pal)) && (await reactionOf(pal)) === 0, "nothing changed on the Paladin");

    // 8. The die paid by an Action: the bard's offer is not made, so no window.
    ctx.expect(await fight.turnOf(pal), "the Paladin's turn (clean 3)");
    ctx.expect(await fight.turnOf(bard), "the bard's fifth turn");
    await setReaction(pal, 1);
    await clean();
    await flushLog(ctx);
    const paidByAction = await ctx.use({ tokenId: bard.id, itemId: inspiration, activityId: "dnd5eactivity000", targetTokenIds: [pal.id], consume: false, usageConfig: { [MODULE_ID]: { cost: "action" } } }).catch(err => ({ error: err.message }));
    const none = await answerChoice(ctx, BARD_ASK, null, { ms: 4000 });
    const askedAny = await answerChoice(ctx, ALLY_ASK, null, { ms: 1500 });
    ctx.expect(!!paidByAction?.usageMessageId && !none && !askedAny && !(await invisible(pal)) && (await reactionOf(pal)) === 1, "a die paid by an Action: no offer, no window, nothing changes");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
