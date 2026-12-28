/**
 * Issue #475 — a reaction attack against a creature out of reach: nothing is spent before the attack is confirmed.
 * Same set-up as `issue-466-riposte-weapon.mjs` (its `prepare`): the Guerrier is a Battle Master with Riposte, holding a Longsword and a
 * Dagger. The Bandit misses him (natural 1) with a Glaive from 10 feet; Riposte accepted, the Longsword picked:
 *  1. the out-of-reach warning cancelled: no attack, no Superiority Die, the Reaction kept, no card for the reaction, and no promised
 *     die left on the Longsword (his next hit with it rolls its own damage only);
 *  2. « Attack anyway »: the attack is made, one die and the Reaction spent, the die joins the damage, the card is marked and the GM told;
 *  3. in reach: unchanged, no warning, one die and the Reaction;
 *  4. noted, not judged: the Dagger picked against a creature 10 feet away.
 * The player's own client: `issue-475-riposte-reach-player.mjs`.
 * Restores: what `prepare` changes, the settings, the combat, dice.
 */
import { pause, watchWindows, yes, unrig, combatWith, damageRolls } from "../lib/faerun-f3.mjs";
import { freshTurn } from "../lib/faerun-f6.mjs";
import { prepare } from "./issue-466-riposte-weapon.mjs";

const WEAPON_WINDOW = /Which weapon|quelle arme|qual arma/i;
const ANYWAY = /attack anyway|attaquer quand/i;
const MODULE_ID = "dnd5e-combat";

