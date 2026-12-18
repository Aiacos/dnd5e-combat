/**
 * Heroes of Faerun F3, the two carried lights that need no hand: the Adventurer's Ring (`adventurers-ring`) and the Bright Fungal Cloak
 * (`bright-fungal-cloak`), premium module `dnd-heroes-faerun` 2.1.1. « Arène de test », the Guerrier (hands full of weapon and shield).
 *  - the Ring is lit by its Bonus Action activity although both hands are taken: bright 20 ft, dim 20 more, no refusal; used again it goes out;
 *  - the opposite: a lamp (PHB) still wants a hand and is refused with the same hands, nothing lit;
 *  - the Cloak, still in the bag (not equipped): refused with the reason « not worn » (a window with « use anyway »), nothing lit;
 *  - worn (equipped): lit, bright 5 ft, dim 5 more, again with both hands full; taken off, its light goes out by itself;
 *  - a Somatic spell (Fire Bolt) with the weapons and the shield in hand: refused for lack of a free hand (the control); with only ONE weapon
 *    in hand and the Ring lit AND worn (equipped), it is not refused (the Ring takes no hand: a lit lamp, which does, would leave none);
 *  - in a combat: lighting the Ring, then the Cloak (a Bonus Action each), spends the Bonus Action of the turn budget.
 * Puts back: the lights, the equipment, the lent items.
 */
import { lend } from "../lib/arcana.mjs";
import { phbSpell, combatWith } from "../lib/faerun-f3.mjs";

