/**
 * Issue #463, step 4: Polymorph used again while the form is still to be chosen (`players: true`, « Arène des sorts »). The spell is clicked
 * as from the sheet (`item.use()`), with real spell slots (3 of level 4); the save is forced to 1 or 20.
 *  1. the list closed, the spell used again: the question opens; « Choose the form » opens the list and transforms the target: no slot, no
 *     second cast, the same Concentration;
 *  2. the list still open, the spell used again: no second cast, no question, one list;
 *  3. the question closed: nothing spent, the spell goes on and asks again the next time;
 *  4. « Cast the spell again »: a slot spent, a new save, a new Concentration;
 *  5. contrary: the form taken, the spell used again: no question, a normal cast;
 *  7. the Concentration broken while the list is open, the spell used again: that list closes, a normal cast;
 *  6. (last) a player who owns the caster: the question and the list at the player's client, not at the GM's.
 * Puts back: ownership, spell slots, forms, effects, Hit Points, windows, targets, lent spell.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const POLYMORPH = "Compendium.dnd-players-handbook.spells.Item.phbsplPolymorph0";
const WOLF = "Compendium.dnd-monster-manual.actors.Actor.mmDireWolf000000";
const PLAYER = "claude player";
const SLOTS = 3;
const pause = ms => new Promise(r => setTimeout(r, ms));

/** dnd5e's lists open on the client that runs this; `pick`: a uuid chosen, "" to close, null to look. */
const LIST = `const all = [...foundry.applications.instances.values()].filter(a => a.rendered && a.constructor.name === "CompendiumBrowser");
  for ( const b of (args.pick === null) ? [] : all ) { if ( args.pick ) b.selected.add(args.pick); await b.close(); }
  return all.length;`;
/** The question « choose the form / cast again » on this client; `pick`: 0 form, 1 cast, "close", null to look. */
const QUESTION = `const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="pick1"]')
    && /form of .* is not chosen/i.test(a.element.textContent));
  if ( !w ) return null;
  const text = w.element.textContent.replace(/\\s+/g, " ").trim().slice(0, 200);
  if ( args.pick === "close" ) await w.close();
  else if ( args.pick !== null ) w.element.querySelector('button[data-action="pick' + args.pick + '"]').click();
  return text;`;
/** Clicks the spell on the target, without waiting for its end. */
const CLICK = `const t = canvas.tokens.get(args.t); t.setTarget(true, { releaseOthers: true });
  canvas.tokens.get(args.c).actor.items.get(args.i).use({}, { configure: false }).catch(err => console.error(err)); return true;`;

