/**
 * §885 (bug): no repair of the world diagnostic gives a sheet a power its items do not give, nor empties a container, nor takes
 * a free casting away.
 *
 * A level 5 Fighter (the sheet of diagnostic-no-loss) plus, worn and attuned:
 *  - the 2014 Dragon Scale Mail and Armor of Vulnerability (dnd5e.items), a homebrew ring under the identifier "ring-of-resistance", the
 *    generic Ring of Elemental Command: they share an identifier with Dungeon Master's Guide items whose powers are "one of these";
 *  - the Guide's own Ring of Resistance without its effects (one choice among ten);
 *  - the Guide's own Cloak of Protection without its effect: the only one whose power the repair may give back, when the GM ticks it;
 *  - the 2014 Rod of Alertness without the effect the Core's own data corrections give it;
 *  - Sacred Weapon in its 2.2.0 form (without its light, its activity naming no light);
 *  - Martial Arts without the enchantment its own data uses, a dormant profile that dnd5e would wake if it were simply created there;
 *  - a Backpack with coins and a Midi trace, holding two items;
 *  - an effect that carries a condition nobody declares any more, a known one and +2 maximum hit points;
 *  - three spells with one free casting per long rest: Darkness granted by a feat of its own (dnd5e's settings, a Midi trace), Faerie Fire
 *    without the advancement that gave it (a Midi trace, its use spent), Bless as an importer writes it (a D&D Beyond trace).
 * Then, each time with the whole sheet read before and after (source data and the resistances, immunities, vulnerabilities, languages and
 * light at work):
 *  1. the repairs as the window ticks them: the lines that give a power are listed, say what they would add and are not ticked (owner's
 *     decision, 2026-12-31); « Repair » without touching a box changes nothing but the Midi flags and the dormant
 *     enchantment put back on the ammunition;
 *  2. everything ticked, options on: the Cloak's bonus and what the options announce; no power on the others, coins and contents kept;
 *  3. the same again: nothing is left to repair, nothing changes any more;
 *  4. the backup of pass 2 restored: the sheet is the one before pass 2, field for field, source links included;
 *  5. faulty repairs played on purpose (a check written wrongly): every one is put back by the guard and says why; a world item emptied of a
 *     dormant enchantment gets it back dormant;
 *  6. a sheet damaged by an older version (the same wrong copies, guard off; a purse emptied): "past-repairs" lists it, ticks nothing, removes
 *     the wrong effects and nothing else when asked (the dormant enchantment profiles copied with them do nothing and stay), and only reports the
 *     purse.
 * Not counted as a difference: how dnd5e stores the same thing when it writes (an empty list or object, a number kept as text, the name of
 * an unidentified item it fills in when there was none).
 * On main 174a4c17: passes 1, 2, 4, 5 and 6 fail. Played in the bench's language, or in French (diagnostic-repairs-harmless-fr).
 */
import { BUILD } from "./diagnostic-no-loss.mjs";

const MODULE_ID = "dnd5e-combat";

