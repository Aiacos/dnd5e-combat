/**
 * §729: the before/after guard of the world diagnostic. Every repair goes through `repairGuarded` (index.mjs): the task's root is
 * copied in memory and summarized, the task runs, the root is summarized again. A loss the task did not announce (a class emptied,
 * an item gone, a quantity down — core/diagnostic/sheet-summary.mjs) puts that root back as it was just before this task, from the
 * copy; the other repairs of the pass stay. The task is reported failed, with the losses in plain words.
 *
 * What a task announces is internal to the Core: `task.removes` (ids of the items it deletes), and `EFFECTS` (checks that add, remove
 * or replace effects, so that the values effects move may go down). A check that declares nothing may lose nothing.
 *
 * §885: a power nobody chose is damage too. Whatever the task and whatever it declares, an effect newly at work must be one the item's own
 * original gives (reference.mjs, `vouched`), and nothing may be written on the sheet's own resistances, immunities, vulnerabilities or
 * languages. Otherwise the root is put back, as for a loss.
 */
import { MODULE_ID } from "../../constants.mjs";
import { actorSummary, gainsOf, lossesOf, worldItemSummary } from "../../core/diagnostic/sheet-summary.mjs";
import { restoreRoot, rootDocument, snapshot } from "./backup.mjs";
import { vouched } from "./reference.mjs";
import { isSensitive } from "../../core/diagnostic/effect-roles.mjs";
import { esc, loc } from "../shared.mjs";

/** Checks whose repairs change effects, directly or by replacing items: derived HP max, scores and slots may go down. */
const EFFECTS = new Set(["clean-midi", "phb-effects", "item-effects", "past-repairs", "scrolls", "ddb", "data-fixes", "magical-effects", "phb3-items",
  "modify-item"]);
const declaredBy = task => ({ removes: task.removes ?? [], effects: EFFECTS.has(task.check) || String(task.check).startsWith("imported-") });

/** The sensitive changes of the effects at work on this creature now (`actorSummary`, `applied`). */
function appliedNow(actor) {
  const out = [];
  for ( const e of actor.appliedEffects ?? [] ) for ( const c of e.system?.changes ?? e.changes ?? [] ) {
    if ( isSensitive(c.key) ) out.push(JSON.stringify([(e.parent?.documentName === "Item") ? e.parent.id : "", e.id, c.key, String(c.value)]));
  }
  return out;
}

/** The powers the sheet has now that nothing vouches for: `[{ kind: "gained", what }]`. `copy`: the root's data before the task. */
async function unvouched(root, before, copy) {
  const out = [];
  const doc = rootDocument(root);
  const itemOf = id => (doc.documentName === "Item") ? doc : doc.items.get(id);
  const dataOf = id => (doc.documentName === "Item") ? copy : (copy?.items ?? []).find(i => i._id === id) ?? null;
  for ( const gain of gainsOf(before, summaryOf(root)) ) {
    if ( (gain.kind === "effect") && gain.item && await vouched(itemOf(gain.item), gain.effect, dataOf(gain.item)) ) continue;
    out.push({ kind: "gained", what: gain.what });
  }
  return out;
}

/** The summary of a root now, or null when it is gone. */
function summaryOf(root) {
  const doc = rootDocument(root);
  if ( !doc ) return null;
  if ( doc.documentName === "Item" ) return worldItemSummary(doc.toObject());
  const sys = doc.system ?? {};
  const values = (obj, key) => Object.fromEntries(Object.entries(obj ?? {}).map(([k, v]) => [k, Number(v?.[key]) || 0]));
  return actorSummary(doc.toObject(), { level: sys.details?.level, hpMax: sys.attributes?.hp?.max,
    slots: values(sys.spells, "max"), abilities: values(sys.abilities, "value"), applied: appliedNow(doc) });
}

/** One loss in plain words. */
function describe(loss, before) {
  const { kind, what, before: b, after: a } = loss;
  const g = (key, data) => loc(`Diagnostic.Guard.${key}`, data);
  const nameOf = id => before.items.find(i => i.id === String(id).split(".")[2])?.name ?? id;
  const label = {
    level: () => g("Level"), hpMax: () => g("HpMax"), levels: () => g("ClassLevel", { name: what }),
    quantity: () => g("Quantity", { name: what }), hdSpent: () => g("HdSpent", { name: what }), spent: () => g("Spent", { name: what }),
    ability: () => CONFIG.DND5E.abilities?.[what]?.label ?? what, currency: () => CONFIG.DND5E.currencies?.[what]?.label ?? what,
    slots: () => (what === "pact") ? g("Pact") : g("Slots", { level: String(what).replace("spell", "") }),
    ownership: () => g("Access", { user: (what === "default") ? g("Everyone") : (game.users.get(what)?.name ?? what) }),
    type: () => g("Type", { name: what })
  }[kind];
  if ( label ) return g("Changed", { what: label(), before: b ?? 0, after: a ?? 0 });
  if ( kind === "gained" ) return g("Gained", { what });
  if ( kind === "coins" ) {
    const [item, coin] = what.split("|");
    return g("Changed", { what: g("Coins", { name: item, coin: CONFIG.DND5E.currencies?.[coin]?.label ?? coin }), before: b, after: a });
  }
  if ( kind === "container" ) return g("Container", { what });
  if ( kind === "prepared" ) return g("Prepared", { what });
  if ( kind === "freeCasts" ) return g("FreeCasts", { what });
  if ( ["equipped", "attuned", "identified"].includes(kind) ) return g("Unset", { what, state: g(`State.${kind}`) });
  if ( kind === "proficiency" ) {
    const [type, key] = what.split(".");
    return g("Lost", { what: (type === "skills") ? (CONFIG.DND5E.skills?.[key]?.label ?? key) : key });
  }
  if ( kind === "trait" ) return g("Lost", { what: `${what}: ${b}` });
  if ( kind === "advancement" ) return g("Advancement", { what, title: b });
  if ( kind === "favorite" ) return g("Favorite", { what: nameOf(what) });
  if ( kind === "folder" ) return g("Folder", { what });
  return g("Missing", { what });   // "missing", "gone"
}

