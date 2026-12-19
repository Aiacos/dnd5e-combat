/**
 * Heroes of Faerun F6, brick C: Song of Victory (`song-of-victory`, premium module `dnd-heroes-faerun` 2.1.1), `afterCast.strike`.
 * « Arène des sorts », in combat: the Lanceur carries the feature, a Longsword, a Shortbow and the spells Fire Bolt (an action), Healing Word
 * (a Bonus Action) and Shield (a Reaction). Reading Q1 = A of the term sheet: not an offer, a permission for the rest of the turn.
 * Terms:
 *  - nothing before the spell: with the Action spent by a Longsword attack, a second weapon attack is refused (no mark, the engine says the use is not a spell cast);
 *  - Fire Bolt (a cantrip of one action) cast on the Lanceur's turn: the mark is placed, the engine says so; the Action is spent, the Bonus Action is not;
 *  - he may move first (Q1 = A), then a Longsword attack: paid by the Bonus Action (1 -> 0), the Action stays at 0, the mark is gone;
 *  - one attack only: with a Bonus Action given back, a second weapon attack is refused again;
 *  - a ranged weapon (Shortbow) is allowed as well;
 *  - the opposites: an unarmed strike and a spell attack are refused with the mark present; the mark is kept while the Bonus Action is already spent (the attack stays refused) and
 *    while an Action is left (the attack is paid by the Action first, the mark stays for the next one);
 *  - the opposites of the trigger: a Bonus Action spell, a Reaction spell, a Quickened spell (its casting time is no longer an action), a spell cast on another creature's turn:
 *    no mark, each read on the engine's own « no strike allowed » line.
 * Restores: items, positions, budget, metamagic mark, combat, dice.
 */