const ADD = `
const actor = game.actors.get(args.actorId);
const missing = [];
const take = async (packId, pred, label) => {
  const pack = game.packs.get(packId);
  const hit = pack ? [...await pack.getIndex({ fields: ["system.identifier"] })].find(pred) : null;
  if ( !hit ) { missing.push(label); return null; }
  const doc = await pack.getDocument(hit._id), d = doc.toObject();
  d._id = foundry.utils.randomID(); d._stats = { compendiumSource: doc.uuid };
  return d;
};
const DMG = "dnd-dungeon-masters-guide.equipment";
const worn = d => { Object.assign(d.system, { equipped: true, attuned: true, identified: true }); return d; };
const ids = {}, items = [];
const add = (key, d) => { if ( !d ) return; ids[key] = d._id; items.push(d); };
const original = e => e.flags?.babele?.originalName ?? e.name;
const mail = await take("dnd5e.items", e => e.system?.identifier === "dragon-scale-mail", "2014 Dragon Scale Mail");
if ( mail ) { mail.effects = []; add("mail", worn(mail)); }
const armor = await take("dnd5e.items", e => e.system?.identifier === "armor-of-vulnerability", "2014 Armor of Vulnerability");
if ( armor ) { armor.effects = []; add("armor", worn(armor)); }
add("homebrew", { _id: foundry.utils.randomID(), name: "Homebrew ring (test)", type: "equipment", system: { identifier: "ring-of-resistance",
  description: { value: "<p>A ring of my own.</p>" }, type: { value: "ring" }, equipped: true, attuned: true, identified: true } });
const command = await take(DMG, e => (e.system?.identifier === "ring-of-elemental-command") && !/\\(|Air|Earth|Fire|Water/.test(e.name.replace(/^.*?Command/, "")) && (original(e) === "Ring of Elemental Command"), "generic Ring of Elemental Command")
  ?? await take("dnd5e.equipment24", e => e.system?.identifier === "ring-of-elemental-command", "SRD Ring of Elemental Command");
if ( command ) { command.effects = []; add("command", worn(command)); }
const resist = await take(DMG, e => e.system?.identifier === "ring-of-resistance", "Ring of Resistance");
if ( resist ) { resist.effects = []; resist.system.activities = {}; delete resist.flags?.dnd5e?.riders; add("resist", worn(resist)); }
const cloak = await take(DMG, e => e.system?.identifier === "cloak-of-protection", "Cloak of Protection");
if ( cloak ) { cloak.effects = []; add("cloak", worn(cloak)); }
const rod = await take("dnd5e.items", e => e.system?.identifier === "rod-of-alertness", "2014 Rod of Alertness");
if ( rod ) { rod.effects = []; add("rod", worn(rod)); }
const sacred = await take("dnd-players-handbook.classes", e => (e.type === "feat") && (e.system?.identifier === "sacred-weapon"), "Sacred Weapon");
if ( sacred ) {
  // The 2.2.0 form: no light effect, an enchant activity that names none.
  const riders = new Set();
  for ( const a of Object.values(sacred.system.activities ?? {}) ) for ( const p of a.effects ?? [] ) {
    for ( const id of p.riders?.effect ?? [] ) riders.add(id);
    if ( p.riders ) p.riders.effect = [];
  }
  for ( const e of sacred.effects ) if ( e.system?.rider?.effects ) e.system.rider.effects = [];
  sacred.effects = sacred.effects.filter(e => !riders.has(e._id));
  if ( sacred.flags?.dnd5e ) delete sacred.flags.dnd5e.riders;
  if ( !riders.size ) missing.push("Sacred Weapon's light (Handbook before 3.0.0)");
  add("sacred", sacred);
}
const martial = await take("dnd-players-handbook.classes", e => (e.type === "feat") && (e.system?.identifier === "martial-arts"), "Martial Arts");
if ( martial?.effects.some(e => e.type === "enchantment") ) { martial.effects = martial.effects.filter(e => e.type !== "enchantment"); add("martial", martial); }
// Free castings: written by dnd5e itself, from the settings of a grant.
const gift = { _id: foundry.utils.randomID(), name: "Gift of the test", type: "feat", system: { advancement: {} } };
const free = [];
for ( const [key, identifier, flags] of [["darkness", "darkness", { "midi-qol": { x: 1 } }], ["faerie", "faerie-fire", { "midi-qol": { x: 1 } }], ["bless", "bless", { ddbimporter: { id: 424242 } }]] ) {
  const d = await take("dnd-players-handbook.spells", e => e.system?.identifier === identifier, identifier);
  if ( !d ) continue;
  const adv = { _id: foundry.utils.randomID(), type: "ItemGrant", level: 0, configuration: { items: [{ uuid: d._stats.compendiumSource, optional: false }], optional: false,
    spell: { ability: ["cha"], method: "spell", prepared: 2, uses: { max: "1", per: "lr", requireSlot: false } } }, value: { ability: "cha", added: { [d._id]: d._stats.compendiumSource } } };
  if ( key === "darkness" ) { gift.system.advancement[adv._id] = adv; d.flags.dnd5e = { ...d.flags.dnd5e, advancementOrigin: gift._id + "." + adv._id }; }
  Object.assign(d.flags, flags);
  free.push({ key, d, adv });
}
if ( free.length ) {
  const model = new Item.implementation({ ...gift, _id: foundry.utils.randomID(), system: { advancement: Object.fromEntries(free.map(f => [f.adv._id, f.adv])) } });
  for ( const { key, d, adv } of free ) {
    model.advancement.byId[adv._id].configuration.spell.applySpellChanges(d, { ability: "cha" });
    if ( key === "faerie" ) d.system.uses.spent = 1;
    // An activity the Handbook no longer has: the only reason to replace this one.
    if ( key === "bless" ) d.system.activities.dasTestOldActiv0 = { _id: "dasTestOldActiv0", type: "utility", name: "Old activity (test)" };
    add(key, d);
  }
  items.unshift(gift);
}
await actor.createEmbeddedDocuments("Item", items, { keepId: true });
await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Mixed effect (test)", statuses: ["das-test-gone", "deafened"],
  system: { changes: [{ key: "system.attributes.hp.bonuses.overall", type: "add", value: "2" }] } }]);
await actor.items.get(args.packId).update({ "system.currency": { gp: 200, sp: 7 }, "flags.dae": { macro: "x" } });
await actor.update({ "_stats.compendiumSource": "Compendium.dnd5e.heroes.Actor.AAAAAAAAAAAAAAAA" });
await new Promise(r => setTimeout(r, 1500));
// Corrected as soon as it is created: put back as a sheet made before the Core knew this correction.
const alertness = ids.rod && actor.items.get(ids.rod)?.effects.get("dasRodAlertness0");
if ( alertness ) await alertness.delete();
await new Promise(r => setTimeout(r, 500));
return { ids, missing };`;

