/**
 * Issue #466 — Riposte (Battle Master): the reaction attack is made « with a weapon or an Unarmed Strike », and the player picks which one.
 * « Arène de test », in combat: the Guerrier, whose own weapons are put away, holds a Longsword and a Dagger received after his Unarmed
 * Strike (so the Unarmed Strike comes first in his inventory); the Bandit misses him (natural 1).
 *  - accepted: a window asks for the weapon, all three attacks in it; the Longsword picked makes the attack, the Superiority Die joins its
 *    damage, one die and the Reaction are spent;
 *  - the Unarmed Strike is the last button; picked, it makes the attack; no answer in time: the first weapon, not the Unarmed Strike;
 *  - the opposites: declined, or the Bandit HITS: no attack, no die, the Reaction kept; no Superiority Die left: not offered; no weapon in
 *    hand: no weapon window, the Unarmed Strike attacks;
 *  - noted, not judged: a miss from 10 feet (a reach weapon), the out-of-reach warning cancelled: what is offered, what is spent.
 * The player's own client: `issue-466-riposte-player.mjs`.
 * Restores: lent items, equipment, class level, position, Hit Points, combat, dice, settings.
 */
import { lend } from "../lib/arcana.mjs";
import { pause, watchWindows, yes, unrig, combatWith } from "../lib/faerun-f3.mjs";
import { freshTurn } from "../lib/faerun-f6.mjs";

const PHB = "Compendium.dnd-players-handbook.classes.Item.";
const EQ24 = "Compendium.dnd5e.equipment24.Item.";
const WEAPON_WINDOW = /Which weapon|quelle arme|qual arma/i;

