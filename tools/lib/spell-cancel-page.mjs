/**
 * Page-side code of the scenarios « a use given up before it is applied costs nothing » (issue #532, owner's decision of 2026-12-30):
 * it uses an activity as the action bar or the sheet does, gives up (or confirms) with real pointer and key events, and reads what
 * the use spent or ended. The same code runs on the GM's client (`run-script`) and on a player's (`ctx.asPlayer`). The table that
 * plays it: tools/lib/spell-cancel.mjs.
 */

export const MODULE_ID = "dnd5e-combat";
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Page side, either client. `args`: `scene`, `token`, `item`, `activityType`, `how` ("bar" | "sheet"), `slot`, `steps`, `watch`
 * (token ids whose effects are read), `settings` (client settings of the engine for this cast), `settle` (ms waited before the
 * second reading). A step: `{ do, on, token, at, label }` — `do` is `submit` (dnd5e's use window), `close` (the window in front),
 * `escape`, `rightclick`, `pick` (left click on `token`), `click` (left click at `at`), `drag` (the caster's own token dragged to `at`, the core's way to end a planned movement), `button` (the button of an engine window
 * whose text matches `label`), `enter`; `on` is a pattern the open state must match before the step is played.
 */
export const PROBE = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
// Nothing here may outlast the connector: an await that does not come back is left behind after its delay.
const bounded = (work, ms=1500) => Promise.race([Promise.resolve(work).catch(() => null), pause(ms)]);
const started = Date.now();
const ID = "dnd5e-combat";
const api = game.modules.get(ID).api;
if ( canvas.scene?.id !== args.scene ) {
  await game.scenes.get(args.scene)?.view();
  for ( let i = 0; (i < 150) && !(canvas.ready && !canvas.loading && (canvas.scene?.id === args.scene) && (canvas.tokens.placeables.length >= canvas.scene.tokens.filter(t => t.viewed).length)); i++ ) await pause(100);
  if ( !canvas.ready || (canvas.scene?.id !== args.scene) ) throw new Error("waited 15 s in vain for: the canvas showing the scene");
}
const tok = canvas.tokens.get(args.token);
const actor = tok?.actor;
if ( !actor?.isOwner ) return { error: "token not owned by this client" };
for ( let i = 0; (i < 20) && !actor.items.get(args.item); i++ ) await pause(250);
const item = actor.items.get(args.item);
if ( !item ) return { error: "item missing" };
const view = canvas.app.view;
const UsageDialog = dnd5e.applications.activity.ActivityUsageDialog;
const RollDialog = dnd5e.applications.dice.RollConfigurationDialog;
const rendered = () => [...foundry.applications.instances.values()].filter(a => a.rendered);
const client = p => canvas.clientCoordinatesFromCanvas(p);
const mk = (type, at, o={}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: -1, buttons: 0, ...o });
const hoverAt = async p => {
  // From the middle, never a corner: within 50 px of an edge the core scrolls the view of an area being placed, away from the point aimed at.
  view.dispatchEvent(mk("pointermove", { x: window.innerWidth / 2, y: window.innerHeight / 2 }));
  await pause(120);
  const at = client(p);
  view.dispatchEvent(mk("pointermove", at));
  await pause(250);
  view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y }));
  await pause(300);
};
const clickAt = async (p, button=0) => {
  const at = client(p);
  view.dispatchEvent(mk("pointerdown", at, { button, buttons: button === 2 ? 2 : 1 }));
  await pause(60);
  view.dispatchEvent(mk("pointerup", at, { button, buttons: 0 }));
  await pause(500);
};
const press = async key => {
  const init = { key, code: key, bubbles: true, cancelable: true };
  document.body.dispatchEvent(new KeyboardEvent("keydown", init));
  await pause(60);
  document.body.dispatchEvent(new KeyboardEvent("keyup", init));
  await pause(500);
};

