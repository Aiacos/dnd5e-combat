/**
 * Reactions spec REA-118, REA-119, §842 (reported on Discord on 2026-12-26): a reaction asked of another client waits as long as its window lasts,
 * whatever the window delay set in the world; an answer that comes after the asking side gave up spends nothing. Counterspell (one
 * level 3 slot, the caster's save always failed), on the Magicien of « claude player » and on the Zombi of the GM, windows of 30 s.
 *  1. Control: the Zombi casts False Life, the player answers after 3 s: countered, slot and Reaction spent.
 *  2. The same, the player answers after 22 s, the window still open: countered too.
 *  3. The player casts, another engine window is open at the GM for 13 s, then the GM takes the Zombi's Counterspell 9 s after its own
 *     window opened (22 s in all, on the GM's side): the player's spell is countered.
 *  4. The player answers after 3 s, but the Zombi could counter that Counterspell: its window stays open 22 s at the GM, who declines. The
 *     player's reaction still counts.
 *  5. The asking side waits 5 s only, the player answers after 8 s: too late — slot and Reaction kept, the player is told.
 * Puts back: settings, items, slots, Hit Points, places, the hidden Mage, combat.
 */
import { setSlots } from "../lib/arcana.mjs";
import { script, MODULE_ID, pause, keep, setCounterDc, freshFight, answerWindows, knownWindows, cardsSince } from "../lib/smite-counter.mjs";

const DELAY = 30;
const COUNTERSPELL = "Compendium.dnd5e.spells24.Item.phbsplCounterspe";
const FALSE_LIFE = "Compendium.dnd5e.spells24.Item.phbsplFalseLife0";

/** On the player's page: waits for the Counterspell window, takes it `args.after` ms after it opened; what the player was told since. */
const ANSWER = `
  const told = new Set([...document.querySelectorAll("#notifications .notification")]);
  const find = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList?.contains("dnd5e-combat-reaction"));
  let app = null;
  for ( const stop = Date.now() + 20000; !app && (Date.now() < stop); await new Promise(r => setTimeout(r, 100)) ) app = find();
  if ( !app ) return { opened: false };
  const start = Date.now();
  while ( app.rendered && ((Date.now() - start) < args.after) ) await new Promise(r => setTimeout(r, 100));
  const button = app.rendered ? app.element.querySelector("button[data-action=use0]") : null;
  const label = button?.textContent?.trim() ?? null;
  button?.click();
  const said = [];
  for ( const stop = Date.now() + 4000; Date.now() < stop; await new Promise(r => setTimeout(r, 100)) ) {
    for ( const n of document.querySelectorAll("#notifications .notification") ) if ( !told.has(n) ) { told.add(n); said.push(n.textContent.trim()); }
  }
  return { opened: true, clicked: !!button, label, after: Date.now() - start - 4000, said };`;

