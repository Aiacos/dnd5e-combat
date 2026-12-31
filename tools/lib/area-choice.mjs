/**
 * Helpers for the « creatures of your choice » window of an area (§401, issue #476 step 2): read it and answer it on the client that has
 * it (the GM's, or a player's page), and read what the area keeps of the answer. Scenarios `spirit-guardians-choice*`, `area-choice-placed`.
 */
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Spirit Guardians, Player's Handbook 3.0.0: the utility activity that lays the area; the save is its sister. */
export const SPIRIT_GUARDIANS = "Compendium.dnd-players-handbook.spells.Item.phbsplSpiritGuar";
export const SPIRIT_GUARDIANS_CAST = "tevaatMC9LZxVPLS";

/**
 * Body of a script (GM's `run-script` or a player's page): waits `args.ms` for the window; then, with `args.ticks` (`{ name: boolean }`,
 * the other rows left as they are), ticks and confirms. `args.ticks` null: the window is only read, and left open.
 */
export const CHOICE = `
  const find = () => [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector?.("input[data-pick]"));
  let app = find();
  for ( const stop = Date.now() + args.ms; !app && (Date.now() < stop); app = find() ) await new Promise(r => setTimeout(r, 100));
  if ( !app ) return { open: false, rows: {} };
  const rows = [...app.element.querySelectorAll("label")].filter(l => l.querySelector("input[data-pick]"));
  const read = () => Object.fromEntries(rows.map(l => [l.querySelector(".name").textContent.trim(), l.querySelector("input").checked]));
  const out = { open: true, user: game.user.name, gm: game.user.isGM, title: app.title, rows: read() };
  if ( args.ticks ) {
    for ( const l of rows ) { const name = l.querySelector(".name").textContent.trim(); if ( name in args.ticks ) l.querySelector("input").checked = args.ticks[name]; }
    out.sent = read();
    app.element.querySelector('button[data-action="ok"]').click();
  }
  return out;`;

/** Runs code on the GM's client. */
export const gmScript = async (ctx, code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;

/**
 * Closes the dialogs left at the GM's (the damage type an earlier save asks, say) and those waiting behind them: the engine opens its
 * windows one after the other, so a leftover would delay the one the scenario waits for.
 */
export const closeDialogs = ctx => gmScript(ctx, `
  let closed = 0;
  for ( let round = 0, quiet = 0; (round < 25) && (quiet < 4); round++ ) {
    const left = [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2));
    for ( const a of left ) await a.close();
    closed += left.length;
    quiet = left.length ? 0 : quiet + 1;
    await new Promise(r => setTimeout(r, 300));
  }
  return closed;`);

/** The window at the GM's: `ticks` as in `CHOICE`. */
export const gmChoice = (ctx, { ticks=null, ms=8000 }={}) => gmScript(ctx, CHOICE, { ticks, ms });

/**
 * What the area says now: who is inside, whom the answer kept (`picked`) and spared (`spared`), by name; null when it is gone.
 * `usage`: its state is written, the area acts.
 */
export const areaNow = (ctx, regionId) => gmScript(ctx, `
  const r = canvas.scene.regions.get(args.id);
  if ( !r ) return null;
  const state = r.flags["dnd5e-combat"]?.area ?? null;
  const names = list => list ? list.map(u => fromUuidSync(u)?.name ?? u).sort() : null;
  return { id: r.id, inside: [...r.tokens].map(t => t.name).sort(), usage: state?.usage ?? null, picked: names(state?.picked), spared: names(state?.spared) };`, { id: regionId ?? "" });

/** The walking Speed of these tokens, and whether an effect laid by a region slows them: `{ name: { walk, slowed } }`. */
export const speeds = (ctx, tokens) => gmScript(ctx, `
  return Object.fromEntries(args.ids.map(id => { const t = canvas.scene.tokens.get(id); return [t.name, { walk: t.actor.system.attributes.movement.walk,
    slowed: t.actor.effects.filter(e => String(e.system?.origin?.behavior ?? e.origin ?? "").includes(".RegionBehavior.")).length }]; }));`, { ids: tokens.map(t => t.id) });

/** The names of the creatures the area made save since a message, one per replay: `[{ name, event, id }]`. */
export async function replays(ctx, since, tokens) {
  const byUuid = await gmScript(ctx, `return Object.fromEntries(args.ids.map(id => [canvas.scene.tokens.get(id).uuid, canvas.scene.tokens.get(id).name]));`, { ids: tokens.map(t => t.id) });
  return (await ctx.messagesSince(since)).filter(m => (m.type === "usage") && m.flags?.["dnd5e-combat"]?.areaTick)
    .map(m => { const tick = m.flags["dnd5e-combat"].areaTick; return { name: byUuid[tick.token] ?? tick.token, event: tick.event, id: m.id }; });
}

/** Lends a spell or an activity's item to a token, at will; `patch(itemData)` changes it first. Removed at the end. Returns its id. */
export async function lendArea(ctx, token, uuid, patch=null) {
  const { data } = await ctx.call("get-compendium-entry", { uuid });
  const { _id, folder, ownership, _stats, ...itemData } = data;
  if ( itemData.type === "spell" ) itemData.system.method = "atwill";
  itemData.flags = { ...(itemData.flags ?? {}), dnd5e: { ...(itemData.flags?.dnd5e ?? {}), sourceId: uuid } };
  patch?.(itemData);
  const itemId = (await ctx.call("upsert-actor-item", { actorId: token.actorId, itemData, match: { path: "flags.dnd5e.sourceId", value: uuid } })).id;
  ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: token.actorId, itemId }).catch(err => ctx.log(`lent item not removed: ${err.message}`)));
  return itemId;
}