// A third-party animation may wait for a destination of its own (seen with Boss Loot FX's teleport, at Misty Step: a token preview,
// a click listener on the scene, the view's oncontextmenu); a teleport given up with Escape leaves it armed, and the next click on
// the scene would move the caster. Not the engine's: skipped here as its right click would, between two casts, and told.
const disarmNeighbour = async () => {
  const skip = canvas.app.view.oncontextmenu;
  if ( (typeof skip !== "function") || canvas.tokens._placementContext ) return 0;
  await bounded(Promise.resolve(skip(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))).catch(() => null));
  return 1;
};
let neighbourPicker = 0;
// A clean slate: nothing left open by a former cast on this client.
const sweep = async keep => {
  neighbourPicker += await disarmNeighbour();
  if ( api.ui.targeting?.() ) await press("Escape");
  canvas.regions._cancelPlacement?.();
  canvas.tokens._cancelPlacement?.();
  if ( canvas.tokens._movementPlanningContext ) canvas.tokens._cancelMovementPlanning?.();
  for ( const a of rendered() ) {
    if ( keep?.has(a) ) continue;
    if ( (a instanceof UsageDialog) || (a instanceof RollDialog) || a.element?.matches?.("dialog") || a.element?.classList?.contains("das-themed") ) await bounded(a.close());
  }
};
await sweep(null);
const former = {};
for ( const [key, value] of Object.entries(args.settings ?? {}) ) { former[key] = game.settings.get(ID, key); if ( former[key] !== value ) await game.settings.set(ID, key, value); }
const known = new Set(rendered());
tok.control({ releaseOthers: true });
for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
await canvas.animatePan({ x: tok.center.x + (args.panDx ?? 0), y: tok.center.y, scale: 0.35, duration: 0 });
await pause(300);

const combatant = game.combat?.combatants.find(c => c.tokenId === tok.id) ?? null;
const snapshot = () => ({
  slots: Object.fromEntries(Object.entries(actor.system.spells ?? {}).filter(([, s]) => s?.max).map(([k, s]) => [k, s.value])),
  uses: Object.fromEntries(actor.items.filter(i => i.system.uses?.max || i.system.activities?.some(a => a.uses?.max))
    .map(i => [i.name, [i.system.uses?.spent ?? 0, ...(i.system.activities?.map(a => a.uses?.spent ?? 0) ?? [])].join(",")])),
  quantities: Object.fromEntries(actor.items.filter(i => Number.isFinite(i.system.quantity) && (i.type !== "spell")).map(i => [i.name, i.system.quantity])),
  hp: actor.system.attributes?.hp?.value ?? null,
  // A legendary creature: its actions left, and the turn in which the engine noted one.
  legendary: actor.system.resources?.legact?.max ? [actor.system.resources.legact.value, actor.getFlag(ID, "legendaryTurn") ?? "none noted"].join(", ") : null,
  concentration: [...(actor.concentration?.effects ?? [])].map(e => e.name).sort(),
  regions: canvas.scene.regions.map(r => r.id).sort(),
  tokens: canvas.scene.tokens.size,
  place: tok.document.x + "," + tok.document.y,
  // The cards of this item — or of the spell it casts (a wand: the card belongs to the spell cached on the actor).
  cards: game.messages.contents.slice(-60).filter(m => {
    const of = m.getAssociatedItem?.() ?? null;
    return ((of?.id ?? m.flags?.dnd5e?.item?.id) === item.id) || String(of?.flags?.dnd5e?.cachedFor ?? "").includes(item.id);
  }).map(m => m.id),
  budget: combatant ? foundry.utils.deepClone(combatant.getFlag(ID, "turn") ?? null) : null,
  effects: Object.fromEntries((args.watch ?? []).map(id => [id, (canvas.scene.tokens.get(id)?.actor?.effects.map(e => e.name) ?? []).sort()])),
  itemEffects: actor.items.reduce((n, i) => n + i.effects.filter(e => e.type === "enchantment").length, 0)
});
const state = () => {
  const apps = rendered();
  if ( apps.some(a => a instanceof UsageDialog) ) return "level window";
  if ( apps.some(a => a instanceof RollDialog) ) return "roll window";
  const other = apps.find(a => !known.has(a) && a.hasFrame && !a.minimized);
  if ( other ) return "window: " + String(other.title ?? other.constructor.name).slice(0, 60);
  if ( canvas.regions._placementContext ) return "area placement";
  if ( canvas.tokens._placementContext ) return "token placement";
  if ( canvas.tokens._movementPlanningContext ) return "teleport aim";
  const aim = api.ui.targeting?.();
  if ( aim ) return "aim (" + aim.kind + (Number.isFinite(aim.total) ? " " + aim.picked + "/" + aim.total : "") + ")";
  return null;
};
const waitFor = async (pattern, ms=7000) => {
  for ( const stop = Date.now() + ms; Date.now() < stop; await pause(150) ) {
    const s = state();
    if ( s && (!pattern || new RegExp(pattern, "i").test(s)) ) return s;
  }
  return null;
};

