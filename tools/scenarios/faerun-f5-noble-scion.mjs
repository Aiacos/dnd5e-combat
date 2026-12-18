/**
 * Heroes of Faerun F5, brick 4 — Noble Scion (Oath of the Noble Genies), Minor Wish: while the transformation's effect is on the paladin,
 * when they or an ally within their Aura of Protection fails a d20 test, the paladin may take a Reaction to make it a success
 * (`rollBonus.succeed` with `reaction`, `others.aura`, `includeSelf`, `whileEffect`).
 * Arène de test: the Guerrier carries Noble Scion and an Aura of Protection (10 feet: not a paladin, the shipped default radius); the Mage
 * casts Command (lent, at will) with the d20 forced to 1, so the Wisdom save fails.
 *  1. no transformation: the Magicien (5 feet) fails — nothing offered;
 *  2. transformation on (its own activity): the Magicien fails — the question, « No »: the save stays failed, the Reaction kept;
 *  3. again, « Yes »: the save succeeds (card), the Guerrier's Reaction spent;
 *  4. Reaction spent: the Magicien fails — nothing offered;
 *  5. Reaction back, the Magicien moved to 20 feet (outside the aura): he fails — nothing offered;
 *  6. the Guerrier's own save fails — the question (`includeSelf`), « Yes »: success.
 * Puts back: lent items, positions, Hit Points, Command and transformation effects, the dice, combat.
 */