/** The Guerrier as a Battle Master with Riposte, Longsword and Dagger held after his Unarmed Strike; the Bandit armed beside him. Null: not applicable. */
export async function prepare(ctx) {
  const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
  if ( !(await script(`return !!game.packs.get("dnd-players-handbook.classes");`)) ) { ctx.log("dnd-players-handbook absent: not applicable"); return null; }
  const fighter = await ctx.token("Guerrier");
  const bandit = await ctx.token("Bandit");
  ctx.restore(() => unrig(ctx));
  for ( const t of [fighter, bandit] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
  const grid = await ctx.gridSize();
  const f = await ctx.position(fighter), b = await ctx.position(bandit);
  const place = (x, y, elevation) => ctx.call("move-token", { tokenId: bandit.id, x, y, elevation });
  ctx.restore(() => place(b.x, b.y, b.elevation));
  await place(f.x + grid, f.y, f.elevation);
  const prompts = await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
  ctx.restore(() => ctx.engine("setting", { key: "reactionPrompts", value: prompts.before }));

  // Fighter level 3 (Battle Master), his own weapons put away for the scenario.
  const before = await script(`const a = canvas.tokens.get(args.t).actor;
    const cls = a.items.find(i => (i.type === "class") && (i.system.identifier === "fighter"));
    const worn = a.items.filter(i => (i.type === "weapon") && i.system.equipped).map(i => i.id);
    const levels = cls?.system.levels ?? null;
    if ( cls && (levels < 3) ) await cls.update({ "system.levels": 3 });
    await a.updateEmbeddedDocuments("Item", worn.map(_id => ({ _id, "system.equipped": false })));
    return { cls: cls?.id ?? null, levels, worn };`, { t: fighter.id });
  if ( !ctx.expect(!!before?.cls, "the Guerrier has his Fighter class") ) return null;
  ctx.restore(() => script(`const a = canvas.tokens.get(args.t).actor;
    await a.updateEmbeddedDocuments("Item", [{ _id: args.cls, "system.levels": args.levels }, ...args.worn.map(_id => ({ _id, "system.equipped": true }))]);`,
  { t: fighter.id, ...before }));
  await lend(ctx, fighter, `${PHB}phbftrBattleMast`);
  const pool = (await lend(ctx, fighter, `${PHB}phbftrCombatSupe`)).itemId;
  await lend(ctx, fighter, `${PHB}phbmnvRiposte000`);
  const sword = (await lend(ctx, fighter, `${EQ24}phbwepLongsword0`, { ready: true })).itemId;
  const dagger = (await lend(ctx, fighter, `${EQ24}phbwepDagger0000`, { ready: true })).itemId;
  const blade = (await lend(ctx, bandit, `${EQ24}phbwepDagger0000`, { ready: true })).itemId;
  const glaive = (await lend(ctx, bandit, `${EQ24}phbwepGlaive0000`, { ready: true })).itemId;
  await pause(1200);
  const held = await script(`const a = canvas.tokens.get(args.t).actor;
    const unarmed = a.items.find(i => (i.type === "weapon") && (i.system.identifier === "unarmed-strike"));
    const order = a.items.filter(i => (i.type === "weapon") && (i.system.equipped || (i === unarmed))).map(i => i.name);
    return { order, unarmed: unarmed?.name ?? null, sword: a.items.get(args.s)?.name, dagger: a.items.get(args.d)?.name, dice: a.items.get(args.p)?.system.uses.max };`,
  { t: fighter.id, s: sword, d: dagger, p: pool });
  ctx.log(`melee attacks in inventory order: ${held.order.join(", ")}; Superiority Dice: ${held.dice}`);
  ctx.expect(held.order[0] === held.unarmed, `the Unarmed Strike comes first in the inventory (${held.order.join(", ")})`);
  return { script, fighter, bandit, held, pool, sword, dagger, blade, glaive, place, f, grid };
}

export default {
  name: "issue 466 — Riposte: the player picks the weapon of the reaction attack",

  async run(ctx) {
    const set = await prepare(ctx);
    if ( !set ) return;
    const { script, fighter, bandit, held, pool, sword, dagger, blade, glaive, place, f, grid } = set;

    const fight = await combatWith(ctx, [[bandit, 20], [fighter, 10]]);
    ctx.expect(await fight.turnOf(bandit), "the Bandit's turn");
    const spent = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.p).system.uses.spent;`, { t: fighter.id, p: pool });
    const setSpent = n => script(`await canvas.tokens.get(args.t).actor.items.get(args.p).update({ "system.uses.spent": args.n }); return true;`, { t: fighter.id, p: pool, n });

    /** The Bandit attacks (`dice`: his d20, then the Guerrier's); Riposte accepted or not, `pick` the weapon picked. */
    const attacked = async ({ dice=[1, 19, 19, 19], accept=true, pick=null, item=blade, used=0, wait=3500 }={}) => {
      await setSpent(used);
      await freshTurn(ctx, fighter);
      for ( const t of [fighter, bandit] ) await script(`const a = canvas.tokens.get(args.t).actor; await a.update({ "system.attributes.hp.value": a.system.attributes.hp.max }); return true;`, { t: t.id });
      const since = await ctx.lastMessageId();
      await ctx.engine("rigD20", { sequence: dice });
      const watch = watchWindows(ctx, (w, buttons) => {
        const text = `${w.title} ${w.text}`;
        if ( WEAPON_WINDOW.test(text) ) return buttons.find(x => x.label === pick)?.action ?? null;
        // Out of reach (the 10 feet probe): « Attack anyway / Cancel », cancelled.
        const cancel = buttons.find(x => /^\s*(Cancel|Annuler)\s*$/i.test(x.label ?? ""));
        if ( cancel ) return cancel.action;
        if ( /Riposte/i.test(`${text} ${w.buttons.join(" ")}`) ) return accept ? yes(buttons) : (buttons.find(x => !/^use/i.test(x.action ?? ""))?.action ?? null);
        return buttons.find(x => /^(None|Rien|Aucune|Confirm|Valider)/i.test(x.label ?? ""))?.action ?? null;
      });
      const use = await ctx.use({ tokenId: bandit.id, itemId: item, activityType: "attack", consume: false, targetTokenIds: [fighter.id],
        usageConfig: { "dnd5e-combat": { autoReact: true } } }).catch(err => ({ error: err.message }));
      const settled = use?.usageMessageId ? await ctx.settle(use.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await pause(wait);
      const windows = await watch.stop();
      await unrig(ctx);
      const mine = (await ctx.messagesSince(since)).filter(m => m.alias === fighter.name);
      const cards = await script(`return args.ids.map(id => { const m = game.messages.get(id);
        return { type: m.type, weapon: m.getAssociatedItem?.()?.name ?? null, formulas: m.rolls.map(r => r.formula),
          targets: (m.system?.targets ?? []).map(t => t.token) }; });`, { ids: mine.map(m => m.id) });
      const isWeapon = w => WEAPON_WINDOW.test(`${w.title} ${w.text}`);
      return { hit: settled?.targets?.find(t => t.name === fighter.name)?.hit ?? null, windows,
        offered: windows.filter(w => !isWeapon(w) && /Riposte/i.test(`${w.title} ${w.text} ${w.buttons.join(" ")}`)).length,
        weapons: windows.filter(isWeapon), attacks: cards.filter(c => c.type === "attack").map(c => c.weapon),
        aimed: cards.filter(c => c.type === "attack").flatMap(c => c.targets),
        damage: cards.filter(c => c.type === "damage").flatMap(c => c.formulas), dice: (await spent()) - used,
        reaction: (await fight.budgetOf(fighter)).reaction };
    };
    const brief = r => JSON.stringify({ hit: r.hit, windows: r.windows.map(w => [w.title, w.buttons, w.answered]), attacks: r.attacks, damage: r.damage, dice: r.dice, reaction: r.reaction });

    // 1. Accepted, the Longsword wanted.
    let r = await attacked({ pick: held.sword });
    ctx.log(`Longsword wanted: ${brief(r)}`);
    ctx.expect((r.hit === false) && (r.offered === 1), `the Bandit misses in melee: Riposte is offered (${r.offered})`);
    ctx.expect(r.weapons.length === 1, `a window asks for the weapon (${r.weapons.length})`);
    ctx.expect(r.weapons[0]?.buttons.at(-1) === held.unarmed, `the Unarmed Strike is the last button (${r.weapons[0]?.buttons.join(", ") ?? "no window"})`);
    ctx.expect(held.order.every(n => r.weapons[0]?.buttons.includes(n)), `every melee attack at hand is in it (${r.weapons[0]?.buttons.join(", ") ?? "no window"})`);
    ctx.expect((r.attacks.length === 1) && (r.attacks[0] === held.sword), `the attack is made with the weapon picked (${r.attacks.join(", ") || "no attack"})`);
    ctx.expect((r.aimed.length === 1) && r.aimed[0].endsWith(`.Token.${bandit.id}`), `against the creature that missed (${r.aimed.join(", ") || "no target"})`);
    // Savage Attacker may roll the weapon's die twice ({1d8,1d8}kh): one weapon formula, and the Superiority Die apart.
    ctx.expect((r.damage.length === 2) && /1d8/.test(r.damage[0]) && (r.damage[1] === "1d8"), `it hits: the Longsword's d8 and the Superiority Die (${r.damage.join(" | ") || "no damage"})`);
    ctx.expect((r.dice === 1) && (r.reaction === 0), `one Superiority Die and the Reaction are spent (${r.dice}, reaction left ${r.reaction})`);

    // 2. The Unarmed Strike stays a choice.
    r = await attacked({ pick: held.unarmed });
    ctx.log(`Unarmed Strike wanted: ${brief(r)}`);
    ctx.expect((r.weapons.length === 1) && (r.attacks.length === 1) && (r.attacks[0] === held.unarmed), `the Unarmed Strike picked in the window attacks (windows ${r.weapons.length}, ${r.attacks.join(", ")})`);
    ctx.expect((r.dice === 1) && (r.reaction === 0) && (r.damage[1] === "1d8"), `Unarmed Strike: one die, joined to the damage, and the Reaction (${r.dice}, ${r.damage.join(" | ")}, reaction left ${r.reaction})`);

    // The window's delay (`combatWindowSeconds`, 10 s for the pass) runs out.
    r = await attacked({ pick: null, wait: 16000 });
    ctx.log(`no answer: ${brief(r)}`);
    ctx.expect((r.weapons.length === 1) && (r.attacks.length === 1) && (r.attacks[0] === held.sword), `no answer in time: the first weapon attacks (${r.attacks.join(", ") || "no attack"})`);

    // 3. The opposites.
    const nothing = (x, label) => ctx.expect(!x.weapons.length && !x.attacks.length && (x.dice === 0) && (x.reaction === 1), `${label}: no attack, no die, the Reaction kept (${brief(x)})`);
    r = await attacked({ accept: false });
    ctx.expect(r.offered === 1, `Riposte offered, then declined (${r.offered})`);
    nothing(r, "declined");
    r = await attacked({ dice: [19, 19, 19, 19] });
    ctx.expect((r.hit === true) && !r.offered, `the Bandit hits: Riposte is not offered (${r.offered})`);
    nothing(r, "a hit");
    r = await attacked({ used: held.dice });
    ctx.expect((r.hit === false) && !r.offered, `no Superiority Die left: not offered (${r.offered})`);
    nothing(r, "no die left");

    // 4. A miss from 10 feet, with a reach weapon: noted only.
    await place(f.x + 2 * grid, f.y, f.elevation);
    await pause(1000);
    r = await attacked({ item: glaive, pick: held.sword });
    ctx.log(`NOTE — a Glaive misses from 10 feet: ${brief(r)}`);
    await place(f.x + grid, f.y, f.elevation);
    await pause(1000);

    // 5. Nothing in hand: the Unarmed Strike alone, without a question.
    await script(`await canvas.tokens.get(args.t).actor.updateEmbeddedDocuments("Item", args.ids.map(_id => ({ _id, "system.equipped": false }))); return true;`, { t: fighter.id, ids: [sword, dagger] });
    r = await attacked();
    ctx.log(`no weapon in hand: ${brief(r)}`);
    ctx.expect(!r.weapons.length && (r.attacks.length === 1) && (r.attacks[0] === held.unarmed), `no weapon in hand: the Unarmed Strike, no weapon window (windows ${r.weapons.length}, ${r.attacks.join(", ")})`);
    await ctx.endCombat();
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