const before = snapshot();
const acts = item.system.activities;
const activity = (args.activityType ? acts.find(a => a.type === args.activityType) : null)
  ?? ((acts.size === 1) ? acts.contents[0] : (acts.find(a => (a.consumption?.spellSlot !== false) && a.activation?.type) ?? acts.contents[0]));
const out = { user: game.user.name, gm: game.user.isGM, activity: activity.name + " (" + activity.type + ")", seen: [], notes: [], said: [] };
// What the engine says in the console during this cast, shown under a row that fails.
const consoles = {};
for ( const level of ["log", "warn", "error"] ) {
  consoles[level] = globalThis.__dasConsole?.[level] ?? console[level];   // a probe that broke left its own in place
  console[level] = (...a) => {
    const line = a.map(x => (x instanceof Error) ? (x.stack ?? x.message) : ((typeof x === "string") ? x : "")).join(" ").trim();
    if ( (level !== "log") || line.startsWith(ID) ) out.said.push((level === "log" ? "" : level + ": ") + line.slice(0, 260));
    consoles[level].apply(console, a);
  };
}
globalThis.__dasConsole = consoles;
const event = new MouseEvent("click", { bubbles: true });
// args.chain false: dnd5e opens no roll window after the card, as when the table's delay closed it.
const usage = { event, ...(args.slot ? { spell: { slot: args.slot } } : {}), ...((args.chain === false) ? { subsequentActions: false } : {}) };
const heard = () => [...document.querySelectorAll("#notifications .notification")].map(n => (n.textContent ?? "").replace(/\s+/g, " ").trim()).filter(t => t.includes(item.name));
const going = (args.how === "bar")
  ? (api.antimagic?.use ?? ((s, ...rest) => s.use(...rest)))(activity, usage, args.slot ? { configure: false } : {})
  : activity.use({ event });
Promise.resolve(going).then(r => { out.returned = r ? "used" : "nothing"; out.message = r?.message?.id ?? null; }, err => { out.returned = "error: " + String(err?.message ?? err).slice(0, 160); });

