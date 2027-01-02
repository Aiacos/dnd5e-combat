/**
 * #532, the owner's rule of 2026-12-31 (« nothing is spent before the use is applied »): an enchantment that lasts one casting
 * (`enchantmentSpent`, runtime/items/spent-enchantments.mjs — Prismatic Rune) is spent by the spell it enchants only when that spell is
 * applied. A made-up rune puts it on the Mage's Fire Bolt, so no premium module is needed (the real rune: `arcana-c4-rune`).
 *  1. The attack roll window closed, the use given up: 18 seconds later the enchantment is still on the spell. On the player's client too.
 *  2. The window left open 17 seconds: nothing is applied yet, the enchantment is still there; given up then, it stays.
 *  3. Opposite: the attack rolled, the enchantment is spent.
 * Arena « Arène des refus », in combat, on the Mage des refus's turn. Restored: lent items, the world override, the settings.
 */
import { setUp, playerReady } from "../lib/aiacos-review.mjs";
import { PROBE, pause } from "../lib/spell-cancel-page.mjs";

const RUNE = "one-cast-rune-test";
/** Past the engine's fallback, which settles a usage card with no resolution 15 seconds after it. */
const PAST_FALLBACK = 18000;

const LEND = String.raw`
  const actor = canvas.scene.tokens.get(args.token).actor;
  const pack = game.packs.get("dnd-players-handbook.spells");
  const entry = pack?.index.find(e => e.name === "Fire Bolt");
  if ( !entry ) return null;
  const bolt = game.items.fromCompendium(await pack.getDocument(entry._id), { keepId: false });
  bolt.system.prepared = 1;
  const [profile, activity] = [foundry.utils.randomID(), foundry.utils.randomID()];
  const rune = { name: "One-Cast Rune (test)", type: "feat", img: "icons/svg/ice-aura.svg",
    system: { identifier: args.identifier, activities: { [activity]: { _id: activity, type: "enchant", name: "Enchant (test)",
      activation: { type: "action" }, effects: [{ _id: profile }], restrictions: { type: "", allowMagical: true } } } },
    effects: [{ _id: profile, name: "One Cast (test)", type: "enchantment", img: "icons/svg/ice-aura.svg", transfer: false, disabled: false }] };
  const made = await actor.createEmbeddedDocuments("Item", [bolt, rune]);
  const held = made.find(i => i.system.identifier === args.identifier);
  return { bolt: made.find(i => i !== held)?.id ?? null, rune: held?.id ?? null, activity, profile };`;