export default {
  name: "issue 475 — Riposte out of reach: the die and the Reaction are spent only once the attack is confirmed",

  async run(ctx) {
    const set = await prepare(ctx);
    if ( !set ) return;
    const { script, fighter, bandit, held, pool, sword, dagger, glaive, place, f, grid } = set;
    for ( const [key, value] of [["refusalMode", "level"], ["forcedAlerts", true]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was.before }));
    }

    const fight = await combatWith(ctx, [[bandit, 20], [fighter, 10]]);
    ctx.expect(await fight.turnOf(bandit), "the Bandit's turn");
    const spent = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.p).system.uses.spent;`, { t: fighter.id, p: pool });
    const distance = squares => place(f.x + squares * grid, f.y, f.elevation).then(() => pause(1000));
    const restore = () => script(`for ( const id of args.ids ) { const a = canvas.tokens.get(id).actor; await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); }
      return true;`, { ids: [fighter.id, bandit.id] });

    /** The Bandit misses with `item`; Riposte accepted, `pick` the weapon; the warning, if any, answered with `warning` ("go" | "cancel"). */
    const riposte = async ({ item=glaive, pick=held.sword, warning="cancel" }={}) => {
      await script(`await canvas.tokens.get(args.t).actor.items.get(args.p).update({ "system.uses.spent": 0 }); return true;`, { t: fighter.id, p: pool });
      await freshTurn(ctx, fighter);
      await restore();
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [1, 19, 19, 19] });
      const watch = watchWindows(ctx, (w, buttons) => {
        if ( WEAPON_WINDOW.test(`${w.title} ${w.text}`) ) return buttons.find(x => x.label === pick)?.action ?? null;
        if ( buttons.some(x => ANYWAY.test(x.label ?? "")) ) return warning;
        if ( /Riposte/i.test(`${w.title} ${w.text} ${w.buttons.join(" ")}`) ) return yes(buttons);
        return buttons.find(x => /^(None|Rien|Aucune|Confirm|Valider)/i.test(x.label ?? ""))?.action ?? null;
      });
      const use = await ctx.use({ tokenId: bandit.id, itemId: item, activityType: "attack", consume: false, targetTokenIds: [fighter.id],
        usageConfig: { [MODULE_ID]: { autoReact: true } } }).catch(err => ({ error: err.message }));
      const settled = use?.usageMessageId ? await ctx.settle(use.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await pause(4000);
      const windows = await watch.stop();
      await unrig(ctx);
      const messages = await ctx.messagesSince(since);
      const mine = messages.filter(m => m.alias === fighter.name);
      const cards = await script(`return args.ids.map(id => { const m = game.messages.get(id);
        return { type: m.type, weapon: m.getAssociatedItem?.()?.name ?? null, formulas: m.rolls.map(r => r.formula),
          overridden: m.getFlag("dnd5e-combat", "overridden") ?? [] }; });`, { ids: mine.map(m => m.id) });
      const out = { hit: settled?.targets?.find(t => t.name === fighter.name)?.hit ?? null,
        warnings: windows.filter(w => w.buttons.some(b => ANYWAY.test(b))).length,
        attacks: cards.filter(c => c.type === "attack"), usages: cards.filter(c => c.type === "usage").length,
        damage: cards.filter(c => c.type === "damage").flatMap(c => c.formulas),
        alerts: messages.map(m => m.flags?.[MODULE_ID]?.gmAlert?.text).filter(Boolean),
        dice: await spent(), reaction: (await fight.budgetOf(fighter)).reaction };
      ctx.log(JSON.stringify({ item, pick, warning, hit: out.hit, windows: windows.map(w => [w.title, w.buttons, w.answered]),
        attacks: out.attacks.map(c => c.weapon), usages: out.usages, damage: out.damage, dice: out.dice, reaction: out.reaction, alerts: out.alerts }));
      return out;
    };

    /** The Guerrier's own attack with the Longsword on his turn, the Bandit adjacent: the damage formulas it rolls. */
    const nextSwordHit = async () => {
      await distance(1);
      ctx.expect(await fight.turnOf(fighter), "the Guerrier's turn");
      await restore();
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: [19, 19, 19, 19] });
      const watch = watchWindows(ctx, (w, buttons) => buttons.find(x => /^(None|Rien|Aucune|Confirm|Valider)/i.test(x.label ?? ""))?.action ?? null);
      const use = await ctx.use({ tokenId: fighter.id, itemId: sword, activityType: "attack", consume: false, targetTokenIds: [bandit.id] })
        .catch(err => ({ error: err.message }));
      if ( use?.usageMessageId ) await ctx.settle(use.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(3000);
      await watch.stop();
      await unrig(ctx);
      const rolls = (await damageRolls(ctx, since)).map(r => r.formula);
      ctx.expect(await fight.turnOf(bandit), "the Bandit's turn again");
      return rolls;
    };

    // 1. Out of reach, cancelled: nothing spent, nothing left on the weapon.
    await distance(2);
    let r = await riposte();
    ctx.expect(r.hit === false, "the Bandit misses from 10 feet");
    ctx.expect(r.warnings === 1, `the out-of-reach warning opens once (${r.warnings})`);
    ctx.expect(!r.attacks.length && !r.usages, `cancelled: no attack and no reaction card (${r.attacks.length} attack, ${r.usages} card)`);
    ctx.expect((r.dice === 0) && (r.reaction === 1), `cancelled: no Superiority Die spent, the Reaction kept (${r.dice} die, reaction left ${r.reaction})`);
    const next = await nextSwordHit();
    ctx.expect((next.length === 1) && /1d8/.test(next[0] ?? ""), `his next Longsword hit rolls its own damage only, no promised die (${next.join(" | ") || "no damage"})`);

    // 2. Out of reach, « Attack anyway ».
    await distance(2);
    r = await riposte({ warning: "go" });
    ctx.expect(r.warnings === 1, `the warning opens once (${r.warnings})`);
    ctx.expect((r.attacks.length === 1) && (r.attacks[0].weapon === held.sword), `the attack is made with the Longsword (${r.attacks.map(c => c.weapon).join(", ") || "no attack"})`);
    ctx.expect((r.dice === 1) && (r.reaction === 0), `one Superiority Die and the Reaction spent (${r.dice}, reaction left ${r.reaction})`);
    ctx.expect((r.damage.length === 2) && (r.damage[1] === "1d8"), `the die joins the damage (${r.damage.join(" | ") || "no damage"})`);
    ctx.expect(!!r.attacks[0]?.overridden.length, "the attack card is marked as overridden");
    ctx.expect(r.alerts.length === 1, `the GM is told the rule was overridden, once (${r.alerts.join(" | ") || "no alert"})`);

    // 3. In reach: as before.
    await distance(1);
    r = await riposte();
    ctx.expect(!r.warnings && !r.alerts.length, `in reach: no warning, no alert (${r.warnings}, ${r.alerts.length})`);
    ctx.expect((r.attacks.length === 1) && (r.dice === 1) && (r.reaction === 0) && (r.damage[1] === "1d8"),
      `in reach: the attack, one die, the Reaction (${r.attacks.length} attack, ${r.dice} die, reaction left ${r.reaction})`);

    // 4. A throwable weapon out of reach: noted only.
    await distance(2);
    r = await riposte({ pick: held.dagger });
    ctx.log(`NOTE — Dagger picked, the creature 10 feet away: ${r.warnings} warning, ${r.attacks.length} attack (${r.attacks.map(c => c.weapon).join(", ")}), ${r.dice} die, reaction left ${r.reaction}`);
    const mode = await script(`const m = [...game.messages].reverse().find(m => (m.type === "attack") && (m.getAssociatedItem?.()?.id === args.d));
      return m?.rolls?.[0]?.options?.attackMode ?? null;`, { d: dagger });
    ctx.log(`NOTE — the Dagger's attack mode: ${mode}`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