/** The whole sheet as stored, and the powers at work. Left out: what the server stamps at each write, and the basic actions DAS adds. */
const READ = `
const a = game.actors.get(args.actorId);
const clean = d => {
  if ( Array.isArray(d) ) return d.map(clean);
  if ( !d || (typeof d !== "object") ) return d;
  return Object.fromEntries(Object.entries(d).filter(([k, v]) => v !== undefined).sort(([x], [y]) => x.localeCompare(y)).map(([k, v]) => [k, (k === "_stats")
    ? { compendiumSource: v?.compendiumSource ?? null, duplicateSource: v?.duplicateSource ?? null } : clean(v)]));
};
const src = clean(JSON.parse(JSON.stringify(a.toObject())));
const items = Object.fromEntries(src.items.filter(i => !i.flags?.["${MODULE_ID}"]?.basicAction && !i.flags?.dnd5e?.cachedFor).map(i => [i._id, i]));
delete src.items;
const t = a.system.traits;
const list = v => [...(v?.value ?? [])].map(String).sort();
return { sheet: src, items, powers: { dr: list(t.dr), di: list(t.di), dv: list(t.dv), ci: list(t.ci), languages: list(t.languages),
  light: a.appliedEffects.flatMap(e => e.system?.changes ?? e.changes ?? []).filter(c => /^(token|ATL)\\.light/.test(c.key)).map(c => c.key + " " + c.value).sort() },
  ac: a.system.attributes.ac.value, hpMax: a.system.attributes.hp.max, level: a.system.details.level };`;