import { answerChoice, lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const COMMAND = "Compendium.dnd-players-handbook.spells.Item.phbsplCommand000";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const QUESTION = /Noble Scion|Noble héritier/i;
const yes = buttons => buttons[1]?.action ?? null;
const no = buttons => buttons[0]?.action ?? null;

/** An Aura of Protection of the Core's shipped content (identifier), with a harmless change: the aura's reach is what is tested. */
const auraCode = `
  const actor = canvas.tokens.get(args.t).actor;
  const [item] = await actor.createEmbeddedDocuments("Item", [{ name: "Aura of Protection (test)", type: "feat",
    system: { identifier: "aura-of-protection" },
    effects: [{ name: "Aura of Protection (test)", transfer: true, changes: [{ key: "flags.dnd5e-combat.f5AuraTest", type: "override", value: "1" }] }] }]);
  return item.id;`;

export default {
  name: "faerun F5 — Noble Scion: a failed d20 test made a success with the Reaction, in the Aura of Protection, while transformed",

  async run(ctx) {
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent: not applicable"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Guerrier", "Mage"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: not applicable`); return; }
    const wizard = await ctx.token("Magicien");
    const paladin = await ctx.token("Guerrier");
    const mage = await ctx.token("Mage");
    const all = [wizard, paladin, mage];
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const home = homes.get(paladin.id);
    const place = (t, dx, dy) => ctx.call("move-token", { tokenId: t.id, x: home.x + (dx * grid), y: home.y + (dy * grid), elevation: 0 });
    const script = async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const cleanCommand = async () => { for ( const t of all ) await ctx.removeEffectsNamed(t, /^(Command|Injonction)/i).catch(() => {}); };
    const transformOff = () => script(`const a = canvas.tokens.get(args.t).actor;
      await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => (e.origin ?? "").includes(args.i)).map(e => e.id));
      for ( const e of a.items.get(args.i)?.effects ?? [] ) if ( !e.disabled ) await e.update({ disabled: true });`, { t: paladin.id, i: noble });
    ctx.restore(async () => {
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {}).catch(() => {});
      await cleanCommand();
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp?.value ?? h.hp).catch(() => {});
      }
    });

    const noble = (await lend(ctx, paladin, HOF("hofOngNobleScion"))).itemId;
    ctx.restore(() => transformOff().catch(() => {}));
    const aura = await script(auraCode, { t: paladin.id });
    ctx.restore(() => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete();`, { t: paladin.id, i: aura }).catch(() => {}));
    const command = (await lend(ctx, mage, COMMAND, { system: { method: "atwill" } })).itemId;
    if ( !ctx.expect(!!noble && !!aura && !!command, "Noble Scion and the aura lent to the Guerrier, Command to the Mage") ) return;

    await place(paladin, 0, 0);
    await place(wizard, 1, 0);
    await place(mage, 0, 6);
    await pause(1000);
    await ctx.startCombat(all);
    const reactionLeft = async () => (await ctx.engine("budget", { tokenId: paladin.id }).catch(() => null))?.reaction;
    const resetReaction = () => script(`const c = game.combats.get(args.c)?.combatants.find(x => x.tokenId === args.t);
      if ( c ) await c.unsetFlag("dnd5e-combat", "turn"); return true;`, { c: ctx.ownCombat, t: paladin.id }).catch(() => {});

    /** The Mage's Command on `target`, every d20 forced to 1; the question (answered by `pick`, or none) and the cards. */
    const commandOn = async (target, pick, ms=12000) => {
      await cleanCommand();
      await pause(500);
      const known = await openDialogs(ctx);
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {});
      await ctx.engine("rigD20", { face: 1, count: 4 });
      const since = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: mage.id, itemId: command, consume: false, targetTokenIds: [target.id] });
      const asked = await answerChoice(ctx, QUESTION, pick, { ms, known });
      await ctx.settle(u.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
      await pause(2000);
      const msgs = await ctx.messagesSince(since);
      const wish = msgs.find(m => m.flags?.[MODULE_ID]?.rollBonus?.item === "noble-scion")?.flags[MODULE_ID].rollBonus ?? null;
      const save = msgs.filter(m => (m.type === "save") && (m.alias === target.name)).map(m => m.rolls?.[0]?.total);
      ctx.log(`${target.name}: ${JSON.stringify({ asked: asked && { title: asked.title, buttons: asked.buttons }, wish, save })}`);
      return { asked, wish };
    };

    // 1. No transformation.
    const c1 = await commandOn(wizard, yes, 8000);
    ctx.expect(!c1.asked && !c1.wish, "without the transformation: nothing offered");

    // 2. Transformation on.
    const u = await ctx.use({ tokenId: paladin.id, itemId: noble, activityId: "miUxaC39r61ZOndb", consume: false, targetTokenIds: [paladin.id] });
    if ( u?.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 20000 }).catch(() => null);
    await pause(1500);
    const fly = await script(`const a = canvas.tokens.get(args.t).actor; return { fly: a.system.attributes.movement.fly, hover: a.system.attributes.movement.hover,
      effects: a.appliedEffects.map(e => e.name) };`, { t: paladin.id });
    ctx.log(`transformation: ${JSON.stringify(fly)}`);
    ctx.expect(Number(fly?.fly) >= 60, `transformed: Fly Speed 60 feet (${fly?.fly})`);
    await resetReaction();
    const c2 = await commandOn(wizard, no);
    ctx.expect(!!c2.asked, "the Magicien (5 feet) fails: Noble Scion offered");
    ctx.expect(!c2.wish && ((await reactionLeft()) === 1), "« No »: the save stays failed, the Reaction kept");

    // 3. « Yes ».
    const c3 = await commandOn(wizard, yes);
    ctx.expect(!!c3.asked && (c3.wish?.succeed === true), "« Yes »: the Magicien's save becomes a success");
    ctx.expect((await reactionLeft()) === 0, "the Guerrier's Reaction is spent");

    // 4. Reaction spent.
    const c4 = await commandOn(wizard, yes, 8000);
    ctx.expect(!c4.asked && !c4.wish, "Reaction already spent: nothing offered");

    // 5. Outside the aura.
    await resetReaction();
    await place(wizard, 4, 0);
    await pause(1000);
    const c5 = await commandOn(wizard, yes, 8000);
    ctx.expect(!c5.asked && !c5.wish, "the Magicien at 20 feet, outside the Aura of Protection: nothing offered");
    await place(wizard, 1, 0);

    // 6. The paladin's own save.
    await resetReaction();
    const c6 = await commandOn(paladin, yes);
    ctx.expect(!!c6.asked && (c6.wish?.succeed === true), "the Guerrier's own save fails: offered, « Yes »: success");
    ctx.expect((await reactionLeft()) === 0, "the Guerrier's Reaction is spent (own save)");
  }
};
