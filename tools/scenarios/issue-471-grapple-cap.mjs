/**
 * #471 (Aiacos): a monster's attack that grapples "from one of N" limbs holds at most N creatures at once. Replays the reporter's run on the
 * official creatures, on a temporary scene: a Giant Crab (two claws), a Roper (six tentacles), a Bugbear Warrior (its Grab names no
 * limb), eight Berserkers as victims (no reaction of their own).
 *  1. Giant Crab: two hits, two creatures Grappled; hitting again a creature it already holds changes nothing and tells the GM nothing.
 *  2. The third creature is hit: it takes the damage, it is not Grappled, no "Grappling" mark is added, and the GM gets one alert that
 *     names it and the two creatures held.
 *  3. The GM forces it: « GM correction » on the same attack, without damage, places the Grappled condition of the claw.
 *  4. One creature escapes: the next hit on the third one grapples it, no alert.
 *  5. A held creature is dead: its claw is free, the next hit grapples.
 *  6. Another count, the Roper: six creatures held, no alert; the seventh is not, one alert.
 *  7. Contrary: the Bugbear Warrior's Grab writes no number, three creatures are held, no alert.
 * Fixed for the run: `gmAlerts` on. Put back: that setting, the viewed scene, the temporary scene and actors.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const G = 100;
const VICTIMS = 8;

/** The temporary scene, bright and empty, with its unlinked creatures. */
const BUILD = `
  const scene = await Scene.implementation.create({ name: "DAS test - grapple cap", width: 3000, height: 2000, padding: 0,
    grid: { size: ${G}, distance: 5, units: "ft" }, tokenVision: false, environment: { globalLight: { enabled: true } } });
  // Viewed before the tokens are made: a token takes the level of the scene on screen.
  const viewed = canvas.scene?.id ?? null;
  await scene.view();
  for ( let i = 0; (i < 60) && !(canvas.ready && (canvas.scene === scene)); i++ ) await new Promise(r => setTimeout(r, 200));
  const actors = {}, tokens = {};
  for ( const [name, { id, spots, disposition }] of Object.entries(args.cast) ) {
    let source = null;
    for ( const pack of ["dnd-monster-manual.actors", "dnd5e.actors24"] ) source ??= await fromUuid("Compendium." + pack + ".Actor." + id).catch(() => null);
    if ( !source ) continue;
    const data = game.actors.fromCompendium(source);
    data.name = "DAS 471 " + name;
    const actor = await Actor.implementation.create(data);
    actors[name] = actor.id;
    for ( const [i, [x, y]] of spots.entries() ) {
      const label = (spots.length > 1) ? name + " " + (i + 1) : name;
      const doc = await actor.getTokenDocument({ x: x * ${G}, y: y * ${G}, name: label, actorLink: false, disposition });
      const [token] = await scene.createEmbeddedDocuments("Token", [doc.toObject()]);
      tokens[label] = token.id;
    }
  }
  return { scene: scene.id, viewed, actors, tokens };`;

const CLEAN = `
  await game.scenes.get(args.viewed)?.view();
  await game.scenes.get(args.scene)?.delete();
  const ids = args.actors.filter(id => game.actors.has(id));
  if ( ids.length ) await Actor.implementation.deleteDocuments(ids);
  return true;`;

/** Who is Grappled and by which item, the marks of the grappler, the Hit Points; the GM alerts posted since the message count given. */
const READ = `
  const own = canvas.scene.tokens.get(args.grappler).actor;
  const held = {}, hp = {};
  for ( const t of canvas.scene.tokens ) {
    hp[t.name] = t.actor.system.attributes.hp.value;
    if ( t.actor.effects.some(e => !e.disabled && e.statuses.has("grappled")) ) held[t.name] = t.actor.effects.filter(e => e.statuses.has("grappled"))
      .every(e => String(e.system?.origin?.activity ?? e.origin).startsWith(own.uuid + ".Item." + args.item));
  }
  return { held, hp, marks: own.effects.filter(e => e.getFlag("${MODULE_ID}", "grappling")).length,
    alerts: game.messages.contents.slice(args.since).map(m => m.getFlag("${MODULE_ID}", "gmAlert")?.text).filter(Boolean), count: game.messages.size };`;

