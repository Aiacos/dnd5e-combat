/**
 * §729: test bricks for the diagnostic's before/after guard. `diagnosticGuardTrial` plays faulty repairs on purpose — fake tasks that
 * do what a mistaken check would — alongside the real tasks of a scan, through the same `repairTasks` as the window.
 */
import { repairTasks, scanWorld } from "../diagnostic/index.mjs";
import { createEffects } from "../diagnostic/rebuild.mjs";

/** The root of a document uuid: a world actor or item, or an unlinked token. */
function rootFor(uuid) {
  const doc = fromUuidSync(uuid, { strict: false });
  if ( !doc ) throw new Error(`not found: ${uuid}`);
  return { type: doc.documentName, uuid, name: doc.name };
}

/** The actor (or world item) a fault works on. */
const targetOf = root => (root.type === "Token") ? fromUuidSync(root.uuid)?.actor : fromUuidSync(root.uuid);

/** What a faulty repair does. `itemId`: the item it damages (a world item root damages itself). */
const FAULTS = {
  // Like issue #456: the class deleted, then created again at level 1 with its advancement choices emptied.
  "empty-class": async (actor) => {
    const cls = actor.items.find(i => i.type === "class");
    const data = cls.toObject();
    data.system.levels = 1;
    for ( const a of Object.values(data.system.advancement ?? {}) ) a.value = {};
    await actor.deleteEmbeddedDocuments("Item", [cls.id]);
    await actor.createEmbeddedDocuments("Item", [data], { keepId: true });
  },
  "delete-item": async (doc, itemId) => ((doc.documentName === "Item") ? doc.delete() : doc.deleteEmbeddedDocuments("Item", [itemId])),
  "quantity": async (doc, itemId) => ((doc.documentName === "Item") ? doc : doc.items.get(itemId)).update({ "system.quantity": 1 }),
  // A world item emptied of its effects, its quantity lost with them: putting it back creates the effects again.
  "drop-effects": async (doc) => { await doc.deleteEmbeddedDocuments("ActiveEffect", doc.effects.map(e => e.id)); await FAULTS.quantity(doc); },
  "throw-halfway": async (doc, itemId) => {
    await FAULTS["delete-item"](doc, itemId);
    throw new Error("faulty repair stopped halfway (test)");
  },
  // §885: what a check written wrongly would give or lose. Every effect of the item's compendium original copied, whatever it is.
  "copy-all-effects": async (doc, itemId) => {
    const item = doc.items.get(itemId), original = await fromUuid(item._source._stats.compendiumSource);
    await createEffects(item, original.toObject().effects.filter(e => !item.effects.has(e._id)));
  },
  "foreign-power": async (doc, itemId) => doc.items.get(itemId).createEmbeddedDocuments("ActiveEffect", [{ name: "Foreign power (test)", transfer: true,
    system: { changes: [{ key: "system.traits.di.value", type: "add", value: "fire" }] } }]),
  "sheet-light": async doc => doc.createEmbeddedDocuments("ActiveEffect", [{ name: "Foreign light (test)",
    system: { changes: [{ key: "token.light.bright", type: "override", value: "20" }] } }]),
  "sheet-resistance": async doc => doc.update({ "system.traits.dr.value": [...doc._source.system.traits.dr.value, "cold"] }),
  "coins": async (doc, itemId) => doc.items.get(itemId).update({ "system.currency": { pp: 0, gp: 0, ep: 0, sp: 0, cp: 0 } }),
  // A spell replaced without what its species gives it.
  "free-casts": async (doc, itemId) => doc.items.get(itemId).update({ "system.uses.max": "" }),
  "contents": async (doc, itemId) => doc.items.get(itemId).update({ "system.container": null }),
  // An item deleted, then the sheet cannot be read once by the guard after the task.
  "unreadable-after": async (doc, itemId) => { await FAULTS["delete-item"](doc, itemId); unreadable(doc); }
};

/** The guard's next reading of this document (its summary, not the backup copy) throws, once: a damaged sheet. */
const TRAPPED = new Set();
function unreadable(doc) {
  let left = 1;
  doc.toObject = function(...args) {
    if ( (left > 0) && /summaryOf/.test(new Error().stack) ) { left--; throw new Error("unreadable sheet (test)"); }
    return Object.getPrototypeOf(this).toObject.apply(this, args);
  };
  TRAPPED.add(doc);
}

/**
 * Plays the real tasks of `checks` on `roots`, then these faulty repairs, in one pass (the faults come last: the guard must keep
 * the real repairs made before them on the same sheet) → `{ backup, ms, results }`.
 * A fault with `unreadable: "before"`: the guard cannot read its sheet before it (the task must not run).
 * @param {{ faults?: { uuid: string, fault: string, itemId?: string, unreadable?: "before" }[], checks?: string[], roots?: string[], options?: object,
 *   guard?: boolean }} args  `guard: false` runs without the guard (to measure it)
 */
export async function diagnosticGuardTrial({ faults=[], checks=[], roots=[], options={}, guard=true }={}) {
  const fake = faults.map(({ uuid, fault, itemId }, i) => {
    const root = rootFor(uuid);
    return { id: `guard-trial.${i}`, check: "guard-trial", root, where: root.name, text: fault,
      apply: async () => { await FAULTS[fault](targetOf(root), itemId); return fault; } };
  });
  const scan = checks.length ? await scanWorld(checks) : {};
  const real = Object.values(scan).flat().filter(t => t.apply && roots.includes(t.root?.uuid));
  for ( const [i, f] of faults.entries() ) if ( f.unreadable === "before" ) unreadable(targetOf(fake[i].root));
  const start = performance.now();
  let pass;
  try { pass = await repairTasks([...real, ...fake], options, { guard }); }
  finally { for ( const doc of TRAPPED ) delete doc.toObject; TRAPPED.clear(); }
  const { backup, results } = pass;
  return { backup, ms: Math.round(performance.now() - start), results: results.map(r => ({ id: r.task.id, check: r.task.check,
    root: r.task.root?.uuid, ok: r.ok, line: String(r.line).replace(/<[^>]+>/g, ""), guard: r.guard ?? null })) };
}
