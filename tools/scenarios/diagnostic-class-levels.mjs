/**
 * Discord report of 2026-12-16: after the world diagnostic and its repair, characters went back to level 1 (sheets from ddb-importer
 * and probably Plutonium). Suspect: `clean-midi` replaces any item that `needsWork()` by the official one through `midiReplacement()`,
 * classes, subclasses, backgrounds, species and feats included, and keeps neither `system.levels`, nor the advancement choices
 * (`system.advancement.*.value`), nor the spent hit dice (`system.hd.spent`).
 *
 * Synthetic level 5 Fighters, built from the Player's Handbook (class, subclass, background, species, a feat with a choice, one granted
 * feature), advancement values filled (hit points per level, skills, subclass, granted item), 2 hit dice spent, owned by a player:
 *  a. Midi-family flags: `flags.dae` on the class, `flags.itemacro` on the background — `clean-midi` scan, then repair of that actor;
 *  b. no bad flag, every item from `Compendium.world.ddb-…` with `flags.ddbimporter`;
 *  c. Plutonium style: `flags.plutonium`, no compendium source, `flags.autoanimations` on the feat only;
 *  d. restore of case a's backup: does it give the sheet back exactly?
 *  e. `phb3-items` on an outdated Handbook feat carrying a choice: is the choice kept, and does the preview say otherwise?
 * Asserts the CORRECT behaviour (levels and choices kept): it fails where the defect is real. Actors and backups are removed.
 */
const MODULE_ID = "dnd5e-combat";

// Builds one test actor in the GM's client. `args`: { name, variant, scenario }. Returns { actorId, featId } or { error }.
const BUILD = `
const P = "dnd-players-handbook";
const first = async (packIds, pred) => {
  for ( const id of packIds ) {
    const pack = game.packs.get(id); if ( !pack ) continue;
    const index = [...await pack.getIndex({ fields: ["system.identifier", "system.classIdentifier"] })]
      .sort((x, y) => x.name.localeCompare(y.name));
    const hit = index.find(pred); if ( hit ) return pack.getDocument(hit._id);
  }
  return null;
};
const advList = d => Array.isArray(d.system.advancement) ? d.system.advancement : Object.values(d.system.advancement ?? {});
const choiceTrait = e => advList(e).some(a => (a.type === "Trait") && (a.configuration?.choices ?? []).some(c => c.pool?.length));
// A feat whose advancement asks for a choice: documents are loaded, the index does not carry advancement.
const choiceFeat = async packIds => {
  for ( const id of packIds ) {
    const pack = game.packs.get(id); if ( !pack ) continue;
    const docs = (await pack.getDocuments({ type: "feat" })).sort((x, y) => x.name.localeCompare(y.name));
    const hit = docs.find(d => choiceTrait(d.toObject())); if ( hit ) return hit;
  }
  return null;
};
const cls = await first([P + ".classes"], e => (e.type === "class") && (e.system?.identifier === "fighter"));
const sub = await first([P + ".classes"], e => (e.type === "subclass") && (e.system?.classIdentifier === "fighter"));
const bg = await first([P + ".origins"], e => e.type === "background");
const race = await first([P + ".origins"], e => e.type === "race");
const feat = await choiceFeat([P + ".feats", P + ".origins"]);
if ( !cls || !sub || !bg || !race || !feat ) return { error: "Handbook items not found: " + JSON.stringify({ cls: !!cls, sub: !!sub, bg: !!bg, race: !!race, feat: !!feat }) };
const data = doc => { const d = doc.toObject(); d._id = foundry.utils.randomID(); d._stats = { compendiumSource: doc.uuid }; return d; };
const [c, s, b, r, f] = [cls, sub, bg, race, feat].map(data);
const extra = [];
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
// One feature granted by the class's first level-1 ItemGrant, as the advancement manager does.
const grant = advList(c).find(a => (a.type === "ItemGrant") && (a.level === 1) && a.configuration?.items?.length);
if ( grant ) {
  const g = await fromUuid(grant.configuration.items[0].uuid ?? grant.configuration.items[0]);
  if ( g ) {
    const gd = data(g);
    foundry.utils.setProperty(gd, "flags.dnd5e.advancementOrigin", c._id + "." + grant._id);
    grant.value = { added: { [gd._id]: g.uuid } };
    extra.push(gd);
  }
}
const items = [c, s, b, r, f, ...extra];
if ( args.variant === "a" ) { c.flags.dae = { test: true }; b.flags.itemacro = { macro: { name: "test" } }; }
if ( args.variant === "b" ) for ( const i of items ) {
  i._stats = { compendiumSource: "Compendium.world.ddb-import-items.Item." + foundry.utils.randomID() };
  i.flags.ddbimporter = { id: Math.floor(Math.random() * 1e6), dndbeyond: { test: true } };
}
if ( args.variant === "c" ) {
  for ( const i of items ) { i._stats = {}; i.flags.plutonium = { page: "test", source: "XPHB" }; }
  f.flags.autoanimations = { isEnabled: true };
}
let list = items;
if ( args.variant === "e" ) { f.system.identifier = f.system.identifier + "-old"; list = [f]; }
const player = game.users.find(u => !u.isGM);
const actor = await Actor.implementation.create({ name: args.name, type: "character", items: list,
  system: { abilities: { con: { value: 14 } } },
  ownership: { default: 0, ...(player ? { [player.id]: 3 } : {}) }, flags: { "${MODULE_ID}": { scenario: args.scenario } } }, { keepEmbeddedIds: true });
return { actorId: actor.id, featId: f._id, classId: c._id, feat: feat.name };`;

