/**
 * The table of the scenarios « a cost paid in Hit Points is taken only once the use is applied » (`hpCost`, #532, TRN-169…171): each
 * row uses a spell that costs 3 Hit Points, gives it up or confirms it with real pointer and key events (tools/lib/spell-cancel-page.mjs),
 * then reads what is left on the sheet and in the chat. The same rows run on the GM's client and on a player's.
 *
 * Arena « Arène des refus »: the Mage des refus casts, the Mannequin des refus is aimed at. The cost is laid by a world override on
 * spells lent to the Mage; `bolt` replaces the lent Fire Bolt by an item the caller made (a creation of another module).
 */
import { setUp, playerReady } from "./aiacos-review.mjs";
import { setSlots } from "./arcana.mjs";
import { PROBE, RESET, LEND, costsOf, pause } from "./spell-cancel-page.mjs";

export const COST = 3;
const SLOTS = { spell1: 4, spell2: 3 };
const COSTLY = { "fire-bolt": "necrotic", "misty-step": null, "summon-beast": null, "sacred-flame": null, "burning-hands": null, "witch-bolt": null, "cure-wounds": null };

/** What the use left behind, read on the GM's client. */
const STATE = String.raw`
const t = canvas.scene.tokens.get(args.token), a = t.actor, hp = a.system.attributes.hp;
// The cards of before the row, by id: a card taken as a landmark may be erased since.
if ( args.mark ) globalThis.__dasCards = new Set(game.messages.map(m => m.id));
const recent = game.messages.contents.filter(m => !globalThis.__dasCards.has(m.id));
const text = m => (m.type + ": " + (m.flavor || m.content || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()).slice(0, 90);
return { hp: hp.value, temp: hp.temp ?? 0, statuses: [...a.statuses].sort(), effects: a.effects.map(e => e.name).sort(),
  concentration: [...(a.concentration?.effects ?? [])].map(e => e.name).sort(),
  death: a.system.attributes.death ? [a.system.attributes.death.success, a.system.attributes.death.failure].join("/") : null,
  defeated: !!game.combat?.combatants.find(c => c.tokenId === t.id)?.defeated,
  costCards: recent.filter(m => m.flags?.["dnd5e-combat"]?.hpCost).length,
  useCards: recent.filter(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === args.item)).length,
  healed: recent.flatMap(m => m.rolls ?? []).filter(r => r.options?.type === "healing").reduce((n, r) => n + r.total, 0),
  others: recent.filter(m => !m.flags?.["dnd5e-combat"]?.hpCost && (m.type !== "usage")).map(text) };`;

/** The Mage as each row finds it: Hit Points, temporary ones, resistances, death saves, effects, the cost card's latency removed. */
const TIDY = String.raw`
const t = canvas.scene.tokens.get(args.token), a = t.actor;
if ( globalThis.__dasToMessage ) { Roll.prototype.toMessage = globalThis.__dasToMessage; delete globalThis.__dasToMessage; }
CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random;
const extra = a.effects.filter(e => !args.effects.includes(e.name)).map(e => e.id);
if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
const update = { "system.attributes.hp.value": args.hp, "system.attributes.hp.temp": args.temp || null, "system.traits.dr.value": args.dr };
if ( a.system.attributes.death ) Object.assign(update, { "system.attributes.death.success": 0, "system.attributes.death.failure": 0 });
await a.update(update);
const c = game.combat?.combatants.find(x => x.tokenId === t.id);
if ( c?.defeated ) await c.update({ defeated: false });
return true;`;

/** The cost card comes `ms` late, on the client that pays: the payment is still in flight when the user acts. */
const LATE = String.raw`
if ( !globalThis.__dasToMessage ) {
  const orig = Roll.prototype.toMessage;
  globalThis.__dasToMessage = orig;
  Roll.prototype.toMessage = async function(data, options) {
    if ( data?.flags?.["dnd5e-combat"]?.hpCost ) await new Promise(r => setTimeout(r, args.ms));
    return orig.call(this, data, options);
  };
}
return true;`;

/** A slow link: every write of this client leaves `ms` late (0: the link as it was). The same code on either client. */
const LINK = String.raw`
const backend = CONFIG.DatabaseBackend;
if ( globalThis.__dasSlow ) { for ( const m of ["update", "delete"] ) delete backend[m]; delete globalThis.__dasSlow; }
if ( !args.ms ) return true;
globalThis.__dasSlow = true;
for ( const m of ["update", "delete"] ) {
  const orig = backend[m];
  backend[m] = async function(...a) { await new Promise(r => setTimeout(r, args.ms)); return orig.apply(this, a); };
}
return true;`;

