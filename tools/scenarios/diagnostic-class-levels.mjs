/**
 * Issue #456 (Discord, 2026-12-16): after the world diagnostic and its repair, characters went back to level 1 (ddb-importer and
 * Plutonium sheets). `clean-midi` replaced classes, subclasses, origins and feats by their official version, losing `system.levels`,
 * the advancement choices (`system.advancement.*.value`) and the spent hit dice. Since the fix, such items are only cleaned in place.
 *
 * Synthetic level 5 Fighters, built from the Player's Handbook (class, subclass, background, species, a feat with a choice, one granted
 * feature), advancement values filled (hit points per level, skills, subclass, granted item), 2 hit dice spent, owned by a player:
 *  a. `flags.dae` on the class, `flags.itemacro` on the background: flags removed in place, levels, HP, hit dice and choices
 *     unchanged, even with the option « Replace with the official version » ticked; opposites: with that option, a flagged Longsword
 *     and Fire Bolt are still replaced (by default they are only cleaned in place: diagnostic-no-loss); a second scan has nothing to repair;
 *  b. no bad flag, every item from `Compendium.world.ddb-…` with `flags.ddbimporter`: nothing to repair, nothing changed;
 *  c. Plutonium style (no source), `flags.autoanimations` on the feat: flag removed, choices kept;
 *  d. the restore of case a's backup gives the sheet back exactly;
 *  e. `phb3-items`: an outdated feat with recorded choices is listed to redo by hand and untouched; an outdated feature without
 *     choices (Action Surge) is still replaced.
 * Actors and backups are removed.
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
const ids = { classId: c._id, featId: f._id, backgroundId: b._id };
if ( args.variant === "a" ) {
  c.flags.dae = { test: true }; b.flags.itemacro = { macro: { name: "test" } };
  // Opposites: a plain flagged weapon and spell are still replaced by their official version.
  const weapon = await first([P + ".equipment"], e => (e.type === "weapon") && (e.system?.identifier === "longsword"));
  const spell = await first([P + ".spells"], e => (e.type === "spell") && (e.system?.identifier === "fire-bolt"));
  for ( const [doc, flag, key] of [[weapon, "midi-qol", "weaponId"], [spell, "dae", "spellId"]] ) {
    if ( !doc ) continue;
    const d = data(doc); d.flags[flag] = { test: true }; ids[key] = d._id; items.push(d);
  }
}
if ( args.variant === "b" ) for ( const i of items ) {
  i._stats = { compendiumSource: "Compendium.world.ddb-import-items.Item." + foundry.utils.randomID() };
  i.flags.ddbimporter = { id: Math.floor(Math.random() * 1e6), dndbeyond: { test: true } };
}
if ( args.variant === "c" ) {
  for ( const i of items ) { i._stats = {}; i.flags.plutonium = { page: "test", source: "XPHB" }; }
  f.flags.autoanimations = { isEnabled: true };
}
let list = items;
if ( args.variant === "e" ) {
  // An outdated feat with recorded choices (by hand), and an outdated feature without any (still replaced).
  f.system.identifier = f.system.identifier + "-old"; list = [f];
  const surge = await first([P + ".classes"], e => (e.type === "feat") && (e.system?.identifier === "action-surge"));
  if ( surge ) { const d = data(surge); d.system.identifier = "action-surge-old"; ids.surgeId = d._id; list.push(d); }
}
const player = game.users.find(u => !u.isGM);
const actor = await Actor.implementation.create({ name: args.name, type: "character", items: list,
  system: { abilities: { con: { value: 14 } } },
  ownership: { default: 0, ...(player ? { [player.id]: 3 } : {}) }, flags: { "${MODULE_ID}": { scenario: args.scenario } } }, { keepEmbeddedIds: true });
return { actorId: actor.id, ...ids, feat: feat.name };`;

// What the defect would destroy, read on the sheet.
const SNAPSHOT = `
const a = game.actors.get(args.actorId);
if ( !a ) return null;
const advOf = i => { const adv = i._source.system?.advancement ?? {};
  return Object.fromEntries((Array.isArray(adv) ? adv : Object.values(adv)).map(x => [x._id, x.value ?? {}]).filter(([, v]) => Object.keys(v).length)); };
return { level: a.system.details?.level, hpMax: a.system.attributes?.hp?.max, prof: a.system.attributes?.prof,
  items: a.items.contents.map(i => ({ id: i.id, name: i.name, type: i.type, levels: i._source.system?.levels, hdSpent: i._source.system?.hd?.spent,
    src: i._source._stats?.compendiumSource ?? null, identifier: i._source.system?.identifier ?? null, adv: advOf(i),
    bad: Object.keys(i._source.flags ?? {}).filter(k => ["dae", "itemacro", "midi-qol", "autoanimations"].includes(k)) })).sort((x, y) => x.id.localeCompare(y.id)) };`;

const short = s => JSON.stringify(s);

export default {
  name: "diagnostic-class-levels — issue #456: the world diagnostic's repairs keep class levels, advancement choices and spent hit dice",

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
    const scanAndRepair = async (label, check, actorId, options={}) => {
      const root = `Actor.${actorId}`;
      const scan = await api("diagnosticScan", { checks: [check] });
      const task = (scan[check] ?? []).find(t => t.root?.uuid === root);
      ctx.log(`${label}: ${check} preview — ${task ? `${task.text} (preselected: ${task.preselect}, repairable: ${task.fixable})` : "no task"}`);
      const before = await snap(actorId);
      if ( !task?.fixable ) return { before, after: before, task, repaired: null };
      const repaired = await api("diagnosticRepair", { checks: [check], roots: [root], options });
      if ( repaired.backup?.uuid ) backups.push(repaired.backup.uuid);
      ctx.log(`${label}: repair — ${repaired.results?.map(r => `${r.ok ? "ok" : "FAILED"}: ${r.line}`).join(" | ") || "nothing"}`);
      return { before, after: await snap(actorId), task, repaired };
    };

    const rescanEmpty = async (label, check, actorId) => {
      const again = await api("diagnosticScan", { checks: [check] });
      const left = (again[check] ?? []).filter(t => t.root?.uuid === `Actor.${actorId}`);
      ctx.expect(!left.some(t => t.fixable), `${label}: a second ${check} scan has nothing left to repair (${left.map(t => t.text).join(" | ") || "nothing"})`);
    };
    const itemOf = (shot, id) => shot?.items.find(i => i.id === id);

    // a. Midi-family flags on the class and on the background; a flagged weapon and spell as opposites. The replacement option is
    // ticked: the class and the background are cleaned in place all the same.
    const a = await build("a", "DAS class levels A (test)");
    if ( !ctx.expect(!!a?.actorId, `case a: actor built (${a?.error ?? a?.feat ?? ""})`) ) return;
    const ra = await scanAndRepair("case a (dae on class, replace option on)", "clean-midi", a.actorId, { "clean-midi": { replace: true } });
    ctx.expect(ra.before.level === 5, `case a: the test sheet is level 5 before the repair (${ra.before.level})`);
    ctx.expect(!!ra.task && ra.task.preselect, "case a: clean-midi lists the sheet, preselected (player owner)");
    ctx.expect(!/♻ (Fighter|Acolyte)/.test(ra.task?.text ?? ""), "case a: the preview does not replace the class nor the background");
    compare("case a", ra.before, ra.after);
    for ( const id of [a.classId, a.backgroundId] ) {
      const it = itemOf(ra.after, id);
      ctx.expect(!!it && !it.bad.length, `case a: ${it?.name}: Midi-family flags removed in place (${itemOf(ra.before, id)?.bad} → ${it?.bad})`);
    }
    for ( const id of [a.weaponId, a.spellId].filter(Boolean) ) {
      const it = itemOf(ra.after, id);
      ctx.expect(new RegExp(`♻ ${itemOf(ra.before, id)?.name} ←`).test(ra.task?.text ?? "") && !!it && !it.bad.length,
        `case a: the flagged ${it?.type} « ${it?.name} » is still replaced by its official version`);
    }
    if ( !a.weaponId || !a.spellId ) ctx.log("case a: Longsword or Fire Bolt not found in the Handbook: opposite partly skipped");
    await rescanEmpty("case a", "clean-midi", a.actorId);

    // d. The repair's backup gives the sheet back.
    if ( ra.repaired?.backup?.uuid ) {
      const list = await api("diagnosticBackups");
      ctx.expect((list ?? []).some(b => b.uuid === ra.repaired.backup.uuid), "case d: the repair's backup is listed");
      const back = await api("diagnosticRestore", { uuid: ra.repaired.backup.uuid });
      if ( back?.before?.uuid ) backups.push(back.before.uuid);
      const restored = await snap(a.actorId);
      ctx.expect(short(restored) === short(ra.before), "case d: the restored sheet is identical to the sheet before the repair");
    } else ctx.expect(false, "case d: case a made a backup to restore");

    // b. ddb-importer: no bad flag, unofficial sources only: nothing to do, nothing replaced.
    const b = await build("b", "DAS class levels B (test)");
    if ( ctx.expect(!!b?.actorId, "case b: actor built") ) {
      const rb = await scanAndRepair("case b (ddb sources)", "clean-midi", b.actorId);
      ctx.expect(!rb.task?.fixable, `case b: clean-midi has nothing to repair (${rb.task?.text ?? "no task"})`);
      compare("case b", rb.before, rb.after);
      const ddb = await api("diagnosticScan", { checks: ["ddb"] });
      ctx.log(`case b: ddb check preview — ${(ddb.ddb ?? []).filter(t => t.root?.uuid === `Actor.${b.actorId}`).map(t => t.text).join(" | ") || "nothing"}`);
    }

    // c. Plutonium: the class has no bad flag and no source; the feat (with advancements) has an `autoanimations` flag.
    const c = await build("c", "DAS class levels C (test)");
    if ( ctx.expect(!!c?.actorId, "case c: actor built") ) {
      const rc = await scanAndRepair("case c (plutonium, autoanimations on the feat)", "clean-midi", c.actorId);
      compare("case c", rc.before, rc.after);
      ctx.expect(!itemOf(rc.after, c.featId)?.bad.length, "case c: the feat's autoanimations flag removed in place");
      await rescanEmpty("case c", "clean-midi", c.actorId);
    }

    // e. phb3-items: the outdated feat with choices is listed by hand and untouched; the outdated feature without choices is replaced.
    const e = await build("e", "DAS class levels E (test)");
    if ( ctx.expect(!!e?.actorId, `case e: actor built (${e?.feat ?? ""})`) ) {
      const re = await scanAndRepair(`case e (phb3-items, ${e.feat})`, "phb3-items", e.actorId);
      ctx.expect(new RegExp(`✋ ${e.feat}`).test(re.task?.text ?? ""), `case e: the feat with choices is listed to redo by hand (${re.task?.text ?? "—"})`);
      compare("case e", re.before, re.after, { only: [e.featId] });
      ctx.expect(itemOf(re.after, e.featId)?.identifier === itemOf(re.before, e.featId)?.identifier, "case e: the feat with choices is not replaced");
      if ( e.surgeId ) ctx.expect(itemOf(re.after, e.surgeId)?.identifier === "action-surge",
        `case e: the outdated feature without choices is still replaced (${itemOf(re.after, e.surgeId)?.identifier})`);
      else ctx.log("case e: Action Surge not found: opposite skipped");
    }
  }
};