import { lend } from "../lib/arcana.mjs";
import { HOF, pause, hasHeroes, phbSpell, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { clearLog, waitLine, linesLike, packItem, patchBudget, freshTurn } from "../lib/faerun-f6.mjs";
import { ARENE_SORTS } from "../lib/stages.mjs";

export default {
  name: "faerun F6 C — Song of Victory: a weapon attack for the Bonus Action after a spell of one action (afterCast.strike)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const lead = await ctx.token("Lanceur");
    const enemy = await ctx.token("Ennemi au contact");
    const foe = await ctx.token("Cible");
    const ally = await ctx.token("Allié");
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    ctx.restore(() => unrig(ctx));
    const grid = await ctx.gridSize();
    for ( const t of [lead, enemy, foe, ally] ) {
      const pos = await ctx.position(t);
      ctx.restore(() => ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(() => {}));
    }
    const home = await ctx.position(lead);
    const putLead = (dx, dy) => ctx.call("move-token", { tokenId: lead.id, x: home.x + dx * grid, y: home.y + dy * grid, elevation: home.elevation });
    const putEnemy = (dx, dy) => ctx.call("move-token", { tokenId: enemy.id, x: home.x + dx * grid, y: home.y + dy * grid, elevation: home.elevation });
    await putEnemy(0, -1);

    const song = (await lend(ctx, lead, HOF("hofBldSongofVict"))).itemId;
    const fireBolt = (await lend(ctx, lead, await phbSpell(ctx, "fire-bolt"))).itemId;
    const healingWord = (await lend(ctx, lead, await phbSpell(ctx, "healing-word"))).itemId;
    const shield = (await lend(ctx, lead, await phbSpell(ctx, "shield"))).itemId;
    const sword = (await lend(ctx, lead, await packItem(ctx, "longsword"), { ready: true })).itemId;
    const bow = (await lend(ctx, lead, await packItem(ctx, "shortbow"), { ready: true })).itemId;
    const unarmedUuid = await packItem(ctx, "unarmed-strike");
    const strike = unarmedUuid ? (await lend(ctx, lead, unarmedUuid)).itemId : null;
    const identifier = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.identifier;`, { t: lead.id, i: song });
    ctx.expect(identifier === "song-of-victory", `the lent feature reads as song-of-victory (${identifier})`);
    ctx.expect(!!strike, "an Unarmed Strike item is available to the Lanceur");

    const budget = () => ctx.engine("budget", { tokenId: lead.id });
    const issuesOf = (itemId, activityType="attack") => ctx.engine("issues", { tokenId: lead.id, itemId, activityType });
    /** The refusal says why: the Action is spent (not just "something is refused"). */
    const spentReason = lines => lines.some(l => /already used your action/i.test(l));
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.unsetFlag("dnd5e-combat", "metamagic"); return true;`, { t: lead.id }).catch(() => {}));

    /** The Lanceur's attack with an item on a target, the d20 forced; returns once the engine has spent the use. */
    const use = async (itemId, target, { activityType="attack", dice=[2, 2, 2] }={}) => {
      await ctx.engine("rigD20", { sequence: dice });
      const used = await ctx.use({ tokenId: lead.id, itemId, activityType, consume: false, targetTokenIds: [target.id] }).catch(err => ({ error: err.message }));
      if ( used?.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(() => null);
      await pause(1500);
      await unrig(ctx);
      return used;
    };
    const castFireBolt = async () => {
      await clearLog(ctx);
      const used = await use(fireBolt, foe);
      return { used, line: await waitLine(ctx, /a weapon attack allowed for the Bonus Action after Fire Bolt/i) };
    };

    const fight = await combatWith(ctx, [[lead, 20], [enemy, 15], [foe, 10]]);
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn");
    let b = await budget();
    ctx.expect(!b.grantedStrike, `a turn that just began: no mark (${JSON.stringify(b.grantedStrike)})`);

    // ---- Nothing before the spell: the Action spent by a weapon attack, a second weapon attack is refused ------------------------
    await clearLog(ctx);
    await use(sword, enemy);
    const notSpell = await waitLine(ctx, /no strike allowed \(the use is not a spell cast\)/i);
    ctx.expect(!!notSpell, `a weapon attack is not a spell cast: the engine says nothing is allowed (${notSpell ?? "no line"})`);
    b = await budget();
    ctx.expect(b.action === 0 && !b.grantedStrike, `Longsword attack: the Action is spent (${b.action}), no mark (${JSON.stringify(b.grantedStrike)})`);
    let issues = await issuesOf(sword);
    ctx.expect(spentReason(issues), `without the spell, a second weapon attack is refused because the Action is spent (${JSON.stringify(issues)})`);

    // ---- Fire Bolt on his turn: the mark, then a move, then the Longsword paid by the Bonus Action --------------------------------
    await freshTurn(ctx, lead);
    let cast = await castFireBolt();
    ctx.expect(!!cast.line, `Fire Bolt (a cantrip of one action) on his turn: the engine places the mark (${cast.line ?? "no line"})`);
    b = await budget();
    ctx.expect(b.action === 0 && b.bonus === 1, `Fire Bolt spent the Action (${b.action}), not the Bonus Action (${b.bonus})`);
    ctx.expect(b.grantedStrike?.item === "song-of-victory" && !!b.grantedStrike?.turn, `the mark is in the turn budget (${JSON.stringify(b.grantedStrike)})`);
    issues = await issuesOf(sword);
    ctx.expect(issues.length === 0, `a weapon attack is no longer refused (${JSON.stringify(issues)})`);
    await putLead(-1, 0);   // Q1 = A: he moves first, the permission stays
    await pause(1500);
    ctx.expect((await budget()).grantedStrike?.item === "song-of-victory", "after moving, the mark is still there");
    await clearLog(ctx);
    await use(sword, enemy);
    const paid = await waitLine(ctx, /bonus \(Longsword/i);
    ctx.expect(!!paid, `the Longsword attack is paid as a Bonus Action (${paid ?? "no line"})`);
    b = await budget();
    ctx.expect(b.bonus === 0 && b.action === 0, `Bonus Action 1 -> ${b.bonus}, the Action stays ${b.action}`);
    ctx.expect(!b.grantedStrike, `the mark is gone once served (${JSON.stringify(b.grantedStrike)})`);

    // One attack only: a Bonus Action given back, the second weapon attack is refused again (the mark, not the Bonus Action, is what ended).
    await patchBudget(ctx, lead, { bonus: 1 });
    issues = await issuesOf(sword);
    ctx.expect(spentReason(issues), `one attack only: with a Bonus Action given back, a second weapon attack is refused because the Action is spent (${JSON.stringify(issues)})`);

    // ---- A ranged weapon is a weapon too ------------------------------------------------------------------------------------------
    await putLead(0, 0); await putEnemy(12, 6);
    await pause(1500);
    await freshTurn(ctx, lead);
    cast = await castFireBolt();
    ctx.expect(!!cast.line, "Fire Bolt again: the mark is placed");
    await clearLog(ctx);
    await use(bow, foe);
    const paidBow = await waitLine(ctx, /bonus \(Shortbow/i);
    ctx.expect(!!paidBow, `the Shortbow attack is paid as a Bonus Action (${paidBow ?? "no line"})`);
    b = await budget();
    ctx.expect(b.bonus === 0 && b.action === 0 && !b.grantedStrike, `ranged: Bonus ${b.bonus}, Action ${b.action}, mark ${JSON.stringify(b.grantedStrike)}`);

    // ---- The opposites that stay refused -----------------------------------------------------------------------------------------
    await freshTurn(ctx, lead);
    cast = await castFireBolt();
    ctx.expect(!!cast.line, "Fire Bolt: the mark is placed");
    if ( strike ) {
      issues = await issuesOf(strike);
      ctx.expect(spentReason(issues), `an unarmed strike is not a weapon attack: refused because the Action is spent (${JSON.stringify(issues)})`);
    }
    issues = await issuesOf(fireBolt);
    ctx.expect(spentReason(issues), `a spell attack is not a weapon attack: refused because the Action is spent (${JSON.stringify(issues)})`);
    b = await budget();
    ctx.expect(b.bonus === 1 && !!b.grantedStrike, `those questions spent nothing: Bonus ${b.bonus}, mark ${JSON.stringify(b.grantedStrike)}`);
    // The Bonus Action already spent: refused.
    await patchBudget(ctx, lead, { bonus: 0 });
    issues = await issuesOf(sword);
    ctx.expect(spentReason(issues), `the Bonus Action already spent: the weapon attack is refused (${JSON.stringify(issues)})`);
    // An Action still there (Action Surge): the Action pays first, the mark stays for the next attack.
    await patchBudget(ctx, lead, { bonus: 1, action: 1 });
    await clearLog(ctx);
    await use(sword, enemy);
    await waitLine(ctx, /action \(Longsword/i);
    b = await budget();
    ctx.expect(b.action === 0 && b.bonus === 1 && !!b.grantedStrike, `an Action left: the Longsword attack takes the Action (${b.action}), the Bonus Action stays (${b.bonus}), the mark stays`);
    issues = await issuesOf(sword);
    ctx.expect(issues.length === 0, `... and the next weapon attack is the one the Bonus Action pays (${JSON.stringify(issues)})`);

    // ---- A cast cancelled before any roll takes the mark back with the Action it gives back ----------------------------------------
    await freshTurn(ctx, lead);
    await clearLog(ctx);
    const laid = await use(fireBolt, foe);
    await waitLine(ctx, /a weapon attack allowed for the Bonus Action after Fire Bolt/i);
    b = await budget();
    ctx.expect(b.action === 0 && !!b.grantedStrike, `before the cancel: the Action is spent (${b.action}) and the mark is laid (${JSON.stringify(b.grantedStrike)})`);
    // The spending record of the card carries the mark (written once the cast's own spending is there): looked for, never guessed.
    let recorded = false;
    for ( let i = 0; (i < 20) && !recorded; i++ ) {
      recorded = !!(await script(`return !!game.messages.get(args.id)?.getFlag("dnd5e-combat", "spent")?.after?.grantedStrike;`, { id: laid.usageMessageId }));
      if ( !recorded ) await pause(300);
    }
    ctx.expect(recorded, "the mark is recorded on the cast's card");
    // What the engine's own cancel does to the card (runtime/engine/cancel.mjs): marked `cancelled`, then deleted; the active GM gives the spending back.
    await script(`const m = game.messages.get(args.id); await m.setFlag("dnd5e-combat", "cancelled", true); await m.delete(); return true;`, { id: laid.usageMessageId });
    for ( let i = 0; (i < 20) && ((b.action !== 1) || b.grantedStrike); i++ ) { await pause(300); b = await budget(); }
    ctx.expect(b.action === 1 && b.bonus === 1 && !b.grantedStrike, `the cast cancelled: the Action is back (${b.action}), the Bonus Action untouched (${b.bonus}), the mark is gone (${JSON.stringify(b.grantedStrike)})`);
    await clearLog(ctx);
    await use(sword, enemy);
    await waitLine(ctx, /action \(Longsword/i);
    b = await budget();
    ctx.expect(b.action === 0 && b.bonus === 1, `the next weapon attack is paid by the Action (${b.action}), not the Bonus Action (${b.bonus})`);
    issues = await issuesOf(sword);
    ctx.expect(spentReason(issues), `... and a second one is refused: no spell was cast (${JSON.stringify(issues)})`);

    // ---- The opposites of the trigger: each read on the engine's « no strike allowed » line --------------------------------------
    const noMark = async (itemId, activityType, re, why, targetToken=foe) => {
      await freshTurn(ctx, lead);
      await clearLog(ctx);
      await use(itemId, targetToken, { activityType, dice: [15, 15, 15] });
      const line = await waitLine(ctx, re);
      b = await budget();
      ctx.expect(!!line, `${why}: the engine says nothing is allowed (${line ?? "no line"})`);
      ctx.expect(!b.grantedStrike, `${why}: no mark (${JSON.stringify(b.grantedStrike)})`);
      return b;
    };
    await noMark(healingWord, "heal", /no strike allowed after Healing Word \(casting time bonus, own turn\)/i, "a Bonus Action spell (Healing Word)", ally);
    await noMark(shield, "utility", /no strike allowed after Shield \(casting time reaction, own turn\)/i, "a Reaction spell (Shield)", lead);
    // Quickened: the same Fire Bolt that placed the mark above, with the Metamagic mark of the Lanceur: its casting time is a Bonus Action.
    await freshTurn(ctx, lead);
    await script(`await canvas.tokens.get(args.t).actor.setFlag("dnd5e-combat", "metamagic", { kinds: ["quickened"], at: game.time.worldTime }); return true;`, { t: lead.id });
    await clearLog(ctx);
    await use(fireBolt, foe);
    const quick = await waitLine(ctx, /no strike allowed after Fire Bolt \(casting time bonus, own turn\)/i);
    b = await budget();
    ctx.expect(!!quick, `a Quickened Fire Bolt: the engine says nothing is allowed (${quick ?? "no line"})`);
    ctx.expect(!b.grantedStrike && b.bonus === 0 && b.action === 1, `... no mark; the Bonus Action paid it (${b.bonus}), the Action stays (${b.action})`);
    await script(`await canvas.tokens.get(args.t).actor.unsetFlag("dnd5e-combat", "metamagic"); return true;`, { t: lead.id });
    // Another creature's turn: the Lanceur casts Fire Bolt then.
    ctx.expect(await fight.turnOf(foe), "the Cible's turn");
    await clearLog(ctx);
    await use(fireBolt, foe);
    const other = await waitLine(ctx, /no strike allowed after Fire Bolt \(casting time action, not its turn\)/i);
    b = await budget();
    ctx.expect(!!other, `a spell cast on another creature's turn: the engine says nothing is allowed (${other ?? "no line"})`);
    ctx.expect(!b.grantedStrike, `... no mark (${JSON.stringify(b.grantedStrike)})`);
    // ---- A real new turn: the mark of the previous turn pays nothing --------------------------------------------------------------
    ctx.expect(await fight.turnOf(lead), "the Lanceur's turn again (a new round)");
    await freshTurn(ctx, lead);
    cast = await castFireBolt();
    ctx.expect(!!cast.line, "Fire Bolt: the mark is placed on this turn");
    ctx.expect(await fight.turnOf(foe) && await fight.turnOf(lead), "the turn passes round and comes back to the Lanceur");
    b = await budget();
    ctx.expect(b.action === 1 && b.bonus === 1, `the new turn has its own Action (${b.action}) and Bonus Action (${b.bonus})`);
    await clearLog(ctx);
    await use(sword, enemy);
    await waitLine(ctx, /action \(Longsword/i);
    issues = await issuesOf(sword);
    ctx.expect(spentReason(issues), `the mark of the previous turn pays no attack: a second weapon attack is refused (${JSON.stringify(issues)})`);
    ctx.log(`lines: ${JSON.stringify((await linesLike(ctx, /strike|allowed/i)).slice(-4))}`);
  }
};
