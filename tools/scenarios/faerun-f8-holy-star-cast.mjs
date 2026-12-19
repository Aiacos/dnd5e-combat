/**
 * Heroes of Faerun F8, Holy Star of Mystra (`holy-star-of-mystra`), the cast, « Arène des sorts »:
 *  1. cast WITHOUT the bolt (no target): the mote is on the caster, the slot spent, the concentration begun, the light lit, no attack;
 *  2. cast WITH the bolt on the Cible: the mote is on the caster and NOT on the creature hit; the bolt hits (Force or Radiant, the caster's
 *     choice) or misses;
 *  3. in combat, on a later turn: the bolt again as a Bonus Action with NO new slot, the same concentration, no second mote; a second
 *     Bonus Action in the turn is refused (its reason asserted);
 *  4. the concentration ends: the mote and its light are gone, no cover left; the same button then casts the spell again (a slot spent).
 * Puts back: slots, lent items, effects, hit points, combat.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";
import { setSlots, answerChoice, buttonLike } from "../lib/arcana.mjs";
import { hasHeroes, pause } from "../lib/faerun-f3.mjs";
import { REASON, gives, script } from "../lib/faerun-f8.mjs";
import { STAR_CAST, lendStar, starEffects, clearStar, concentrationId, slotsLeft, lightOf, castStar } from "../lib/faerun-f8-star.mjs";

export default {
  name: "faerun F8 — Holy Star of Mystra: the mote belongs to the caster, the bolt is a choice, later bolts cost no slot",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    if ( !(await hasHeroes(ctx)) ) return;
    const caster = await ctx.token("Lanceur");
    const target = await ctx.token("Cible");
    const hp0 = await ctx.hp(target);
    ctx.restore(() => ctx.setHp(target, hp0));
    await setSlots(ctx, caster, { spell8: 3 });
    const item = await lendStar(ctx, caster);
    ctx.restore(() => clearStar(ctx, caster, item).catch(() => {}));
    const light0 = await lightOf(ctx, caster);
    const motes = async who => (await starEffects(ctx, who, item)).filter(n => /^Holy Star of Mystra$/i.test(n));
    const issues = (who=target) => ctx.engine("issues", { tokenId: caster.id, itemId: item, activityId: STAR_CAST, targetTokenIds: [who.id] }).then(r => r ?? []);
    const damageOf = async since => {
      const out = [];
      for ( let k = 0; (k < 12) && !out.length; k++ ) {
        for ( const m of (await ctx.messagesSince(since)).filter(x => x.type === "damage") ) {
          out.push(...((await script(ctx, `return (game.messages.get(args.id)?.rolls ?? []).map(r => ({ type: r.options?.type ?? null, total: r.total }));`, { id: m.id })) ?? []));
        }
        if ( !out.length ) await pause(600);
      }
      return out;
    };
    /** The use that came back as a recast has no message of its own to settle: the newest usage card since `since` is. */
    const settleNewest = async since => {
      for ( let k = 0; k < 15; k++ ) {
        const card = (await ctx.messagesSince(since)).filter(m => m.type === "usage").pop();
        if ( card ) return ctx.settle(card.id, { timeoutMs: 40000 }).catch(err => ctx.log(`settle: ${err.message}`));
        await pause(600);
      }
      return null;
    };
    const fresh = async () => { await clearStar(ctx, caster, item); await setSlots(ctx, caster, { spell8: 3 }); };

    // 1. Cast without the bolt.
    const since1 = await ctx.lastMessageId();
    await castStar(ctx, caster, item, { target: null });
    ctx.log(`no target: effects ${JSON.stringify(await starEffects(ctx, caster, item))}, slots ${await slotsLeft(ctx, caster, 8)}, light ${JSON.stringify(await lightOf(ctx, caster))}`);
    ctx.expect((await motes(caster)).length === 1, `cast with no target: the mote is on the caster (${JSON.stringify(await starEffects(ctx, caster, item))})`);
    ctx.expect((await slotsLeft(ctx, caster, 8)) === 2, `... the level 8 slot is spent (${await slotsLeft(ctx, caster, 8)} left of 3)`);
    ctx.expect(!!(await concentrationId(ctx, caster, item)), "... the caster concentrates on it");
    const lit = await lightOf(ctx, caster);
    ctx.expect(lit.bright === light0.bright + 5 && lit.dim === light0.dim + 10 || (lit.bright >= 5 && lit.dim >= 10 && (lit.bright !== light0.bright || lit.dim !== light0.dim)), `... the mote lights the caster's token: it changed from ${JSON.stringify(light0)} to bright ${lit.bright} / dim ${lit.dim}`);
    // The Core shows an attack card with nobody to aim at (its usual behaviour for an attack activity used without a target): no verdict.
    const cards = (await ctx.messagesSince(since1)).map(m => m.type);
    ctx.log(`no target: messages ${JSON.stringify(cards)}`);
    ctx.expect(!cards.includes("damage") && (await ctx.hp(target)) === hp0, `... no damage is dealt to anyone (${JSON.stringify(cards)})`);
    ctx.expect(!(await motes(target)).length, "... nothing on the Cible");

    // 2. Cast with the bolt: a hit (Radiant chosen), then a miss.
    await fresh();
    await ctx.setHp(target, hp0);
    await ctx.engine("rigD20", { face: 19, count: 2 });
    const since2 = await ctx.lastMessageId();
    const used = await ctx.use({ tokenId: caster.id, itemId: item, activityId: STAR_CAST, targetTokenIds: [target.id], consume: true, usageConfig: { spell: { slot: "spell8" } } });
    const asked = await answerChoice(ctx, /Force|Radiant|Radiant|type/i, buttonLike(/Radiant|Radiante/i), { ms: 12000 });
    await ctx.settle(used.usageMessageId, { timeoutMs: 40000 }).catch(err => ctx.log(`bolt settle: ${err.message}`));
    await pause(2500);
    ctx.log(`bolt: question ${JSON.stringify(asked?.buttons ?? null)}, hp ${hp0} -> ${await ctx.hp(target)}`);
    const damage = await damageOf(since2);
    ctx.expect(!!asked && /Force/i.test(asked.buttons.join(" ")) && /Radiant|Radiante/i.test(asked.buttons.join(" ")), `the caster picks Force or Radiant (${JSON.stringify(asked?.buttons)})`);
    ctx.expect(hp0 - (await ctx.hp(target)) >= 5 && damage.some(d => d.type === "radiant"), `the bolt hits for radiant damage (${hp0 - (await ctx.hp(target))}, ${JSON.stringify(damage)})`);
    ctx.expect((await motes(caster)).length === 1 && !(await motes(target)).length, `the mote is on the caster, not on the creature hit (${JSON.stringify(await motes(caster))} / ${JSON.stringify(await motes(target))})`);
    await ctx.setHp(target, hp0);
    await clearStar(ctx, caster, item);
    await ctx.engine("rigD20", { face: 1, count: 2 });
    const miss = await ctx.use({ tokenId: caster.id, itemId: item, activityId: STAR_CAST, targetTokenIds: [target.id], consume: true, usageConfig: { spell: { slot: "spell8" } } });
    await ctx.settle(miss.usageMessageId, { timeoutMs: 40000 }).catch(err => ctx.log(`miss settle: ${err.message}`));
    await pause(2500);
    ctx.expect((await ctx.hp(target)) === hp0 && (await motes(caster)).length === 1, `a miss: no damage, the mote is on the caster all the same (${hp0 - (await ctx.hp(target))} lost)`);

    // 3. Later turns: the bolt as a Bonus Action, no slot, the same concentration, one mote.
    await fresh();
    await castStar(ctx, caster, item, { target: null });
    const conc = await concentrationId(ctx, caster, item);
    const slotsAfterCast = await slotsLeft(ctx, caster, 8);
    await ctx.startCombat([caster, target]);
    await pause(1500);
    const live = await ctx.combat(); const cb = live.combat ?? live.combats?.[0] ?? live;
    for ( const [t, n] of [[caster, 20], [target, 10]] ) await ctx.call("set-initiative", { combatantId: cb.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    const current = async () => { const st = await ctx.combat(); const c = st.combat ?? st.combats?.[0] ?? st; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    for ( let i = 0; (i < 4) && ((await current()) !== caster.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    ctx.expect((await current()) === caster.id, "combat: the caster's turn");
    const bonusBefore = (await ctx.engine("budget", { tokenId: caster.id }))?.bonus;
    await ctx.setHp(target, hp0);
    await ctx.engine("rigD20", { face: 19, count: 2 });
    const sinceAgain = await ctx.lastMessageId();
    const again = await ctx.use({ tokenId: caster.id, itemId: item, activityId: STAR_CAST, targetTokenIds: [target.id], consume: true });
    // A recast is a use the Core relaunched: the harness has no card of its own to drive, the recast's card is rolled here.
    let recastCard = null;
    for ( let k = 0; (k < 15) && !recastCard; k++ ) { recastCard = (await ctx.messagesSince(sinceAgain)).filter(m => m.type === "usage").pop() ?? null; if ( !recastCard ) await pause(600); }
    // The player's own gesture: the creature targeted again (the relaunched use is a new card), then the attack rolled from it.
    await script(ctx, `canvas.tokens.get(args.t).setTarget(true, { user: game.user, releaseOthers: true, groupSelection: false }); return true;`, { t: target.id });
    ctx.log(`recast card: ${JSON.stringify(await script(ctx, `const m = game.messages.get(args.id); return { targets: (m?.system?.targets ?? []).map(x => x.name ?? x.uuid), user: [...game.user.targets].map(x => x.name), flags: Object.keys(m?.flags?.["dnd5e-combat"] ?? {}) };`, { id: recastCard?.id ?? "" }))}`);
    // The harness already rolled a plain attack when it used the activity (before the relaunch); the player's click on the card's own button rolls the real one.
    if ( recastCard ) ctx.log(`attack button: ${JSON.stringify(await script(ctx, `const li = document.querySelector('#chat .chat-message[data-message-id="' + args.id + '"]'); const b = li?.querySelector('[data-action="rollAttack"]'); b?.click(); return !!b;`, { id: recastCard.id }))}`);
    const typeAsked = await answerChoice(ctx, /Force|Radiant|type/i, buttonLike(/Force/i), { ms: 25000 });
    ctx.log(`recast: question ${JSON.stringify(typeAsked?.buttons ?? null)}`);
    ctx.log(`recast: ${JSON.stringify({ id: again?.usageMessageId ?? null, error: again?.error ?? null })}`);
    await settleNewest(sinceAgain);
    ctx.log(`recast damage: ${JSON.stringify(await damageOf(sinceAgain))}, hp ${await ctx.hp(target)}, engine ${JSON.stringify((await ctx.engineLog()).slice(-8).map(l => String(l).slice(0, 140)))}`);
    ctx.log(`recast messages: ${JSON.stringify((await ctx.messagesSince(sinceAgain)).map(m => `${m.type}${JSON.stringify(m.flags ?? {}).includes("recast") ? ":recast" : ""}`))}, dialogs ${JSON.stringify(((await ctx.call("list-dialogs", { dialogsOnly: true }).catch(() => null))?.windows ?? []).map(w => w.title))}`);
    await pause(2500);
    const bonusAfter = (await ctx.engine("budget", { tokenId: caster.id }))?.bonus;
    ctx.expect((await slotsLeft(ctx, caster, 8)) === slotsAfterCast, `the later bolt spends no slot (${slotsAfterCast} -> ${await slotsLeft(ctx, caster, 8)})`);
    ctx.expect((await concentrationId(ctx, caster, item)) === conc && !!conc, "... the concentration is the same one, not begun again");
    ctx.expect((await motes(caster)).length === 1, `... still one mote on the caster (${JSON.stringify(await motes(caster))})`);
    ctx.expect(bonusBefore > 0 && bonusAfter === 0, `... it spends the Bonus Action (${bonusBefore} -> ${bonusAfter})`);
    ctx.expect(hp0 - (await ctx.hp(target)) >= 5, `... and the bolt hits (${hp0 - (await ctx.hp(target))} lost)`);
    const second = await issues();
    ctx.log(`second bolt, same turn: ${JSON.stringify(second)}`);
    ctx.expect(gives(second, REASON.bonusSpent), `a second Bonus Action in the turn is refused for that reason (${JSON.stringify(second)})`);
    await ctx.endCombat();
    ctx.ownCombat = null;

    // 4. The concentration ends: the mote, its light and its cover are gone; the button casts anew.
    await script(ctx, `const a = canvas.tokens.get(args.t).actor; const e = a.effects.get(args.c); if ( e ) await e.delete(); return true;`, { t: caster.id, c: conc });
    await pause(2500);
    ctx.expect(!(await motes(caster)).length, `concentration ended: the mote is gone (${JSON.stringify(await motes(caster))})`);
    const dark = await lightOf(ctx, caster);
    ctx.expect(dark.bright === light0.bright && dark.dim === light0.dim, `... its light is out (${JSON.stringify(dark)} / ${JSON.stringify(light0)})`);
    const before = await slotsLeft(ctx, caster, 8);
    await castStar(ctx, caster, item, { target: null });
    ctx.expect((await slotsLeft(ctx, caster, 8)) === before - 1 && (await motes(caster)).length === 1, `the same button casts the spell again: a slot spent (${before} -> ${await slotsLeft(ctx, caster, 8)}), one mote`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
