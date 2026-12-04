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
 * which `ctx.ensureItem` (no `_stats`) would lose. `ready`: equipped and attuned. Removed at the scenario's end. Rend l'id.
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
