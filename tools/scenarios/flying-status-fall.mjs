/**
 * The Flying condition and the fall rule (owner's report, 2026-12-22: « a creature with the Flying condition still falls when it is
 * given an elevation »). Test arena, the Wizard (a player's character, no Fly Speed), « Climbing and falling » on, automatic fall
 * « in combat ». Every case is played on the GM's client, then on the player's, through the real token HUD: the condition's icon, then
 * the elevation field (10 ft), then a drag of one square; out of combat and in combat.
 *  - contrary: no Fly Speed, no condition — it falls (the player is asked first, and forces);
 *  - a. the condition alone; b. the same creature dragged one square, then raised 5 ft more by a move;
 *  - c. a Fly Speed alone; d. both; e. hover without a Fly Speed; f. an effect that carries the condition, and the Fly spell's own effect;
 *  - g. the condition taken off in the air: it falls; put on a creature already falling: it no longer falls;
 *  - h. Prone, Incapacitated or Grappled while flying by the condition: it falls; with hover, it does not.
 *  - i. a Fly Speed that ends before the condition: the token HUD's Fly mode left for Walk (before and after the condition), another
 *    Flying effect removed; j. Exhaustion 3 with a bonus to Speeds: the lent Speed is the walking Speed, nothing counted twice;
 *  - k. the condition passed on by an equipped item, or added to an effect that exists.
 *  - l. the Hovering condition alone, then Prone or Grappled: it stays; with Flying, taken off: the Speed stays, hover goes.
 *  - m. the Hovering condition, then Incapacitated, dragged one square: it stays; Flying taken off while Hovering stays: it stays.
 *  - n. (MOV-183) hover, then Prone in midair: the player's move is refused with the window — given up, it stays where it is; forced, it
 *    moves at its elevation, without a fall. The GM's drag goes without a window. The same for an engine walk (`api.approach`). Stood up,
 *    it moves without a window, from 5 ft too. On the ground it crawls like anyone.
 * Put back: the place, mode, hit points, statuses, Exhaustion, effects, item, settings, the pause.
 */
