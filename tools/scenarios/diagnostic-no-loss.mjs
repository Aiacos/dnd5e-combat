/**
 * Diagnostic without loss (issue #456 follow-up, study of 2026-12-16): the world diagnostic's repairs never make a sheet lose anything.
 *
 * A level 5 Fighter built from the Player's Handbook (class, subclass, background, species, a feat with a choice, a granted feature,
 * advancement values filled, 2 hit dice spent, current and temporary HP, spell slots, currency), owned by a player, carrying Midi
 * traces, with:
 *  - a Longsword edited by hand (magical bonus +1, description, damage, price), equipped, `flags.midi-qol`, a favourite;
 *  - Fire Bolt renamed by hand, `flags.dae`, a favourite;
 *  - Walloping Ammunition (Dungeon Master's Guide, enchantment effect) without its effect, edited by hand, equipped, attuned, not
 *    identified, 17 of them, inside a Backpack that holds a Rope too, a favourite.
 * Two passes, each on a fresh copy of that sheet, every repair of every check limited to it:
 *  1. as the window ticks them, default options: nothing on the sheet changes but the Midi flags and the missing enchantment (the
 *     ammunition keeps its id and every field); the preview names the replacement option;
 *  2. everything ticked, options on (« Replace with the official version »): only the Longsword and Fire Bolt are replaced (same id, the
 *     state the replacement keeps), the ammunition is rebuilt with every field, everything else on the sheet unchanged, favourites kept.
 * Plus: a subclass under its pre-3.0.0 identifier, cited by a formula: listed, with its warning, not ticked.
 * On Core ≤ 0.305.1 pass 1 fails (the Longsword, Fire Bolt and the ammunition lose their edits, the ammunition its id, favourites go).
 * Actors and backups are removed.
 */
const MODULE_ID = "dnd5e-combat";
const EDITED = "<p>Edited by hand (diagnostic-no-loss).</p>";

