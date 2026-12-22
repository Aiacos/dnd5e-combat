/**
 * Core#172: Monk, Warrior of the Elements — Elemental Attunement (Player's Handbook), "Arène des frappes". Written before its fix, from the
 * 2024 rules; each line names one reported point. The player's side: issue-172-elemental-attunement-player.mjs.
 * The Frappeur is lent, from the Player's Handbook, the Monk class (level 5), Martial Arts, Monk's Focus, the Monk's Unarmed Strike and
 * Elemental Attunement; the Cible des frappes (Ogre, AC 1, 999 HP) stands 5 or 15 ft away. Parts (`PART=<word>` plays only some):
 *  - baseline: without the attunement, the strike reaches 5 ft and rolls one die of bludgeoning damage;
 *  - activation: 1 Focus Point, the rider activities are there, the feature says it is active (its activity ends it, free);
 *  - reach: the regular Unarmed Strike at 15 ft, alone and during Flurry of Blows; opportunity attack when the target leaves 15 ft;
 *  - damage: an elemental type can be chosen on the regular strike, one die is rolled; the card no longer invites to drop an item on it
 *    (dropped on the Unarmed Strike, the enchantment added a second die);
 *  - hit: the Strength save offered after an elemental type only; failed, push or pull up to 10 ft, or not at all;
 *  - end: not offered again at the start of the turn while active; ended by its own activity at no cost, and by Incapacitated.
 * Restored: lent items, positions, HP, states, combat, the windows' timer.
 */
import { ARENE_FRAPPES } from "../../lib/stages.mjs";

const CLASSES = "dnd-players-handbook.classes";
const ELEMENTS = ["acid", "cold", "fire", "lightning", "thunder"];
const ENCHANT = "LyWbIS0ixZog2Y3I";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const only = (process.env.PART ?? "").toLowerCase();

/** The state of the feature and of the Monk's Unarmed Strike, as dnd5e prepares them. */
const STATE = `const a = canvas.tokens.get(args.t).actor;
  const acts = i => i.system.activities.map(x => ({ id: x.id, type: x.type, name: x.name, hidden: x.isHidden === true, rider: !!x.flags?.dnd5e?.dependentOn,
    activation: x.activation?.type, pays: x.consumption?.targets?.length ?? 0, range: x.range?.value ?? null }));
  const f = a.items.get(args.f), s = a.items.get(args.s);
  return { name: f.name, spent: a.items.get(args.focus).system.uses.spent, feature: acts(f), strike: acts(s),
    enchantments: [f, s].flatMap(i => i.effects.filter(e => (e.type === "enchantment") && !e.disabled && (e.isAppliedEnchantment || (e.flags?.dnd5e?.enchantmentProfile === e.id)))
      .map(e => i.name + ": " + e.name + (e.isAppliedEnchantment ? " (applied)" : " (in place)"))) };`;
/** The damage rolls written since a time: dice drawn and total by type. */
const DAMAGE = `return game.messages.contents.filter(m => (m.timestamp >= args.since) && m.rolls.some(r => r instanceof CONFIG.Dice.DamageRoll))
  .flatMap(m => m.rolls.map(r => ({ formula: r.formula, type: r.options.type ?? null, dice: r.dice.reduce((n, d) => n + d.number, 0) })));`;
/** The feature used as a player does it, dnd5e's follow-up included. */
const USE = `const activity = canvas.tokens.get(args.t).actor.items.get(args.f).system.activities.get(args.a);
  const used = await activity.use({ "dnd5e-combat": { confirmed: true, autoReact: "none" } }, { configure: false }, {});
  return !!used;`;
/** The last use card of the feature, as the chat log shows it. */
const CARD = `const m = game.messages.contents.findLast(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === args.f));
  const html = m ? await m.renderHTML() : null;
  return { found: !!m, area: !!html?.querySelector("enchantment-application") };`;
/** What the Core left before the fix: the feature's own profile marked as switched on, an activity added for it. */
const LEGACY = `const item = canvas.tokens.get(args.t).actor.items.get(args.f); const profile = item.system.activities.get(args.a).effects[0]._id;
  await item.updateEmbeddedDocuments("ActiveEffect", [{ _id: profile, disabled: false, "flags.dnd5e.enchantmentProfile": profile }]);
  const id = foundry.utils.randomID(); const data = item.system.activities.get("vUWH2QBMG6gewncl").toObject();
  await item.update({ ["system.activities." + id]: { ...data, _id: id, flags: { dnd5e: { dependentOn: profile } } } });
  return true;`;
