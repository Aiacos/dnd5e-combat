/**
 * The table of the scenarios « a use given up before it is applied costs nothing » (issue #532, owner's decision of 2026-12-30): which
 * uses are played, where each is given up or confirmed, and what is expected of each. The page-side code: tools/lib/spell-cancel-page.mjs.
 */

import { setUp, playerReady } from "./aiacos-review.mjs";
import { setSlots } from "./arcana.mjs";
import { MODULE_ID, pause, PROBE, RESET, LEND, SUMMON, costsOf } from "./spell-cancel-page.mjs";
import { moreCasts } from "./spell-cancel-more.mjs";

const SLOTS = { spell1: 4, spell2: 3, spell3: 3, spell4: 3, spell5: 2, spell7: 1 };
const SPELLS = ["Fog Cloud", "Bless", "Fireball", "Hypnotic Pattern", "Fire Storm", "Fear", "Wall of Fire", "Magic Missile", "Scorching Ray",
  "Hold Person", "Witch Bolt", "Summon Beast", "Misty Step", "Elemental Weapon", "Polymorph", "Call Lightning", "Burning Hands", "Thunderwave"];

/**
 * Plays the table: each cast of `only` (all when empty) on each side of `sides` ("gm", "player"), given up or confirmed as its row says.
 * « Arène des refus », in combat on the Mage des refus's turn, who concentrates on Fog Cloud (an area) or on Bless (effects).
 */
