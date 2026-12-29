/**
 * Arcana Unleashed (premium module `dnd-arcana-unleashed`): helpers for its bench scenarios (`tools/scenarios/arcana-*.mjs`).
 * The module is not active in `dnd-6`: the bench turns it on in its world copy for a pass (`ACTIVER=dnd-arcana-unleashed`). Without
 * it, `available` is false and each scenario says "non applicable".
 */

export const AUN_MODULE = "dnd-arcana-unleashed";

/** The uuid of a document of one of the module's packs. */
export const aun = (pack, id) => `Compendium.${AUN_MODULE}.${pack}.${pack === "actors" ? "Actor" : "Item"}.${id}`;

/** Is the module active in the bench world (its packs readable)? */
export async function available(ctx) {
  const r = await ctx.call("run-script", { code: `return !!game.modules.get(${JSON.stringify(AUN_MODULE)})?.active;` });
  return r?.result === true;
}

/**
 * dnd5e's ModifyItem advancement, played as `ModifyItemAdvancement#apply` does it (dnd5e 6.1.2): each change's effect (often a remote
 * one, from the module's `effects` pack) is cloned onto every item of the actor that carries one of the change's identifiers —
 * transferred, `flags.dnd5e.advancementOrigin`, `system.origin.item` = the feature. Here the clones are created as documents (the
 * advancement flow would save them with the item). Rends `[{ item, effect }]` ; the clones go with the items at the scenario's end
 * (the items are lent by `ensureItem`), and are deleted at the end otherwise.
 */
export async function applyModifyItem(ctx, token, featItemId, advancementId) {
  const code = `
    const actor = canvas.tokens.get(args.tokenId)?.actor;
    const feat = actor?.items.get(args.featItemId);
    const adv = feat?.advancement?.byId?.[args.advancementId] ?? feat?.system.advancement?.[args.advancementId];
    if ( !adv ) return { error: "advancement absent" };
    const out = [];
    for ( const change of adv.configuration.changes ) {
      const effect = change.uuid ? await fromUuid(change.uuid) : feat.effects.get(change._id);
      if ( !effect ) { out.push({ error: "effect absent " + change.uuid }); continue; }
      const items = [...change.identifiers].flatMap(i => [...(actor.identifiedItems.get(i) ?? [])]);
      for ( const item of items ) {
        const data = effect.clone({
          _id: foundry.utils.randomID(),
          _stats: { compendiumSource: effect.uuid, duplicateSource: null },
          flags: { dnd5e: { advancementOrigin: feat.id + "." + (adv.id ?? adv._id), sourceId: effect.uuid } },
          system: { origin: { item: feat.uuid } },
          transfer: true
        }, { keepId: true }).toObject();
        const [made] = await item.createEmbeddedDocuments("ActiveEffect", [data], { keepId: true });
        out.push({ item: item.id, identifier: item.system.identifier, effect: made?.id ?? null });
      }
    }
    return out;`;
  const r = await ctx.call("run-script", { code, args: { tokenId: token.id, featItemId, advancementId }, waitMs: 20000 });
  const made = r?.result ?? [];
  ctx.restore(() => ctx.call("run-script", { code: `
    const actor = canvas.tokens.get(args.tokenId)?.actor;
    for ( const m of args.made ) { const e = actor?.items.get(m.item)?.effects.get(m.effect); if ( e ) await e.delete(); }`,
  args: { tokenId: token.id, made: Array.isArray(made) ? made.filter(m => m.effect) : [] } }).catch(() => {}));
  return made;
}

/** An item of a token, read in the GM client (prepared data: uses with their computed max, effects, identifier). */
export async function readItem(ctx, token, itemId) {
  const r = await ctx.call("run-script", { code: `
    const item = canvas.tokens.get(args.tokenId)?.actor?.items.get(args.itemId);
    if ( !item ) return null;
    return { name: item.name, identifier: item.system.identifier, type: item.type,
      uses: item.system.uses ? { spent: item.system.uses.spent, max: item.system.uses.max, value: item.system.uses.value,
        recovery: item.system.uses.recovery?.map(r => ({ period: r.period, type: r.type, formula: r.formula })) } : null,
      effects: item.effects.map(e => ({ id: e.id, name: e.name, type: e.type, disabled: e.disabled, origin: e.origin,
        profile: e.getFlag("dnd5e", "enchantmentProfile") ?? null, duration: { value: e.duration?.value ?? null, units: e.duration?.units ?? null },
        start: e.start ? { round: e.start.round ?? null, turn: e.start.turn ?? null } : null })),
      baseItem: item.system.type?.baseItem ?? null };`, args: { tokenId: token.id, itemId } });
  return r?.result ?? null;
}

