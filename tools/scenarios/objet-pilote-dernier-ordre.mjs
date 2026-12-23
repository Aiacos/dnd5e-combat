/**
 * A combatant whose turn is passed over, LAST in the initiative: « next turn » on the one before it goes to the next round and stays
 * there. A write on a combatant carries the turn of the moment it was sent, and puts it back on every client when it returns (Foundry,
 * `Combat##onModifyCombatants`): sent during the turn passed over, it brought the tracker back to it, and the next click lost a round.
 * « Arène de test », in combat: Zombi 20, Magicien 10. Three times each:
 *  1. a Flaming Sphere cast from the sheet, right after the Magicien; 2. the same from a scroll (one is left);
 *  3. no sphere, the Bandit at 5 with the Defeated mark (an NPC the turn skips).
 *  4. The Guerrier (15) after a defeated Bandit; the Zombi leaves the fight while the Bandit's turn begins: the Guerrier has its turn.
 *  5. The same, a summon at 30 whose token is deleted: its combatant follows once the token is gone.
 * The one passed over has no budget yet, or has used its reaction: its turn writes on it.
 * Every step of the turn on the GM's client is recorded for 2.5 seconds, with the writes on combatants.
 * Put back: the fight, the summoned tokens, the lent spell and scroll, the mark.
 */
import { READ } from "../lib/summon-cast.mjs";

const SPHERE = "Compendium.dnd-players-handbook.spells.Item.phbsplFlamingSph";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the combatant of the token `args.from`: « next turn », then what the tracker shows, in order. */
const NEXT = `
const combat = game.combats.get(args.combat);
await combat.update({ turn: combat.turns.findIndex(c => c.tokenId === args.from) }, { direction: 0 });
const passed = combat.turns.at(-1);
if ( passed.getFlag("dnd5e-combat", "turn") ) await passed.setFlag("dnd5e-combat", "turn.reaction", 0);   // no budget yet: its turn writes one
await new Promise(r => setTimeout(r, 1200));
const round = combat.round, start = performance.now(), seen = [], writes = [];
const look = () => { const now = (combat.round - round) + ":" + (combat.combatant?.name ?? "?"); if ( seen.at(-1)?.now !== now ) seen.push({ now, ms: Math.round(performance.now() - start) }); };
const hook = Hooks.on("updateCombatant", (c, changes, options) => writes.push(Math.round(performance.now() - start) + " " + c.name + " → turn " + options.combatTurn + " " + Object.keys(foundry.utils.flattenObject(changes)).slice(0, 2).join()));
const timer = setInterval(look, 2);
look();
await combat.nextTurn();
await new Promise(r => setTimeout(r, 2500));
clearInterval(timer);
Hooks.off("updateCombatant", hook);
look();
return { seen, writes, reaction: combat.turns.at(-1).getFlag("dnd5e-combat", "turn.reaction"), last: seen.at(-1).now, turns: combat.turns.map(c => c.name) };`;

/** The turn goes from `args.from` to the defeated `args.passed`; `args.leaves` is deleted as the budget of that turn is sent (its token, with `args.token`). */
const LEAVES = `
const combat = game.combats.get(args.combat), by = id => combat.combatants.find(c => c.tokenId === id);
await by(args.passed).update({ defeated: true });
await combat.update({ turn: combat.turns.indexOf(by(args.from)) }, { direction: 0 });
await new Promise(r => setTimeout(r, 1200));
const round = combat.round, seen = [];
const look = () => { const now = (combat.round - round) + ":" + (combat.combatant?.name ?? "?"); if ( seen.at(-1) !== now ) seen.push(now); };
const timer = setInterval(look, 2);
let left = false;
const hook = Hooks.on("combatTurnChange", (c, prior, current) => { if ( !left && (combat.combatant?.tokenId === args.passed) ) { left = true; const c = by(args.leaves); (args.token ? c.token : c).delete(); } });
await combat.nextTurn();
await new Promise(r => setTimeout(r, 2500));
clearInterval(timer);
Hooks.off("combatTurnChange", hook);
look();
return { seen, turns: combat.turns.map(c => c.name) };`;