// Builds the test sheet in the GM's client. `args`: { name, scenario }. Returns the ids, or { error }.
export const BUILD = `
const P = "dnd-players-handbook";
const first = async (packIds, pred) => {
  for ( const id of packIds ) {
    const pack = game.packs.get(id); if ( !pack ) continue;
    const index = [...await pack.getIndex({ fields: ["system.identifier", "system.classIdentifier"] })].sort((x, y) => x.name.localeCompare(y.name));
    const hit = index.find(pred); if ( hit ) return pack.getDocument(hit._id);
  }
  return null;
};
const advList = d => Array.isArray(d.system.advancement) ? d.system.advancement : Object.values(d.system.advancement ?? {});
const choiceFeat = async packIds => {
  for ( const id of packIds ) {
    const pack = game.packs.get(id); if ( !pack ) continue;
    const docs = (await pack.getDocuments({ type: "feat" })).sort((x, y) => x.name.localeCompare(y.name));
    const hit = docs.find(d => advList(d.toObject()).some(a => (a.type === "Trait") && (a.configuration?.choices ?? []).some(c => c.pool?.length)));
    if ( hit ) return hit;
  }
  return null;
};
const byId = (type, identifier, packs) => first(packs, e => (e.type === type) && (e.system?.identifier === identifier));
const cls = await byId("class", "fighter", [P + ".classes"]);
const sub = await first([P + ".classes"], e => (e.type === "subclass") && (e.system?.classIdentifier === "fighter"));
const bg = await first([P + ".origins"], e => e.type === "background");
const race = await first([P + ".origins"], e => e.type === "race");
const feat = await choiceFeat([P + ".feats", P + ".origins"]);
const sword = await byId("weapon", "longsword", [P + ".equipment"]);
const bolt = await byId("spell", "fire-bolt", [P + ".spells"]);
const pack = await byId("container", "backpack", [P + ".equipment", "dnd5e.equipment24"]);
const rope = await first([P + ".equipment", "dnd5e.equipment24"], e => e.system?.identifier === "rope");
const ammo = await fromUuid("Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgWallopingAmmu");
const found = { cls, sub, bg, race, feat, sword, bolt, pack, rope, ammo };
const missing = Object.entries(found).filter(([, d]) => !d).map(([k]) => k);
if ( missing.length ) return { error: "not found: " + missing.join(", ") };
if ( !ammo.effects.some(e => e.type === "enchantment") ) return { error: "Walloping Ammunition has no enchantment effect" };
const data = doc => { const d = doc.toObject(); d._id = foundry.utils.randomID(); d._stats = { compendiumSource: doc.uuid }; return d; };
const [c, s, b, r, f, w, fb, bp, rp, am] = [cls, sub, bg, race, feat, sword, bolt, pack, rope, ammo].map(data);
c.system.levels = 5;
foundry.utils.setProperty(c, "system.hd.spent", 2);
const fill = (item, level) => {
  for ( const a of advList(item) ) {
    if ( (a.level ?? 0) > level ) continue;
    if ( a.type === "HitPoints" ) a.value = { 1: "max", 2: 6, 3: 7, 4: 8, 5: 9 };
    else if ( a.type === "Subclass" ) a.value = { document: s._id, uuid: sub.uuid };
    else if ( a.type === "Trait" ) {
      const chosen = [...(a.configuration?.grants ?? []), ...(a.configuration?.choices ?? []).flatMap(ch => (ch.pool ?? []).slice(0, ch.count ?? 1))];
      if ( chosen.length ) a.value = { chosen };
    }
  }
};
fill(c, 5); fill(b, 1); fill(r, 1); fill(f, 1);
const items = [c, s, b, r, f];
const grant = advList(c).find(a => (a.type === "ItemGrant") && (a.level === 1) && a.configuration?.items?.length);
if ( grant ) {
  const g = await fromUuid(grant.configuration.items[0].uuid ?? grant.configuration.items[0]);
  if ( g ) {
    const gd = data(g);
    foundry.utils.setProperty(gd, "flags.dnd5e.advancementOrigin", c._id + "." + grant._id);
    if ( gd.system.uses?.max ) gd.system.uses.spent = 1;
    grant.value = { added: { [gd._id]: g.uuid } };
    items.push(gd);
  }
}
// The Longsword edited by hand, with a Midi trace.
Object.assign(w.system, { magicalBonus: 1, equipped: true, identified: true, price: { value: 999, denomination: "gp" } });
w.system.description.value = ${JSON.stringify(EDITED)};
foundry.utils.setProperty(w, "system.damage.base.denomination", 10);
w.flags["midi-qol"] = { onUseMacroName: "test" };
// Fire Bolt renamed by hand, with a DAE trace.
fb.name = "Fire Bolt (my own)"; fb.flags.dae = { macro: "x" };
Object.assign(fb.system, { method: "spell", prepared: 1 });
// The Backpack holds the Rope and the Walloping Ammunition, which lost its effect and was edited by hand.
rp.system.container = bp._id; am.system.container = bp._id;
am.effects = [];
Object.assign(am.system, { quantity: 17, equipped: true, attuned: true, identified: false, price: { value: 77, denomination: "sp" } });
am.system.description.value = ${JSON.stringify(EDITED)};
am.sort = 123456;
items.push(w, fb, bp, rp, am);
const player = game.users.find(u => !u.isGM);
const actor = await Actor.implementation.create({ name: args.name, type: "character", items,
  system: {
    abilities: { con: { value: 14 } }, attributes: { hp: { value: 31, temp: 5 } }, currency: { gp: 123, sp: 45, cp: 6 },
    spells: { spell1: { value: 1, override: 2 } },
    favorites: [w, fb, am].map((i, n) => ({ type: "item", id: ".Item." + i._id, sort: (n + 1) * 100000 }))
  },
  flags: { "midi-qol": { test: true }, "${MODULE_ID}": { scenario: args.scenario } },
  ownership: { default: 0, ...(player ? { [player.id]: 3 } : {}) } }, { keepEmbeddedIds: true });
return { actorId: actor.id, swordId: w._id, boltId: fb._id, ammoId: am._id, packId: bp._id, ropeId: rp._id, classId: c._id,
  ammoEffects: ammo.effects.map(e => e.id) };`;

// A subclass under its pre-3.0.0 identifier, cited by a formula in a homebrew feat.
const BUILD_SUB = `
const uuid = "Compendium.dnd-players-handbook.classes.Item.phbpdnOathOfVeng";
const ref = await fromUuid(uuid);
if ( ref?.system?.identifier !== "oath-vengeance" ) return { error: "Player's Handbook 3.0.0 not installed" };
const d = ref.toObject(); d._stats = { compendiumSource: uuid }; d.system.identifier = "vengeance";
const feat = { name: "Homebrew vengeance strike", type: "feat", system: { description: { value: "<p>[[/r 1d6 + @scale.vengeance.bonus]]</p>" } } };
const actor = await Actor.implementation.create({ name: args.name, type: "character", items: [d, feat],
  flags: { "${MODULE_ID}": { scenario: args.scenario } } });
return { actorId: actor.id };`;

