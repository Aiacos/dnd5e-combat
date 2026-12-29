/**
 * Core#467, same cause: a mastered school's Rote Casting (Arcana Unleashed, content key `spellComponents.atWill`) casts its level 1
 * spell without a slot, yet the turn's budget counted it as a spell cast with a slot. Rule: on a turn, only one spell SLOT can be expended.
 * « Arène des refus », in combat, the Mage's turn. Lent: Mastered Enchantment, the Charm Person its advancement grants (made by the
 * advancement's own `createItemData`), an ordinary Charm Person, and Healing Word (Bonus Action, a slot).
 *  1. Healing Word with a slot, then the granted Charm Person: no legality window, no other slot spent.
 *  2. The other way round: the granted spell does not mark the turn; Healing Word goes out.
 *  3. Opposite: Healing Word with a slot, then the ordinary Charm Person: refused.
 *  4. The granted spell still costs the action.
 * Puts back the slots, the lent items, Hit Points, Charmed and the combat. Needs `ACTIVER=dnd-arcana-unleashed`.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const ROTE = "dmBX0iiHGU3WSvLT";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "arcana-mastered-slot-count — a mastered school's at-will spell does not count as a spell cast with a slot",
  scene: "Arène des refus",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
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
    const plain = (await lend(ctx, mage, `${SPELLS}phbsplCharmPerso`)).itemId;
    const feat = (await lend(ctx, mage, aun("feats", "aunMasteredEncha"))).itemId;
    const made = await script(`const actor = canvas.tokens.get(args.t).actor;
      const adv = actor.items.get(args.f)?.advancement?.byId?.[args.rote];
      if ( !adv ) return { error: "advancement absent" };
      const data = await adv.createItemData(args.uuid);
      adv.configuration.spell?.applySpellChanges(data, {});
      const [item] = await actor.createEmbeddedDocuments("Item", [data], { keepId: true });
      return { id: item.id, method: item.system.method, activity: item.system.activities.contents[0].id };`,
    { f: feat, rote: ROTE, uuid: `${SPELLS}phbsplCharmPerso` });
    if ( made?.id ) ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: made.id }));
    ctx.restore(() => ctx.removeEffectsFrom(dummy, "charm-person"));
    ctx.log(`granted spell: ${JSON.stringify(made)}`);
    if ( !ctx.expect(!!made?.id && (slots0 >= 2), `Rote Casting grants Charm Person, level 1 slots: ${slots0}`) ) return;
    const main = await script(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0].id;`, { i: plain });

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
    /** A turn just started: the whole budget, all the slots. */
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
    /** Casts without `confirmed`, as a player would; a legality window is given up. Returns the window, or null. */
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

    // 1. A slot first, then the granted spell.
    await fresh();
    let d = await cast(word, heal, fighter);
    let b = await budget();
    if ( !ctx.expect(!d && b.slotCast && ((await slots()) === (slots0 - 1)), `Healing Word: a slot spent, the turn marked (${text(d)}, slotCast ${b.slotCast}, slots ${await slots()})`) ) return;
    d = await cast(made.id, made.activity, dummy);
    b = await budget();
    ctx.expect(!d && (b.action === 0), `the granted Charm Person after a slot spell — cast, no legality window (${text(d)}, action ${b.action})`);
    ctx.expect((await slots()) === (slots0 - 1), `no other slot spent (${await slots()})`);

    // 2. The granted spell first.
    await fresh();
    d = await cast(made.id, made.activity, dummy);
    b = await budget();
    ctx.expect(!d && ((await slots()) === slots0), `granted spell first: cast without a slot (${text(d)}, slots ${await slots()})`);
    ctx.expect(b.action === 0, `it still costs the action (${b.action})`);
    ctx.expect(b.slotCast !== true, `the turn is not marked « slot spell cast » (${b.slotCast})`);
    d = await cast(word, heal, fighter);
    ctx.expect(!d && ((await slots()) === (slots0 - 1)), `then Healing Word with a slot: allowed (${text(d)}, slots ${await slots()})`);

    // 3. Opposite: the same spell, not granted by the mastery, with a slot.
    await fresh();
    await cast(word, heal, fighter);
    d = await cast(plain, main, dummy);
    ctx.expect(!!d && ((await slots()) === (slots0 - 1)), `opposite: an ordinary Charm Person after a slot spell is refused (${text(d)}, slots ${await slots()})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