export async function runTable(ctx, { sides=["gm", "player"], only=[], groups=["spells"], verbose=false }={}) {
  const k = await setUp(ctx, ["Mage des refus", "Mannequin des refus", "Clerc des refus", "Guerrier des refus"], { settings: { reactionPrompts: "off", ...(groups.includes("charges") ? { potionHealing: true } : {}) } });
  if ( !k ) return;
  const [mage, dummy, cleric, fighter] = k.tokens;
  const names = { [mage.id]: "Mage", [dummy.id]: "Mannequin", [cleric.id]: "Clerc", [fighter.id]: "Guerrier" };
  const g = k.grid;
  const home = await ctx.position(mage);
  const centre = { x: home.x + (g / 2), y: home.y + (g / 2) };
  const at = (cols, rows=0) => ({ x: centre.x + (cols * g), y: centre.y + (rows * g) });

  await setSlots(ctx, mage, SLOTS);
  const lent = await k.gm(LEND, { token: mage.id, spells: SPELLS, charges: groups.includes("charges") });
  ctx.restore(() => k.gm(`const a = canvas.scene.tokens.get(args.token)?.actor; const ids = args.ids.filter(id => a?.items.get(id));
    if ( ids.length ) await a.deleteEmbeddedDocuments("Item", ids); return true;`, { token: mage.id, ids: Object.values(lent?.items ?? {}) }).catch(() => {}));
  if ( lent?.missing?.length ) ctx.log(`not found in the compendiums: ${lent.missing.join(", ")}`);
  const id = name => lent?.items?.[name] ?? null;
  if ( !ctx.expect(!!id("Fog Cloud") && !!id("Fireball"), "the spells are lent to the Mage") ) return;

  if ( !ctx.expect(await k.fight([mage, dummy]), "combat: the Mage's turn") ) return;
  await pause(1500);
  const base = await k.gm(`const t = canvas.scene.tokens.get(args.token); const c = game.combat.combatants.find(x => x.tokenId === t.id);
    return { budget: c.getFlag("${MODULE_ID}", "turn") ?? null, hp: t.actor.system.attributes.hp.value,
      quantities: Object.fromEntries(t.actor.items.filter(i => Number.isFinite(i.system.quantity) && (i.type !== "spell")).map(i => [i.name, i.system.quantity])),
      regions: canvas.scene.regions.map(r => r.id), tokens: canvas.scene.tokens.map(x => x.id),
      effects: Object.fromEntries(args.watch.map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.name)])) };`,
  { token: mage.id, watch: [mage.id, dummy.id, cleric.id, fighter.id] });
  ctx.log(`turn budget at the start: ${JSON.stringify(base.budget)}`);

  /** The concentration held before each cast: Fog Cloud (an area), Bless (effects on the allies) or a summon (its creature), cast by the GM at no cost. */
  const hold = async old => {
    const keep = id(old);
    const now = await k.gm(RESET, { token: mage.id, keep, regions: base.regions, tokens: base.tokens, effects: null, slots: SLOTS, budget: base.budget, quantities: base.quantities, hp: base.hp });
    if ( !(now?.concentration ?? []).length ) {
      if ( old === "Summon Beast" ) await k.gm(SUMMON, { token: mage.id, item: keep, x: home.x + (3 * g), y: home.y - (2 * g) });
      else if ( old === "Fog Cloud" ) await k.use(mage, keep, null, [], { area: { shape: "circle", ...at(22, -2), radius: 4 * g } }, { settle: false, wait: 2500 });
      else await k.use(mage, keep, null, [cleric, fighter], {}, { settle: true, wait: 2500 });
      await k.gm(RESET, { token: mage.id, keep, regions: base.regions, tokens: base.tokens, effects: null, slots: SLOTS, budget: base.budget, quantities: base.quantities, hp: base.hp });
    }
    return keep;
  };

  // The automatic roll table (#455, world settings): does dnd5e's roll window show? Each cast that depends on it fixes it.
  const attackWindows = { autoRollAttackPlayers: false, autoRollAttackNpc: false };
  const attackAlone = { autoRollAttackPlayers: true, autoRollAttackNpc: true };
  const damageWindows = { damageFlow: "click" };
  const point = at(8);
  const cancelAtPlacement = [{ do: "escape", on: "area placement" }];
  // The place, then « Use anyway » when the engine questions it (range, clear path: asked before the use is paid).
  const placeAndConfirm = [{ do: "click", on: "area placement", at: point }, { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 3000 }];
  const CASTS = [
    { id: "fireball", item: "Fireball", slot: "spell3", kind: "area at a point", told: true, tries: [
      { how: "bar", where: "placement, Escape", steps: cancelAtPlacement },
      { how: "bar", where: "placement, right click", steps: [{ do: "rightclick", on: "area placement" }] },
      { how: "sheet", where: "level window closed", steps: [{ do: "close", on: "level window" }] },
      { how: "sheet", where: "placement, Escape", steps: [{ do: "submit", on: "level window" }, { do: "escape", on: "area placement" }] },
      { how: "bar", where: "CONFIRMED", confirm: { slot: "spell3" }, steps: placeAndConfirm, settle: 9000 }
    ] },
    // An area on the scene is the use applied: the damage window its card opens later, closed without rolling, takes nothing back.
    { id: "fireball-window", item: "Fireball", slot: "spell3", kind: "area at a point, damage window shown", world: damageWindows, tries: [
      { how: "bar", where: "CONFIRMED (placed on nobody, then the card's damage window closed)", confirm: { slot: "spell3" }, settle: 5000,
        steps: [...placeAndConfirm, { do: "card", action: "rollDamage" }, { do: "close", on: "roll window", ms: 6000 }] }
    ] },
    { id: "hands-window", item: "Burning Hands", slot: "spell1", kind: "cone aimed from the caster, damage window shown", world: damageWindows, tries: [
      { how: "bar", where: "CONFIRMED (aimed at nobody, then the card's damage window closed)", confirm: { slot: "spell1" }, settle: 5000,
        steps: [{ do: "click", on: "area placement|aim", at: at(-3) }, { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 3000 },
          { do: "card", action: "rollDamage" }, { do: "close", on: "roll window", ms: 6000 }] },
      { how: "sheet", where: "CONFIRMED (aimed at nobody, then the card's damage window closed)", confirm: { slot: "spell1" }, settle: 5000,
        steps: [{ do: "submit", on: "level window" }, { do: "click", on: "area placement|aim", at: at(-3) }, { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 3000 },
          { do: "card", action: "rollDamage" }, { do: "close", on: "roll window", ms: 6000 }] }
    ] },
    { id: "thunderwave-window", item: "Thunderwave", slot: "spell1", kind: "cube from the caster, damage window shown", world: damageWindows, tries: [
      { how: "bar", where: "CONFIRMED (on nobody, then the card's damage window closed)", confirm: { slot: "spell1" }, settle: 5000,
        steps: [{ do: "click", on: "area placement|aim", at: at(-3), optional: true, ms: 4000 }, { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 3000 },
          { do: "card", action: "rollDamage" }, { do: "close", on: "roll window", ms: 6000 }] }
    ] },
    { id: "wall-window", item: "Wall of Fire", slot: "spell4", kind: "wall aimed by points, concentration, damage window shown", world: damageWindows, tries: [
      { how: "bar", where: "CONFIRMED (two points on nobody, then the card's damage window closed)", confirm: { slot: "spell4", concentration: true }, settle: 5000,
        steps: [{ do: "click", on: "aim", at: at(6, -2) }, { do: "click", on: "aim", at: at(6, 2) }, { do: "enter", on: "aim" },
          { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 3000 }, { do: "card", action: "rollDamage" }, { do: "close", on: "roll window", ms: 6000 }] }
    ] },
    { id: "hypnotic", item: "Hypnotic Pattern", slot: "spell3", kind: "area at a point, concentration", tries: [
      { how: "bar", where: "placement, Escape", steps: cancelAtPlacement },
      { how: "sheet", where: "placement, Escape", steps: [{ do: "submit", on: "level window" }, { do: "escape", on: "area placement" }] },
      { how: "bar", where: "CONFIRMED", confirm: { slot: "spell3", concentration: true }, steps: placeAndConfirm, settle: 9000 }
    ] },
    { id: "hypnotic-bless", item: "Hypnotic Pattern", slot: "spell3", old: "Bless", kind: "area at a point, concentration (Bless held)", tries: [
      { how: "bar", where: "placement, Escape", steps: cancelAtPlacement }
    ] },
    { id: "firestorm", item: "Fire Storm", slot: "spell7", kind: "several areas", tries: [
      { how: "bar", where: "first cube, Escape", steps: cancelAtPlacement },
      // dnd5e keeps the cubes already placed when Escape ends the placement: two cubes apart are refused (AOE-33), the question is
      // answered « Cancel », the placement opens again and Escape there gives the cast up.
      { how: "bar", where: "two cubes apart, question refused, Escape", settle: 4000, steps: [{ do: "click", on: "area placement", at: at(8) }, { do: "click", on: "area placement", at: at(14) },
        { do: "escape", on: "area placement" }, { do: "button", on: "window", label: "Cancel" }, { do: "escape", on: "area placement" }] }
    ] },
    { id: "fear", item: "Fear", slot: "spell3", kind: "cone from the caster, concentration", tries: [
      { how: "bar", where: "aim, Escape", steps: [{ do: "escape", on: "area placement|aim" }] },
      { how: "bar", where: "aim, right click", steps: [{ do: "rightclick", on: "area placement|aim" }] },
      { how: "sheet", where: "level window closed", steps: [{ do: "close", on: "level window" }] },
      { how: "sheet", where: "aim, Escape", steps: [{ do: "submit", on: "level window" }, { do: "escape", on: "area placement|aim" }] }
    ] },
    { id: "wall", item: "Wall of Fire", slot: "spell4", kind: "wall, concentration", tries: [
      { how: "bar", where: "after one point, Escape", steps: [{ do: "click", on: "aim", at: at(6) }, { do: "escape", on: "aim" }] }
    ] },
    { id: "missile", item: "Magic Missile", slot: "spell2", kind: "projectiles", tries: [
      { how: "bar", where: "aim, Escape", steps: [{ do: "escape", on: "aim" }] },
      { how: "bar", where: "after one dart, right click", steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "rightclick", on: "aim" }] },
      { how: "sheet", where: "level window closed", steps: [{ do: "close", on: "level window" }] },
      { how: "sheet", where: "aim, Escape", steps: [{ do: "submit", on: "level window" }, { do: "escape", on: "aim" }] },
      { how: "bar", where: "CONFIRMED", confirm: { slot: "spell2" }, settle: 12000,
        steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id }] }
    ] },
    // Observed only: every dart is chosen, the damage window then belongs to the engine (§556) — what its closing does is noted.
    { id: "missile-window", item: "Magic Missile", slot: "spell2", kind: "projectiles, roll windows shown", world: damageWindows, tries: [
      { how: "bar", where: "every dart chosen, damage window closed (OBSERVED)", observe: true, settle: 6000,
        steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id },
          { do: "escape", on: "roll window", ms: 9000 }] }
    ] },
    { id: "ray", item: "Scorching Ray", slot: "spell2", kind: "projectiles with attack rolls", tries: [
      { how: "bar", where: "after one ray, Escape", steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "escape", on: "aim" }] }
    ] },
    // The first ray is rolled: the spell is cast. The window of a later ray, which the engine chains itself, takes nothing back.
    { id: "ray-windows", item: "Scorching Ray", slot: "spell2", kind: "projectiles with attack rolls, roll windows shown", world: attackWindows, tries: [
      { how: "bar", where: "CONFIRMED (first ray rolled, the window of the second closed)", confirm: { slot: "spell2" }, settle: 5000,
        steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id }, { do: "pick", on: "aim", token: dummy.id },
          { do: "roll", on: "roll window", ms: 9000, after: 2500 }, { do: "close", on: "roll window", ms: 15000 }] }
    ] },
    { id: "bless", item: "Bless", slot: "spell1", kind: "group, concentration", tries: [
      { how: "bar", where: "after one creature, Escape", steps: [{ do: "pick", on: "aim", token: cleric.id }, { do: "escape", on: "aim" }] },
      { how: "sheet", where: "aim, right click", steps: [{ do: "submit", on: "level window" }, { do: "rightclick", on: "aim" }] },
      { how: "bar", where: "CONFIRMED", confirm: { slot: "spell1", concentration: true }, settle: 8000,
        steps: [{ do: "pick", on: "aim", token: cleric.id }, { do: "pick", on: "aim", token: fighter.id }, { do: "enter", on: "aim" }] }
    ] },
    { id: "hold", item: "Hold Person", slot: "spell2", kind: "one target, save, concentration", tries: [
      { how: "bar", where: "aim, Escape", steps: [{ do: "escape", on: "aim" }] },
      { how: "bar", where: "aim, right click", steps: [{ do: "rightclick", on: "aim" }] }
    ] },
    { id: "bolt", item: "Witch Bolt", slot: "spell1", kind: "spell attack, concentration", world: attackWindows, tries: [
      { how: "bar", where: "aim, Escape", steps: [{ do: "escape", on: "aim" }] },
      { how: "bar", where: "attack roll window, right click", steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "rightclick", on: "roll window", at: at(-4, -3) }] },
      { how: "bar", where: "attack roll window closed", steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "close", on: "roll window" }] },
      { how: "sheet", where: "attack roll window closed", steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "submit", on: "level window", optional: true, ms: 3000 }, { do: "close", on: "roll window" }] },
      { how: "bar", where: "CONFIRMED (attack rolled in its window)", confirm: { slot: "spell1", concentration: true }, settle: 9000,
        steps: [{ do: "pick", on: "aim", token: dummy.id }, { do: "roll", on: "roll window" }] }
    ] },
    // The same spell as the bar plays it by default: the attack is rolled at the click on the target, nothing is left to give up.
    { id: "bolt-quick", item: "Witch Bolt", slot: "spell1", kind: "spell attack, concentration, rolls without window", world: attackAlone, tries: [
      { how: "bar", where: "CONFIRMED (target clicked)", confirm: { slot: "spell1", concentration: true }, settle: 9000, steps: [{ do: "pick", on: "aim", token: dummy.id }] }
    ] },
    { id: "summon", item: "Summon Beast", slot: "spell2", kind: "summon, concentration", tries: [
      { how: "bar", where: "form window closed", steps: [{ do: "close", on: "window" }] },
      { how: "bar", where: "placement of the creature, Escape", steps: [{ do: "button", on: "window", label: "Land" }, { do: "escape", on: "token placement", ms: 12000 }] },
      { how: "bar", where: "placement of the creature, right click", steps: [{ do: "button", on: "window", label: "Land" }, { do: "rightclick", on: "token placement", at: at(4, 3), ms: 12000 }] },
      { how: "bar", where: "CONFIRMED (creature placed)", confirm: { slot: "spell2", concentration: true, tokens: 1 }, settle: 12000,
        steps: [{ do: "button", on: "window", label: "Land" }, { do: "click", on: "token placement", at: at(4, 3), ms: 12000 }] }
    ] },
    // The same summon cast again while it is held: the first creature leaves with its concentration, the new one stays.
    { id: "summon-again", item: "Summon Beast", slot: "spell2", old: "Summon Beast", kind: "summon cast again while held", tries: [
      // Known limit, noted and not judged: a recast is not kept apart from the casting it replaces, so giving it up at the placement
      // gives the slot back but the first casting is already ended, as before #532.
      { how: "bar", where: "placement of the creature, Escape (OBSERVED)", observe: true, steps: [{ do: "button", on: "window", label: "Land" }, { do: "escape", on: "token placement", ms: 12000 }] },
      { how: "bar", where: "CONFIRMED (creature placed)", confirm: { slot: "spell2", sameSpell: true, tokens: 0 }, settle: 12000,
        steps: [{ do: "button", on: "window", label: "Land" }, { do: "click", on: "token placement", at: at(4, 3), ms: 12000 }] }
    ] },
    { id: "misty", item: "Misty Step", slot: "spell2", kind: "teleport", tries: [
      { how: "bar", where: "destination, Escape", steps: [{ do: "escape", on: "teleport aim|aim", ms: 12000 }] }
    ] },
    { id: "weapon", item: "Elemental Weapon", slot: "spell3", kind: "enchantment, concentration", tries: [
      { how: "bar", where: "first window closed", steps: [{ do: "close", on: "window" }] },
      { how: "bar", where: "creature aim, Escape", steps: [{ do: "button", on: "window", label: "Choose" }, { do: "escape", on: "aim" }] }
    ] },
    { id: "polymorph", item: "Polymorph", slot: "spell4", kind: "transformation, concentration", tries: [
      { how: "bar", where: "aim, Escape", steps: [{ do: "escape", on: "aim" }] }
    ] },
    { id: "lightning", item: "Call Lightning", slot: "spell3", kind: "storm cloud, concentration", tries: [
      { how: "bar", where: "storm question closed", steps: [{ do: "close", on: "window" }] },
      { how: "bar", where: "cloud placement, Escape", steps: [{ do: "button", on: "window", label: "No|Non|Indoors|Clear" }, { do: "escape", on: "area placement" }] }
    ] },
    { id: "spittle", item: "Blinding Spittle", kind: "monster feature with an area (recharge)", told: true, tries: [
      { how: "bar", where: "placement, Escape", steps: cancelAtPlacement },
      { how: "sheet", where: "placement, Escape", steps: [{ do: "escape", on: "area placement" }] },
      { how: "bar", where: "CONFIRMED", confirm: { uses: true }, steps: placeAndConfirm, settle: 9000 }
    ] },
    { id: "wand", item: "Wand of Fireballs", kind: "spell from an item (charges)", tries: [
      { how: "bar", where: "placement, Escape", steps: cancelAtPlacement },
      { how: "sheet", where: "placement, Escape", steps: cancelAtPlacement },
      { how: "bar", where: "CONFIRMED", confirm: { uses: true }, steps: placeAndConfirm, settle: 9000 }
    ] },
    ...moreCasts({ at, dummy, placeAndConfirm, attackWindows, attackAlone, damageWindows })
  ];

  /**
   * The pile of the group "stack": the Guerrier flies 10 ft above the Mannequin, on its square — two creatures on one spot, which the
   * dynamic stack unfolds under a resting pointer. Put back for the other casts and at the end.
   */
  const piled = { on: false, from: null };
  const pileUp = async wanted => {
    if ( piled.on === !!wanted ) return;
    if ( wanted ) {
      const to = await ctx.position(dummy);
      piled.from = await k.gm(`const t = canvas.scene.tokens.get(args.id); const from = { x: t.x, y: t.y, elevation: t.elevation };
        await t.update({ x: args.x, y: args.y, elevation: from.elevation + 10 }, { animate: false, teleport: true }); return from;`, { id: fighter.id, x: to.x, y: to.y });
    } else if ( piled.from ) {
      await k.gm(`await canvas.scene.tokens.get(args.id)?.update(args.from, { animate: false, teleport: true }); return true;`, { id: fighter.id, from: piled.from });
    }
    piled.on = !!wanted;
    await pause(800);
  };
  ctx.restore(() => pileUp(false).catch(err => ctx.log(`pile not undone: ${err.message}`)));

  /** GM side: the probe is launched, then its result is read call after call (one connector call lasts 30 seconds at most). */
  const launched = async args => {
    await k.gm(`globalThis.__dasProbe = { done: false };
      (async () => { ${PROBE} })().then(result => { globalThis.__dasProbe = { done: true, result }; },
        err => { globalThis.__dasProbe = { done: true, result: { error: String(err?.message ?? err).slice(0, 200) } }; });
      return true;`, args);
    for ( const stop = Date.now() + 90000; Date.now() < stop; await pause(1500) ) {
      const state = await k.gm("return globalThis.__dasProbe ?? null;").catch(() => null);
      if ( state?.done ) return state.result;
    }
    return { error: "the probe did not come back in 90 seconds" };
  };

  /**
   * What a player's client needs to get as far as the GM's does: the game running (a paused game refuses a player's teleportation
   * outright) and the creatures of Summon Beast already in the world, owned by the players (a player may not import an actor).
   */
  const forPlayers = async () => {
    const made = await k.gm(`const made = { paused: game.paused, actors: [] };
      if ( game.paused ) await game.togglePause(false, { broadcast: true });
      const item = canvas.scene.tokens.get(args.token).actor.items.get(args.item);
      const summon = item?.system.activities.find(a => a.type === "summon");
      const known = new Set(game.actors.map(a => a.id));
      for ( const profile of summon?.profiles ?? [] ) {
        const actor = profile.uuid ? await CONFIG.Actor.documentClass.fetchExisting(profile.uuid).catch(() => null) : null;
        if ( !actor || actor.pack ) continue;
        if ( !known.has(actor.id) ) made.actors.push(actor.id);
        if ( actor.ownership.default !== CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER ) await actor.update({ "ownership.default": CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
      }
      return made;`, { token: mage.id, item: id("Summon Beast") });
    ctx.log(`for the player's client: game ${made?.paused ? "unpaused" : "already running"}, ${made?.actors?.length ?? 0} summon creature(s) imported`);
    ctx.restore(() => k.gm(`if ( args.paused && !game.paused ) await game.togglePause(true, { broadcast: true });
      const gone = args.actors.filter(id => game.actors.has(id));
      if ( gone.length ) await Actor.deleteDocuments(gone);
      return true;`, made ?? { paused: false, actors: [] }).catch(err => ctx.log(`restore for the player's client: ${err.message}`)));
  };

  const table = [];
  const play = async (side, cast, attempt) => {
    const old = cast.old ?? "Fog Cloud";
    await pileUp(cast.pile);
    await hold(old);
    const world = {};
    for ( const [key, value] of Object.entries(cast.world ?? {}) ) world[key] = (await ctx.engine("setting", { key, value })).before;
    if ( cast.world ) await pause(400);   // the player's client hears the world settings
    const args = { scene: k.sceneId, token: mage.id, item: id(cast.item), how: attempt.how, slot: (attempt.how === "bar") ? (cast.slot ?? null) : null,
      steps: attempt.steps, watch: [mage.id, dummy.id, cleric.id, fighter.id], settings: cast.settings ?? {}, settle: attempt.settle ?? 3000, panDx: 5 * g };
    const run = (side === "gm") ? launched(args) : ctx.asPlayer(PROBE, args);
    const r = await run.catch(err => ({ error: String(err?.message ?? err).slice(0, 200) }));
    for ( const [key, value] of Object.entries(world) ) await ctx.engine("setting", { key, value }).catch(err => ctx.log(`setting ${key} not put back: ${err?.message ?? err}`));
    const label = `${side === "gm" ? "GM" : "player"} · ${cast.item} (${cast.kind}) · ${attempt.how} · ${attempt.where}`;
    if ( !r || r.error ) { ctx.expect(false, `${label}: ${r?.error ?? "no answer"}`); table.push({ side, cast: cast.id, label, error: r?.error ?? "no answer" }); return; }
    const costs = costsOf(r.before, r.after, { names });
    const row = { side, cast: cast.id, label, seen: r.seen, costs, left: r.left, returned: r.returned ?? "pending", notes: r.notes ?? [] };
    table.push(row);
    ctx.log(`${label}\n        opened: ${r.seen.join(" → ") || "nothing"}${r.left ? ` · left open: ${r.left}` : ""} · use() ${row.returned} · ${Math.round((r.ms ?? 0) / 1000)} s${r.areas?.length ? ` · area(s): ${r.areas.join(", ")}` : ""}${r.notes?.length ? ` · ${r.notes.join(" · ")}` : ""}\n        cost: ${costs.join("; ") || "nothing"}`);
    if ( r.neighbourPicker ) ctx.log(`        ⚠ a third-party animation left a destination picker of its own armed after this cast (the next click on the scene would have moved the caster): skipped by the scenario`);
    const failed = r.stalled || (!attempt.confirm && !attempt.observe && costs.length);
    const stray = costs.filter(line => /the caster moved/.test(line) || (!/attack/.test(cast.kind) && /struckWith/.test(line)));
    // The console of the cast under a row that fails, is only observed, or whose click did something else.
    if ( (failed || attempt.observe || verbose || (attempt.confirm && stray.length)) && (r.said?.length || r.notes?.length) ) ctx.log(`        notes: ${(r.notes ?? []).join(" | ") || "none"}\n        console:\n${(r.said ?? []).map(line => `          ${line}`).join("\n")}`);
    if ( attempt.observe ) return;
    if ( r.stalled ) { ctx.expect(false, `${label}: the step « ${r.stalled} » found nothing open (${r.seen.at(-1)})`); return; }
    // The dynamic stack: unfolded in an aim (a creature of the pile is what is aimed at), never while an area or a creature is placed.
    if ( "pile" in attempt ) ctx.expect(!!r.pile === attempt.pile, `${label}: ${attempt.pile ? "the pile unfolds under the resting pointer" : "no pile unfolds while something is being placed"} (${r.pile ? r.pile.join(", ") : "none"})`);
    if ( cast.told && (r.told !== undefined) ) ctx.expect(/nothing is spent|rien n.est dépensé/i.test(r.told ?? ""), `${label}: while the area waits for its place, the user is told nothing is spent yet (${r.told ?? "nothing said"})`);
    if ( !attempt.confirm ) return void ctx.expect(!costs.length, `${label}: given up, nothing spent, nothing ended (${costs.join("; ") || "nothing"})`);
    // A confirmed cast: paid once, and the former concentration ends only for a new concentration spell.
    const c = attempt.confirm;
    const slotPaid = !c.slot || ((r.before.slots[c.slot] - r.after.slots[c.slot]) === 1);
    const otherSlots = Object.keys(r.before.slots).every(s => (s === c.slot) || (r.before.slots[s] === r.after.slots[s]));
    const usesPaid = c.uses ? (JSON.stringify(r.before.uses) !== JSON.stringify(r.after.uses)) : (JSON.stringify(r.before.uses) === JSON.stringify(r.after.uses));
    // One arrow, one potion, one scroll: exactly one, and nothing else of what the creature carries.
    const counted = Object.keys(r.before.quantities ?? {}).filter(name => r.before.quantities[name] !== r.after.quantities?.[name]);
    const quantityPaid = c.quantity
      ? ((counted.length === 1) && counted[0].includes(c.quantity) && ((r.before.quantities[counted[0]] - r.after.quantities[counted[0]]) === 1))
      : !counted.length;
    const usage = (r.after.cards.length - r.after.cards.filter(x => r.before.cards.includes(x)).length) >= 1;
    const oldEnded = !r.after.concentration.some(name => name.includes(old));
    ctx.expect(slotPaid && otherSlots && usesPaid && quantityPaid && usage, `${label}: paid once (${costs.join("; ") || "nothing"})`);
    if ( c.sameSpell ) ctx.expect(r.after.concentration.length === 1, `${label}: one concentration on ${old}, the new one (now: ${r.after.concentration.join(", ") || "none"})`);
    else ctx.expect(oldEnded === !!c.concentration, `${label}: the concentration on ${old} ${c.concentration ? "ends with the new spell" : "is kept"} (now: ${r.after.concentration.join(", ") || "none"})`);
    // A summon: its creature is there and stays once the old concentration has ended (one more token; as many when it replaces the old one's).
    if ( "tokens" in c ) ctx.expect((r.after.tokens - r.before.tokens) === c.tokens, `${label}: the summoned creature is on the scene and stays (tokens ${r.before.tokens} → ${r.after.tokens})`);
    const spend = c.spend ?? "action";
    ctx.expect((r.after.budget?.[spend] ?? 0) < (r.before.budget?.[spend] ?? 1), `${label}: the ${spend === "bonus" ? "Bonus Action" : "Action"} is spent (${JSON.stringify(r.before.budget?.[spend])} → ${JSON.stringify(r.after.budget?.[spend])})`);
    // The click that places or aims does nothing else: the caster has not walked, and no attack of its own left with it.
    ctx.expect(!stray.length, `${label}: the click does nothing else (${stray.join("; ") || "no move, no stray attack"})`);
  };

  for ( const side of sides ) {
    if ( (side === "player") && !(await playerReady(ctx, k.sceneId, mage)) ) continue;
    if ( side === "player" ) await forPlayers();
    ctx.log(`=== ${side === "gm" ? "On the GM's client" : "On the player's client"}`);
    for ( const cast of CASTS ) {
      if ( only.length ? !only.includes(cast.id) : !groups.includes(cast.group ?? "spells") ) continue;
      if ( !id(cast.item) ) { ctx.log(`${cast.item}: not in this world's compendiums, skipped`); continue; }
      for ( const attempt of cast.tries ) await play(side, cast, attempt);
    }
  }
  await hold("Fog Cloud").catch(() => {});
  const bad = table.filter(r => r.error || (r.costs?.length && !/CONFIRMED|OBSERVED/.test(r.label)));
  ctx.log(`=== ${table.length} casts played, ${bad.length} given up that cost something or failed to play`);
  // The token preview of a summon whose image is a wildcard path (« wolf-*.webp »): the core cannot load it and says so in the
  // console, with or without the engine (also seen on the engine before #532). Every other error counts.
  const errors = (await ctx.clientErrors()).filter(e => !/Invalid Asset .*\*\.webp/.test(String(e.message ?? e.text ?? "")));
  ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
}