/**
 * Lends a compendium item to a token's actor as dnd5e imports it (`Item.implementation.fromCompendium` keeps
 * `_stats.compendiumSource`): the module's items without an identifier get theirs from DAS by their source (lot 0, `sources.mjs`),
 * which `ctx.ensureItem` (no `_stats`) would lose. `ready`: equipped and attuned. Removed at the scenario's end. Returns the id.
 */
export async function lend(ctx, token, uuid, { ready=false, system={} }={}) {
  const r = await ctx.call("run-script", { code: `
    const actor = canvas.tokens.get(args.tokenId)?.actor;
    const doc = await fromUuid(args.uuid);
    if ( !actor || !doc ) return { error: "absent" };
    const data = game.items.fromCompendium(doc, { keepId: false });
    foundry.utils.mergeObject(data, { system: args.system });
    if ( args.ready ) { data.system.equipped = true; if ( data.system.attunement ) data.system.attuned = true; }
    if ( (data.type === "spell") && !data.system.prepared ) data.system.prepared = 1;
    const [item] = await actor.createEmbeddedDocuments("Item", [data]);
    return { itemId: item.id, identifier: item.system.identifier, source: item._stats?.compendiumSource ?? null };`,
  args: { tokenId: token.id, uuid, ready, system }, waitMs: 20000 });
  const res = r?.result;
  if ( !res?.itemId ) throw new Error(`lend ${uuid}: ${res?.error ?? "no item"}`);
  ctx.restore(() => ctx.call("run-script", { code: `await canvas.tokens.get(args.tokenId)?.actor?.items.get(args.itemId)?.delete();`,
    args: { tokenId: token.id, itemId: res.itemId } }).catch(() => {}));
  return res;
}

/** The identifier DAS gives an item (its source for the module's items without one), and where it has it from (`identify`). */
export async function dasIdentifier(ctx, token, itemId) {
  const rows = await ctx.engine("identify", { tokenId: token.id });
  return (rows ?? []).find(r => r.id === itemId) ?? null;
}

/** The ids of the dialogs open in the GM client now (to tell a new question from an old one). */
export async function openDialogs(ctx) {
  return ((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id);
}

/**
 * Waits up to `ms` for a new dialog of the GM client whose title or text matches `re` (dialogs in `known` are skipped), and answers
 * it: `pick(dialog)` gives the button's action (or label), or null to close it. Returns `{ title, text, buttons, answered }` (buttons:
 * their labels), or null when no such dialog came. Another new dialog is left as it is. `before`: awaited once the dialog is found,
 * before it is answered (C3: the dice of what the answer rolls are forced then, `rigD20`).
 */
export async function answerChoice(ctx, re, pick, { ms=10000, known=[], before=null }={}) {
  const seen = new Set(known);
  for ( const stop = Date.now() + ms; Date.now() < stop; ) {
    const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...seen], waitMs: 1500, details: true }).catch(() => null);
    for ( const d of r?.windows ?? [] ) {
      seen.add(d.id);
      const text = `${d.title ?? ""} ${d.content ?? d.text ?? ""}`;
      if ( !re.test(text) ) continue;
      const buttons = (d.buttons ?? []).map(b => ({ action: b.action, label: b.label }));
      const answer = pick ? pick(buttons, d) : null;
      const how = !answer ? { close: true } : ((typeof answer === "string") ? { button: answer } : answer);
      if ( before ) await before(d);
      await ctx.call("answer-dialog", { id: d.id, ...how }).catch(() => {});
      return { title: d.title ?? "", text, buttons: buttons.map(b => b.label), options: listOptions(d).map(o => o.label),
        answered: answer, raw: process.env.ARCANA_RAW ? d : undefined };
    }
  }
  return null;
}

/** The options of a choice's dropdown (adapter/engine/choices.mjs: more than six options), `[{ value, label }]`. */
function listOptions(d) {
  const field = (d.fields ?? []).find(f => f.name === "pick");
  return (field?.options ?? []).map(o => ({ value: String(o.value), label: String(o.label ?? o.text ?? "") }));
}

/**
 * For `answerChoice`'s `pick`: the button whose label matches `re`, or, when the choice is a dropdown, its option whose label matches
 * (chosen, then the dialog's "list" button); null when none does.
 */
export const buttonLike = re => (buttons, d) => {
  const b = buttons.find(x => re.test(x.label ?? ""));
  if ( b ) return b.action;
  const o = listOptions(d ?? {}).find(x => re.test(x.label));
  return o ? { fields: { pick: o.value }, button: "list" } : null;
};