const HOF = id => `Compendium.dnd-heroes-faerun.items.Item.${id}`;
const LAMP = "Compendium.dnd-players-handbook.equipment.Item.Ekz3r0UKJ261oBJj";
const pause = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "faerun F3 — Adventurer's Ring and Bright Fungal Cloak: light with full hands; the Cloak only while worn",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Guerrier") ) { ctx.log("Guerrier required: not applicable"); return; }
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.items");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const g = await ctx.token("Guerrier");
    const actorId = (await ctx.call("get-scene-object", { type: "Token", objectId: g.id })).data.actorId;
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 15000, args, code }))?.result;
    const light = async () => (await ctx.engine("stats", { tokenId: g.id }))?.light ?? {};
    const lit = async () => ((await ctx.call("get-actor", { actorId })).effects ?? []).filter(e => e.flags?.["dnd5e-combat"]?.carriedLightOf);
    ctx.restore(async () => {
      for ( const e of await lit() ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: actorId, effectId: e._id }).catch(() => {});
    });
    const use = async itemId => { await ctx.use({ tokenId: g.id, itemId, activityType: "utility", targetTokenIds: [] }); await pause(2000); };
    const equip = (itemId, value) => script(`await canvas.tokens.get(args.t).actor.items.get(args.i).update({ "system.equipped": args.v }); return true;`, { t: g.id, i: itemId, v: value });
    /** Gives up the « use anyway » window the refusal opened, if one is there. */
    const giveUp = async re => {
      for ( let i = 0; i < 12; i++ ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, details: true }).catch(() => null);
        const d = (r?.windows ?? []).find(w => re.test(w.title ?? ""));
        const b = (d?.buttons ?? []).find(x => x.action === "cancel");
        if ( b ) { await ctx.call("answer-dialog", { id: d.id, button: b.action }); return { title: d.title, text: d.content ?? d.text ?? "" }; }
        await pause(500);
      }
      return null;
    };

    // The hands: weapons and shield are kept in hand, as the Guerrier carries them.
    const held = await script(`const a = canvas.tokens.get(args.t).actor;
      return a.items.filter(i => i.system.equipped && ((i.type === "weapon" && i.system.type?.value !== "natural") || (i.type === "equipment" && i.system.type?.value === "shield"))).map(i => i.name);`, { t: g.id });
    ctx.log(`in hand: ${held.join(", ")}`);
    const base = await light();

    // 0. The control: a spell with a Somatic component is refused for lack of a free hand while the hands are full.
    const freeHand = lines => (lines ?? []).some(l => /free hand|Somatic/i.test(l));
    const issuesOf = itemId => ctx.engine("issues", { tokenId: g.id, itemId, activityType: "attack" });
    const sm = await ctx.engine("setting", { key: "somaticHands", value: "all" });
    ctx.restore(() => ctx.engine("setting", { key: "somaticHands", value: sm.before }));
    const boltUuid = await phbSpell(ctx, "fire-bolt");
    const bolt = boltUuid ? (await lend(ctx, g, boltUuid)).itemId : null;
    if ( bolt ) {
      const before = await issuesOf(bolt);
      ctx.expect(freeHand(before), `hands full (${held.join(", ")}), no light: a Somatic spell is refused for lack of a free hand (${JSON.stringify(before)})`);
    }

    // 1. The Ring: lit with no free hand.
    const ring = (await lend(ctx, g, HOF("hofAdventurersRi"))).itemId;   // in the bag, not equipped: lighting it must not need a free hand
    await use(ring);
    let l = await light();
    ctx.expect(l.bright === 20 && l.dim === 40, `Ring: lit with the hands taken, bright 20 / dim 40 ft (${l.bright}/${l.dim})`);
    ctx.expect((await lit()).length === 1, "Ring: one light effect on the bearer");
    if ( bolt ) {
      // One weapon in hand, the rest put away: the Ring lit takes no hand, so a hand is free for the Somatic component. The hands are put back.
      const stowed = await script(`const a = canvas.tokens.get(args.t).actor;
        const held = a.items.filter(i => i.system.equipped && ((i.type === "weapon" && i.system.type?.value !== "natural") || (i.type === "equipment" && i.system.type?.value === "shield")));
        const out = held.slice(1).map(i => i.id);
        for ( const id of out ) await a.items.get(id).update({ "system.equipped": false });
        return out;`, { t: g.id });
      ctx.restore(() => script(`for ( const id of args.ids ) await canvas.tokens.get(args.t).actor.items.get(id)?.update({ "system.equipped": true }); return true;`, { t: g.id, ids: stowed }));
      await pause(1000);
      const free = await issuesOf(bolt);
      ctx.expect(!freeHand(free), `one weapon in hand and the Ring lit: the Somatic spell is not refused (${JSON.stringify(free)})`);
      // The Ring worn too (equipped, as a player would have it): the hands check still counts it for nothing.
      await equip(ring, true);
      await pause(800);
      const worn = await issuesOf(bolt);
      ctx.expect(!freeHand(worn) && (await lit()).length === 1, `the Ring lit and worn (equipped): the Somatic spell is still not refused (${JSON.stringify(worn)})`);
      await equip(ring, false);
      await pause(800);
      await script(`for ( const id of args.ids ) await canvas.tokens.get(args.t).actor.items.get(id)?.update({ "system.equipped": true }); return true;`, { t: g.id, ids: stowed });
      await pause(800);
    }
    await use(ring);
    l = await light();
    ctx.expect(l.bright === base.bright && l.dim === base.dim && !(await lit()).length, `Ring: used again, it goes out (${l.bright}/${l.dim})`);

    // 2. The opposite: a lamp wants a hand.
    if ( held.length >= 2 ) {
      const lamp = (await lend(ctx, g, LAMP)).itemId;
      await use(lamp);
      const asked = await giveUp(/./);
      ctx.expect(!(await lit()).length, `Lamp, same hands: refused, nothing lit (window ${asked?.title ?? "none"})`);
    }

    // 3. The Cloak in the bag: refused, « not worn ».
    const cloak = (await lend(ctx, g, HOF("hofBrightFungalC"))).itemId;
    await equip(cloak, false);
    await use(cloak);
    const refusal = await giveUp(/Fungal/i);
    ctx.expect(!!refusal, `Cloak not worn: the refusal opens a window with a way out (${refusal?.title ?? "none"})`);
    ctx.expect(/worn|porté/i.test(refusal?.text ?? ""), `Cloak not worn: the reason says it is not worn (${(refusal?.text ?? "").replace(/\s+/g, " ").slice(0, 120)})`);
    ctx.expect(!(await lit()).length, "Cloak not worn: nothing lit");

    // 4. The Cloak worn: lit with full hands; taken off: out.
    await equip(cloak, true);
    await pause(800);
    await use(cloak);
    l = await light();
    ctx.expect(l.bright === 5 && l.dim === 10, `Cloak worn: bright 5 / dim 10 ft, hands still full (${l.bright}/${l.dim})`);
    await equip(cloak, false);
    await pause(2500);
    l = await light();
    ctx.expect(!(await lit()).length && l.bright === base.bright && l.dim === base.dim, `Cloak taken off: its light goes out by itself (${l.bright}/${l.dim})`);

    // 5. In a combat: each light costs a Bonus Action (the activities' own activation), spent in the turn budget.
    const other = tokens.find(t => t.name !== "Guerrier" && t.name !== g.name);
    if ( other ) {
      const foe = await ctx.token(other.name);
      const fight = await combatWith(ctx, [[g, 20], [foe, 10]]);
      ctx.restore(async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } });
      ctx.expect(await fight.turnOf(g), "the Guerrier's turn");
      let b = await fight.budgetOf(g);
      ctx.expect(b.bonus === 1, `the Bonus Action is there (${b.bonus})`);
      await use(ring);
      b = await fight.budgetOf(g);
      l = await light();
      ctx.expect(l.bright === 20 && b.bonus === 0, `the Ring lit in combat: the Bonus Action is spent (bonus ${b.bonus}, bright ${l.bright})`);
      ctx.expect(await fight.turnOf(foe) && await fight.turnOf(g), "the Guerrier's next turn");
      b = await fight.budgetOf(g);
      ctx.expect(b.bonus === 1, `a new turn: the Bonus Action is back (${b.bonus})`);
      await equip(cloak, true);
      await pause(800);
      await use(cloak);
      b = await fight.budgetOf(g);
      l = await light();
      ctx.expect((await lit()).length === 2 && b.bonus === 0, `the Cloak lit in combat, after the Ring: two lights, the Bonus Action is spent (lights ${(await lit()).length}, bonus ${b.bonus})`);
      await ctx.endCombat();
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
