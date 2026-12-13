/**
 * Issue #418 — a second click on a weapon while its first use is still resolving must not give a free attack. Test arena, the
 * Wizard in contact with the Zombie, in combat on the Wizard's turn (one attack per action):
 *  1. the Dagger used twice in a row (a double click, the second call fired before the first returns): one usage card; the
 *     second use waits, then is ignored in silence — no action left, no window (owner's answer, 2026-12-13); then a single click
 *     with no action left still opens the legality window, which is closed;
 *  2. no action left, a double click again: the first use's legality window is closed (Cancel) — the waiting use is given up with
 *     it: within a few seconds another use of the Wizard is judged at once (no « waits »), and nothing starts by itself later;
 *  3. a new round (fresh budget), Ray of Sickness (level 1 slots set) double-clicked (`configure`: the engine's automatic usage
 *     skips dnd5e's window): one card, one slot spent, the double ignored in silence; then a single cast with no action left: the
 *     legality window, closed;
 *  4. Fire Bolt double-clicked with no target: the aiming cancelled by Escape — no second aiming comes after it.
 * Put back: the lent spells, the level 1 slots, the Zombie's hit points, the Wizard's place, any window left open, the user's targets, the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const WAITS = /waits until the use in progress/;
const IGNORED = /ignored — a double click with nothing left to pay with/;

/** `count` uses of the same activity, back to back, without waiting for the first (what a fast double click does). */
const USE = `
  const token = canvas.tokens.get(args.token);
  const item = token.actor.items.get(args.item);
  const activity = item.system.activities.find(a => args.types.includes(a.type));
  for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
  if ( args.target ) canvas.tokens.get(args.target).setTarget(true, { releaseOthers: false });
  token.control({ releaseOthers: true });
  globalThis.__das418 = { first: game.messages.contents.at(-1)?.id ?? null, item: item.id };
  const config = () => ({ ...(args.consume ? {} : { consume: false }), subsequentActions: false,
    "${MODULE_ID}": { autoReact: "none", ...(args.attackMode ? { attackMode: args.attackMode } : {}) } });
  for ( let i = 0; i < args.count; i++ ) activity.use(config(), { configure: !!args.configure }).catch(() => {});
  return { activity: activity.uuid, name: item.name };`;

/** The item's usage cards since the last USE. */
const CARDS = `
  const seen = globalThis.__das418 ?? {};
  const all = game.messages.contents;
  const from = seen.first ? all.findIndex(m => m.id === seen.first) + 1 : 0;
  const cards = all.slice(from).filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === seen.item));
  return { cards: cards.map(m => ({ id: m.id, spent: m.getFlag("${MODULE_ID}", "spent") ?? null })) };`;

/** The Wizard's level 1 slots (read, then set for the scenario). */
const SLOTS = `
  const actor = canvas.tokens.get(args.token).actor;
  const before = { value: actor.system.spells.spell1?.value ?? 0, override: actor._source.system.spells?.spell1?.override ?? null };
  if ( args.set ) await actor.update({ "system.spells.spell1.override": args.set.override, "system.spells.spell1.value": args.set.value });
  return { before, now: actor.system.spells.spell1?.value ?? 0 };`;

const AIMING = `return { aiming: !!game.modules.get("${MODULE_ID}").api.ui.targeting() };`;
const ESCAPE = `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); return true;`;

