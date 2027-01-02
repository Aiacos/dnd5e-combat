/**
 * §885: the "past-repairs" check of the world diagnostic: what older versions of these repairs left on sheets (core/diagnostic/past-repairs.mjs).
 * Lists only what is certain or says it is not; nothing is ever ticked. A purse emptied is reported, never refilled: the coins may have
 * been spent since, only the GM knows.
 */
import { esc, loc, logQuiet } from "../shared.mjs";
import { backupRoots, listBackups, rootDocument, rootOf } from "./backup.mjs";
import { fresh } from "./fresh.mjs";
import { referenceReader } from "./reference.mjs";
import { emptiedContainers, savedWithout, wrongCopies } from "../../core/diagnostic/past-repairs.mjs";
import { withDataFixes } from "../../core/content/data-fixes.mjs";
import { contentOf } from "../../adapter/content/content.mjs";

const t = (key, data) => loc(`Diagnostic.PastRepairs.${key}`, data);
const WRONG_EFFECTS = ["item-effects", "phb-effects"];

/** The backups made before one of these checks, read once each, most recent first. */
function backupsReader() {
  let list = null;
  const read = new Map();
  return async function* (checks) {
    list ??= await listBackups();
    for ( const b of list.filter(b => b.checks.some(c => checks.includes(c))) ) {
      if ( !read.has(b.uuid) ) read.set(b.uuid, await backupRoots(b.uuid).catch(logQuiet) ?? []);
      yield { ...b, data: read.get(b.uuid) };
    }
  };
}

/** The item in a root's saved data. */
const savedItem = (root, item) => (root.type === "Item") ? root.data : (root.data?.items ?? []).find(i => i._id === item.id) ?? null;

/** The wrong copies on this item now, compared with its original and the official items of its identifier. */
async function wrongOn(item, reader) {
  if ( !item.effects.size ) return null;
  const own = await reader.own(item);
  const fixed = doc => withDataFixes(doc.toObject(), contentOf(doc).entry?.dataFixes).data;   // what the engine itself gives is not wrong
  const others = (await reader.namesakes(item, { all: true })).filter(d => d.uuid !== own?.doc.uuid);
  return wrongCopies(item.toObject(), own ? fixed(own.doc) : null, others.map(d => d.toObject()));
}

/**
 * The tasks of the check over these items.
 * @param {Item[]} items
 * @param {(item: Item) => string} whereOf  The "sheet — item" label.
 */
export async function pastRepairTasks(items, whereOf) {
  const tasks = [];
  const reader = referenceReader(), backups = backupsReader();
  for ( const scanned of items ) {
    const wrong = await wrongOn(scanned, reader);
    if ( !wrong ) continue;
    const root = rootOf(scanned), names = esc(wrong.names.join(", "));
    let proof = null;
    for await ( const b of backups(WRONG_EFFECTS) ) {
      const saved = b.data.find(r => r.uuid === root?.uuid);
      if ( saved && savedWithout(savedItem(saved, scanned), wrong.ids) ) { proof = b.name; break; }
    }
    const text = [t(`Effects.${wrong.reason}`, { names }), proof ? t("Proof", { backup: esc(proof) }) : t("NoProof")].join(" ");
    // A backup does not make a partial set wrong: the GM may have removed the others since and kept the right one.
    if ( !wrong.whole || !(wrong.sure || proof) ) { tasks.push({ root, where: whereOf(scanned), text: `${text} ${t("Partial")}` }); continue; }
    tasks.push({ root, where: whereOf(scanned), text, preselect: false,
      apply: async () => {
        const item = fresh(scanned);
        const now = await wrongOn(item, referenceReader());
        const ids = wrong.ids.filter(id => now?.ids.includes(id));
        if ( ids.length ) await item.deleteEmbeddedDocuments("ActiveEffect", ids);
        return t("Removed", { names });
      } });
  }
  const told = new Set();
  for await ( const b of backups(["clean-midi"]) ) for ( const saved of b.data ) {
    const doc = rootDocument(saved);
    if ( !doc?.items || !saved.data ) continue;
    for ( const c of emptiedContainers(saved.data.items, doc.items.map(i => i.toObject())) ) {
      if ( told.has(`${saved.uuid}.${c.id}`) ) continue;   // the most recent backup that shows coins
      told.add(`${saved.uuid}.${c.id}`);
      const coins = Object.entries(c.currency).map(([k, v]) => `${v} ${CONFIG.DND5E.currencies?.[k]?.abbreviation ?? k}`).join(", ");
      tasks.push({ root: { type: saved.type, uuid: saved.uuid, name: doc.name }, where: `<b>${esc(doc.name)}</b> — ${esc(c.name)}`,
        text: t("Coins", { coins: esc(coins), backup: esc(b.name) }) });
    }
  }
  return tasks;
}