export default {
  name: "reaction window longer than 20 s, player side — the reaction still counts; a late answer spends nothing",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien or Zombi missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    for ( const [key, value] of [["reactionPrompts", "ask"], ["combatWindowSeconds", DELAY], ["combatWindowUnlimited", false]] ) {
      const now = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: now }).catch(() => {}));
      await ctx.engine("setting", { key, value });
    }
    await keep(ctx, mage);
    await keep(ctx, zombi);
    // The hostile Mage would be asked too: out of the way.
    for ( const t of tokens.filter(t => (t.name === "Mage") && !t.hidden) ) {
      const hide = hidden => ctx.call("update-scene-object", { type: "Token", objectId: t.id, data: { hidden } });
      ctx.restore(() => hide(false).catch(() => {}));
      await hide(true);
    }
    const who = await ctx.asPlayer(`
      if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      // The GM's setting reaches this client a moment later.
      for ( let i = 0; (i < 40) && (game.settings.get("${MODULE_ID}", "combatWindowSeconds") !== args.delay); i++ ) await new Promise(r => setTimeout(r, 250));
      return { gm: game.user.isGM, owner: !!canvas.tokens.get(args.t)?.actor?.isOwner, delay: game.settings.get("${MODULE_ID}", "combatWindowSeconds") };`,
    { scene: sceneId, t: mage.id, delay: DELAY });
    if ( !ctx.expect(!who.gm && who.owner && (who.delay === DELAY), `a player's client owning the Magicien, windows of ${DELAY} s (${JSON.stringify(who)})`) ) return;

    const counterOf = {};
    const lifeOf = {};
    for ( const t of [mage, zombi] ) {
      counterOf[t.id] = await ctx.ensureItem(t, COUNTERSPELL, { system: { method: "spell", prepared: 1 } });
      lifeOf[t.id] = await ctx.ensureItem(t, FALSE_LIFE, { system: { method: "atwill", prepared: 1 } });
      await setCounterDc(ctx, t, counterOf[t.id], 60);
    }
    const slot3 = t => script(ctx, `return canvas.tokens.get(args.t).actor.system.spells.spell3.value;`, { t: t.id });
    const reaction = async t => (await ctx.engine("budget", { tokenId: t.id }))?.reaction;
    const CAST = `const a = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.contents[0];
      a.use({ "${MODULE_ID}": { autoReact: false, confirmed: true } }, { configure: false }).catch(err => console.error(err)); return true;`;

    /** A new fight on the caster's turn: two level 3 slots for the reactor, none for the caster (who could counter back) unless `both`. */
    const ready = async (caster, reactor, { both=false }={}) => {
      await setSlots(ctx, reactor, { spell3: 2 });
      await setSlots(ctx, caster, { spell3: both ? 2 : 0 });
      await pause(5000);   // what the case before left: the countered caster's save, its card, the chat
      await freshFight(ctx, [caster, reactor]);
      await ctx.asPlayer(`for ( let i = 0; (i < 40) && !game.combats.get(args.c)?.started; i++ ) await new Promise(r => setTimeout(r, 250)); return true;`, { c: ctx.ownCombat });
      return { since: await ctx.lastMessageId(), slots: await slot3(reactor), reaction: await reaction(reactor) };
    };
    /** The Counterspell gate's card, once it is there (15 s at most), and what the reactor has left. */
    const outcome = async (since, reactor, ms=15000) => {
      let gate = null;
      for ( const stop = Date.now() + ms; !gate && (Date.now() < stop); await pause(700) ) gate = (await cardsSince(ctx, since)).gate;
      return { gate: gate ? { dissipated: gate.dissipated } : null, slots: await slot3(reactor), reaction: await reaction(reactor) };
    };
    const countered = (name, before, after) => {
      ctx.expect(after.gate?.dissipated === true, `${name}: the reaction counts, the spell is countered (${JSON.stringify(after.gate)})`);
      ctx.expect((after.slots === before.slots - 1) && (after.reaction === 0), `${name}: one slot and the Reaction spent (slots ${before.slots} → ${after.slots}, Reaction ${before.reaction} → ${after.reaction})`);
    };

    // 1 and 2. The player answers after 3 s, then after 22 s.
    for ( const [name, after] of [["1. answer after 3 s", 3000], ["2. answer after 22 s", 22000]] ) {
      const before = await ready(zombi, mage);
      await script(ctx, CAST, { t: zombi.id, i: lifeOf[zombi.id] });
      const seen = await ctx.asPlayer(ANSWER, { after });
      ctx.log(`${name}: ${JSON.stringify(seen)}; before: ${JSON.stringify(before)}`);
      if ( !seen.opened ) ctx.log(`GM windows: ${JSON.stringify(((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.title))}`);
      if ( !ctx.expect(seen.opened && seen.clicked, `${name}: the window opened at the player and was still open`) ) continue;
      countered(name, before, await outcome(before.since, mage));
    }

    // 3. Another window at the GM first, then the Zombi's Counterspell.
    {
      const name = "3. behind another GM window";
      const before = await ready(mage, zombi);
      const known = await knownWindows(ctx);
      await script(ctx, `const { timedWait } = await import("/modules/${MODULE_ID}/scripts/adapter/table/dialogs.mjs");
        timedWait({ window: { title: "Test: another window" }, content: "<p>Test</p>", buttons: [{ action: "ok", label: "OK" }] }, { seconds: 13 }); return true;`);
      await ctx.asPlayer(CAST, { t: mage.id, i: lifeOf[mage.id] });
      const seen = await answerWindows(ctx, d => (d.counter ? d.buttons.find(b => b.action === "use0") : null), { known, delay: 9000, quietMs: 18000, ms: 40000,
        until: async () => !!(await cardsSince(ctx, before.since)).gate });
      ctx.log(`${name}: ${JSON.stringify(seen)}`);
      if ( ctx.expect(seen.some(w => w.counter && w.pressed), `${name}: Counterspell asked at the GM, taken`) ) countered(name, before, await outcome(before.since, zombi));
    }

    // 4. The player's Counterspell can itself be countered: the GM's window stays open.
    {
      const name = "4. a GM window left open 22 s";
      const before = await ready(zombi, mage, { both: true });
      const known = await knownWindows(ctx);
      await script(ctx, CAST, { t: zombi.id, i: lifeOf[zombi.id] });
      const player = ctx.asPlayer(ANSWER, { after: 3000 });
      const seen = await answerWindows(ctx, d => (d.counter ? d.buttons.find(b => b.action === "none") : null), { known, delay: 22000, quietMs: 15000, ms: 45000,
        until: async () => !!(await cardsSince(ctx, before.since)).gate });
      ctx.log(`${name}: player ${JSON.stringify(await player)}; GM ${JSON.stringify(seen)}`);
      if ( ctx.expect(seen.some(w => w.counter && w.pressed), `${name}: the counter to the player's Counterspell is asked at the GM, declined`) ) countered(name, before, await outcome(before.since, mage));
    }

    // 5. Too late: the asking side gave up.
    {
      const name = "5. answered too late";
      const before = await ready(zombi, mage);
      await script(ctx, `const d = canvas.tokens.get(args.m).document; const item = d.actor.items.get(args.i);
        globalThis.__dasLate = null;
        game.users.getName("claude player").query("${MODULE_ID}.reaction", { actor: d.actor.uuid, target: canvas.tokens.get(args.z).document.uuid, castLevel: null,
          prompt: { key: "ReactionSort", data: { caster: "Zombi", spell: "Test" } }, options: [{ activity: item.system.activities.contents[0].uuid, name: item.name, img: item.img }] },
        { timeout: 5000 }).then(r => { globalThis.__dasLate = { answer: r }; }, err => { globalThis.__dasLate = { error: err.message }; });
        return true;`, { m: mage.id, z: zombi.id, i: counterOf[mage.id] });
      const seen = await ctx.asPlayer(ANSWER, { after: 8000 });
      const asked = await script(ctx, `const r = globalThis.__dasLate; delete globalThis.__dasLate; return r;`);
      ctx.log(`${name}: ${JSON.stringify(seen)}; asking side: ${JSON.stringify(asked)}`);
      ctx.expect(seen.clicked && !!asked?.error, `${name}: the asking side gave up before the answer (${asked?.error ?? "it did not"})`);
      const after = await outcome(before.since, mage, 3000);
      ctx.expect(after.slots === before.slots, `${name}: no slot spent (${before.slots} → ${after.slots})`);
      ctx.expect(after.reaction === before.reaction, `${name}: the Reaction is kept (${before.reaction} → ${after.reaction})`);
      ctx.expect((seen.said ?? []).some(t => /too late|trop tard/i.test(t)), `${name}: the player is told (${JSON.stringify(seen.said)})`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