// Who moves the caster during this cast, if anyone (a request of this client may be carried out from the GM's).
const moved = Hooks.on("updateToken", (doc, changes, _options, userId) => {
  if ( (doc.id === tok.id) && (("x" in changes) || ("y" in changes)) ) out.notes.push("caster moved by " + (game.users.get(userId)?.name ?? userId));
});
for ( const step of args.steps ?? [] ) {
  if ( step.do === "card" ) {
    // A button of the card of this use, clicked as the user does once the use is made.
    await pause(step.wait ?? 3000);
    const card = game.messages.contents.slice(-30).reverse().find(m => (m.type === "usage") && (m.getAssociatedItem?.()?.id === item.id));
    const button = card ? document.querySelector('[data-message-id="' + card.id + '"] button[data-action="' + step.action + '"]') : null;
    out.seen.push("card button " + step.action + (button ? " clicked" : " absent"));
    button?.click();
    continue;
  }
  const s = await waitFor(step.on ?? null, step.ms ?? 7000);
  out.seen.push(s ?? ("nothing open (expected " + (step.on ?? "anything") + ")"));
  // What the user is told while an area waits for its place: the engine's banner, else its notice.
  if ( (s === "area placement") && (out.told === undefined) ) {
    out.told = (document.querySelector(".dnd5e-combat-banner")?.textContent ?? "").replace(/\s+/g, " ").trim()
      || [...document.querySelectorAll("#notifications .notification")].map(n => (n.textContent ?? "").replace(/\s+/g, " ").trim()).find(t => t.includes(item.name)) || null;
  }
  if ( !s && step.optional ) continue;
  if ( !s ) { out.stalled = step.do; break; }
  await pause(350);
  // args.alone: a neighbour's own destination picker would take this click too, and move the caster by itself.
  if ( args.alone ) neighbourPicker += await disarmNeighbour();
  if ( step.do === "submit" ) {
    const app = rendered().find(a => a instanceof UsageDialog);
    app?.element.querySelector('button[type="submit"], [data-action="use"]')?.click();
  } else if ( step.do === "close" ) {
    const app = rendered().find(a => (a instanceof UsageDialog) || (a instanceof RollDialog)) ?? rendered().find(a => !known.has(a) && a.hasFrame);
    await bounded(app?.close());
  } else if ( step.do === "roll" ) {
    const app = rendered().find(a => a instanceof RollDialog);
    const button = app?.element.querySelector('button[data-action="normal"]') ?? app?.element.querySelector('.form-footer button, footer button, button[type="submit"]');
    out.notes.push(button ? "rolled with « " + (button.textContent ?? "").replace(/\s+/g, " ").trim() + " »" : "no roll button found");
    button?.click();
  } else if ( step.do === "button" ) {
    const app = rendered().find(a => !known.has(a) && a.hasFrame && !(a instanceof UsageDialog) && !(a instanceof RollDialog));
    const buttons = [...(app?.element.querySelectorAll("button, [data-action], .card, li[data-value], label") ?? [])].filter(b => b.dataset?.action !== "close");
    const pick = buttons.find(b => new RegExp(step.label, "i").test(b.textContent ?? ""));
    out.notes.push("window « " + (app?.title ?? "?") + " »: " + buttons.map(b => (b.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 8).join(" / ") + (pick ? "" : " — no button like " + step.label));
    pick?.click();
  } else if ( step.do === "escape" ) {
    await press("Escape");
    if ( state() === s ) {
      // A synthetic key the core did not take: what Escape does there, called as is.
      if ( canvas.regions._placementContext ) { canvas.regions._onDismissKey(new KeyboardEvent("keydown", { key: "Escape" })); out.notes.push("Escape played through the regions layer"); }
      else if ( canvas.tokens._placementContext ) { canvas.tokens._onDismissKey?.(new KeyboardEvent("keydown", { key: "Escape" })); out.notes.push("Escape played through the tokens layer"); }
      else if ( canvas.tokens._movementPlanningContext ) { canvas.tokens._cancelMovementPlanning?.(); out.notes.push("Escape played as the end of the movement planning"); }
      else { const app = rendered().find(a => !known.has(a) && a.hasFrame); if ( app ) { await bounded(app.close()); out.notes.push("Escape played as the window closed"); } }
    }
  } else if ( step.do === "enter" ) {
    await press("Enter");
  } else if ( step.do === "disarm" ) {
    neighbourPicker += await disarmNeighbour();   // else its own picker takes the click that follows, and moves the caster by itself
  } else if ( step.do === "rightclick" ) {
    const p = step.at ?? { x: tok.center.x + (3 * canvas.grid.size), y: tok.center.y + (2 * canvas.grid.size) };
    await hoverAt(p);
    await clickAt(p, 2);
  } else if ( step.do === "pick" ) {
    const t = canvas.tokens.get(step.token);
    await hoverAt(t.center);
    await clickAt(t.center, 0);
  } else if ( step.do === "click" ) {
    const p = step.token ? canvas.tokens.get(step.token).center : step.at;
    await hoverAt(p);
    // The core confirms an area where its preview stands, not where the click lands: told, so that a place refused can be explained.
    const shape = canvas.regions._placementContext?.preview?.document?.shapes?.at(-1);
    if ( shape ) {
      const cells = (at, from) => Math.round(((at - from) / canvas.grid.size) * 100) / 100;
      out.notes.push("area at (" + cells(shape.x, tok.document._source.x) + ", " + cells(shape.y, tok.document._source.y) + ") squares from the caster's corner, pointer at ("
        + cells(p.x, tok.document._source.x) + ", " + cells(p.y, tok.document._source.y) + ")");
    }
    await clickAt(p, 0);
  } else if ( step.do === "drag" ) {
    const from = client(tok.center), to = client(step.at);
    await hoverAt(tok.center);
    view.dispatchEvent(mk("pointerdown", from, { button: 0, buttons: 1 }));
    await pause(250);
    for ( let i = 1; i <= 8; i++ ) {
      view.dispatchEvent(mk("pointermove", { x: from.x + ((to.x - from.x) * i / 8), y: from.y + ((to.y - from.y) * i / 8) }, { buttons: 1 }));
      await pause(80);
    }
    await pause(400);
    view.dispatchEvent(mk("pointerup", to, { button: 0, buttons: 0 }));
    await pause(500);
  } else if ( step.do === "rest" ) {
    // The pointer rests on a spot: does the dynamic stack unfold a pile there (ui/stack-unfold.mjs)?
    await hoverAt(step.token ? canvas.tokens.get(step.token).center : step.at);
    await pause(800);
    const unfolded = (await import("/modules/dnd5e-combat/scripts/ui/stack-unfold.mjs")).unfoldedNow();
    out.pile = unfolded ? unfolded.names : null;
    out.notes.push(unfolded ? "pile unfolded under the resting pointer: " + unfolded.names.join(", ") : "no pile unfolded under the resting pointer");
  }
  await pause(step.after ?? 700);
  out.heard = [...new Set([...(out.heard ?? []), ...heard()])];
}
await pause(Math.max(500, Math.min(args.settle ?? 2500, 24000 - (Date.now() - started))));
out.left = state();
if ( /^window/.test(out.left ?? "") ) {
  const app = rendered().find(a => !known.has(a) && a.hasFrame && !a.minimized);
  out.notes.push("left open says: " + (app?.element?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 220));
}
const after = snapshot();
const cell = canvas.grid.size;
out.areas = canvas.scene.regions.filter(r => !before.regions.includes(r.id)).map(r => r.name + " @ " + r.shapes.map(sh =>
  "(" + Math.round(((sh.x ?? sh.points?.[0] ?? 0) - tok.center.x) / cell) + "," + Math.round(((sh.y ?? sh.points?.[1] ?? 0) - tok.center.y) / cell) + ")").join(" "));
Hooks.off("updateToken", moved);
await sweep(known);
out.neighbourPicker = neighbourPicker;
for ( const [key, value] of Object.entries(former) ) if ( game.settings.get(ID, key) !== value ) await game.settings.set(ID, key, value);
for ( const level of Object.keys(consoles) ) console[level] = consoles[level];
return { ...out, said: out.said.slice(-25), before, after, ms: Date.now() - started };`;

/** GM side: puts the caster back as it was before a cast (slots, uses, budget, concentrations, regions, tokens, effects). */
export const RESET = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const ID = "dnd5e-combat";
const tok = canvas.scene.tokens.get(args.token);
const actor = tok.actor;
canvas.regions._cancelPlacement?.();
for ( const e of [...(actor.concentration?.effects ?? [])] ) {
  const held = e.getFlag("dnd5e", "item")?.id ?? e.flags?.dnd5e?.item?.id ?? null;
  if ( held !== args.keep ) await actor.endConcentration(e);
}
await pause(500);
const keepRegions = canvas.scene.regions.filter(r => args.regions.includes(r.id) || (r.getFlag("dnd5e", "item") === actor.items.get(args.keep)?.uuid)).map(r => r.id);
const regions = canvas.scene.regions.filter(r => !keepRegions.includes(r.id)).map(r => r.id);
if ( regions.length ) await canvas.scene.deleteEmbeddedDocuments("Region", regions);
// The creature of the concentration kept (a summon held before the cast) stays.
const kept = [...(actor.concentration?.effects ?? [])].map(e => e.uuid);
const tokens = canvas.scene.tokens.filter(t => !args.tokens.includes(t.id) && !kept.includes(t.getFlag(ID, "summonedBy"))).map(t => t.id);
if ( tokens.length ) await canvas.scene.deleteEmbeddedDocuments("Token", tokens);
for ( const [id, names] of Object.entries(args.effects ?? {}) ) {
  const a = canvas.scene.tokens.get(id)?.actor;
  const extra = (a?.effects ?? []).filter(e => !names.includes(e.name) && !(a === actor && [...(actor.concentration?.effects ?? [])].includes(e))).map(e => e.id);
  if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
}
for ( const i of actor.items ) {
  const enchantments = i.effects.filter(e => e.type === "enchantment").map(e => e.id);
  if ( enchantments.length ) await i.deleteEmbeddedDocuments("ActiveEffect", enchantments);
}
const update = {};
for ( const [k, n] of Object.entries(args.slots) ) update["system.spells." + k + ".value"] = n;
await actor.update(update);
const spent = actor.items.filter(i => (i._source.system.uses?.spent ?? 0) > 0 || Object.values(i._source.system.activities ?? {}).some(a => (a.uses?.spent ?? 0) > 0));
for ( const i of spent ) {
  const data = { "system.uses.spent": 0 };
  for ( const id of Object.keys(i._source.system.activities ?? {}) ) data["system.activities." + id + ".uses.spent"] = 0;
  await i.update(data);
}
for ( const [name, quantity] of Object.entries(args.quantities ?? {}) ) {
  const held = actor.items.find(i => i.name === name);
  if ( held && (held.system.quantity !== quantity) ) await held.update({ "system.quantity": quantity });
}
if ( Number.isFinite(args.hp) && (actor.system.attributes.hp.value !== args.hp) ) await actor.update({ "system.attributes.hp.value": args.hp });
const combatant = game.combat?.combatants.find(c => c.tokenId === tok.id) ?? null;
if ( combatant && args.budget ) { await combatant.update({ ["flags." + ID + ".-=turn"]: null }); await combatant.setFlag(ID, "turn", args.budget); }
await pause(300);
return { concentration: [...(actor.concentration?.effects ?? [])].map(e => e.name), regions: canvas.scene.regions.map(r => r.id),
  budget: combatant ? (combatant.getFlag(ID, "turn") ?? null) : null };`;

/** What changed between two readings of PROBE, in words; empty when nothing did. */
export function costsOf(before, after, { names={} }={}) {
  const out = [];
  for ( const [k, v] of Object.entries(before.slots ?? {}) ) if ( after.slots?.[k] !== v ) out.push(`${k} ${v}→${after.slots?.[k]}`);
  for ( const [k, v] of Object.entries(after.uses ?? {}) ) if ( (before.uses?.[k] ?? v) !== v ) out.push(`uses of ${k} ${before.uses?.[k]}→${v}`);
  for ( const [k, v] of Object.entries(before.quantities ?? {}) ) if ( after.quantities?.[k] !== v ) out.push(`${k}: quantity ${v}→${after.quantities?.[k] ?? "item gone"}`);
  if ( (before.legendary ?? null) !== (after.legendary ?? null) ) out.push(`legendary actions ${before.legendary}→${after.legendary}`);
  if ( (before.hp ?? null) !== (after.hp ?? null) ) out.push(`Hit Points ${before.hp}→${after.hp}`);
  const ended = (before.concentration ?? []).filter(n => !(after.concentration ?? []).includes(n));
  const begun = (after.concentration ?? []).filter(n => !(before.concentration ?? []).includes(n));
  if ( ended.length ) out.push(`concentration ended: ${ended.join(", ")}`);
  if ( begun.length ) out.push(`concentration begun: ${begun.join(", ")}`);
  const gone = (before.regions ?? []).filter(id => !(after.regions ?? []).includes(id));
  const born = (after.regions ?? []).filter(id => !(before.regions ?? []).includes(id));
  if ( gone.length ) out.push(`${gone.length} area(s) removed`);
  if ( born.length ) out.push(`${born.length} area(s) created`);
  if ( before.tokens !== after.tokens ) out.push(`tokens ${before.tokens}→${after.tokens}`);
  if ( (before.place ?? null) !== (after.place ?? null) ) out.push(`the caster moved (${before.place} → ${after.place})`);
  const cards = (after.cards ?? []).filter(id => !(before.cards ?? []).includes(id));
  if ( cards.length ) out.push(`${cards.length} chat card(s)`);
  if ( JSON.stringify(before.budget) !== JSON.stringify(after.budget) ) {
    const keys = [...new Set([...Object.keys(before.budget ?? {}), ...Object.keys(after.budget ?? {})])]
      .filter(k => JSON.stringify(before.budget?.[k]) !== JSON.stringify(after.budget?.[k]));
    out.push(`turn budget: ${keys.map(k => `${k} ${JSON.stringify(before.budget?.[k])}→${JSON.stringify(after.budget?.[k])}`).join(", ")}`);
  }
  for ( const [id, list] of Object.entries(after.effects ?? {}) ) {
    const was = before.effects?.[id] ?? [];
    const lost = was.filter(n => !list.includes(n));
    const got = list.filter(n => !was.includes(n));
    if ( lost.length ) out.push(`${names[id] ?? id} lost ${lost.join(", ")}`);
    if ( got.length ) out.push(`${names[id] ?? id} got ${got.join(", ")}`);
  }
  if ( before.itemEffects !== after.itemEffects ) out.push(`enchantments ${before.itemEffects}→${after.itemEffects}`);
  return out;
}


/** GM side: a summon cast at no cost, its creature placed at (x, y) with no mouse — the concentration held before a cast. */
export const SUMMON = String.raw`
const actor = canvas.scene.tokens.get(args.token).actor;
const activity = actor.items.get(args.item).system.activities.find(a => a.type === "summon");
const pre = Hooks.on("dnd5e.preSummon", a => { if ( a.item?.id === args.item ) a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }]; });
try {
  activity.use({ consume: false, create: { summons: true }, summons: { profile: activity.profiles[0]?._id }, "dnd5e-combat": { confirmed: true, summonForm: true } }, { configure: false })
    .catch(err => console.error("spell-cancel: summon held", err));
  await new Promise(r => setTimeout(r, 4000));
} finally { Hooks.off("dnd5e.preSummon", pre); }
return true;`;

/** GM side: the uuids of the spells by name, the Wand of Fireballs, and a monster's area feature lent to the caster. */
export const LEND = String.raw`
const actor = canvas.scene.tokens.get(args.token).actor;
const out = { items: {}, missing: [] };
const give = async (key, doc, system={}) => {
  const data = doc.pack ? game.items.fromCompendium(doc, { keepId: false }) : doc.toObject();
  foundry.utils.mergeObject(data, { system });
  if ( data.type === "spell" ) data.system.prepared = 1;
  if ( ["equipment", "weapon", "consumable", "wand", "rod", "tool", "loot"].includes(data.type) ) { data.system.equipped = true; if ( data.system.attunement ) data.system.attuned = true; }
  const [item] = await actor.createEmbeddedDocuments("Item", [data]);
  out.items[key] = item.id;
};
const spells = game.packs.get("dnd-players-handbook.spells");
for ( const name of args.spells ) {
  const entry = spells?.index.find(e => e.name === name);
  if ( entry ) await give(name, await spells.getDocument(entry._id)); else out.missing.push(name);
}
const gear = game.packs.get("dnd-dungeon-masters-guide.equipment");
const wand = gear?.index.find(e => e.name === "Wand of Fireballs");
if ( wand ) await give("Wand of Fireballs", await gear.getDocument(wand._id)); else out.missing.push("Wand of Fireballs");
const monsters = game.packs.get("dnd-monster-manual.actors");
const mouther = monsters?.index.find(e => e.name === "Gibbering Mouther");
const spittle = mouther ? (await monsters.getDocument(mouther._id)).items.find(i => /Blinding Spittle/.test(i.name)) : null;
if ( spittle ) await give("Blinding Spittle", spittle); else out.missing.push("Blinding Spittle");
// What is counted otherwise than by a slot: arrows, a potion, a scroll, the uses of a class feature. Only for the rows that use them:
// a bow in hand leaves no free hand for the Somatic component of the spells of the other rows.
if ( !args.charges ) return out;
const phb = { equipment: game.packs.get("dnd-players-handbook.equipment"), classes: game.packs.get("dnd-players-handbook.classes") };
for ( const [pack, name, system] of [["equipment", "Longbow", { proficient: 1 }], ["equipment", "Arrows", { quantity: 20 }], ["equipment", "Potion of Healing", { quantity: 5 }],
  ["equipment", "Caltrops", { quantity: 5 }],
  ["classes", "Second Wind", { uses: { max: "3", spent: 0 } }]] ) {
  const entry = phb[pack]?.index.find(e => e.name === name);
  if ( entry ) await give(name, await phb[pack].getDocument(entry._id), system); else out.missing.push(name);
}
const fireball = spells?.index.find(e => e.name === "Fireball");
const scroll = fireball ? await dnd5e.documents.Item5e.createScrollFromCompendiumSpell(fireball.uuid, { dialog: false }).catch(() => null) : null;
if ( scroll ) await give("Spell Scroll", scroll, { quantity: 5 }); else out.missing.push("Spell Scroll");
// A summon by challenge rating (no such activity in the packs read here): dnd5e asks which creature in its compendium browser, after the payment.
const cr = foundry.utils.randomID();
const [beast] = await actor.createEmbeddedDocuments("Item", [{ name: "Call a Beast (test)", type: "feat", img: "icons/svg/pawprint.svg",
  system: { uses: { max: "3", spent: 0 }, activities: { [cr]: { _id: cr, type: "summon", activation: { type: "action" },
    consumption: { targets: [{ type: "itemUses", value: "1" }] }, summon: { mode: "cr" },
    profiles: [{ _id: foundry.utils.randomID(), count: "1", cr: "1", types: ["beast"] }] } } } }]);
out.items["Call a Beast (test)"] = beast.id;
return out;`;