const FORCE = `
  const token = canvas.scene.tokens.get(args.grappler);
  const activity = token.actor.items.get(args.item).system.activities.find(a => a.type === "attack");
  const r = await game.modules.get("${MODULE_ID}").api.correction.apply({ activity: activity.uuid, targets: [canvas.scene.tokens.get(args.target).uuid],
    attack: "hit", damage: "none", effects: true, consume: false });
  return { ok: r?.ok ?? null };`;

const RELEASE = `
  const actor = canvas.scene.tokens.get(args.target).actor;
  const ids = actor.effects.filter(e => e.statuses.has("grappled")).map(e => e.id);
  if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  return ids.length;`;

export default {
  name: "a monster's grapple \"from one of N\" limbs holds N creatures at most (#471)",

  async run(ctx) {
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 25000 }))?.result ?? null;
    const { before: alertsBefore } = (await ctx.engine("setting", { key: "gmAlerts", value: true })) ?? {};
    if ( alertsBefore !== undefined ) ctx.restore(() => ctx.engine("setting", { key: "gmAlerts", value: alertsBefore }).catch(() => {}));

    // The crab at (10, 10): victims 1 to 3 against it. The Roper reaches 60 ft. The bugbear at (12, 10) reaches 10 ft: victims 1 to 3 too.
    const spots = [[9, 9], [10, 9], [11, 9], [6, 14], [8, 14], [10, 14], [12, 14], [14, 14]].slice(0, VICTIMS);
    const built = await gm(BUILD, { cast: {
      Crab: { id: "mmGiantCrab00000", spots: [[10, 10]], disposition: -1 },
      Roper: { id: "mmRoper000000000", spots: [[9, 17]], disposition: -1 },
      Bugbear: { id: "mmBugbearWarrior", spots: [[10, 7]], disposition: -1 },
      Victim: { id: "mmBerserker00000", spots, disposition: 1 }
    } });
    if ( !built?.scene ) { ctx.expect(false, "the temporary scene is built"); return; }
    ctx.restore(() => gm(CLEAN, { scene: built.scene, viewed: built.viewed, actors: Object.values(built.actors) }));
    if ( ["Crab", "Roper", "Bugbear", "Victim 1"].some(n => !built.tokens[n]) ) { ctx.log("a creature is missing from the compendiums: not applicable"); return; }
    await pause(1500);
    const victim = n => built.tokens[`Victim ${n}`];

    let since = 0;
    const read = async (grappler, item) => {
      const s = await gm(READ, { grappler, item, since });
      since = s.count;
      return s;
    };
    /** One attack that hits (19 on the d20: a hit, not a Critical Hit), then what is left behind. */
    const strike = async (grappler, item, target) => {
      const before = await read(grappler, item);
      await ctx.engine("rigD20", { face: 19, count: 1 });
      const used = await ctx.use({ tokenId: grappler, itemId: item, activityType: "attack", targetTokenIds: [target], consume: false });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(err => { ctx.log(err.message); return null; });
      await pause(1200);
      return { hit: r?.targets?.[0]?.hit === true, before, ...(await read(grappler, item)) };
    };
    const names = s => Object.keys(s.held).sort().join(", ") || "nobody";
    const holds = (s, ...ns) => names(s) === ns.map(n => `Victim ${n}`).sort().join(", ");

    // --- Giant Crab, two claws -------------------------------------------------------------------------------------------
    const crab = built.tokens.Crab, CLAW = "mmClaw0000000000";
    let s = await strike(crab, CLAW, victim(1));
    if ( !ctx.expect(s.hit && holds(s, 1), `Giant Crab: the first hit grapples (hit ${s.hit}; held: ${names(s)})`) ) return;
    s = await strike(crab, CLAW, victim(2));
    ctx.expect(s.hit && holds(s, 1, 2) && (s.marks === 2) && !s.alerts.length, `the second hit grapples too (held: ${names(s)}; marks ${s.marks}; alerts ${s.alerts.length})`);
    s = await strike(crab, CLAW, victim(1));
    ctx.expect(s.hit && holds(s, 1, 2) && !s.alerts.length, `a creature already held, hit again: still held, nothing told (held: ${names(s)}; alerts ${s.alerts.length})`);
    s = await strike(crab, CLAW, victim(3));
    ctx.expect(s.hit && (s.hp["Victim 3"] < s.before.hp["Victim 3"]), `the third creature takes the damage (${s.before.hp["Victim 3"]} → ${s.hp["Victim 3"]} HP)`);
    ctx.expect(holds(s, 1, 2) && (s.marks === 2), `it is not Grappled: both claws are taken (held: ${names(s)}; marks ${s.marks})`);
    ctx.expect((s.alerts.length === 1) && [1, 2, 3].every(n => s.alerts[0].includes(`Victim ${n}`)), `the GM is told once, with the three names (${JSON.stringify(s.alerts)})`);

    // --- The GM forces it ------------------------------------------------------------------------------------------------
    const forced = await gm(FORCE, { grappler: crab, item: CLAW, target: victim(3) });
    await pause(1200);
    s = await read(crab, CLAW);
    ctx.expect(forced?.ok && holds(s, 1, 2, 3) && s.held["Victim 3"] && (s.marks === 3), `GM correction places the claw's Grappled anyway (held: ${names(s)}; marks ${s.marks})`);
    s = await strike(crab, CLAW, victim(3));
    ctx.expect(s.hit && holds(s, 1, 2, 3) && !s.alerts.length, `the forced hold, hit again: still held, nothing told (held: ${names(s)}; alerts ${s.alerts.length})`);
    await gm(RELEASE, { target: victim(3) });
    await pause(1000);

    // --- A claw is freed -------------------------------------------------------------------------------------------------
    await ctx.engine("rigD20", { face: 20, count: 1 });
    await ctx.engine("actionEnd", { tokenId: victim(1) });
    await pause(1500);
    s = await read(crab, CLAW);
    ctx.expect(holds(s, 2) && (s.marks === 1), `Victim 1 escapes (held: ${names(s)}; marks ${s.marks})`);
    s = await strike(crab, CLAW, victim(3));
    ctx.expect(s.hit && holds(s, 2, 3) && !s.alerts.length, `the freed claw grapples the third creature (held: ${names(s)}; alerts ${s.alerts.length})`);
    await gm(`await canvas.scene.tokens.get(args.t).actor.toggleStatusEffect("dead", { active: true }); return true;`, { t: victim(2) });
    await pause(1000);
    s = await strike(crab, CLAW, victim(1));
    ctx.expect(s.hit && !!s.held["Victim 1"] && !!s.held["Victim 3"] && !s.alerts.length, `a dead creature takes up no claw (held: ${names(s)}; alerts ${s.alerts.length})`);
    await gm(`await canvas.scene.tokens.get(args.t).actor.toggleStatusEffect("dead", { active: false }); return true;`, { t: victim(2) });
    for ( const n of [1, 2, 3] ) await gm(RELEASE, { target: victim(n) });
    await pause(1000);

    // --- Roper, six tentacles --------------------------------------------------------------------------------------------
    const roper = built.tokens.Roper, TENTACLE = "mmTentacle000000";
    let told = 0;
    for ( const n of [1, 2, 3, 4, 5, 6] ) { s = await strike(roper, TENTACLE, victim(n)); told += s.alerts.length; }
    ctx.expect(holds(s, 1, 2, 3, 4, 5, 6) && !told, `Roper: six creatures held, nothing told (held: ${names(s)}; alerts ${told})`);
    s = await strike(roper, TENTACLE, victim(7));
    ctx.expect(s.hit && holds(s, 1, 2, 3, 4, 5, 6) && (s.alerts.length === 1), `the seventh is hit and not Grappled, the GM is told (held: ${names(s)}; alerts ${s.alerts.length})`);
    for ( let n = 1; n <= VICTIMS; n++ ) await gm(RELEASE, { target: victim(n) });
    await pause(1000);

    // --- Contrary: no number in the text ---------------------------------------------------------------------------------
    const bugbear = built.tokens.Bugbear, GRAB = "mmGrab0000000000";
    told = 0;
    for ( const n of [1, 2, 3] ) { s = await strike(bugbear, GRAB, victim(n)); told += s.alerts.length; }
    ctx.expect(holds(s, 1, 2, 3) && !told, `Bugbear Warrior: its Grab names no limb, three creatures held as before (held: ${names(s)}; alerts ${told})`);
  }
};