/** One line per item for its lost advancement choices: `{ kind: "advancement", what: item, before: "HitPoints, ItemGrant" }`. */
function merged(losses) {
  const titles = new Map();
  for ( const l of losses ) if ( l.kind === "advancement" ) titles.set(l.what, [...new Set([...(titles.get(l.what) ?? []), l.before])]);
  return losses.filter((l, i) => (l.kind !== "advancement") || (losses.findIndex(o => (o.kind === "advancement") && (o.what === l.what)) === i))
    .map(l => (l.kind === "advancement") ? { ...l, before: titles.get(l.what).join(", ") } : l);
}

/** Puts the root back from the copy; true when its summary then holds again. */
async function putBack(root, copy, before) {
  try {
    await restoreRoot({ ...root, data: copy });
    const now = summaryOf(root);
    return !lossesOf(before, now).length && !gainsOf(before, now).length;
  } catch(err) {
    console.error(`${MODULE_ID} | diagnostic guard: putting back ${root.uuid} failed`, err);
    return false;
  }
}

/** The failure line of a task that threw. An item neither recreated nor put back (rebuild.mjs): its backup is named. */
const failureOf = (err, backup) => loc("Diagnostic.ReparationEchec", {
  error: esc(err?.lostItem ? `${err.message} ${loc("Diagnostic.RebuildBackup", { backup: backup.name })}` : err?.message) });

/**
 * Runs one task under the guard → `{ task, ok, line, guard? }`. `guard: { losses, restored }` when it fired.
 * @param {object} task
 * @param {object} options  the task's check options
 * @param {{ name: string }} backup  the pass's backup entry
 * @param {boolean} [active]  false: the task runs as before (measures, tests)
 */
export async function repairGuarded(task, options, backup, active=true) {
  let copy = null, before = null;
  // A sheet the guard cannot read before is not repaired unguarded: reported, untouched, and the pass goes on.
  try { if ( active && rootDocument(task.root) ) { copy = snapshot(task.root).data; before = summaryOf(task.root); } }
  catch(err) { return unreadable(task, err, "Diagnostic.Guard.Unread"); }
  let line = null, error = null;
  try { line = await task.apply(options); } catch(err) { error = err; }
  if ( error && !error.vanished ) console.error(`${MODULE_ID} | repair ${task.id}`, error);
  let losses = [];
  try {
    if ( before ) losses = [...merged(lossesOf(before, summaryOf(task.root), declaredBy(task))), ...await unvouched(task.root, before, copy)];
  }
  catch(err) {
    // The state after cannot be vouched for: the root goes back to its copy.
    const restored = await putBack(task.root, copy, before);
    return unreadable(task, err, restored ? "Diagnostic.Guard.Unchecked" : "Diagnostic.Guard.UncheckedNotPutBack", backup, restored);
  }
  if ( !losses.length ) {
    // The task's document was removed by an earlier repair of this pass (fresh.mjs): not a failure.
    if ( error?.vanished ) return { task, ok: true, line: loc("Diagnostic.ReparationDisparu") };
    return error ? { task, ok: false, line: failureOf(error, backup) } : { task, ok: true, line };
  }
  const restored = await putBack(task.root, copy, before);
  const words = [...new Set(losses.map(l => { try { return describe(l, before); } catch { return `${l.kind}: ${l.what}`; } }))];
  console.error(`${MODULE_ID} | diagnostic guard: ${task.id} lost ${words.join("; ")} (put back: ${restored})`);
  const text = esc(restored ? loc("Diagnostic.Guard.PutBack", { losses: words.join(" ; ") })
    : loc("Diagnostic.Guard.NotPutBack", { losses: words.join(" ; "), backup: backup.name }));
  // An item the task could not put back (rebuild.mjs) is back now: its "restore from the backup" would be wrong.
  const head = (error && !error.vanished && !(restored && error.lostItem)) ? `${failureOf(error, backup)} — ` : "";
  return { task, ok: false, line: head + text, guard: { losses: words, restored } };
}

/** A task whose sheet the guard could not read, before or after it. */
function unreadable(task, err, key, backup=null, restored=null) {
  console.error(`${MODULE_ID} | diagnostic guard: ${task.id} unreadable`, err);
  return { task, ok: false, line: esc(loc(key, { error: err?.message ?? String(err), backup: backup?.name ?? "" })),
    guard: { losses: [], restored, unreadable: true } };
}