export default {
  name: "issue 463 — Polymorph used again: the form still to be chosen is asked, nothing is spent",
  scene: ARENE_SORTS.name,
  players: true,

  async run(ctx) {
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 30000, args, code }))?.result;
    const { sceneId } = await ctx.scene();
    const [caster, big] = [await ctx.token("Lanceur"), await ctx.token("Grande cible")];
    for ( const t of [caster, big] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const item = await ctx.ensureItem(caster, POLYMORPH, { system: { method: "spell" } });
    const base = { c: caster.id, t: big.id, i: item };
    const slots0 = await script("return canvas.tokens.get(args.c).actor._source.system.spells?.spell4 ?? {};", base);
    ctx.restore(() => script(`await canvas.tokens.get(args.c).actor.update({ "system.spells.spell4": { value: args.s.value ?? 0, override: args.s.override ?? null } }); return true;`, { ...base, s: slots0 }));

    const gm = { list: (pick=null) => script(LIST, { pick }), question: (pick=null) => script(QUESTION, { pick }), click: () => script(CLICK, base) };
    const player = { list: (pick=null) => ctx.asPlayer(LIST, { pick }), question: (pick=null) => ctx.asPlayer(QUESTION, { pick }), click: () => ctx.asPlayer(CLICK, base) };
    const state = () => script(`const a = canvas.scene.tokens.get(args.t).actor; const c = canvas.scene.tokens.get(args.c).actor;
      return { shaped: !!a.isPolymorphed, held: a.effects.some(e => e.getFlag("dnd5e-combat", "polymorph")), conc: [...c.concentration.effects].map(e => e.id).join(),
        slots: c.system.spells.spell4.value, casts: game.messages.contents.filter(m => (m.type === "usage") && (m.timestamp >= args.since) && (m.system?.item?.uuid ?? "").endsWith(args.i)).length };`, { ...base, since });
    let since = Date.now();
    const until = async (read, test=v => !!v, ms=20000) => {
      let v = null;
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) { v = await read(); if ( test(v) ) break; }
      return v;
    };
    const clean = async () => {
      await script(`for ( const a of [...foundry.applications.instances.values()] ) if ( ["CompendiumBrowser", "DialogV2", "ActivityChoiceDialog"].includes(a.constructor.name) ) await a.close();
        const c = canvas.scene.tokens.get(args.c).actor; await c.endConcentration(); await new Promise(r => setTimeout(r, 2500));
        for ( const t of [...canvas.scene.tokens] ) if ( t.actor?.isPolymorphed ) await t.actor.revertOriginalForm({ renderSheet: false });
        for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
        await c.update({ "system.spells.spell4": { value: ${SLOTS}, override: ${SLOTS} } }); return true;`, base);
      since = Date.now();
    };
    ctx.restore(clean);
    /** A first cast, its save failed, its list open on `side`. */
    const castOnce = async side => {
      await clean();
      await ctx.engine("rigD20", { face: 1, count: 1 });
      await side.click();
      const open = await until(side.list);
      return { open, ...(await state()) };
    };
    const same = (a, b) => (a.slots === b.slots) && (a.casts === b.casts) && (a.conc === b.conc) && !!b.conc;

    // 1. The list closed, then the form chosen.
    let first = await castOnce(gm);
    if ( !ctx.expect((first.open === 1) && (first.casts === 1) && (first.slots === SLOTS - 1), `1. a cast with a real slot, its list open (${JSON.stringify(first)})`) ) return;
    await gm.list("");
    await pause(1500);
    await gm.click();
    let q = await until(gm.question);
    let s = await state();
    ctx.expect(!!q && same(first, s), `1. used again: the question, nothing spent (${q}; ${JSON.stringify(s)})`);
    await gm.question(0);
    ctx.expect((await until(gm.list)) === 1, "1. « Choose the form »: the list opens");
    await gm.list(WOLF);
    s = await until(state, v => v.held);
    ctx.expect(s.shaped && s.held && same(first, s), `1. transformed: no slot, no second cast, the same Concentration (${JSON.stringify(s)})`);

    // 5. The form taken: a normal cast (saved: the target resists).
    await ctx.engine("rigD20", { face: 20, count: 1 });
    await gm.click();
    s = await until(state, v => v.casts === 2);
    ctx.expect((s.casts === 2) && (s.slots === SLOTS - 2) && !(await gm.question()), `5. the form taken, used again: no question, a normal cast (${JSON.stringify(s)})`);

    // 2. The list still open.
    first = await castOnce(gm);
    await gm.click();
    await pause(3000);
    s = await state();
    ctx.expect(same(first, s) && ((await gm.list()) === 1) && !(await gm.question()), `2. the list still open: one list, no question, nothing spent (${JSON.stringify(s)})`);

    // 3. The question closed.
    await gm.list("");
    await pause(1500);
    await gm.click();
    await until(gm.question);
    await gm.question("close");
    await pause(2000);
    s = await state();
    ctx.expect(same(first, s) && !s.shaped && !(await gm.list()), `3. the question closed: nothing spent, no list (${JSON.stringify(s)})`);

    // 4. Cast again.
    await gm.click();
    ctx.expect(!!(await until(gm.question)), "3. it is asked again the next time");
    await ctx.engine("rigD20", { face: 1, count: 1 });
    await gm.question(1);
    const open = await until(gm.list);
    s = await state();
    ctx.expect((open === 1) && (s.casts === 2) && (s.slots === SLOTS - 2) && !!s.conc && (s.conc !== first.conc), `4. cast again: a slot, a new Concentration, its own list (${JSON.stringify(s)})`);
    await gm.list("");

    // 7. The spell over, its list still open.
    first = await castOnce(gm);
    await script("await canvas.scene.tokens.get(args.c).actor.endConcentration(); return true;", base);
    await pause(1500);
    await ctx.engine("rigD20", { face: 20, count: 1 });
    await gm.click();
    s = await until(state, v => v.casts === 2);
    await pause(4000);
    s = await state();
    ctx.expect((s.casts === 2) && (s.slots === SLOTS - 2) && !s.shaped && !(await gm.list()), `7. the spell over: its list closes, a normal cast (${JSON.stringify(s)})`);

    // 6. The caster's player.
    await clean();
    const owner = await script("return { map: game.actors.get(args.a)._source.ownership, user: game.users.getName(args.name)?.id ?? null };", { a: caster.actorId, name: PLAYER });
    ctx.restore(() => script("await game.actors.get(args.a).update({ ownership: args.map }, { recursive: false, diff: false }); return true;", { a: caster.actorId, map: owner.map }));
    await script("await game.actors.get(args.a).update({ ownership: { ...args.map, [args.user]: 3 } }, { recursive: false, diff: false }); return true;", { a: caster.actorId, ...owner });
    const ready = await until(() => ctx.asPlayer(`const sc = game.scenes.get(args.scene); if ( canvas.scene?.id !== sc.id ) { await sc.view(); await new Promise(r => setTimeout(r, 4000)); }
      return !game.user.isGM && !!canvas.tokens.get(args.c)?.actor?.isOwner && !!canvas.tokens.get(args.t);`, { scene: sceneId, ...base }), v => v === true);
    if ( !ctx.expect(ready === true, "6. a player's client owns the caster") ) return;
    first = await castOnce(player);
    ctx.expect(first.open === 1, `6. the player casts, the list opens at the player's (${JSON.stringify(first)})`);
    await player.list("");
    await pause(1500);
    await player.click();
    q = await until(player.question);
    ctx.expect(!!q && !(await gm.question()), `6. used again: the player is asked, not the GM (${q})`);
    await player.question(0);
    ctx.expect(((await until(player.list)) === 1) && !(await gm.list()), "6. the list opens again at the player's, not at the GM's");
    await player.list(WOLF);
    s = await until(state, v => v.held);
    ctx.expect(s.shaped && same(first, s), `6. transformed, nothing spent (${JSON.stringify(s)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? `: ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 400)}` : ""}`);
  }
};
