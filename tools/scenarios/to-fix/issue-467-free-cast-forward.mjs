/**
 * Core#467: the free casting dnd5e adds to a granted spell (a "forward" activity on the spell itself: Star Map's Guiding Bolt, Magic
 * Initiate) counted as a spell cast with a slot. dnd5e's ForwardActivity#use runs the spell's own activity with `cause.activity` and
 * `consume.spellSlot: false`; `requestFor` (adapter/turn/turn.mjs) reads neither. Rule: on a turn, only one spell SLOT can be expended.
 * « Arène des refus », in combat, the Mage's turn. Lent: Guiding Bolt with 3 free castings built as dnd5e's spell-config.mjs does, and
 * Healing Word (Bonus Action, a slot).
 *  1. Healing Word with a slot, then Guiding Bolt for free: no legality window, no slot spent, one free use less.
 *  2. The other way round: Guiding Bolt for free, then Healing Word with a slot: the free cast does not mark the turn; no reason against.
 *  3. Opposite: Healing Word with a slot, then Guiding Bolt with a slot: refused (the legality window opens).
 *  4. The free casting still costs the action.
 * Puts back the slots, the lent spells, Hit Points and the combat. Plays nothing without the Player's Handbook.
 */
import { lend } from "../../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const FORWARD = "issue467Forward0";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue-467 — a spell's own free casting does not count as a spell cast with a slot",
  scene: "Arène des refus",

  async run(ctx) {
    const packs = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "");
    if ( !packs.includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const mage = await ctx.token("Mage des refus");
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args: { t: mage.id, ...args }, waitMs: 20000 }))?.result;
    for ( const t of [fighter, dummy] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const refusal = (await ctx.engine("setting", { key: "refusalMode" }))?.now;
    ctx.restore(() => ctx.engine("setting", { key: "refusalMode", value: refusal }).catch(() => {}));
    await ctx.engine("setting", { key: "refusalMode", value: "window" });
    await ctx.freeHands(mage);

    const slots = () => script(`return canvas.tokens.get(args.t).actor.system.spells.spell1.value;`);
    const slots0 = await slots();
    ctx.restore(() => script(`await canvas.tokens.get(args.t).actor.update({ "system.spells.spell1.value": args.n });`, { n: slots0 }));
    const word = (await lend(ctx, mage, `${SPELLS}phbsplHealingWor`)).itemId;
    const bolt = (await lend(ctx, mage, `${SPELLS}phbsplGuidingBol`)).itemId;
    await script(`const item = canvas.tokens.get(args.t).actor.items.get(args.i); const main = item.system.activities.contents[0];
      await item.update({ "system.uses": { max: "3", spent: 0, recovery: [{ period: "lr", type: "recoverAll" }] },
        ["system.activities." + args.f]: { _id: args.f, type: "forward", name: "Cast (free casting)", sort: (main.sort ?? 0) + 1,
          activity: { id: main.id }, consumption: { targets: [{ type: "itemUses", target: "", value: "1" }] } } });`, { i: bolt, f: FORWARD });
    const main = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents.find(a => a.type === "attack")?.id;`, { i: bolt });
    const uses = () => script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.uses.value;`, { i: bolt });
    if ( !ctx.expect(!!main && ((await uses()) === 3) && (slots0 >= 2), `Guiding Bolt lent with 3 free castings, level 1 slots: ${slots0}`) ) return;

    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([mage, dummy]);
    const combat = await state();
    for ( const [t, n] of [[mage, 20], [dummy, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === mage.id, "combat: the Mage's turn") ) return;

    const start = await ctx.engine("budget", { tokenId: mage.id });
    if ( !ctx.expect(!!start && !start.slotCast && (start.action === 1) && (start.bonus === 1), "the Mage's turn budget is fresh") ) return;
    const budget = () => ctx.engine("budget", { tokenId: mage.id });
    /** A turn just started: the whole budget, all the slots, the free castings. */
    const fresh = async () => {
      await script(`const c = game.combat.combatants.find(c => c.tokenId === args.t); const a = c.actor;
        await c.setFlag("${MODULE_ID}", "turn", { ...c.getFlag("${MODULE_ID}", "turn"), action: 1, bonus: 1, slotCast: false, attacks: args.attacks });
        await a.update({ "system.spells.spell1.value": args.n });`, { n: slots0, attacks: start.attacks });
      await pause(500);
    };
    const legality = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800, details: true }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${mage.name}`) && (w.buttons ?? []).some(b => b.action === "go"));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => { const d = await legality(300); if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {}); });
    /** Casts without `confirmed`, as a player would; a legality window is given up. Rend the window, or null. */
    const cast = async (itemId, activityId, target) => {
      // The activity's own `use`, as a click does: the connector's use-activity sets `consume` itself, over what "forward" asks for.
      await script(`const a = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a);
        canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
        void a.use({ "${MODULE_ID}": { autoReact: "none" } }, { configure: false }, {});`, { i: itemId, a: activityId, target: target.id });
      const d = await legality(5000);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" });
      await pause(3500);
      return d;
    };
    const heal = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0].id;`, { i: word });
    const text = d => d ? JSON.stringify(d.text ?? d.content ?? d.title).slice(0, 260) : "no window";

    // 1. A slot first, then the free casting.
    await fresh();
    let d = await cast(word, heal, fighter);
    let b = await budget();
    if ( !ctx.expect(!d && b.slotCast && ((await slots()) === (slots0 - 1)), `Healing Word: a slot spent, the turn marked (${text(d)}, slotCast ${b.slotCast}, slots ${await slots()})`) ) return;
    d = await cast(bolt, FORWARD, dummy);
    ctx.expect(!d, `Core#467: Guiding Bolt for free after a slot spell — no legality window (${text(d)})`);
    ctx.expect(((await uses()) === 2) && ((await slots()) === (slots0 - 1)), `one free casting less, no other slot (uses ${await uses()}, slots ${await slots()})`);

    // 2. The free casting first.
    await fresh();
    const u1 = await uses();
    d = await cast(bolt, FORWARD, dummy);
    b = await budget();
    ctx.expect(!d && ((await uses()) === (u1 - 1)) && ((await slots()) === slots0), `free casting first: cast without a slot (${text(d)}, uses ${await uses()}, slots ${await slots()})`);
    ctx.expect(b.action === 0, `it still costs the action (${b.action})`);
    ctx.expect(b.slotCast !== true, `Core#467: the turn is not marked « slot spell cast » (${b.slotCast})`);
    d = await cast(word, heal, fighter);
    ctx.expect(!d && ((await slots()) === (slots0 - 1)), `then Healing Word with a slot: allowed (${text(d)}, slots ${await slots()})`);

    // 3. Opposite: two slots in the same turn.
    await fresh();
    await cast(word, heal, fighter);
    d = await cast(bolt, main, dummy);
    ctx.expect(!!d && ((await slots()) === (slots0 - 1)), `opposite: Guiding Bolt with a slot after a slot spell is refused (${text(d)}, slots ${await slots()})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