/** The paths whose values differ between two readings. */
function differences(x, y, path="", out=[]) {
  if ( JSON.stringify(x) === JSON.stringify(y) ) return out;
  const branch = v => v && (typeof v === "object");
  const empty = v => (v === undefined) || (branch(v) && Object.values(v).every(empty));
  if ( empty(x) && empty(y) ) return out;
  if ( branch(x) && (y === undefined) ) y = {};
  if ( branch(y) && (x === undefined) && /flags(\/dnd5e)?$|unidentified$/.test(path) ) x = {};
  if ( !branch(x) && !branch(y) && (x !== undefined) && (y !== undefined) && (String(x) === String(y)) ) return out;
  if ( (x === undefined) && path.endsWith("/unidentified/name") ) return out;
  if ( !branch(x) || !branch(y) ) { out.push(`${path}: ${String(JSON.stringify(x)).slice(0, 70)} → ${String(JSON.stringify(y)).slice(0, 70)}`); return out; }
  for ( const k of new Set([...Object.keys(x), ...Object.keys(y)]) ) differences(x[k], y[k], path ? `${path}/${k}` : k, out);
  return out;
}

export async function play(ctx, { lang="" }={}) {
  const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 300000 });
  const script = async (code, args) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const actors = [], backups = [];
  const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
  ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));
  const hero = await script(BUILD, { name: `DAS repairs harmless ${lang}(test)`, scenario: "diagnostic-repairs-harmless" });
  if ( hero?.actorId ) actors.push(hero.actorId);
  if ( !ctx.expect(!!hero?.actorId, `levelled character built (${hero?.error ?? "ok"})`) ) return;
  const { ids, missing } = await script(ADD, hero);
  if ( missing.length ) ctx.log(`not installed here, left out: ${missing.join(", ")}`);
  if ( !ctx.expect(!!ids?.mail && !!ids?.homebrew, "the trigger items are on the sheet") ) return;
  const root = `Actor.${hero.actorId}`;
  const read = async () => { await wait(1500); return script(READ, { actorId: hero.actorId }); };
  const repair = async args => {
    const r = await api("diagnosticRepair", { roots: [root], ...args });
    if ( r.backup?.uuid ) backups.push(r.backup.uuid);
    for ( const x of r.results ?? [] ) ctx.log(`   ${x.ok ? "ok" : "FAILED"} [${x.check}] ${x.line}`);
    return r;
  };
  const samePowers = (label, before, after) => {
    for ( const k of Object.keys(before.powers) ) ctx.expect(JSON.stringify(before.powers[k]) === JSON.stringify(after.powers[k]),
      `${label}: ${k} unchanged (${before.powers[k].join(", ") || "none"} → ${after.powers[k].join(", ") || "none"})`);
  };
  // What makes a casting free: the uses, how they come back, what spends them and under which id.
  const freeOf = i => i && { max: i.system.uses?.max, spent: i.system.uses?.spent, recovery: (i.system.uses?.recovery ?? []).map(r => r.period),
    by: Object.values(i.system.activities ?? {}).filter(a => (a.consumption?.targets ?? []).some(t => t.type === "itemUses")).map(a => a._id + ">" + (a.activity?.id ?? "")),
    method: i.system.method, prepared: i.system.prepared, ability: i.system.ability };
  const gifts = ["darkness", "faerie", "bless"].filter(k => ids[k]);
  const midiFlag = d => /flags\/(midi-qol|dae)/.test(d);

  const start = await read();
  const scan = Object.values(await api("diagnosticScan", {})).flat().filter(t => t.root?.uuid === root);
  for ( const t of scan ) ctx.log(`preview [${t.check}${t.preselect ? ", ticked" : ""}${t.fixable ? "" : ", report only"}] ${t.text}`);

  for ( const k of gifts ) ctx.expect(freeOf(start.items[ids[k]]).max === "1" && freeOf(start.items[ids[k]]).by.length > 0, `« ${k} »: one free casting on the sheet (${JSON.stringify(freeOf(start.items[ids[k]]))})`);

  ctx.log("1. As the window ticks them");
  const power = /(gives a power at once|donne un pouvoir tout de suite)\s*: .*\(.*1/;
  for ( const [key, check] of [["cloak", "item-effects"], ["rod", "data-fixes"]].filter(([k]) => ids[k]) ) {
    const name = start.items[ids[key]].name;
    const line = scan.find(t => (t.check === check) && t.fixable && (`${t.where} ${t.text}`).includes(name) && /gives a power at once|donne un pouvoir/.test(t.text));
    ctx.expect(!!line && !line.preselect && power.test(line.text), `« ${name} »: the line is there, says what it would add, and is not ticked (${line ? `${line.preselect ? "ticked" : "not ticked"} — ${line.text}` : "no line"})`);
  }
  const ticked = scan.filter(t => t.preselect && /gives a power at once|donne un pouvoir/.test(t.text));
  ctx.expect(!ticked.length, `no line that gives a power is ticked${ticked.length ? ` (${ticked.map(t => t.text).join(" | ")})` : ""}`);
  await repair({ preselected: true });
  const one = await read();
  samePowers("as ticked", start, one);
  const given = ["cloak", "rod"].filter(k => ids[k] && one.items[ids[k]]?.effects?.length);
  ctx.expect(!given.length && one.ac === start.ac, `as ticked: the sheet stays without these powers (AC ${start.ac} → ${one.ac}${given.length ? `, ${given.join(", ")}` : ""})`);
  const changed = differences(start, one).filter(d => !midiFlag(d) && ![hero.ammoId, ids.martial].some(id => d.startsWith(`items/${id}/`)));
  if ( ids.martial ) {
    const [was, now] = [start, one].map(x => x.items[ids.martial].effects ?? []);
    const back = now.filter(e => !was.some(o => o._id === e._id));
    ctx.expect(back.length === 1 && back[0].type === "enchantment" && back[0].disabled && back[0].transfer, `as ticked: Martial Arts has its enchantment back, dormant (${back.map(e => `${e.name}: ${e.disabled ? "dormant" : "AT WORK"}`).join(", ") || "none"})`);
  }
  const ammo = one.items[hero.ammoId]?.effects ?? [];
  ctx.expect(ammo.length === 1 && ammo[0].disabled, `as ticked: the ammunition has its enchantment back, dormant (${ammo.map(e => e.name).join(", ") || "none"})`);
  ctx.expect(!changed.length, `as ticked: nothing else on the sheet changes${changed.length ? ` — ${changed.slice(0, 8).join(" ; ")}` : ""}`);

  ctx.log("2. Everything ticked, options on");
  const options = { "clean-midi": { replace: true }, ddb: { lock: true } };
  await script(`await game.actors.get(args.actorId).items.get(args.packId).update({ "flags.dae": { macro: "x" } });
    for ( const id of args.midi ) await game.actors.get(args.actorId).items.get(id).update({ "flags.midi-qol": { x: 1 } }); return true;`, { ...hero, midi: [ids.darkness, ids.faerie].filter(Boolean) });
  const beforeTwo = await read();
  const r2 = await repair({ options });
  ctx.expect((r2.results ?? []).every(r => r.ok), "all ticked: every repair succeeds");
  const two = await read();
  samePowers("all ticked", beforeTwo, two);
  for ( const [k, n] of [["level", "level"], ["hpMax", "maximum hit points"]] ) ctx.expect(beforeTwo[k] === two[k], `all ticked: ${n} unchanged (${beforeTwo[k]} → ${two[k]})`);
  for ( const key of ["mail", "armor", "homebrew", "command", "resist"].filter(k => ids[k]) ) {
    const given = (two.items[ids[key]]?.effects ?? []).filter(e => e.transfer && !e.disabled).map(e => e.name);
    ctx.expect(!given.length, `all ticked: « ${two.items[ids[key]]?.name} » gets no power${given.length ? ` (${given.join(", ")})` : ""}`);
  }
  if ( ids.cloak ) ctx.expect(two.items[ids.cloak]?.effects?.length === 1 && two.ac === beforeTwo.ac + 1,
    `all ticked: the Cloak of Protection has its +1 back (AC ${beforeTwo.ac} → ${two.ac})`);
  if ( ids.rod ) ctx.expect((two.items[ids.rod]?.effects ?? []).filter(e => e.transfer && !e.disabled).length === 1, "all ticked: the Rod of Alertness has its effect");
  const mixed = (two.sheet.effects ?? []).find(e => /^Mixed effect/.test(e.name));
  ctx.expect(JSON.stringify(mixed?.statuses) === '["deafened"]', `all ticked: only the unknown condition left the effect that also gives hit points (${JSON.stringify(mixed?.statuses ?? null)})`);
  const purse = two.items[hero.packId]?.system?.currency ?? {};
  ctx.expect(purse.gp === 200 && purse.sp === 7, `all ticked: the replaced Backpack keeps its coins (${purse.gp} gp, ${purse.sp} sp)`);
  ctx.expect(!two.items[hero.packId]?.flags?.dae, "all ticked: the Backpack was handled (no DAE flag left)");
  for ( const id of [hero.ropeId, hero.ammoId] ) ctx.expect(two.items[id]?.system?.container === hero.packId, `all ticked: « ${two.items[id]?.name} » still in the Backpack`);

  for ( const k of gifts ) {
    const [was, now] = [beforeTwo, two].map(x => JSON.stringify(freeOf(x.items[ids[k]])));
    ctx.expect(was === now, `all ticked: « ${two.items[ids[k]]?.name} » keeps its free casting (${was}${was === now ? "" : ` → ${now}`})`);
    ctx.expect(!two.items[ids[k]]?.flags?.["midi-qol"], `all ticked: « ${two.items[ids[k]]?.name} » was handled`);
  }
  for ( const id of [ids.darkness, ids.faerie].filter(Boolean) ) ctx.expect((r2.results ?? []).some(r => (r.check === "clean-midi") && r.line.includes(two.items[id].name) && /♻/.test(r.line)),
    `all ticked: « ${two.items[id].name} » was replaced by the official one`);

  if ( ids.bless ) ctx.expect((r2.results ?? []).some(r => (r.check === "phb3-items") && r.line.includes(two.items[ids.bless].name)), `all ticked: « ${two.items[ids.bless].name} » was replaced by the official one`);

  ctx.log("3. The same again");
  const r3 = await repair({ options });
  ctx.expect(!r3.results?.length, `second run: nothing left to repair (${(r3.results ?? []).map(r => `${r.check}: ${r.line}`).join(" | ") || "none"})`);
  const again = differences(two, await read());
  ctx.expect(!again.length, `second run: nothing changes any more${again.length ? ` — ${again.slice(0, 8).join(" ; ")}` : ""}`);

  ctx.log("4. The backup restored");
  const restored = await api("diagnosticRestore", { uuid: r2.backup?.uuid });
  if ( restored?.before?.uuid ) backups.push(restored.before.uuid);
  const back = differences(beforeTwo, await read());
  ctx.expect(!back.length, `restored: the sheet is the one before the repairs, field for field${back.length ? ` — ${back.length} difference(s): ${back.slice(0, 12).join(" ; ")}` : ""}`);

  ctx.log("5. Repairs written wrongly");
  const calm = await read();
  const faults = [["copy-all-effects", ids.resist], ["foreign-power", hero.swordId], ["sheet-light"], ["sheet-resistance"], ["coins", hero.packId], ["contents", hero.ropeId], ["free-casts", ids.faerie]]
    .filter(([fault, id]) => id || fault.startsWith("sheet")).map(([fault, itemId]) => ({ uuid: root, fault, itemId }));
  const trial = await api("diagnosticGuardTrial", { faults });
  if ( trial.backup?.uuid ) backups.push(trial.backup.uuid);
  for ( const [i, f] of faults.entries() ) {
    const r = trial.results?.[i];
    ctx.expect(!!r && !r.ok && r.guard?.restored === true, `faulty repair « ${f.fault} »: stopped and put back (${r?.line ?? "—"})`);
  }
  const left = differences(calm, await read());
  ctx.expect(!left.length, `after the faulty repairs the sheet is unchanged${left.length ? ` — ${left.slice(0, 8).join(" ; ")}` : ""}`);
  const sold = await script(`const ammo = await fromUuid("Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgWallopingAmmu");
    const item = await Item.implementation.create({ ...ammo.toObject(), name: "World ammunition (test)" });
    await item.update({ "system.quantity": 7 }); return item.uuid;`, {});
  ctx.restore(() => script("await (await fromUuid(args.uuid))?.delete(); return true;", { uuid: sold }));
  const worldEffects = () => script("const i = await fromUuid(args.uuid); return { quantity: i.system.quantity, effects: i._source.effects.map(e => ({ id: e._id, disabled: e.disabled, transfer: e.transfer })) };", { uuid: sold });
  const shelf = await worldEffects();
  const drop = await api("diagnosticGuardTrial", { faults: [{ uuid: sold, fault: "drop-effects" }] });
  if ( drop.backup?.uuid ) backups.push(drop.backup.uuid);
  const shelfAfter = await worldEffects();
  ctx.expect(shelf.effects.some(e => e.disabled && e.transfer) && drop.results?.[0]?.guard?.restored && (JSON.stringify(shelf) === JSON.stringify(shelfAfter)),
    `a world item put back: its enchantment dormant again, nothing added (${JSON.stringify(shelf)} → ${JSON.stringify(shelfAfter)})`);
  await ctx.clientErrors();   // the guard reports on the console what it put back

  ctx.log("6. A sheet damaged by an older version");
  const healthy = await read();
  const trace = async () => ((await api("diagnosticScan", { checks: ["past-repairs"] }))["past-repairs"] ?? []).filter(t => t.root?.uuid === root);
  const quiet = await trace();
  ctx.expect(!quiet.some(t => t.fixable), `a healthy sheet: nothing to remove (${quiet.map(t => t.text).join(" | ") || "nothing listed"})`);
  const damage = await api("diagnosticGuardTrial", { guard: false, faults: [["copy-all-effects", ids.resist], ["coins", hero.packId]].filter(([, id]) => id)
    .map(([fault, itemId]) => ({ uuid: root, fault, itemId })) });
  if ( damage.backup?.uuid ) backups.push(damage.backup.uuid);
  const hurt = await read();
  ctx.expect(hurt.powers.dr.length > healthy.powers.dr.length + 5, `the damage is there: ${hurt.powers.dr.length} resistances`);
  const found = await trace();
  for ( const t of found ) ctx.log(`preview [past-repairs${t.preselect ? ", ticked" : ""}${t.fixable ? "" : ", report only"}] ${t.text}`);
  ctx.expect(found.filter(t => t.fixable).length === 1 && !found.some(t => t.preselect), "the ring's effects are offered for removal, not ticked");
  ctx.expect(found.some(t => !t.fixable && /200/.test(t.text)), "the emptied Backpack is reported, with the coins its backup shows");
  const mended = await repair({ checks: ["past-repairs"] });
  ctx.expect((mended.results ?? []).length === 1 && mended.results[0].ok, "one repair, successful");
  const mendedSheet = await read(), ring = mendedSheet.items[ids.resist];
  const asleep = ring.effects.filter(e => (e.type === "enchantment") && e.disabled);
  ctx.expect(asleep.length === ring.effects.length, `the ring keeps no effect at work, only ${asleep.length} dormant enchantment profile(s)`);
  ring.effects = [];
  const after = differences(healthy, mendedSheet).filter(d => !/system\/currency/.test(d));
  ctx.expect(!after.length, `the sheet is the healthy one again, coins aside${after.length ? ` — ${after.slice(0, 8).join(" ; ")}` : ""}`);
  await ctx.clientErrors();
}

export default {
  name: "diagnostic-repairs-harmless — no repair gives a sheet a power its items do not give, nor empties a container",
  covers: ["module/scripts/runtime/diagnostic/", "module/scripts/core/diagnostic/"],
  run: ctx => play(ctx)
};