/**
 * Notes regions, effects, places, Hit Points and dispositions of these tokens; put back at the end. Returns `{ clear, move, home }`:
 * `clear()` ends what the scenario cast (concentration first: its end removes the region), `move(token, x, y)` a displacement by the GM.
 */
export async function areaStage(ctx, tokens) {
  const homes = new Map();
  for ( const t of tokens ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t) });
  const before = await gmScript(ctx, `return { regions: canvas.scene.regions.map(r => r.id), dispositions: Object.fromEntries(args.ids.map(id => [id, canvas.scene.tokens.get(id).disposition])),
    effects: Object.fromEntries(args.ids.map(id => [id, canvas.scene.tokens.get(id).actor.effects.map(e => e.id)])) };`, { ids: tokens.map(t => t.id) });
  const wipe = only => gmScript(ctx, `for ( const [id, kept] of Object.entries(args.effects) ) {
      const actor = canvas.scene.tokens.get(id)?.actor;
      const ids = actor?.effects.filter(e => !kept.includes(e.id) && (!args.only || e.statuses.has(args.only))).map(e => e.id) ?? [];
      if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    } return true;`, { effects: before.effects, only });
  const clear = async () => {
    await wipe("concentrating");
    await pause(1200);
    await gmScript(ctx, `const ids = canvas.scene.regions.filter(r => !args.kept.includes(r.id)).map(r => r.id);
      if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Region", ids); return true;`, { kept: before.regions });
    await pause(800);
    await wipe(null);
  };
  const move = async (t, x, y, elevation=0) => { await ctx.call("move-token", { tokenId: t.id, x, y, elevation }); await pause(1200); };
  const disposition = async (t, value) => { await gmScript(ctx, `await canvas.scene.tokens.get(args.id).update({ disposition: args.value }); return true;`, { id: t.id, value }); await pause(500); };
  ctx.restore(async () => {
    await closeDialogs(ctx);
    await clear();
    for ( const t of tokens ) {
      const { pos, hp } = homes.get(t.id);
      await disposition(t, before.dispositions[t.id]);
      await ctx.call("move-token", { tokenId: t.id, x: pos.x, y: pos.y, elevation: pos.elevation }).catch(err => ctx.log(`${t.name} not put back: ${err.message}`));
      await ctx.setHp(t, hp);
    }
  });
  return { clear, move, disposition, home: t => homes.get(t.id).pos };
}

/** Sets an engine setting for the scenario. */
export async function setFor(ctx, key, value) {
  const r = await ctx.engine("setting", { key, value });
  ctx.restore(() => ctx.engine("setting", { key, value: r?.before }).catch(err => ctx.log(`${key} not put back: ${err.message}`)));
}

/**
 * Casts, and answers the window at the GM's while the cast is in flight. `ticks` as in `CHOICE`; `answer: false` leaves the window alone;
 * `area`: the region is laid by the connector, for an activity whose area the caster aims.
 * Returns `{ used, regionId, window }`.
 */
export async function castAnd(ctx, { token, itemId, activityId, ticks=null, answer=true, ms=8000, area=null }) {
  await closeDialogs(ctx);
  const known = await gmScript(ctx, `return canvas.scene.regions.map(r => r.id);`);
  let used = null;
  const using = (area ? ctx.use({ tokenId: token.id, itemId, activityId, consume: false, area }) : ctx.engine("use", { tokenId: token.id, itemId, activityId })).then(r => { used = r; }, err => { used = { error: err.message }; });
  const window = answer === null ? null : await gmChoice(ctx, { ticks: answer ? (ticks ?? {}) : null, ms });
  await Promise.race([using, pause(15000)]);
  const regionId = used?.regions?.[0]?.id ?? used?.regionId ?? await gmScript(ctx, `return canvas.scene.regions.find(r => !args.known.includes(r.id))?.id ?? null;`, { known });
  return { used, regionId, window };
}