export default {
  name: "issue #418 — a double click gives one use, its refused double ignored in silence; a use given up takes its double with it",

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const page = (code, args={}) => ctx.call("run-script", { waitMs: 15000, args, code }).then(r => r.result ?? {});
    const waitsSoFar = async () => (await ctx.engineLog()).filter(l => WAITS.test(l)).length;

    const size = await ctx.gridSize();
    const home = { x: mage.x, y: mage.y };
    const moveMage = async (x, y) => {
      const r = await ctx.call("move-token", { tokenId: mage.id, x, y });
      if ( !r?.moved ) throw new Error(`Wizard not moved to ${x},${y}`);
    };
    ctx.restore(() => moveMage(home.x, home.y));
    await moveMage(zombi.x + size, zombi.y);

    await ctx.startCombat([mage, zombi]);
    const current = async () => {
      const s = await ctx.combat();
      const c = s.combat ?? s.combats?.[0] ?? s;
      return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId;
    };
    for ( let i = 0; (i < 3) && ((await current()) !== mage.id); i++ ) { await ctx.nextTurn(); await pause(800); }

    const before = new Set((await ctx.engine("windows")).map(w => w.id));
    const fresh = async () => (await ctx.engine("windows")).filter(w => !before.has(w.id));
    const closeFresh = async () => { for ( const w of await fresh() ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {}); };
    ctx.restore(closeFresh);
    ctx.restore(() => page(ESCAPE).catch(() => {}));
    const dagger = await ctx.itemId(mage.id, "dagger");
    const stab = count => page(USE, { token: mage.id, item: dagger, types: ["attack"], target: zombi.id, attackMode: "oneHanded", count });

    // 1. The double click, an action left.
    const ignored0 = (await ctx.engineLog()).filter(l => IGNORED.test(l)).length;
    await stab(2);
    let r = { cards: [] };
    for ( const until = Date.now() + 6000; Date.now() < until; await pause(400) ) {
      r = await page(CARDS);
      if ( r.cards.some(c => c.spent) ) break;
    }
    await pause(2500);
    r = await page(CARDS);
    const spent = r.cards.map(c => c.spent).filter(Boolean);
    ctx.log(`1. Dagger cards: ${r.cards.length}; spending: ${spent.map(s => `action ${s.before?.action}→${s.after?.action}`).join(", ") || "none"}; windows: ${(await fresh()).map(w => w.title).join(", ") || "none"}`);
    ctx.expect(r.cards.length === 1, `one usage card for the double click (${r.cards.length})`);
    ctx.expect(spent.every(s => (s.before?.action ?? 0) >= 1), `no use paid from an action already spent (${spent.map(s => s.before?.action).join(", ")})`);
    const silent = await fresh();
    const ignored = (await ctx.engineLog()).filter(l => IGNORED.test(l)).length - ignored0;
    ctx.expect(silent.length === 0, `the double's second use opens no window (${silent.map(w => w.title).join(", ") || "none"})`);
    ctx.expect(ignored === 1, `the second use is ignored in silence (${ignored} « ignored » logged)`);
    await closeFresh();
    await pause(1500);
    // 1b. A single click with no action left: the legality window, as always.
    await stab(1);
    let refused = [];
    for ( const until = Date.now() + 5000; Date.now() < until; await pause(300) ) { refused = await fresh(); if ( refused.length ) break; }
    ctx.expect(refused.length >= 1, `1b. a single click with no action left opens the legality window (${refused.map(w => w.title).join(", ") || "none"})`);
    await closeFresh();
    await pause(2000);

    /** A double use given up by closing the first one's window: another use is then judged at once, nothing starts later. */
    const givenUp = async (label, double, single) => {
      const waits0 = await waitsSoFar();
      await double();
      let shown = [];
      for ( const until = Date.now() + 5000; Date.now() < until; await pause(300) ) { shown = await fresh(); if ( shown.length ) break; }
      ctx.log(`${label}: first window: ${shown.map(w => `${w.title} (${w.className})`).join(", ") || "none"}; waits logged: ${(await waitsSoFar()) - waits0}`);
      if ( !ctx.expect(shown.length >= 1, `${label}: the first use opens its window`) ) return;
      await closeFresh();
      await pause(2500);
      const waits1 = await waitsSoFar();
      await single();
      let again = [];
      for ( const until = Date.now() + 3000; Date.now() < until; await pause(300) ) { again = await fresh(); if ( again.length ) break; }
      const waits2 = await waitsSoFar();
      ctx.expect(again.length >= 1, `${label}: after the cancel, another use is judged at once (window: ${again.map(w => w.title).join(", ") || "none"})`);
      ctx.expect(waits2 === waits1, `${label}: that use does not wait (${waits2 - waits1} « waits »)`);
      await closeFresh();
      await pause(4000);
      const late = (await page(CARDS)).cards.length + (await fresh()).length;
      ctx.expect(late === 0, `${label}: nothing starts by itself afterwards (${late} card(s) or window(s))`);
      await closeFresh();
    };

    // 2. No action left: the legality window of the first use closed.
    await givenUp("2. Dagger, no action left", () => stab(2), () => stab(1));

    // 3. A fresh round, a levelled spell with dnd5e's usage window.
    const SRD = "Compendium.dnd5e.spells24.Item";
    const ray = await ctx.ensureItem(mage, `${SRD}.phbsplRayofSickn`, { system: { method: "spell", prepared: 2 } });
    const bolt = await ctx.ensureItem(mage, `${SRD}.phbsplFireBolt00`);
    const slots = await page(SLOTS, { token: mage.id, set: { override: 2, value: 2 } });
    ctx.restore(() => page(SLOTS, { token: mage.id, set: slots.before }).catch(() => {}));
    ctx.log(`slots: ${JSON.stringify(slots)}`);
    for ( let i = 0; i < 4; i++ ) { await ctx.nextTurn(); await pause(900); if ( (await current()) === mage.id ) break; }
    if ( (await current()) === mage.id ) {
      const cast = count => page(USE, { token: mage.id, item: ray, types: ["attack"], target: zombi.id, count, configure: true, consume: true });
      const ignored3 = (await ctx.engineLog()).filter(l => IGNORED.test(l)).length;
      await cast(2);
      let c3 = { cards: [] };
      for ( const until = Date.now() + 6000; Date.now() < until; await pause(400) ) { c3 = await page(CARDS); if ( c3.cards.some(c => c.spent) ) break; }
      await pause(2500);
      c3 = await page(CARDS);
      const left = (await page(SLOTS, { token: mage.id })).now;
      const quiet = await fresh();
      const dropped = (await ctx.engineLog()).filter(l => IGNORED.test(l)).length - ignored3;
      ctx.log(`3. Ray of Sickness cards: ${c3.cards.length}; slots left: ${left}; windows: ${quiet.map(w => w.title).join(", ") || "none"}`);
      ctx.expect(c3.cards.length === 1, `3. Ray of Sickness double-clicked: one usage card (${c3.cards.length})`);
      ctx.expect(left === 1, `3. one level 1 slot spent (${left} left of 2)`);
      ctx.expect(!quiet.length && (dropped === 1), `3. the double ignored in silence (${quiet.length} window(s), ${dropped} « ignored »)`);
      await closeFresh();
      await pause(1500);
      await cast(1);
      let refused3 = [];
      for ( const until = Date.now() + 5000; Date.now() < until; await pause(300) ) { refused3 = await fresh(); if ( refused3.length ) break; }
      ctx.expect(refused3.length >= 1, `3. a single cast with no action left opens the legality window (${refused3.map(w => w.title).join(", ") || "none"})`);
      await closeFresh();
    }
    else ctx.log("3. not the Wizard's turn: step skipped");

    // 4. Fire Bolt with no target: the aiming cancelled once.
    if ( bolt ) {
      await page(USE, { token: mage.id, item: bolt, types: ["attack"], target: null, count: 2 });
      await pause(800);
      const aimed = (await page(AIMING)).aiming;
      await page(ESCAPE);
      await pause(1800);
      const after = (await page(AIMING)).aiming;
      ctx.log(`4. Fire Bolt: aiming ${aimed} → after Escape ${after}`);
      ctx.expect(aimed && !after, "4. Fire Bolt double-clicked: one Escape ends the aiming, no second aiming follows");
      await page(ESCAPE).catch(() => {});
    }
    else ctx.log("4. no Fire Bolt on the Wizard: step skipped");
  }
};