/**
 * @param {object} ctx
 * @param {object} [options]
 * @param {("gm"|"player")[]} [options.sides]
 * @param {(k: object, mage: object) => Promise<string|null>} [options.bolt]   Makes the attack spell that costs Hit Points; its item id.
 * @param {string[]} [options.only]   The ids of the rows to play (all of them otherwise).
 * @param {string} [options.boltName]
 */
export async function runHpCost(ctx, { sides=["gm"], bolt=null, boltName="Fire Bolt", only=[] }={}) {
  // The level the client runs at, read before anything is written: `hpCost` belongs to Full, below it no use costs Hit Points.
  const level = (await ctx.call("run-script", { waitMs: 8000, code: `return game.modules.get("dnd5e-combat").api.level();` }))?.result ?? "full";
  const cost = ["full", "cinematic"].includes(level) ? COST : 0;
  const k = await setUp(ctx, ["Mage des refus", "Mannequin des refus"], { settings: { automationLevel: level, reactionPrompts: "off", autoRollAttackPlayers: false, autoRollAttackNpc: false, damageFlow: "auto" } });
  if ( !k ) return;
  ctx.log(`automation level: ${level} — a use of the table costs ${cost} Hit Points`);
  const [mage, dummy] = k.tokens;
  const g = k.grid, home = await ctx.position(mage);
  const at = (c, r=0) => ({ x: home.x + (g / 2) + (c * g), y: home.y + (g / 2) + (r * g) });

  await setSlots(ctx, mage, SLOTS);
  const lent = await k.gm(LEND, { token: mage.id, spells: ["Blur", "Fire Bolt", "Misty Step", "Summon Beast", "Sacred Flame", "Burning Hands", "Witch Bolt", "Cure Wounds"], charges: false });
  ctx.restore(() => k.gm(`const a = canvas.scene.tokens.get(args.token)?.actor; const ids = args.ids.filter(id => a?.items.get(id));
    if ( ids.length ) await a.deleteEmbeddedDocuments("Item", ids); return true;`, { token: mage.id, ids: Object.values(lent?.items ?? {}) }).catch(() => {}));
  if ( !lent?.items?.["Fire Bolt"] ) return void ctx.log("no Player's Handbook spells in this world: not applicable");
  const items = { ...lent.items };
  for ( const [identifier, damageType] of Object.entries(COSTLY) ) {
    const { before } = await ctx.engine("overrideContent", { identifier, entry: null });
    ctx.restore(() => ctx.engine("overrideContent", { identifier, entry: before }).catch(() => {}));
    await ctx.engine("overrideContent", { identifier, entry: { ...(before ?? {}), hpCost: { formula: String(COST), ...(damageType ? { damageType } : {}) } } });
  }
  if ( bolt ) items["Fire Bolt"] = await bolt(k, mage);
  if ( !ctx.expect(!!items["Fire Bolt"], `the Mage holds ${boltName}, which costs ${COST} Hit Points`) ) return;

  // What a player's client needs: the game running, and the creatures of Summon Beast in the world, owned by the players.
  const made = await k.gm(`const made = { paused: game.paused, actors: [] };
    if ( game.paused ) await game.togglePause(false, { broadcast: true });
    const known = new Set(game.actors.map(a => a.id));
    const summon = canvas.scene.tokens.get(args.token).actor.items.get(args.item)?.system.activities.find(a => a.type === "summon");
    for ( const profile of args.player ? (summon?.profiles ?? []) : [] ) {
      const actor = profile.uuid ? await CONFIG.Actor.documentClass.fetchExisting(profile.uuid).catch(() => null) : null;
      if ( !actor || actor.pack ) continue;
      if ( !known.has(actor.id) ) made.actors.push(actor.id);
      if ( actor.ownership.default !== CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER ) await actor.update({ "ownership.default": CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
    }
    return made;`, { token: mage.id, item: items["Summon Beast"] ?? null, player: sides.includes("player") });
  ctx.restore(() => k.gm(`if ( args.paused && !game.paused ) await game.togglePause(true, { broadcast: true });
    const gone = args.actors.filter(id => game.actors.has(id));
    if ( gone.length ) await Actor.deleteDocuments(gone);
    return true;`, made ?? { paused: false, actors: [] }).catch(() => {}));

  if ( !ctx.expect(await k.fight([mage, dummy]), "combat: the Mage's turn") ) return;
  await pause(1500);
  const base = await k.gm(`const t = canvas.scene.tokens.get(args.token); const c = game.combat.combatants.find(x => x.tokenId === t.id); const a = t.actor;
    return { budget: c.getFlag("dnd5e-combat", "turn") ?? null, hp: a.system.attributes.hp.value, temp: a.system.attributes.hp.temp ?? 0,
      regions: canvas.scene.regions.map(r => r.id), tokens: canvas.scene.tokens.map(x => x.id), effects: a.effects.map(e => e.name), dr: [...(a._source.system.traits?.dr?.value ?? [])] };`, { token: mage.id });
  // The Mage resists Necrotic damage on its own sheet: taken off, so that the rows « Resistance » are the only ones reduced.
  const plain = base.dr.filter(t => t !== "necrotic");
  const dummyHp = await ctx.hp(dummy);
  const tidy = (dr=plain) => k.gm(TIDY, { token: mage.id, effects: base.effects, hp: base.hp, temp: base.temp, dr });
  const reset = (hp, keep=null) => k.gm(RESET, { token: mage.id, keep, regions: base.regions, tokens: base.tokens, effects: null, slots: SLOTS, budget: base.budget, hp });
  ctx.restore(async () => { await tidy(base.dr).catch(() => {}); await ctx.setHp(dummy, dummyHp).catch(() => {}); });

  const write = update => k.gm(`await canvas.scene.tokens.get(args.token).actor.update(args.update); return true;`, { token: mage.id, update });
  // Enough dice for the attack, its damage and the save the cost asks for: a rig used up by the damage leaves that save to chance.
  const rigAll = face => k.rig(...Array(10).fill(face));
  const holdBlur = async face => {
    const used = await k.use(mage, items.Blur);
    if ( face ) await rigAll(face);
    return used?.error ?? null;
  };
  const roll = "roll window", target = { do: "pick", on: "aim", token: dummy.id, ms: 9000 };
  const self = { do: "pick", on: "aim", token: mage.id, ms: 9000 };
  // « look » is no step of the page: nothing is done, `after` is the time the user looks at what is open.
  const look = (on, after=2500) => ({ do: "look", on, ms: 12000, after });
  const close = [target, look(roll), { do: "close", on: roll }];
  const throwIt = { do: "roll", on: roll, ms: 12000 };
  const land = { do: "button", on: "window", label: "Land" };
  const resist = () => write({ "system.traits.dr.value": [...plain, "necrotic"] });
  const paid = (hp=cost, temp=0) => ({ hp, temp });
  const forced = Math.min(cost, 2);

  const ROWS = [
    { id: "cross", where: "roll window closed by its cross", steps: close },
    { id: "right", where: "roll window, right click", steps: [target, look(roll), { do: "rightclick", on: roll, at: at(-4, -3) }] },
    { id: "escape", where: "roll window, Escape", steps: [target, look(roll), { do: "escape", on: roll }] },
    { id: "twice", where: "roll window closed, then a right click on the scene", steps: [...close, { do: "rightclick", on: null, at: at(-4, -3), optional: true, ms: 1500 }] },
    { id: "rolled", where: "CONFIRMED (attack rolled in its window)", paid: paid(), steps: [target, throwIt] },
    { id: "resist", where: "Resistance to the cost, window closed", steps: close, before: resist },
    { id: "resist-rolled", where: "Resistance to the cost, CONFIRMED", paid: paid(Math.floor(cost / 2)), steps: [target, throwIt], before: resist },
    { id: "temp", where: "5 temporary Hit Points, window closed", steps: close, before: () => write({ "system.attributes.hp.temp": 5 }) },
    { id: "temp-rolled", where: "5 temporary Hit Points, CONFIRMED", paid: paid(0, cost), steps: [target, throwIt], before: () => write({ "system.attributes.hp.temp": 5 }) },
    { id: "concentration", where: "concentrating on Blur, every d20 a 1, window closed", steps: close, keep: "Blur", before: () => holdBlur(1) },
    { id: "zero", where: "2 Hit Points left (the cost would drop the Mage to 0), window closed", steps: close, hp: 2 },
    { id: "zero-rolled", where: "2 Hit Points left, CONFIRMED", paid: paid(forced), falls: cost > 0, steps: [target, throwIt], hp: 2 },
    { id: "late", where: "cost card 4 s late, window closed at once", late: true, steps: [target, { do: "close", on: roll, ms: 12000 }], settle: 8000 },
    { id: "late-rolled", where: "cost card 4 s late, CONFIRMED, then a right click while it is on its way", late: true, paid: paid(), settle: 9000,
      steps: [target, { ...throwIt, after: 300 }, { do: "rightclick", on: null, at: at(-4, -3), optional: true, ms: 1000 }] },
    { id: "edited", where: "the GM writes 20 Hit Points while the window is open, then it is closed", steps: [target, look(roll, 9000), { do: "close", on: roll }], edit: 20 },
    { id: "slow", where: "every write of the user's client 2 s late, window closed", slow: 2000, steps: close, settle: 15000 },
    { id: "refused", where: "cost already paid, window opened from the card: a right click, then its cross", chain: false, refused: true, paid: paid(), settle: 3000,
      steps: [target, { do: "card", action: "rollAttack", wait: 7000 }, look(roll, 800), { do: "rightclick", on: roll, at: at(-4, -3) }, { do: "close", on: roll }] },
    { id: "auto", where: "CONFIRMED (attack rolled without a window)", paid: paid(), alone: true, steps: [target] },
    // The cost is paid first, then the healing lands: none of the two writes loses the other.
    { id: "heal-full", windowed: true, item: "Cure Wounds", slot: "spell1", where: "on oneself at full Hit Points, CONFIRMED", heals: "full", paid: paid(), settle: 8000, steps: [self, throwIt] },
    { id: "heal-low", windowed: true, item: "Cure Wounds", slot: "spell1", where: "on oneself at 10 Hit Points, CONFIRMED", heals: "low", hp: 10, paid: paid(), settle: 8000, steps: [self, throwIt] },
    { id: "heal-auto", item: "Cure Wounds", slot: "spell1", where: "on oneself at 10 Hit Points, CONFIRMED (rolled without a window)", heals: "low", hp: 10, alone: true, paid: paid(), settle: 8000, steps: [self] },
    { id: "heal", windowed: true, item: "Cure Wounds", slot: "spell1", where: "on oneself, window closed", hp: 10, steps: [self, look(roll), { do: "close", on: roll }] },
    { id: "misty", item: "Misty Step", slot: "spell2", where: "destination, Escape", steps: [look("teleport aim|aim"), { do: "escape", on: "teleport aim|aim" }] },
    { id: "misty-done", item: "Misty Step", slot: "spell2", where: "CONFIRMED (arrived)", paid: paid(),
      steps: [look("teleport aim|aim"), { do: "disarm", on: "teleport aim|aim" }, { do: "click", on: "teleport aim|aim", at: at(2, 2), ms: 12000 },
        { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 2500 }] },
    { id: "misty-forced", item: "Misty Step", slot: "spell2", where: "CONFIRMED (a space out of sight, « Use anyway »)", paid: paid(),
      steps: [look("teleport aim|aim"), { do: "disarm", on: "teleport aim|aim" }, { do: "click", on: "teleport aim|aim", at: at(-3), ms: 12000 },
        { do: "button", on: "^window", label: "Use anyway" }] },
    { id: "summon", item: "Summon Beast", slot: "spell2", where: "creature not placed, Escape", steps: [land, look("token placement"), { do: "escape", on: "token placement" }] },
    { id: "summon-done", item: "Summon Beast", slot: "spell2", where: "CONFIRMED (creature placed)", paid: paid(), concentrates: true, settle: 9000, before: () => rigAll(19),
      steps: [land, { do: "click", on: "token placement", at: at(4, 3), ms: 12000 }] },
    { id: "save", item: "Sacred Flame", where: "CONFIRMED (a save: nothing left to give up)", paid: paid(), steps: [target], settle: 7000 },
    { id: "area", item: "Burning Hands", slot: "spell1", where: "CONFIRMED (aimed at nobody)", paid: paid(), settle: 7000,
      steps: [{ do: "click", on: "area placement|aim", at: at(-3) }, { do: "button", on: "^window", label: "Use anyway", optional: true, ms: 3000 }] },
    // The Concentration replaced ends first, then the cost is paid: one Concentration is tested by the damage, never two.
    { id: "replace", item: "Witch Bolt", slot: "spell1", where: "Blur held, every d20 a 19, CONFIRMED", paid: paid(), concentrates: true, only: "Witch Bolt", keep: "Blur",
      before: () => holdBlur(19), steps: [target, throwIt], settle: 9000 },
    { id: "replace-closed", item: "Witch Bolt", slot: "spell1", where: "Blur held, window closed", keep: "Blur", before: () => holdBlur(0), steps: close }
  ];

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

  const play = async (side, row) => {
    const name = row.item ?? "Fire Bolt", itemId = items[name];
    const label = `${side === "gm" ? "GM" : "player"} · ${row.item ?? boltName} · ${row.where}`;
    if ( !itemId ) return void ctx.log(`${label}: not in this world's compendiums, skipped`);
    await k.put(mage, home.x, home.y);
    await tidy();
    await reset(row.hp ?? base.hp);
    await ctx.setHp(dummy, dummyHp);
    if ( row.alone ) for ( const key of ["autoRollAttackPlayers", "autoRollAttackNpc"] ) await ctx.engine("setting", { key, value: true });
    if ( row.windowed ) await ctx.engine("setting", { key: "damageFlow", value: "click" });
    const trouble = row.before ? await row.before() : null;
    if ( typeof trouble === "string" ) ctx.log(`        preparation: ${trouble}`);
    if ( row.keep ) await reset(row.hp ?? base.hp, items[row.keep]);
    if ( row.late ) await k.gm(LATE, { ms: 4000 });
    await pause(500);
    const s0 = await k.gm(STATE, { token: mage.id, mark: true, item: itemId });
    const args = { scene: k.sceneId, token: mage.id, item: itemId, how: "bar", slot: row.slot ?? null, steps: row.steps, watch: [], settings: {}, settle: row.settle ?? 4000, panDx: 0, chain: row.chain };
    const link = ms => (side === "gm") ? k.gm(LINK, { ms }) : ctx.asPlayer(LINK, { ms });
    if ( row.slow ) await link(row.slow);
    const going = ((side === "gm") ? launched(args) : ctx.asPlayer(PROBE, args)).catch(err => ({ error: String(err?.message ?? err).slice(0, 200) }));
    // The GM corrects the sheet once the window is open (the row leaves it open 9 seconds).
    if ( row.edit ) {
      for ( const stop = Date.now() + 20000; Date.now() < stop; await pause(500) ) if ( (await k.gm(STATE, { token: mage.id, item: itemId })).useCards ) break;
      await pause(2500);
      await write({ "system.attributes.hp.value": row.edit });
    }
    const r = await going;
    if ( row.slow ) await link(0);
    const s1 = await k.gm(STATE, { token: mage.id, item: itemId });
    if ( row.alone ) for ( const key of ["autoRollAttackPlayers", "autoRollAttackNpc"] ) await ctx.engine("setting", { key, value: false });
    if ( row.windowed ) await ctx.engine("setting", { key: "damageFlow", value: "auto" });
    if ( !r || r.error ) return void ctx.expect(false, `${label}: ${r?.error ?? "no answer"}`);
    const others = costsOf(r.before, r.after).filter(c => !/^Hit Points/.test(c));
    const start = row.edit ?? s0.hp;
    const lost = { hp: start - s1.hp, temp: s0.temp - s1.temp };
    const said = (r.said ?? []).filter(l => /pays|cancel|given up|concentration|erased|former|cost/i.test(l));
    ctx.log(`${label}\n        opened: ${r.seen.join(" → ")} · Hit Points ${start}+${s0.temp} → ${s1.hp}+${s1.temp} · cost card(s) ${s1.costCards} · use card(s) ${s1.useCards}`
      + ` · concentration ${s0.concentration.join(", ") || "none"} → ${s1.concentration.join(", ") || "none"} · conditions ${s1.statuses.join(", ") || "none"}${s1.defeated ? " · defeated" : ""}`
      + `\n        changed: ${others.join("; ") || "nothing"} · other cards: ${s1.others.join(" | ") || "none"}\n        said: ${said.join(" | ") || "—"}`);
    if ( r.left || r.notes?.length ) ctx.log(`        left open: ${r.left ?? "nothing"} · ${(r.notes ?? []).join(" | ")}`);
    if ( r.stalled ) return void ctx.expect(false, `${label}: the step « ${r.stalled} » found nothing open (${r.seen.at(-1)}) — ${(r.said ?? []).slice(-6).join(" | ")}`);
    if ( row.paid ) {
      // Essentials applies nothing by itself: the healing stays on its card.
      if ( level === "essentials" ) s1.healed = 0;
      const hp = !row.heals ? row.paid.hp : (row.heals === "full") ? Math.max(0, row.paid.hp - s1.healed) : row.paid.hp - s1.healed;
      if ( row.heals && (level !== "essentials") ) ctx.expect(s1.healed > 0, `${label}: the healing is rolled (${s1.healed})`);
      ctx.expect((lost.hp === hp) && (lost.temp === row.paid.temp) && (s1.costCards === (cost ? 1 : 0)),
        `${label}: the cost is paid once (lost ${lost.hp} and ${lost.temp} temporary, expected ${hp} and ${row.paid.temp}; ${s1.costCards} cost card)`);
      ctx.expect(s1.useCards >= 1, `${label}: the use stands (${s1.useCards} card)`);
      if ( row.refused ) {
        const told = (r.said ?? []).filter(l => /not given up, its cost/.test(l)).length;
        ctx.expect((told === 2) && r.heard?.length === 1, `${label}: its user is told why, at the right click and at the cross (${told} time(s): ${r.heard?.join(" | ") || "nothing"})`);
      }
      if ( row.falls ) ctx.expect(s1.hp === 0, `${label}: the Mage falls to 0 once the attack is rolled (${s1.statuses.join(", ")})`);
      if ( row.only ) ctx.expect((s1.concentration.length === 1) && s1.concentration[0].includes(row.only), `${label}: one Concentration left, on ${row.only} (${s1.concentration.join(", ") || "none"})`);
      if ( row.only ) ctx.expect(s1.others.filter(o => /concentration/i.test(o)).length <= 1, `${label}: the cost tests one Concentration at most (${s1.others.filter(o => /concentration/i.test(o)).join(" | ") || "none"})`);
      if ( row.concentrates && !row.only ) ctx.expect(s1.concentration.length === 1, `${label}: the spell cast is held (${s1.concentration.join(", ") || "none"})`);
      return;
    }
    ctx.expect(!s1.useCards && !others.length, `${label}: the use is erased, all it spent given back (${others.join("; ") || "nothing changed"}; ${s1.useCards} card)`);
    ctx.expect(!lost.hp && !lost.temp, `${label}: no Hit Point is missing (lost ${lost.hp} and ${lost.temp} temporary)`);
    ctx.expect(!s1.costCards, `${label}: no cost card in the chat (${s1.costCards})`);
    ctx.expect(!s1.others.length, `${label}: no save asked by the cost (${s1.others.join(" | ") || "none"})`);
    // « Bloodied » follows the Hit Points the GM wrote.
    if ( row.edit ) for ( const key of ["statuses", "effects"] ) s1[key] = s1[key].filter(s => !/^bloodied$|^ensanglanté/i.test(s));
    ctx.expect(JSON.stringify([s0.concentration, s0.statuses, s0.effects, s0.death, s0.defeated]) === JSON.stringify([s1.concentration, s1.statuses, s1.effects, s1.death, s1.defeated]),
      `${label}: Concentration, conditions, effects and death saves as before (${s1.concentration.join(", ") || "no Concentration"}; ${s1.statuses.join(", ") || "no condition"})`);
  };

  for ( const side of sides ) {
    if ( (side === "player") && !(await playerReady(ctx, k.sceneId, mage)) ) continue;
    ctx.log(`=== ${side === "gm" ? "On the GM's client" : "On the player's client"}`);
    // Below Full nothing is paid: there is nothing to refuse.
    for ( const row of ROWS ) if ( (!only.length || only.includes(row.id)) && (cost || !row.refused) ) await play(side, row);
  }
  await tidy(base.dr);
  await reset(base.hp);
  // The token preview of a summon whose image is a wildcard path (« wolf-*.webp »): the core's own message, as in tools/lib/spell-cancel.mjs.
  const errors = (await ctx.clientErrors()).filter(e => !/Invalid Asset .*\*\.webp/.test(String(e.message ?? e.text ?? "")));
  ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
}