export default {
  name: "issue #532 — an enchantment that lasts one casting is spent by a spell applied, never by a spell given up",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const k = await setUp(ctx, ["Mage des refus", "Mannequin des refus"], { settings: { reactionPrompts: "off", autoRollAttackPlayers: false, autoRollAttackNpc: false, damageFlow: "auto" } });
    if ( !k ) return;
    const [mage, dummy] = k.tokens;
    const lent = await k.gm(LEND, { token: mage.id, identifier: RUNE });
    if ( !lent ) return void ctx.log("no Player's Handbook spells in this world: not applicable");
    ctx.restore(() => k.gm(`const a = canvas.scene.tokens.get(args.token)?.actor; const ids = args.ids.filter(id => a?.items.get(id));
      if ( ids.length ) await a.deleteEmbeddedDocuments("Item", ids); return true;`, { token: mage.id, ids: [lent.bolt, lent.rune] }).catch(err => ctx.log(`restore: ${err.message}`)));
    const { before } = await ctx.engine("overrideContent", { identifier: RUNE, entry: null });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: RUNE, entry: before }).catch(err => ctx.log(`restore: ${err.message}`)));
    await ctx.engine("overrideContent", { identifier: RUNE, entry: { enchantmentSpent: true } });
    const dummyHp = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, dummyHp?.value ?? dummyHp).catch(err => ctx.log(`restore: ${err.message}`)));

    const enchanted = () => k.gm(`return canvas.scene.tokens.get(args.token).actor.items.get(args.item)?.effects.filter(e => e.isAppliedEnchantment).length ?? null;`, { token: mage.id, item: lent.bolt });
    const enchant = async () => {
      if ( await enchanted() ) return true;
      await ctx.engine("enchant", { tokenId: mage.id, itemId: lent.rune, activityId: lent.activity, targetItemId: lent.bolt, profile: lent.profile });
      await pause(800);
      return (await enchanted()) === 1;
    };
    /** The page's code on the GM's client, started then read: a row may last longer than one call to the connector. */
    const launched = async args => {
      await k.gm(`globalThis.__dasProbe = { done: false };
        (async () => { ${PROBE} })().then(result => { globalThis.__dasProbe = { done: true, result }; },
          err => { globalThis.__dasProbe = { done: true, result: { error: String(err?.message ?? err).slice(0, 200) } }; });
        return true;`, args);
      for ( const stop = Date.now() + 90000; Date.now() < stop; await pause(1000) ) {
        const s = await k.gm("return globalThis.__dasProbe ?? null;").catch(() => null);
        if ( s?.done ) return s.result;
      }
      return { error: "the probe did not come back in 90 seconds" };
    };
    const target = { do: "pick", on: "aim", token: dummy.id, ms: 9000 };
    const roll = "roll window";
    /** Casts the enchanted Fire Bolt from the bar; null when the row could not be played. */
    const cast = async (label, side, steps, settle=1500) => {
      // The Action is given back to the Mage: each row casts once.
      await k.gm(`const c = game.combat?.combatants.find(x => x.tokenId === args.token); if ( c?.getFlag("dnd5e-combat", "turn") ) await c.unsetFlag("dnd5e-combat", "turn"); return true;`, { token: mage.id });
      if ( !ctx.expect(await enchant(), `${label}: the enchantment is on Fire Bolt before the cast`) ) return null;
      const args = { scene: k.sceneId, token: mage.id, item: lent.bolt, how: "bar", slot: null, steps, watch: [], settings: {}, settle, panDx: 0 };
      const r = await ((side === "gm") ? launched(args) : ctx.asPlayer(PROBE, args)).catch(err => ({ error: String(err?.message ?? err).slice(0, 200) }));
      ctx.log(`${label}: ${JSON.stringify({ error: r?.error, seen: r?.seen, returned: r?.returned, stalled: r?.stalled, left: r?.left, open: r?.after?.itemEffects,
        cards: [r?.before?.cards?.length, r?.after?.cards?.length], said: (r?.said ?? []).filter(l => /cancel|given up|spent by the use|error/i.test(l)) })}`);
      return ctx.expect(!!r && !r.error && !r.stalled, `${label}: the cast is played (${r?.error ?? r?.stalled ?? "ok"})`) ? r : null;
    };
    const givenUp = async (label, side) => {
      const r = await cast(label, side, [target, { do: "close", on: roll, ms: 12000 }]);
      if ( !r ) return;
      ctx.expect(r.after.cards.length === r.before.cards.length, `${label}: the use is erased, no card left`);
      await pause(PAST_FALLBACK);
      ctx.expect((await enchanted()) === 1, `${label}: ${PAST_FALLBACK / 1000} seconds later the enchantment is still on the spell (${await enchanted()})`);
    };

    if ( !ctx.expect(await k.fight([mage, dummy]), "combat: the Mage's turn") ) return;
    await pause(1500);

    // 1. Given up.
    await givenUp("GM · roll window closed", "gm");
    if ( await playerReady(ctx, k.sceneId, mage) ) await givenUp("player · roll window closed", "player");

    // 2. The window left open past the fallback (« look » is no step of the page: nothing is done, `after` is the time that goes by).
    const slow = "GM · roll window left open";
    const r = await cast(slow, "gm", [target, { do: "look", on: roll, ms: 12000, after: 17000 }], 500);
    if ( r ) {
      ctx.expect((r.left === roll) && (r.after.itemEffects === r.before.itemEffects), `${slow}: 17 seconds later, the window still open, the enchantment is there (${r.after.itemEffects}, ${r.left ?? "nothing open"})`);
      await pause(3000);
      ctx.expect((await enchanted()) === 1, `${slow}: given up then, it stays (${await enchanted()})`);
    }

    // 3. Opposite: applied.
    const applied = "GM · attack rolled";
    if ( await cast(applied, "gm", [target, { do: "roll", on: roll, ms: 12000 }], 4000) ) {
      let left = await enchanted();
      for ( const stop = Date.now() + 25000; left && (Date.now() < stop); left = await enchanted() ) await pause(1000);
      ctx.expect(left === 0, `${applied}: the enchantment is spent by the cast (${left} left)`);
    }
    await k.noErrors();
  }
};