/** Probe: the copy dnd5e would create by itself on the feature, without the engine's interception (§363). Deleted at once. */
const NATIVE = `const item = canvas.tokens.get(args.t).actor.items.get(args.f);
  const activity = item.system.activities.get(args.a); const profile = activity.effects[0]._id; const effect = item.effects.get(profile);
  const data = effect.clone({ "flags.dnd5e": { enchantmentProfile: profile }, system: { origin: { activity: activity.uuid, profile } }, disabled: false, transfer: true }).toObject();
  let made = null, error = null;
  try { made = await ActiveEffect.implementation.create(data, { parent: item, keepId: true, keepOrigin: true }); } catch(e) { error = e.message; }
  await new Promise(r => setTimeout(r, 800));
  const out = { sameId: data._id === profile, dataId: data._id ?? null, created: made?.id ?? null, applied: made?.isAppliedEnchantment ?? null, error, name: item.name,
    found: activity.existingEnchantment?.id ?? null, activities: item.system.activities.map(x => x.name + "/" + x.activation?.type + "/" + (x.consumption?.targets?.length ?? 0)) };
  if ( made && item.effects.has(made.id) ) await item.effects.get(made.id).delete();
  return out;`;

export default {
  name: "issue-172 — Elemental Attunement: reach, damage type instead of a second die, push, Flurry of Blows, end",
  scene: ARENE_FRAPPES.name,

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Frappeur", "Cible des frappes"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Frappeur and Cible des frappes required: not applicable"); return; }
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes(CLASSES) ) { ctx.log("Player's Handbook absent: not applicable"); return; }
    const monk = await ctx.token("Frappeur");
    const foe = await ctx.token("Cible des frappes");
    const grid = await ctx.gridSize();
    const home = await ctx.position(foe);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    for ( const [key, value] of [["combatWindowUnlimited", false], ["combatWindowSeconds", 4], ["npcChoices", "ask"]] ) {
      const { before } = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: before }).catch(() => {}));
    }
    const place = async squares => { await ctx.call("move-token", { tokenId: foe.id, x: home.x + ((squares - 1) * grid), y: home.y, elevation: 0 }); await pause(600); };
    ctx.restore(async () => { await place(1); await ctx.setHp(foe, 999).catch(() => {}); await ctx.call("set-status", { tokenId: monk.id, statusId: "incapacitated", active: false }).catch(() => {}); });

    const lend = async id => {
      const uuid = `Compendium.${CLASSES}.Item.${id}`;
      const { data } = await ctx.call("get-compendium-entry", { uuid });
      const { _id, folder, ownership, _stats, ...itemData } = data;
      itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
      const r = await ctx.call("upsert-actor-item", { actorId: monk.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } });
      const drop = () => ctx.call("remove-embedded-item", { documentType: "Actor", id: monk.actorId, itemId: r.id }).catch(() => {});
      ctx.restore(drop);
      return { id: r.id, drop };
    };
    const cls = await lend("phbmnkMonk000000");
    await ctx.call("upsert-actor-item", { actorId: monk.actorId, itemData: { "system.levels": 5 }, match: { path: "_id", value: cls.id } });
    await lend("phbmnkMartialArt");
    const focus = (await lend("phbmnkMonksFocus")).id;

    // A fresh feature and a fresh strike for each part: nothing of the previous activation is left.
    let feature = null, strike = null;
    const drops = [];
    const fresh = async () => {
      for ( const drop of drops.splice(0) ) await drop();
      const f = await lend("phbmnkElementalA"), s = await lend("phbmnkUnarmedStr");
      drops.push(f.drop, s.drop);
      [feature, strike] = [f.id, s.id];
      await ctx.call("upsert-actor-item", { actorId: monk.actorId, itemData: { "system.uses.spent": 0 }, match: { path: "_id", value: focus } });
      await place(1);
      await pause(400);
    };
    const state = () => script(STATE, { t: monk.id, f: feature, s: strike, focus });
    // As a click on the sheet: the connector's own use switches off dnd5e's follow-up (`subsequentActions`), which is what enchants the item itself.
    const activate = async () => { await script(USE, { t: monk.id, f: feature, a: ENCHANT }); await pause(2500); return state(); };
    const strikeActivity = s => s.strike.find(a => (a.type === "attack") && !a.rider);

    /** One attack until it hits; the type window is answered with `type` when it offers it. Returns the damage rolls and the types offered. */
    const hit = async (itemId, activityId, type="fire") => {
      for ( let n = 0; n < 6; n++ ) {
        await ctx.setHp(foe, 999);
        const known = ((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id);
        const since = await script("return Date.now();");
        let offered = null, done = false;
        const using = (async () => {
          const u = await ctx.use({ tokenId: monk.id, itemId, activityId, targetTokenIds: [foe.id] });
          return u?.usageMessageId ? ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
        })().finally(() => { done = true; });
        while ( !done ) {
          const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000, details: true }).catch(() => null);
          for ( const d of r?.windows ?? [] ) {
            known.push(d.id);
            const actions = (d.buttons ?? []).map(b => b.action);
            if ( !actions.includes("bludgeoning") && !actions.includes(type) ) continue;
            offered = actions;
            await ctx.call("answer-dialog", { id: d.id, button: actions.includes(type) ? type : actions[0] }).catch(() => {});
          }
        }
        const r = await using;
        if ( r?.targets?.find(t => t.name === foe.name)?.hit !== true ) continue;
        await pause(500);
        const rolls = await script(DAMAGE, { since });
        return { offered, rolls, critical: r.targets.some(t => t.critical), dice: rolls.reduce((s, x) => s + x.dice, 0), types: [...new Set(rolls.map(x => x.type))] };
      }
      return null;
    };
    /** What follows the hit: the save question ("no", or yes with a natural 1), then the move window, answered by its label. */
    const follow = async answer => {
      const seen = { question: false, moves: null };
      const known = [];
      for ( let quiet = 0; quiet < 5; ) {
        const w = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1500, details: true }).catch(() => null);
        const mine = (w?.windows ?? []).filter(d => (d.buttons ?? []).some(b => /Strength saving|Push \(|Pull \(/.test(b.label)));
        if ( !mine.length ) { quiet++; continue; }
        quiet = 0;
        for ( const d of mine ) {
          known.push(d.id);
          const labels = d.buttons.map(b => b.label.trim());
          const isMove = labels.some(l => /^Push \(/.test(l));
          if ( isMove ) seen.moves = labels; else seen.question = true;
          if ( !isMove && answer && (answer !== "no") ) await ctx.engine("rigD20", { face: 1, count: 1 });
          const label = isMove ? answer : ((answer && (answer !== "no")) ? "Strength saving throw" : "No");
          const b = d.buttons.find(x => x.label.trim() === label) ?? d.buttons.at(-1);
          await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
        }
      }
      return seen;
    };
    const told = h => (h ? `${h.rolls.map(r => `${r.formula} ${r.type}`).join(" + ")}; types offered: ${h.offered?.join(", ") ?? "none"}` : "no hit");
    /** The failed Strength save of an Elemental Save activity: squares moved by the target. */
    const save = async (itemId, activityId) => {
      await place(1);
      const from = await ctx.position(foe);
      const known = ((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id);
      await ctx.engine("rigD20", { face: 1, count: 1 });
      const u = await ctx.use({ tokenId: monk.id, itemId, activityId, targetTokenIds: [foe.id] });
      const r = await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      // Whatever the question a fix asks (push or pull, how far): its first button.
      for ( let i = 0; i < 3; i++ ) {
        const w = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: known, waitMs: 1000, details: true }).catch(() => null);
        for ( const d of w?.windows ?? [] ) { known.push(d.id); const b = d.buttons?.[0]; if ( b ) await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {}); }
      }
      const to = await ctx.position(foe);
      return { failed: r?.targets?.[0]?.save?.success === false, squares: Math.round(Math.hypot(to.x - from.x, to.y - from.y) / grid) };
    };
    const beyond = async (itemId, squares) => { await place(squares); return ctx.engine("rangeCheck", { tokenId: monk.id, itemId, activityType: "attack", targetIds: [foe.id] }); };
    const turnOf = async () => { const s = await ctx.combat(); const c = s.combat ?? s.combats?.[0] ?? s; return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    const toMonk = async () => { for ( let i = 0; (i < 3) && ((await turnOf()) !== monk.id); i++ ) { await ctx.nextTurn(); await pause(1200); } return (await turnOf()) === monk.id; };
    const part = async (name, fn) => {
      if ( only && !name.toLowerCase().includes(only) ) return;
      try { await fresh(); await fn(); } catch ( err ) { ctx.expect(false, `${name}: ${err.message}`); }
      if ( ctx.ownCombat ) await ctx.endCombat();
      const errors = await ctx.clientErrors();
      ctx.expect(!errors.length, `${name}: no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
    };

    await part("baseline", async () => {
      const s = await state();
      ctx.expect(!(await beyond(strike, 1)).length && (await beyond(strike, 3)).length === 1, "without the attunement: 5 ft in reach, 15 ft out of reach");
      await place(1);
      const h = await hit(strike, strikeActivity(s).id);
      ctx.expect(h?.offered === null && h.types.join() === "bludgeoning" && h.dice === (h.critical ? 2 : 1), `without the attunement: one die, bludgeoning (${told(h)})`);
      ctx.log(`probe, dnd5e's own copy on the feature: ${JSON.stringify(await script(NATIVE, { t: monk.id, f: feature, a: ENCHANT }))}`);
    });

    await part("activation, damage and push (on itself)", async () => {
      const s = await activate();
      ctx.log(`after the activation: ${JSON.stringify(s)}`);
      const riders = s.feature.filter(a => a.rider);
      const [attack, saving] = [riders.find(a => a.type === "attack"), riders.find(a => a.type === "save")];
      ctx.expect(s.spent === 1 && !!attack && !!saving, `activation: 1 Focus Point (${s.spent}), Elemental Strike and Elemental Save added`);
      ctx.log(`the feature is called "${s.name}"`);
      const own = s.feature.find(a => a.id === ENCHANT);
      ctx.expect(own?.activation !== "turnStart" && own?.pays === 0, `active: its activity ends it, free (activation ${own?.activation}, ${own?.pays} cost)`);
      const regular = await hit(strike, strikeActivity(s).id);
      await follow("no");
      ctx.expect(ELEMENTS.every(e => regular?.offered?.includes(e)) && regular.types.join() === "fire" && regular.dice === (regular.critical ? 2 : 1),
        `regular Unarmed Strike: elemental type chosen, one die (${told(regular)})`);
      if ( attack ) { const h = await hit(feature, attack.id); await follow("no"); ctx.expect(h?.types.join() === "fire" && h.dice === (h.critical ? 2 : 1), `Elemental Strike: one die, fire (${told(h)})`); }
      if ( saving ) { const r = await save(feature, saving.id); ctx.expect(r.failed && r.squares === 2, `Elemental Save failed (${r.failed}): moved ${r.squares * 5} ft out of 10`); }
    });

    await part("hit: save, push, pull", async () => {
      const s = await activate();
      const id = strikeActivity(s).id;
      for ( const [answer, squares] of [["Push (10 ft)", 2], ["Pull (5 ft)", -1], ["Don't move it", 0]] ) {
        await place(2);
        const from = await ctx.position(foe);
        const h = await hit(strike, id);
        const f = await follow(answer);
        const to = await ctx.position(foe);
        const moved = Math.round((to.x - from.x) / grid);
        ctx.expect(h?.types.join() === "fire" && f.question && f.moves?.length === 5 && moved === squares, `fire, failed save, "${answer}": moved ${moved * 5} ft (${f.moves?.join(", ") ?? "no window"})`);
      }
      await place(1);
      const plain = await hit(strike, id, "bludgeoning");
      const f = await follow(null);
      ctx.expect(plain?.types.join() === "bludgeoning" && !f.question, `its normal type: no save offered (${told(plain)})`);
      await place(1);
      await hit(strike, id);
      const no = await follow("no");
      ctx.expect(no.question && !no.moves, "fire, save refused: nothing more");
    });

    await part("card: nothing to drop on it", async () => {
      await activate();
      const card = await script(CARD, { f: feature });
      ctx.expect(card.found && !card.area, `the card of the activation has no drop area (${JSON.stringify(card)})`);
    });

    await part("reach, Flurry of Blows, opportunity attack", async () => {
      await activate();
      ctx.expect(!(await beyond(strike, 3)).length, "attuned: the Unarmed Strike reaches 15 ft");
      ctx.expect((await beyond(strike, 4)).length === 1, "attuned: 20 ft is out of reach");
      const grapple = async squares => { await place(squares); return ctx.engine("rangeCheck", { tokenId: monk.id, itemId: strike, activityType: "save", targetIds: [foe.id] }); };
      ctx.expect(!(await grapple(3)).length && (await grapple(4)).length === 1, "attuned: Grapple and Shove reach 15 ft, not 20 ft");
      await place(1);
      await ctx.startCombat([monk, foe]);
      if ( !ctx.expect(await toMonk(), "combat: the Monk's turn") ) return;
      const leaving = async squares => { await place(squares); const p = await ctx.position(foe); return ctx.engine("threats", { tokenId: foe.id, point: { x: p.x + grid + (grid / 2), y: p.y + (grid / 2) } }); };
      const [near, far] = [await leaving(1), await leaving(3)];
      ctx.log(`opportunity attacks: leaving 5 ft ${JSON.stringify(near)}, leaving 15 ft ${JSON.stringify(far)}`);
      ctx.expect(far.includes(monk.name), "attuned: leaving 15 ft provokes the Monk's opportunity attack");
      ctx.expect(!near.includes(monk.name), "attuned: moving from 5 to 10 ft stays within reach");
      await place(3);
      await ctx.use({ tokenId: monk.id, itemId: focus, activityId: "2ghJTBhilLrFn9xT", consume: true });
      await pause(2000);
      const b = await ctx.engine("budget", { tokenId: monk.id });
      const problems = await ctx.engine("rangeCheck", { tokenId: monk.id, itemId: strike, activityType: "attack", targetIds: [foe.id] });
      ctx.expect(b?.flurry === 2 && !problems.length, `Flurry of Blows: ${b?.flurry} strikes, 15 ft in reach (${JSON.stringify(problems)})`);
    });

    await part("end", async () => {
      await ctx.startCombat([monk, foe]);
      if ( !ctx.expect(await toMonk(), "combat: the Monk's turn") ) return;
      await activate();
      const since = await script("return Date.now();");
      await ctx.nextTurn(); await pause(1200);
      await toMonk(); await pause(1500);
      const offers = await script(`return game.messages.contents.filter(m => (m.timestamp >= args.since) && (m.type === "turn"))
        .flatMap(m => Array.from(m.system.activations ?? [])).filter(u => u.includes(args.f));`, { since, f: feature });
      ctx.expect(!offers.length, `attuned: not offered again at the start of the turn (${offers.length} offer)`);
      const again = await activate();
      ctx.log(`its activity used a second time: ${JSON.stringify(again)}`);
      ctx.expect(!again.feature.some(a => a.rider) && !again.enchantments.length && again.spent === 1, `its activity used again ends it, free (${again.spent} point(s) spent, ${again.enchantments.join(", ") || "ended"})`);
      const third = again.enchantments.length ? again : await activate();
      ctx.expect(third.enchantments.length === 1 && third.spent === 2, `activated again: a new point (${third.spent} spent, ${third.enchantments.join(", ")})`);
      await ctx.call("set-status", { tokenId: monk.id, statusId: "incapacitated", active: true });
      await pause(1500);
      const down = await state();
      ctx.expect(!down.enchantments.length && !down.feature.some(a => a.rider), `Incapacitated: the attunement ends (${down.enchantments.join(", ") || "ended"})`);
      ctx.expect(down.feature.find(a => a.id === ENCHANT)?.pays === 1, "ended: its activity costs a Focus Point again");
    });

    await part("end by time", async () => {
      const on = await activate();
      ctx.expect(on.enchantments.length === 1, `active (${on.enchantments.join(", ")})`);
      ctx.restore(() => script("await game.time.advance(-601); return true;").catch(() => {}));
      await script("await game.time.advance(540); return true;"); await pause(1500);
      const nine = await state();
      ctx.expect(nine.enchantments.length === 1, `9 minutes later: still active (${nine.enchantments.join(", ") || "ended"})`);
      await script("await game.time.advance(61); return true;"); await pause(2000);
      const late = await state();
      ctx.expect(!late.enchantments.length && !late.feature.some(a => a.rider), `past 10 minutes: ended (${late.enchantments.join(", ") || "ended"})`);
    });

    await part("end of an activation made in place by an earlier version", async () => {
      await script(LEGACY, { t: monk.id, f: feature, a: ENCHANT });
      const before = await state();
      const on = await activate();
      const riders = on.feature.filter(a => a.rider).length;
      ctx.expect(before.feature.filter(a => a.rider).length === 1 && on.enchantments.length === 1 && on.enchantments[0].includes("(applied)") && riders === 2,
        `left over in place, then activated: one enchantment, its two activities (${on.enchantments.join(", ")}; ${riders})`);
    });
  }
};