const TAG = "(flying scenario)";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Played in a page (the GM's or the player's): one case through the token HUD; what the token is after each stage. */
const CASE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const token = canvas.tokens.get(args.id);
  if ( !token?.document.isOwner ) return { error: "no token, or not its owner" };
  const doc = token.document, actor = doc.actor, out = { stages: {} };
  const read = () => ({ elevation: doc._source.elevation, x: doc._source.x, mode: doc.movementAction, falling: actor.statuses.has("falling"),
    prone: actor.statuses.has("prone"), hp: actor.system.attributes.hp.value, fly: actor.system.attributes.movement.speeds.fly, hover: !!actor.system.attributes.movement.hover,
    walk: actor.system.attributes.movement.speeds.walk });
  const until = async (test, ms) => { for ( let t = 0; (t < ms) && !test(); t += 150 ) await wait(150); };
  const hud = async work => {
    token.control();
    await canvas.hud.token.bind(token);
    await until(() => canvas.hud.token.element?.querySelector('input[name="elevation"]'), 3000);
    await work(canvas.hud.token.element);
    canvas.hud.token.close();
  };
  const toggle = id => hud(async el => {
    const icon = el.querySelector('[data-status-id="' + id + '"]');
    if ( !icon ) throw new Error("no " + id + " icon in the token HUD");
    const had = actor.statuses.has(id);
    icon.click();
    await until(() => actor.statuses.has(id) !== had, 3000);
  });
  /** Forces the engine's refusal window when it opens (a player without a Fly Speed). */
  const answer = async (button = "go") => {
    for ( let i = 0; i < 6; i++ ) {
      const app = [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("dnd5e-combat-legality"));
      if ( app ) { out.asked = true; app.element.querySelector('button[data-action="' + button + '"]')?.click(); return; }
      await wait(200);
    }
  };
  const raise = async value => {
    await hud(async el => {
      const input = el.querySelector('input[name="elevation"]');
      input.value = String(value);
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await wait(300);
    });
    await answer();
    await until(() => doc._source.elevation === value, 2000);
  };
  // The automatic fall waits 2 s after the Falling condition (runtime/movement/falls.mjs).
  const settle = () => wait(args.combat ? 3500 : 1200);
  const play = async () => {
    for ( const step of args.steps ) {
      out.at = JSON.stringify(step);
      out.asked = false;
      if ( step.toggle ) await toggle(step.toggle);
      if ( step.raise ) await raise(step.raise);
      if ( step.mode ) { await doc.update({ movementAction: step.mode }); await until(() => doc._source.movementAction === step.mode, 3000); await wait(600); }
      const own = actor.effects.filter(e => e.name === "effect " + args.tag);
      if ( step.drop ) await own[0].delete();
      if ( step.edit ) await own[0].update({ statuses: ["flying"] });
      if ( step.drag ) { const moved = doc.move([{ x: doc._source.x + args.size, y: doc._source.y, elevation: doc._source.elevation, action: doc.movementAction }], { method: "dragging" }); await answer(step.answer); await Promise.race([moved, wait(3000)]); }
      if ( step.walk ) {
        const { i, j } = canvas.grid.getOffset(doc.object.center);
        const walked = game.modules.get("dnd5e-combat").api.approach(doc, { cells: [{ i, j: j + 1 }] });
        await answer(step.answer); await Promise.race([walked, wait(5000)]);
      }
      if ( step.up ) { const moved = doc.move([{ x: doc._source.x, y: doc._source.y, elevation: doc._source.elevation + step.up, action: doc.movementAction }]); await answer(); await Promise.race([moved, wait(3000)]); }
      if ( step.as ) { await settle(); out.stages[step.as] = { ...read(), asked: out.asked }; }
    }
    delete out.at;
  };
  // A step that hangs is named instead of losing the case.
  await Promise.race([play().catch(err => { out.error = err.message; }), wait(25000).then(() => { if ( out.at ) out.error = "not finished at " + out.at; })]);
  return out;`;

const change = (key, value, type="override") => ({ key: `system.attributes.movement.${key}`, value: String(value), type, phase: "initial" });
const FLY = { changes: [change("speeds.fly", 30, "upgrade")] };
const FLYING = { statuses: ["flying"] };
const HOVER = { changes: [change("hover", "true")] };

// 10 ft: in combat the climb, the drag and the second climb stay within a Speed of 30 ft.
const UP = [{ raise: 10, as: "up" }];
const ALOFT = [{ toggle: "flying" }, ...UP];

/** `stays`: the stages where the creature must still be aloft, with neither the Falling condition nor damage; `falls`: those where it must fall. */
const CASES = [
  { name: "contrary: no Fly Speed, no condition", steps: UP, falls: ["up"] },
  { name: "a. the condition alone", steps: ALOFT, stays: ["up"] },
  { name: "b. the condition alone, dragged one square, then raised by a move", steps: [{ toggle: "flying" }, { raise: 10 }, { drag: true, as: "drag" }, { up: 5, as: "up again" }], stays: ["drag", "up again"] },
  { name: "c. a Fly Speed alone", effects: [FLY], steps: UP, stays: ["up"] },
  { name: "d. a Fly Speed and the condition", effects: [FLY], steps: ALOFT, stays: ["up"] },
  { name: "e. hover, no Fly Speed", effects: [HOVER], steps: UP, stays: ["up"] },
  { name: "f. an effect that carries the condition, no Fly Speed", effects: [FLYING], steps: UP, stays: ["up"] },
  { name: "f. the Fly spell's own effect", effects: ["fly"], steps: UP, stays: ["up"] },
  { name: "g. the condition put on in the air, then taken off", combat: [false], steps: [{ raise: 10 }, { toggle: "flying", as: "on" }, { toggle: "flying", as: "off" }], stays: ["on"], falls: ["off"] },
  { name: "h. the condition, then Prone", steps: [...ALOFT, { toggle: "prone", as: "then" }], stays: ["up"], falls: ["then"] },
  { name: "h. the condition, then Incapacitated", steps: [...ALOFT, { toggle: "incapacitated", as: "then" }], stays: ["up"], falls: ["then"] },
  { name: "h. the condition, then Grappled", combat: [true], steps: [...ALOFT, { toggle: "grappled", as: "then" }], stays: ["up"], falls: ["then"] },
  { name: "h. the condition and hover, then Prone", effects: [HOVER], steps: [...ALOFT, { toggle: "prone", as: "then" }], stays: ["up", "then"] },
  { name: "i. the token HUD's Fly mode, then the condition, then Walk", combat: [false], steps: [{ mode: "fly" }, { toggle: "flying" }, { mode: "walk" }, ...UP], stays: ["up"] },
  { name: "i. the condition, then the token HUD's Fly mode, then Walk", combat: [false], steps: [{ toggle: "flying" }, { mode: "fly" }, { mode: "walk" }, ...UP], stays: ["up"] },
  { name: "i. two Flying effects, the first removed in the air", effects: [FLYING, FLYING], combat: [false], steps: [{ raise: 10 }, { drop: true, as: "one left" }], stays: ["one left"] },
  { name: "j. the condition with Exhaustion 3 and +10 to Speeds", effects: [{ changes: [change("bonus", 10, "add")] }], exhaustion: 3, combat: [false], steps: ALOFT, stays: ["up"], even: ["up"] },
  { name: "k. an equipped item that passes on the condition", item: true, combat: [false], steps: UP, stays: ["up"] },
  { name: "k. the condition added to an effect that exists", effects: [{}], combat: [false], steps: [{ edit: true }, ...UP], stays: ["up"] },
  { name: "l. the Hovering condition alone, then Prone", steps: [{ toggle: "hovering" }, ...UP, { toggle: "prone", as: "then" }], stays: ["up", "then"], hover: { up: true, then: true } },
  { name: "l. the Hovering condition alone, then Grappled", combat: [true], steps: [{ toggle: "hovering" }, ...UP, { toggle: "grappled", as: "then" }], stays: ["up", "then"] },
  { name: "l. Hovering and Flying, Hovering taken off in the air", combat: [false], steps: [{ toggle: "flying" }, { toggle: "hovering" }, { raise: 10, as: "both" }, { toggle: "hovering", as: "one left" }], stays: ["both", "one left"], even: ["both", "one left"], hover: { both: true, "one left": false } },
  { name: "m. the Hovering condition, then Incapacitated, dragged one square", steps: [{ toggle: "hovering" }, { raise: 10 }, { toggle: "incapacitated", as: "then" }, { drag: true, as: "dragged" }], stays: ["then", "dragged"] },
  { name: "m. Hovering and Flying, Flying taken off in the air", combat: [false], steps: [{ toggle: "flying" }, { toggle: "hovering" }, { raise: 10 }, { toggle: "flying", as: "one left" }], stays: ["one left"], even: ["one left"], hover: { "one left": true } },
  // The refused move first: a reason once forced is not asked again for 60 s (MOV-151).
  { name: "n. the Hovering condition, then Prone, dragged one square: given up, then forced, then stood up", steps: [{ toggle: "hovering" }, { raise: 10 }, { toggle: "prone", as: "then" },
    { drag: true, answer: "cancel", as: "given up" }, { drag: true, as: "forced" }, { toggle: "prone" }, { drag: true, as: "stood up" }],
  stays: ["then", "given up", "forced", "stood up"], asked: { "given up": true, forced: true, "stood up": false }, moved: { "given up": { GM: 1, player: 0 }, forced: { GM: 2, player: 1 }, "stood up": { GM: 3, player: 2 } } },
  { name: "n. a Fly Speed and hover by nature, then Prone, dragged one square", effects: [{ changes: [...FLY.changes, ...HOVER.changes] }], steps: [{ raise: 10 }, { toggle: "prone", as: "then" }, { drag: true, as: "dragged" }],
    stays: ["then", "dragged"], moved: { dragged: 1 } },
  { name: "n. the Hovering condition, then Prone, an engine walk of one square", steps: [{ toggle: "hovering" }, { raise: 10 }, { toggle: "prone", as: "then" }, { walk: true, as: "walked" }], stays: ["then", "walked"], moved: { walked: 1 } },
  { name: "n. Hovering at 5 ft, Prone, stood up, dragged one square", combat: [false], steps: [{ toggle: "hovering" }, { raise: 5 }, { toggle: "prone", as: "then" }, { toggle: "prone", as: "stood up" }, { drag: true, as: "dragged" }],
    stays: ["then", "stood up", "dragged"], asked: { dragged: false }, moved: { dragged: 1 } },
  { name: "n. the Hovering condition on the ground, then Prone, dragged one square", steps: [{ toggle: "hovering" }, { toggle: "prone", as: "then" }, { drag: true, as: "crawled" }], ground: ["crawled"], asked: { crawled: false }, moved: { crawled: 1 } }
];

export default {
  name: "the Flying condition keeps a creature in the air — token HUD, GM and player, in and out of combat",
  players: true,

  async run(ctx) {
    const mage = await ctx.token("Magicien");
    const home = await ctx.position(mage);
    const hp0 = await ctx.hp(mage);
    const size = await ctx.gridSize();
    const { data: source } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    for ( const [key, value] of [["altitude", true], ["climbSystem", true], ["autoFall", "combat"]] ) {
      const was = await ctx.engine("setting", { key, value });
      ctx.restore(() => ctx.engine("setting", { key, value: was?.before ?? value }));
    }
    const gm = (code, args={}) => ctx.call("run-script", { code, args, waitMs: 12000 }).then(r => r?.result ?? r);
    /** A case on the GM's client: longer than one call of the connector may last, so started, then asked for. */
    const gmCase = async args => {
      await gm(`globalThis.dasFlyingCase = null; (async () => {${CASE}})().then(r => { globalThis.dasFlyingCase = r; }, err => { globalThis.dasFlyingCase = { error: err.message }; }); return true;`, args);
      for ( let i = 0; i < 60; i++ ) {
        await pause(500);
        const r = await gm("const r = globalThis.dasFlyingCase; if ( r ) delete globalThis.dasFlyingCase; return r ?? { waiting: true };");
        if ( !r?.waiting ) return r;
      }
      return { error: "no answer from the GM's client" };
    };
    const paused = await gm("const was = game.paused; if ( was ) await game.togglePause(false, { broadcast: true }); return { was };");
    if ( paused?.was ) ctx.restore(() => gm("await game.togglePause(true, { broadcast: true }); return true;"));

    /** Back on the ground, no status, no effect of the scenario or the engine's flight; then the case's own effects. */
    const reset = ({ effects=[], exhaustion=0, item=false }={}) => gm(`
      const doc = canvas.tokens.get(args.id).document, actor = doc.actor;
      // Down first: dnd5e takes its own Falling condition off after the move, and a second removal at the same time would throw.
      await doc.move([{ x: args.home.x, y: args.home.y, elevation: args.home.elevation, action: "displace" }], { animate: false, "dnd5e-combat": { altitude: true }, constrainOptions: { ignoreWalls: true } });
      await doc.update({ movementAction: args.mode }, { "dnd5e-combat": { altitude: true } });
      const settled = async () => { await new Promise(r => setTimeout(r, 400)); await actor._falling; };
      await settled();
      for ( const s of ["flying", "hovering", "prone", "incapacitated", "grappled", "falling"] ) if ( actor.statuses.has(s) ) { await actor.toggleStatusEffect(s, { active: false }); await settled(); }
      const mine = actor.effects.filter(e => e.name.endsWith(args.tag) || e.getFlag("dnd5e-combat", "grantedSpeed")).map(e => e.id);
      if ( mine.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", mine);
      const items = actor.items.filter(i => i.name.endsWith(args.tag)).map(i => i.id);
      if ( items.length ) await actor.deleteEmbeddedDocuments("Item", items);
      await doc.update({ movementAction: args.mode }, { "dnd5e-combat": { altitude: true } });
      await actor.update({ "system.attributes.hp.value": args.hp });
      if ( (actor.system.attributes.exhaustion ?? 0) !== args.exhaustion ) await actor.update({ "system.attributes.exhaustion": args.exhaustion });
      if ( args.item ) await actor.createEmbeddedDocuments("Item", [{ name: "Wings " + args.tag, type: "equipment", img: "icons/svg/wing.svg", system: { equipped: true },
        effects: [{ name: "Wings", img: "icons/svg/wing.svg", transfer: true, statuses: ["flying"] }] }]);
      const data = [];
      for ( const e of args.effects ) {
        if ( e !== "fly" ) { data.push({ name: "effect " + args.tag, img: "icons/svg/wing.svg", statuses: e.statuses ?? [], system: { changes: e.changes ?? [] } }); continue; }
        const pack = game.packs.get("dnd5e.spells24"), row = (await pack.getIndex({ fields: ["system.identifier"] })).find(i => i.system?.identifier === "fly");
        const { _id, origin, ...own } = (await pack.getDocument(row._id)).effects.contents[0].toObject();
        data.push({ ...own, name: "Fly " + args.tag, transfer: false, disabled: false });
      }
      if ( data.length ) await actor.createEmbeddedDocuments("ActiveEffect", data);
      return { fly: actor.system.attributes.movement.speeds.fly, hover: actor.system.attributes.movement.hover, elevation: doc._source.elevation };`,
    { id: mage.id, tag: TAG, home, hp: hp0, mode: source.movementAction ?? null, effects, exhaustion, item });
    const endCombat = async () => { if ( ctx.ownCombat ) { await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {}); ctx.ownCombat = null; } };
    ctx.restore(async () => { await endCombat(); await reset(); await pause(3000); await reset(); });

    for ( const combat of [false, true] ) {
      for ( const c of CASES ) for ( const who of ["GM", "player"] ) {
        if ( c.combat && !c.combat.includes(combat) ) continue;
        const label = `${who}, ${combat ? "in" : "out of"} combat — ${c.name}`;
        // A combat of its own for each case: all in one turn, the movement of the turn would run out.
        await endCombat();
        const start = await reset(c).catch(err => ({ error: err.message }));
        if ( !ctx.expect(!start?.error, `${label}: put in place (${start?.error ?? "ok"})`) ) continue;
        if ( combat ) { await ctx.startCombat([mage]); await pause(1000); }
        const since = await ctx.lastMessageId();
        const args = { id: mage.id, size, combat, steps: c.steps, tag: TAG };
        const r = (who === "GM") ? await gmCase(args) : await ctx.asPlayer(CASE, args);
        const said = (await ctx.messagesSince(since)).map(m => String(m.flavor || m.content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 90));
        ctx.log(`${label}: ${JSON.stringify({ start, ...r, chat: said })}`);
        if ( !ctx.expect(!r?.error && r?.stages, `${label}: played (${r?.error ?? "ok"})`) ) continue;
        for ( const [stage, s] of Object.entries(r.stages) ) {
          const down = (s.elevation === home.elevation);
          // Out of combat (automatic fall « in combat ») dnd5e only marks the creature: the GM makes it fall from the icon.
          if ( c.falls?.includes(stage) ) ctx.expect(combat ? down : (s.falling || down), `${label} [${stage}]: falls (${s.elevation} ft, ${s.falling ? "Falling" : "not Falling"})`);
          if ( c.even?.includes(stage) ) ctx.expect(s.fly && (s.fly === s.walk), `${label} [${stage}]: Fly Speed equal to the walking Speed of the moment (${s.fly} / ${s.walk})`);
          if ( c.hover && (stage in c.hover) ) ctx.expect(s.hover === c.hover[stage], `${label} [${stage}]: ${c.hover[stage] ? "hovers" : "does not hover"}`);
          // The GM is never held back: no window, and what a player gives up is done.
          if ( c.asked && (stage in c.asked) ) { const asked = (who === "player") && c.asked[stage]; ctx.expect(s.asked === asked, `${label} [${stage}]: ${asked ? "the window asks first" : "no window"}`); }
          if ( c.moved && (stage in c.moved) ) {
            const squares = c.moved[stage][who] ?? c.moved[stage];
            ctx.expect(Math.round((s.x - home.x) / size) === squares, `${label} [${stage}]: ${squares} square(s) from the start (${(s.x - home.x) / size})`);
          }
          if ( c.ground?.includes(stage) ) ctx.expect(down && !s.falling && s.prone && (s.mode === "crawl"), `${label} [${stage}]: crawls on the ground (${s.elevation} ft, ${s.mode})`);
          if ( c.stays?.includes(stage) ) ctx.expect(!down && !s.falling && (s.hp >= hp0), `${label} [${stage}]: stays in the air (${s.elevation} ft, ${s.falling ? "Falling" : "not Falling"}, ${s.hp} HP)`);
        }
      }
    }
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