export default {
  name: "a turn passed over at the end of the round (piloted object, defeated NPC) does not come back: the next round starts and stays",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi", "Bandit"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien, Zombi, Bandit required: not applicable"); return; }
    await ctx.closeWindowsAfter();
    const [mage, zombi, bandit] = await Promise.all(["Magicien", "Zombi", "Bandit"].map(n => ctx.token(n)));
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 20000 }).then(r => r?.result);
    const grid = await ctx.gridSize();
    const home = await ctx.position(mage);
    const place = { x: home.x + grid, y: home.y + (3 * grid) };   // away from everyone: the sphere burns whoever ends a turn next to it
    const there = new Set(tokens.map(t => t.id));
    const clear = async () => {
      await gm("const a = canvas.scene.tokens.get(args.id).actor; if ( a.concentration?.effects?.size ) await a.endConcentration(); return true;", { id: mage.id });
      await pause(1200);
      for ( const t of await ctx.liveTokens() ) if ( !there.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
    };
    ctx.restore(clear);
    const level = await ctx.engine("setting", { key: "automationLevel", value: "full" });
    const skip = await ctx.engine("setting", { key: "skipDefeatedNpcs", value: true });
    ctx.restore(async () => {
      await ctx.engine("setting", { key: "automationLevel", value: level.before });
      await ctx.engine("setting", { key: "skipDefeatedNpcs", value: skip.before });
    });

    const fight = async order => {
      await ctx.endCombat();
      await ctx.startCombat(order.map(([t]) => t));
      const s = await ctx.combat();
      const list = (s.combat ?? s.combats?.[0] ?? s).combatants;
      for ( const [t, value] of order ) await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: list.find(x => x.tokenId === t.id).id, value });
    };
    const three = async what => {
      for ( let i = 1; i <= 3; i++ ) {
        const r = await gm(NEXT, { combat: ctx.ownCombat, from: mage.id });
        ctx.log(`${what}, ${i}: ${JSON.stringify(r.seen.map(s => `${s.ms} ${s.now}`))} | writes: ${r.writes.join(" ; ")}`);
        ctx.expect(r.reaction === 1, `${what}, ${i}: the turn passed over gave the reaction back (${r.reaction})`);
        ctx.expect((r.last === "1:Zombi") && (r.seen.filter(s => s.now === "1:Zombi").length === 1),
          `${what}, ${i}: from the Magicien to the Zombi, next round, once and for all (${r.turns.join(", ")} — ${r.seen.map(s => s.now).join(" → ")})`);
      }
    };

    await fight([[zombi, 20], [mage, 10]]);
    const spell = await ctx.ensureItem(mage, SPHERE, { system: { method: "atwill" } });
    const scroll = await ctx.engine("makeScroll", { tokenId: mage.id, spellUuid: SPHERE, quantity: 2 });
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: mage.actorId, itemId: scroll.itemId }).catch(() => {}));
    for ( const [what, code, item] of [["1. sphere of the sheet", null, spell], ["2. sphere of a scroll", READ, scroll.itemId]] ) {
      await gm(`const c = game.combats.get(args.combat); await c.update({ turn: c.turns.findIndex(x => x.tokenId === args.from) }, { direction: 0 }); return true;`, { combat: ctx.ownCombat, from: mage.id });
      await pause(800);
      const before = new Set((await ctx.liveTokens()).map(t => t.id));
      if ( code ) await gm(code, { id: mage.id, item, ...place });
      else await ctx.engine("summonAt", { tokenId: mage.id, itemId: item, ...place });
      let made = null;
      for ( let i = 0; (i < 20) && !made; i++ ) { await pause(600); made = (await ctx.liveTokens()).find(t => !before.has(t.id)) ?? null; }
      await pause(2500);
      const last = await gm(`return game.combats.get(args.combat).turns.at(-1)?.tokenId ?? null;`, { combat: ctx.ownCombat });
      if ( ctx.expect(made && (last === made.id), `${what}: placed, last in the initiative (${made?.name}, ${made?.id}, last ${last})`) ) await three(what);
      await clear();
    }

    await fight([[zombi, 20], [mage, 10], [bandit, 5]]);
    await gm(`await game.combats.get(args.combat).combatants.find(c => c.tokenId === args.id).update({ defeated: true }); return true;`, { combat: ctx.ownCombat, id: bandit.id });
    await three("3. defeated NPC");

    const fighter = await ctx.token("Guerrier");
    if ( !fighter ) return ctx.log("4. Guerrier required: not applicable");
    await fight([[zombi, 30], [mage, 25], [bandit, 20], [fighter, 15], [await ctx.token("Clerc"), 10]]);
    const r = await gm(LEAVES, { combat: ctx.ownCombat, from: mage.id, passed: bandit.id, leaves: zombi.id });
    ctx.expect((r.seen.at(-1) === "0:Guerrier") && !r.turns.includes("Zombi"),
      `4. a combatant deleted while the turn is passed over: the next creature has its turn (${r.turns.join(", ")} — ${r.seen.join(" → ")})`);

    // 5. A summon leaves by its token: the core deletes its combatant only once the token is gone.
    const extra = await gm(`const data = canvas.scene.tokens.get(args.id).toObject(); delete data._id;
      return (await canvas.scene.createEmbeddedDocuments("Token", [{ ...data, actorLink: false, name: "Summon", x: args.x, y: args.y }]))[0].id;`, { id: zombi.id, ...place });
    await fight([[{ id: extra }, 30], [mage, 25], [bandit, 20], [fighter, 15], [await ctx.token("Clerc"), 10]]);
    const gone = await gm(LEAVES, { combat: ctx.ownCombat, from: mage.id, passed: bandit.id, leaves: extra, token: true });
    ctx.expect((gone.seen.at(-1) === "0:Guerrier") && !gone.turns.includes("Summon"),
      `5. the token of a summon deleted while the turn is passed over: the same (${gone.turns.join(", ")} — ${gone.seen.join(" → ")})`);
  }
};