// What the defect would destroy, read on the sheet.
const SNAPSHOT = `
const a = game.actors.get(args.actorId);
if ( !a ) return null;
const advOf = i => { const adv = i._source.system?.advancement ?? {};
  return Object.fromEntries((Array.isArray(adv) ? adv : Object.values(adv)).map(x => [x._id, x.value ?? {}]).filter(([, v]) => Object.keys(v).length)); };
return { level: a.system.details?.level, hpMax: a.system.attributes?.hp?.max, prof: a.system.attributes?.prof,
  items: a.items.contents.map(i => ({ id: i.id, name: i.name, type: i.type, levels: i._source.system?.levels, hdSpent: i._source.system?.hd?.spent,
    src: i._source._stats?.compendiumSource ?? null, adv: advOf(i) })).sort((x, y) => x.id.localeCompare(y.id)) };`;

const short = s => JSON.stringify(s);

export default {
  name: "diagnostic-class-levels — the world diagnostic's repairs keep class levels, advancement choices and spent hit dice",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 240000 });
    const script = async (code, args) => { const r = await ctx.call("run-script", { code, args, waitMs: 30000 }); return r?.result ?? r; };
    const actors = [], backups = [];
    const hadPack = JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => [])) ?? "").includes("world.das-backups");
    ctx.restore(() => api("diagnosticForget", { uuids: backups, dropPack: !hadPack, actors }));

    const build = async (variant, name) => {
      const res = await script(BUILD, { variant, name, scenario: "diagnostic-class-levels" });
      if ( res?.actorId ) actors.push(res.actorId);
      return res;
    };
    const snap = actorId => script(SNAPSHOT, { actorId });

    // Compares two snapshots; every lost value is printed and is a failure.
    const compare = (label, before, after, { only=null }={}) => {
      ctx.log(`${label}: level ${before.level} → ${after?.level}, HP max ${before.hpMax} → ${after?.hpMax}, proficiency ${before.prof} → ${after?.prof}, items ${before.items.length} → ${after?.items.length}`);
      if ( !only ) {
        ctx.expect(after?.level === before.level, `${label}: character level kept (${before.level} → ${after?.level})`);
        ctx.expect(after?.hpMax === before.hpMax, `${label}: HP max kept (${before.hpMax} → ${after?.hpMax})`);
        ctx.expect(after?.prof === before.prof, `${label}: proficiency bonus kept (${before.prof} → ${after?.prof})`);
      }
      for ( const old of before.items ) {
        if ( only && !only.includes(old.id) ) continue;
        const now = after?.items.find(i => i.id === old.id);
        if ( !ctx.expect(!!now, `${label}: ${old.type} « ${old.name} » still on the sheet`) ) continue;
        if ( old.type === "class" ) {
          ctx.expect(now.levels === old.levels, `${label}: class levels kept (${old.levels} → ${now.levels})`);
          ctx.expect(now.hdSpent === old.hdSpent, `${label}: spent hit dice kept (${old.hdSpent} → ${now.hdSpent})`);
        }
        const same = short(now.adv) === short(old.adv);
        if ( !same ) ctx.log(`   ${old.type} « ${old.name} » advancement values: ${short(old.adv).slice(0, 400)} → ${short(now.adv).slice(0, 400)}`);
        if ( now.src !== old.src ) ctx.log(`   ${old.type} « ${old.name} » source: ${old.src} → ${now.src}`);
        ctx.expect(same, `${label}: ${old.type} « ${old.name} » advancement choices kept (${Object.keys(old.adv).length} filled → ${Object.keys(now.adv).filter(k => short(now.adv[k]) === short(old.adv[k])).length} unchanged)`);
      }
      const added = (after?.items ?? []).filter(i => !before.items.some(o => o.id === i.id));
      if ( added.length ) ctx.log(`   ${label}: items added by the repair: ${added.map(i => `${i.type} « ${i.name} »`).join(", ")}`);
    };

    // Scan `check`, check the test actor's task, repair it alone; returns { before, after, task, repaired }.
    const scanAndRepair = async (label, check, actorId) => {
      const root = `Actor.${actorId}`;
      const scan = await api("diagnosticScan", { checks: [check] });
      const task = (scan[check] ?? []).find(t => t.root?.uuid === root);
      ctx.log(`${label}: ${check} preview — ${task ? `${task.text} (preselected: ${task.preselect}, repairable: ${task.fixable})` : "no task"}`);
      const before = await snap(actorId);
      if ( !task?.fixable ) return { before, after: before, task, repaired: null };
      const repaired = await api("diagnosticRepair", { checks: [check], roots: [root] });
      if ( repaired.backup?.uuid ) backups.push(repaired.backup.uuid);
      ctx.log(`${label}: repair — ${repaired.results?.map(r => `${r.ok ? "ok" : "FAILED"}: ${r.line}`).join(" | ") || "nothing"}`);
      return { before, after: await snap(actorId), task, repaired };
    };

    // a. Midi-family flags on the class and on the background.
    const a = await build("a", "DAS class levels A (test)");
    if ( !ctx.expect(!!a?.actorId, `case a: actor built (${a?.error ?? a?.feat ?? ""})`) ) return;
    const ra = await scanAndRepair("case a (dae on class)", "clean-midi", a.actorId);
    ctx.log(`case a before: ${short(ra.before.items.map(i => [i.type, i.name, i.levels ?? "", Object.keys(i.adv).length]))}`);
    ctx.expect(ra.before.level === 5, `case a: the test sheet is level 5 before the repair (${ra.before.level})`);
    ctx.expect(!!ra.task && ra.task.preselect, "case a: clean-midi lists the sheet, preselected (player owner)");
    compare("case a", ra.before, ra.after);

    // d. The repair's backup gives the sheet back.
    if ( ra.repaired?.backup?.uuid ) {
      const list = await api("diagnosticBackups");
      ctx.expect((list ?? []).some(b => b.uuid === ra.repaired.backup.uuid), "case d: the repair's backup is listed");
      const back = await api("diagnosticRestore", { uuid: ra.repaired.backup.uuid });
      if ( back?.before?.uuid ) backups.push(back.before.uuid);
      ctx.log(`case d: restore — ${(back?.lines ?? []).join(" | ").replace(/<[^>]+>/g, "")}`);
      const restored = await snap(a.actorId);
      compare("case d (restore)", ra.before, restored);
      ctx.expect(short(restored) === short(ra.before), "case d: the restored sheet is identical to the sheet before the repair");
    } else ctx.log("case d: no backup to restore (case a repaired nothing)");

    // b. ddb-importer: no bad flag, unofficial sources.
    const b = await build("b", "DAS class levels B (test)");
    if ( ctx.expect(!!b?.actorId, "case b: actor built") ) {
      const rb = await scanAndRepair("case b (ddb sources)", "clean-midi", b.actorId);
      compare("case b", rb.before, rb.after);
      const ddb = await api("diagnosticScan", { checks: ["ddb"] });
      ctx.log(`case b: ddb check preview — ${(ddb.ddb ?? []).filter(t => t.root?.uuid === `Actor.${b.actorId}`).map(t => t.text).join(" | ") || "nothing"}`);
    }

    // c. Plutonium: the class has no bad flag and no source; only the feat has an `autoanimations` flag.
    const c = await build("c", "DAS class levels C (test)");
    if ( ctx.expect(!!c?.actorId, "case c: actor built") ) {
      const rc = await scanAndRepair("case c (plutonium, autoanimations on the feat)", "clean-midi", c.actorId);
      compare("case c", rc.before, rc.after);
    }

    // e. phb3-items on an outdated Handbook feat that carries a choice.
    const e = await build("e", "DAS class levels E (test)");
    if ( ctx.expect(!!e?.actorId, `case e: actor built (${e?.feat ?? ""})`) ) {
      const re = await scanAndRepair(`case e (phb3-items, ${e.feat})`, "phb3-items", e.actorId);
      ctx.expect(!!re.task, "case e: phb3-items lists the outdated feat");
      compare("case e", re.before, re.after, { only: [e.featId] });
      const lost = short(re.before.items.find(i => i.id === e.featId)?.adv) !== short(re.after?.items.find(i => i.id === e.featId)?.adv);
      ctx.expect(!lost || /choi|advancement|avancement/i.test(re.task?.text ?? ""),
        `case e: if the choice is lost, the preview says so (preview: ${re.task?.text ?? "—"})`);
    }
  }
};