// What a repair must not lose, read on the sheet (source data; HP max and slots as prepared). The basic actions DAS gives a new
// actor on its own (runtime/turn/basics.mjs) may arrive during the test: they are not the repair's doing and are left out.
export const SNAPSHOT = `
const a = game.actors.get(args.actorId);
if ( !a ) return null;
const advOf = i => Object.fromEntries(Object.values(i._source.system?.advancement ?? {}).map(x => [x._id, x.value ?? {}]).filter(([, v]) => Object.keys(v).length));
const j = v => JSON.stringify(v ?? null);
return {
  level: a.system.details?.level, hp: { max: a.system.attributes.hp.max, value: a.system.attributes.hp.value, temp: a.system.attributes.hp.temp },
  slots: { max: a.system.spells?.spell1?.max, value: a.system.spells?.spell1?.value }, currency: j(a._source.system.currency),
  favorites: (a._source.system.favorites ?? []).map(f => f.id).sort(),
  items: a.items.contents.filter(i => !i.getFlag("dnd5e", "cachedFor") && !i.getFlag("${MODULE_ID}", "basicAction")).map(i => { const s = i._source.system ?? {}; return {
    id: i.id, name: i._source.name, type: i.type, identifier: s.identifier ?? null, levels: s.levels ?? null, hdSpent: s.hd?.spent ?? null,
    adv: j(advOf(i)), quantity: s.quantity ?? null, equipped: s.equipped ?? null, attuned: s.attuned ?? null, identified: s.identified ?? null,
    spent: s.uses?.spent ?? null, container: s.container ?? null, sort: i._source.sort, magicalBonus: s.magicalBonus ?? null,
    description: s.description?.value ?? null, damage: j(s.damage), price: j(s.price), dnd5eFlags: j(i._source.flags?.dnd5e),
    effects: i.effects.map(e => e.id).sort(), midi: Object.keys(i._source.flags ?? {}).filter(k => ["midi-qol", "dae"].includes(k)) }; })
    .sort((x, y) => x.id.localeCompare(y.id))
};`;

export const STATE = ["quantity", "equipped", "attuned", "identified", "spent", "container"];
export const CONTENT = ["name", "magicalBonus", "description", "damage", "price", "dnd5eFlags", "sort"];
export const BUILD_FIELDS = ["type", "identifier", "levels", "hdSpent", "adv"];

