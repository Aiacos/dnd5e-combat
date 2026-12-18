/**
 * Heroes of Faerun F3, the two carried lights that need no hand: the Adventurer's Ring (`adventurers-ring`) and the Bright Fungal Cloak
 * (`bright-fungal-cloak`), premium module `dnd-heroes-faerun` 2.1.1. « Arène de test », the Guerrier (hands full of weapon and shield).
 *  - the Ring is lit by its Bonus Action activity although both hands are taken: bright 20 ft, dim 20 more, no refusal; used again it goes out;
 *  - the opposite: a lamp (PHB) still wants a hand and is refused with the same hands, nothing lit;
 *  - the Cloak, still in the bag (not equipped): refused with the reason « not worn » (a window with « use anyway »), nothing lit;
 *  - worn (equipped): lit, bright 5 ft, dim 5 more, again with both hands full; taken off, its light goes out by itself.
 * Puts back: the lights, the equipment, the lent items.
 */
import { lend } from "../lib/arcana.mjs";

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

    // 1. The Ring: lit with no free hand.
    const ring = (await lend(ctx, g, HOF("hofAdventurersRi"))).itemId;   // in the bag, not equipped: lighting it must not need a free hand
    await use(ring);
    let l = await light();
    ctx.expect(l.bright === 20 && l.dim === 40, `Ring: lit with the hands taken, bright 20 / dim 40 ft (${l.bright}/${l.dim})`);
    ctx.expect((await lit()).length === 1, "Ring: one light effect on the bearer");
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
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