/**
 * Hit points, temporary hit points, Hit Point Dice left and Exhaustion of a token's actor, read in the GM client (prepared data).
 */
export async function vitals(ctx, token) {
  const r = await ctx.call("run-script", { code: `
    const a = canvas.tokens.get(args.tokenId)?.actor;
    if ( !a ) return null;
    const hp = a.system.attributes.hp;
    return { hp: hp.value, max: hp.max, temp: Number(hp.temp) || 0, hd: a.system.attributes.hd?.value ?? null,
      exhaustion: Number(a.system.attributes.exhaustion) || 0, walk: a.system.attributes.movement?.walk ?? null };`,
  args: { tokenId: token.id } });
  return r?.result ?? null;
}

/**
 * Sets the spell slots of a token's actor (`{ spell1: 4, spell3: 2 }`: the slots left; a missing max is raised by an override) for
 * the scenario, and puts the former ones back at the end.
 */
export async function setSlots(ctx, token, slots) {
  const r = await ctx.call("run-script", { code: `
    const a = canvas.tokens.get(args.tokenId)?.actor;
    const before = foundry.utils.deepClone(a.system._source.spells);
    const update = {};
    for ( const [k, n] of Object.entries(args.slots) ) {
      update["system.spells." + k + ".value"] = n;
      if ( (a.system.spells[k]?.max ?? 0) < n ) update["system.spells." + k + ".override"] = n;
    }
    await a.update(update);
    return before;`, args: { tokenId: token.id, slots } });
  const before = r?.result;
  if ( before ) ctx.restore(() => ctx.call("run-script", { code: `
    const a = canvas.tokens.get(args.tokenId)?.actor;
    await a.update({ "system.spells": args.before });`, args: { tokenId: token.id, before } }).catch(() => {}));
  return before;
}

/** Puts back, at the scenario's end, a token's actor's hit points, temporary hit points, Hit Point Dice spent and Exhaustion. */
export async function keepVitals(ctx, token) {
  const r = await ctx.call("run-script", { code: `
    const a = canvas.tokens.get(args.tokenId)?.actor;
    return { hp: a.system._source.attributes.hp, exhaustion: a.system._source.attributes.exhaustion,
      classes: Object.values(a.classes ?? {}).map(c => ({ id: c.id, spent: c.system._source.hd?.spent ?? 0 })),
      hdSpent: a.system._source.attributes.hd?.spent ?? null };`, args: { tokenId: token.id } });
  const saved = r?.result;
  if ( !saved ) return;
  ctx.restore(() => ctx.call("run-script", { code: `
    const a = canvas.tokens.get(args.tokenId)?.actor;
    for ( const c of args.saved.classes ) await a.items.get(c.id)?.update({ "system.hd.spent": c.spent });
    const update = { "system.attributes.hp": args.saved.hp, "system.attributes.exhaustion": args.saved.exhaustion };
    if ( args.saved.hdSpent !== null ) update["system.attributes.hd.spent"] = args.saved.hdSpent;
    await a.update(update);`, args: { tokenId: token.id, saved } }).catch(() => {}));
}

/**
 * Captures, in the GM client, the console lines of the engine (and any error) from now on — `ctx.engineLog` misses some (C4). Returns
 * `{ lines(n), clear() }`: the last `n` lines, cut to 600 characters each. Installed once per client page.
 */
export async function captureConsole(ctx) {
  const run = async code => (await ctx.call("run-script", { code, waitMs: 10000 }))?.result;
  await run(`if ( !window.__dasArcanaLog ) { window.__dasArcanaLog = [];
    for ( const k of ["log", "warn", "error"] ) { const f = console[k].bind(console);
      console[k] = (...a) => { try { const t = a.map(x => (x instanceof Error) ? (x.message + " " + (x.stack ?? "")) : ((typeof x === "string") ? x : JSON.stringify(x))).join(" ");
        if ( /dnd5e-combat|Error/.test(t) ) { window.__dasArcanaLog.push(k + ": " + t.slice(0, 600)); if ( window.__dasArcanaLog.length > 400 ) window.__dasArcanaLog.shift(); } } catch(e) {}
        return f(...a); }; } }
    window.__dasArcanaLog.length = 0; return true;`);
  return {
    lines: (n=40) => run(`return (window.__dasArcanaLog ?? []).slice(-${Number(n) || 40});`),
    clear: () => run(`if ( window.__dasArcanaLog ) window.__dasArcanaLog.length = 0; return true;`)
  };
}