export default {
  name: "diagnostic-no-loss — the world diagnostic's repairs, by default and with everything ticked, make a levelled sheet lose nothing it did not ask to replace",
  covers: ["module/scripts/runtime/diagnostic/", "module/scripts/core/diagnostic/"],

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 300000 });
    const script = async (code, args) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const actors = [], backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));
    const snap = actorId => script(SNAPSHOT, { actorId });
    const build = async name => {
      const res = await script(BUILD, { name, scenario: "diagnostic-no-loss" });
      if ( res?.actorId ) actors.push(res.actorId);
      return res;
    };

    // Compares two snapshots. `replaced`: ids whose content may change (state still kept). `rebuilt`: ids that gain effects.
    const compare = (label, before, after, { replaced=[], rebuilt=[] }={}) => {
      const same = (what, x, y) => ctx.expect(JSON.stringify(x) === JSON.stringify(y), `${label}: ${what} kept (${JSON.stringify(x)} → ${JSON.stringify(y)})`);
      same("character level", before.level, after?.level);
      same("hit points (max, current, temporary)", before.hp, after?.hp);
      same("level 1 spell slots (max, left)", before.slots, after?.slots);
      same("currency", before.currency, after?.currency);
      same("favourites", before.favorites, after?.favorites);
      for ( const old of before.items ) {
        const now = after?.items.find(i => i.id === old.id);
        if ( !ctx.expect(!!now, `${label}: ${old.type} « ${old.name} » still on the sheet, same id`) ) continue;
        const fields = [...BUILD_FIELDS, ...STATE, ...(replaced.includes(old.id) ? [] : CONTENT)];
        const lost = fields.filter(k => JSON.stringify(old[k]) !== JSON.stringify(now[k]));
        if ( lost.length ) ctx.log(`   ${old.name}: ${lost.map(k => `${k} ${String(JSON.stringify(old[k])).slice(0, 80)} → ${String(JSON.stringify(now[k])).slice(0, 80)}`).join(" ; ")}`);
        ctx.expect(!lost.length, `${label}: « ${old.name} »${replaced.includes(old.id) ? " (replaced as asked)" : ""} keeps ${fields.length} fields${lost.length ? `, lost: ${lost.join(", ")}` : ""}`);
        const goneEffects = rebuilt.includes(old.id) || replaced.includes(old.id) ? [] : old.effects.filter(e => !now.effects.includes(e));
        ctx.expect(!goneEffects.length, `${label}: « ${old.name} » keeps its effects${goneEffects.length ? ` (lost ${goneEffects.join(", ")})` : ""}`);
      }
      const added = (after?.items ?? []).filter(i => !before.items.some(o => o.id === i.id));
      ctx.expect(!added.length, `${label}: no item added under a new id (${added.map(i => i.name).join(", ") || "none"})`);
    };

    // 1. As the window ticks: preselected tasks only, default options.
    const one = await build("DAS no loss 1 (test)");
    if ( !ctx.expect(!!one?.actorId, `pass 1: sheet built (${one?.error ?? "ok"})`) ) return;
    const root1 = `Actor.${one.actorId}`;
    const before1 = await snap(one.actorId);
    ctx.expect((before1.level === 5) && before1.favorites.length === 3, `pass 1: level 5 sheet with 3 favourites (${before1.level}, ${before1.favorites.length})`);
    const scan = await api("diagnosticScan", {});
    const mine = Object.values(scan).flat().filter(t => t.root?.uuid === root1);
    ctx.log(`pass 1: preview — ${mine.map(t => `[${t.check}${t.preselect ? ", ticked" : ""}] ${t.text}`).join(" | ")}`);
    const midi = mine.find(t => t.check === "clean-midi");
    ctx.expect(!!midi?.preselect, "pass 1: clean-midi lists the sheet, ticked (player character)");
    ctx.expect(/Replace with the official version|Remplacer par la version officielle/.test(midi?.text ?? ""),
      "pass 1: the preview names what the replacement option would do");
    const effects = mine.find(t => t.check === "item-effects");
    ctx.expect(!!effects?.preselect && /same id|même id/.test(effects?.text ?? ""), `pass 1: item-effects lists the ammunition, ticked, rebuilt under the same id (${effects?.text ?? "—"})`);
    const r1 = await api("diagnosticRepair", { roots: [root1], preselected: true });
    if ( r1.backup?.uuid ) backups.push(r1.backup.uuid);
    ctx.log(`pass 1: repair — ${(r1.results ?? []).map(r => `${r.ok ? "ok" : "FAILED"} [${r.check}] ${r.line}`).join(" | ")}`);
    ctx.expect((r1.results ?? []).length && r1.results.every(r => r.ok), "pass 1: every repair succeeds");
    await new Promise(resolve => setTimeout(resolve, 1500));
    const after1 = await snap(one.actorId);
    compare("pass 1", before1, after1, { rebuilt: [one.ammoId] });
    const ammo1 = after1?.items.find(i => i.id === one.ammoId);
    ctx.expect(one.ammoEffects.every(e => ammo1?.effects.includes(e)), `pass 1: the ammunition has its enchantment (${ammo1?.effects ?? "—"})`);
    ctx.expect(!after1?.items.some(i => i.midi.length), "pass 1: no Midi or DAE flag left on the items");

    // 2. Everything ticked, options on.
    const two = await build("DAS no loss 2 (test)");
    if ( !ctx.expect(!!two?.actorId, `pass 2: sheet built (${two?.error ?? "ok"})`) ) return;
    const root2 = `Actor.${two.actorId}`;
    const before2 = await snap(two.actorId);
    const r2 = await api("diagnosticRepair", { roots: [root2], options: { "clean-midi": { replace: true }, ddb: { lock: true } } });
    if ( r2.backup?.uuid ) backups.push(r2.backup.uuid);
    ctx.log(`pass 2: repair — ${(r2.results ?? []).map(r => `${r.ok ? "ok" : "FAILED"} [${r.check}] ${r.line}`).join(" | ")}`);
    ctx.expect((r2.results ?? []).length && r2.results.every(r => r.ok), "pass 2: every repair succeeds");
    await new Promise(resolve => setTimeout(resolve, 1500));
    const after2 = await snap(two.actorId);
    compare("pass 2", before2, after2, { replaced: [two.swordId, two.boltId], rebuilt: [two.ammoId] });
    const sword = after2?.items.find(i => i.id === two.swordId);
    ctx.expect(sword?.magicalBonus !== 1 && sword?.description !== `${EDITED}`, "pass 2: the Longsword was replaced, as the option asks (its edits gone)");
    const ammo2 = after2?.items.find(i => i.id === two.ammoId);
    ctx.expect(two.ammoEffects.every(e => ammo2?.effects.includes(e)), `pass 2: the ammunition has its enchantment (${ammo2?.effects ?? "—"})`);

    // 3. A subclass whose rename would break a formula: listed with its warning, not ticked.
    const sub = await script(BUILD_SUB, { name: "DAS no loss subclass (test)", scenario: "diagnostic-no-loss" });
    if ( sub?.actorId ) actors.push(sub.actorId);
    if ( sub?.error ) { ctx.log(`subclass: ${sub.error}: not applicable`); return; }
    const subScan = await api("diagnosticScan", { checks: ["phb3-subclasses"] });
    const subTask = (subScan["phb3-subclasses"] ?? []).find(t => t.root?.uuid === `Actor.${sub.actorId}`);
    ctx.expect(!!subTask?.fixable && /⚠/.test(subTask.text) && !subTask.preselect,
      `subclass cited by a formula: listed with its warning, not ticked (${subTask?.text ?? "—"}, ticked: ${subTask?.preselect})`);
  }
};
