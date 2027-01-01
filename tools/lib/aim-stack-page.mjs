/**
 * Shared by the `aim-stack-*` scenarios (spec MNU-140 to MNU-160): creatures piled on one square in the Wizard's sight, an aim opened
 * on the GM's client or on a real player's, real pointer and key events, and what the client then shows. Nothing is rolled: the use
 * the engine launches after the click is recorded and stopped.
 */

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Page side, either client. `A` = arguments (`mage`, `items`, `ids`). */
export const TOOLS = String.raw`
const T0 = Date.now();
const pause = ms => new Promise(r => setTimeout(r, ms));
// The dynamic stack is on by default and takes the aim's Tab: off while these pages play (a scenario of the dynamic stack turns it on in its steps).
if ( game.settings.get("dnd5e-combat", "stackUnfold") !== false ) { window.dasStackPin ??= { was: game.settings.get("dnd5e-combat", "stackUnfold") }; await game.settings.set("dnd5e-combat", "stackUnfold", false); }
const view = canvas.app.view;
const api = game.modules.get("dnd5e-combat").api;
const aimPile = await import("/modules/dnd5e-combat/scripts/ui/aim-stack.mjs");
const outline = await import("/modules/dnd5e-combat/scripts/ui/menu-outline.mjs");
const client = p => canvas.clientCoordinatesFromCanvas(p);
const mk = (type, at, o={}) => new PointerEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, pointerId: 1, pointerType: "mouse", isPrimary: true, button: -1, buttons: 0, ...o });
const hoverAt = async p => {
  view.dispatchEvent(mk("pointermove", { x: 5, y: 5 }));
  await pause(150);
  const at = client(p);
  view.dispatchEvent(mk("pointermove", at));
  await pause(300);
  view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y }));
  await pause(400);
};
const clickAt = async (p, button=0) => {
  const at = client(p);
  view.dispatchEvent(mk("pointerdown", at, { button, buttons: button === 2 ? 2 : 1 }));
  await pause(60);
  view.dispatchEvent(mk("pointerup", at, { button, buttons: 0 }));
  await pause(700);
};
/** A real key press. reached: did it get to the window, where Foundry listens? */
const press = async (key, o={}) => {
  let reached = false;
  const spy = () => { reached = true; };
  window.addEventListener("keydown", spy);
  const target = o.target ?? document.body;
  const init = { key, code: o.code ?? key, bubbles: true, cancelable: true, shiftKey: !!o.shift, ctrlKey: !!o.ctrl, altKey: !!o.alt, repeat: !!o.repeat };
  const down = new KeyboardEvent("keydown", init);
  target.dispatchEvent(down);
  await pause(60);
  target.dispatchEvent(new KeyboardEvent("keyup", init));
  window.removeEventListener("keydown", spy);
  await pause(450);
  return { reached, prevented: down.defaultPrevented };
};
const named = key => { if ( !key ) return null; let doc = null; try { doc = fromUuidSync(key, { strict: false }); } catch ( err ) { doc = null; } return doc?.name ?? canvas.tokens.get(key)?.document.name ?? key; };
const names = set => [...set].map(t => t.document.name);
const shown = el => !!el && !el.hidden && (getComputedStyle(el).display !== "none") && (getComputedStyle(el).visibility !== "hidden");
const text = sel => { const el = document.querySelector(sel); return shown(el) ? el.innerText.replace(/\s+/g, " ").trim() : null; };
if ( !window.dasAimPile ) {
  window.dasAimPile = { uses: [] };
  // The GM's client answers « do not react » for the creatures it plays: a use is never left waiting for a reaction.
  if ( game.user.isGM ) window.dasAimPile.sweeper = setInterval(() => {
    for ( const app of foundry.applications.instances.values() ) {
      if ( !app.rendered || !(app instanceof foundry.applications.api.DialogV2) ) continue;
      if ( !/^R[ée]action/.test(String(app.title ?? app.options?.window?.title ?? "")) ) continue;
      const no = [...app.element.querySelectorAll("button")].find(b => /do not react|ne pas r/i.test(b.textContent));
      if ( no ) no.click(); else app.close();
    }
  }, 250);
  window.dasAimPile.hook = Hooks.on("dnd5e.preUseActivity", (activity, usage) => {
    const own = usage?.["dnd5e-combat"] ?? {};
    window.dasAimPile.uses.push({ item: activity.item?.name ?? null, targets: names(game.user.targets).sort(), issues: own.issues ?? null,
      picks: Array.isArray(own.picks) ? own.picks.map(p => named(typeof p === "string" ? p : (p?.uuid ?? p?.id))) : null });
    return false;
  });
}
const uses = window.dasAimPile.uses;
const dialogs = () => [...foundry.applications.instances.values()].filter(a => a.rendered && (a instanceof foundry.applications.api.DialogV2))
  .map(a => ({ title: String(a.title ?? a.options?.window?.title ?? ""), text: a.element.innerText.replace(/\s+/g, " ").trim().slice(0, 400) }));
const clearTargets = () => { for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); };
/** What this client shows of the aim and of its pile. */
const snap = () => {
  const pile = aimPile.aimPileNow();
  const open = api.ui.targeting();
  return { hover: canvas.tokens.hover?.document.name ?? null, pile: pile.pile.map(named), chosen: named(pile.chosen), line: pile.line,
    frame: named(outline.menuOutlineNow()?.about ?? null), badge: text(".dnd5e-combat-hitchance"), prompt: text(".dnd5e-combat-banner .text"),
    banner: text(".dnd5e-combat-banner"), targets: names(game.user.targets).sort(),
    aim: open ? { kind: open.kind ?? null, picked: open.picked ?? null, total: open.total ?? null, item: open.item ?? null } : null, dialogs: dialogs().length };
};
const where = () => ({ x: Math.round(canvas.stage.pivot.x), y: Math.round(canvas.stage.pivot.y), scale: canvas.stage.scale.x,
  hand: canvas.tokens.controlled.map(t => t.document.name), focus: document.activeElement?.tagName ?? null });
/** The scene shown, windows closed, the Wizard in hand, the view on the pile. doing: where it is, should it not end. */
let doing = "start";
const settle = async () => {
  doing = "scene";
  if ( canvas.scene?.id !== A.scene ) {
    await game.scenes.get(A.scene)?.view();
    for ( let i = 0; (i < 150) && !(canvas.ready && !canvas.loading && (canvas.scene?.id === A.scene) && (canvas.tokens.placeables.length >= canvas.scene.tokens.filter(t => t.viewed).length)); i++ ) await pause(100);
    if ( !canvas.ready || (canvas.scene?.id !== A.scene) ) throw new Error("waited 15 s in vain for: the canvas showing the scene");
  }
  for ( const app of [...foundry.applications.instances.values()] ) {
    if ( !app.rendered || !app.hasFrame ) continue;
    doing = "closing « " + String(app.title ?? app.constructor.name) + " »";
    // A window that does not close (it waits for an answer) is left: the steps tell what is open.
    await Promise.race([app.close().catch(() => {}), pause(1500)]);
  }
  doing = "layer";
  canvas.tokens.activate();
  doing = "pan";
  await Promise.race([canvas.animatePan({ x: A.centre.x, y: A.centre.y, scale: 1.2, duration: 0 }), pause(1500)]);
  document.activeElement?.blur?.();
  canvas.tokens.get(A.mage)?.control({ releaseOthers: true });
  doing = "done";
};
/** Opens the aim of the item what (a key of A.items) and brings the pointer over p. */
const aimAt = async (what, p) => {
  clearTargets();
  uses.length = 0;
  const token = canvas.tokens.get(A.mage);
  token.control({ releaseOthers: true });
  const activity = token.actor.items.get(A.items[what].item).system.activities.get(A.items[what].activity);
  activity.use({ consume: false }, { configure: false }, {}).catch(() => null);
  for ( let i = 0; (i < 40) && !api.ui.targeting(); i++ ) await pause(100);
  await pause(200);
  if ( p ) await hoverAt(p);
  return !!api.ui.targeting();
};
/** The same action used again while its aim is open, the pointer left where it is (a hotbar key pressed twice). */
const aimAgain = async what => {
  const token = canvas.tokens.get(A.mage);
  const activity = token.actor.items.get(A.items[what].item).system.activities.get(A.items[what].activity);
  activity.use({ consume: false }, { configure: false }, {}).catch(() => null);
  await pause(700);
  return !!api.ui.targeting();
};
/** A window opened during the aim, one of its buttons holding the keyboard: Tab pressed there. */
const tabInWindow = async () => {
  const app = new foundry.applications.api.DialogV2({ window: { title: "Trial window" }, content: "<p>Trial</p>",
    buttons: [{ action: "one", label: "One", default: true }, { action: "two", label: "Two" }] });
  await app.render({ force: true });
  await pause(300);
  const button = app.element.querySelector("button[data-action='one']");
  button.focus();
  // A browser window that is not the system's front one moves the focus without telling it: the event is sent as a front window would.
  const front = document.hasFocus();
  if ( !front ) button.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  await pause(200);
  const line = aimPile.aimPileNow().line;
  const key = await press("Tab", { target: button });
  const seen = { ...key, inForm: !!button.form, focused: !!game.keyboard.hasFocus, line, front };
  await app.close();
  await pause(250);
  return seen;
};
/** Another scene shown during the aim, then this one again: what the client shows meanwhile. */
const otherScene = async () => {
  const other = game.scenes.filter(s => s.id !== A.scene).sort((a, b) => (a.width * a.height) - (b.width * b.height))[0];
  if ( !other ) return null;
  await other.view();
  await pause(600);
  const seen = { ...snap(), scene: canvas.scene?.id === other.id };
  await game.scenes.get(A.scene).view();
  await pause(1500);
  return seen;
};
/** After a click that should launch: waits for the use the engine launches (the target's reaction is asked first). */
const launched = async () => {
  for ( let i = 0; (i < 56) && !uses.length; i++ ) await pause(250);
  await pause(300);
  return uses[0] ?? null;
};
/** Closes an aim left open, the windows it opened and the targets. */
const closeAim = async p => {
  if ( api.ui.targeting() ) await clickAt(p, 2);
  for ( const app of [...foundry.applications.instances.values()] ) if ( app.rendered && (app instanceof foundry.applications.api.DialogV2) ) await app.close().catch(() => {});
  clearTargets();
  view.dispatchEvent(mk("pointermove", { x: 5, y: 5 }));
  await pause(300);
  uses.length = 0;
};
// A preparation that does not end is named, before the caller's own time-out.
if ( !(await Promise.race([settle().then(() => true), pause(6000).then(() => false)])) ) return { late: { index: -1, op: "settle: " + doing, dialogs: dialogs() } };
`;

/**
 * Page side: plays `A.steps` (`[op, a, b]`) one after the other and returns what the named steps saw.
 * aim (item key, name) · hover (point) · nudge (point: one pixel, the pointer stays where it is) · tab (name, { shift, ctrl }) ·
 * key (key, name, options) · field (name: Tab pressed in a text field) · click (point, button) · snap (name) · launched (name) ·
 * outcome (name: the use launched, or the window opened instead) · banner (on / off) · close · wait (ms) · again (item key, name:
 * the same action used again, the pointer still) · window (name: Tab pressed on a window's focused button) · scene (name: another
 * scene shown, then this one again).
 */
export const STEPS = String.raw`
const out = {};
let stopped = false;
const play = async ([op, a, b]) => {
  // An aim that did not open: nothing more is clicked nor pressed, the named steps report what the client shows.
  if ( stopped ) {
    if ( op === "snap" ) out[a] = snap();
    else if ( (op === "tab") || (op === "field") ) out[a ?? "key"] = { reached: null, prevented: null };
    else if ( op === "key" ) out[b ?? "key"] = { reached: null, prevented: null };
    else if ( (op === "launched") || (op === "window") || (op === "scene") ) out[a] = null;
    else if ( op === "again" ) out[b ?? "again"] = false;
    else if ( op === "outcome" ) out[a] = { use: null, dialogs: dialogs(), targets: [] };
    else if ( op === "close" ) await closeAim(A.point);
    return;
  }
  if ( op === "aim" ) { out[b ?? "opened"] = await aimAt(a, A.point); if ( !out[b ?? "opened"] ) { out.blocked = { dialogs: dialogs(), uses: [...uses] }; stopped = true; } }
  else if ( op === "hover" ) await hoverAt(a ?? A.point);
  else if ( op === "nudge" ) { const at = client(a ?? A.point); view.dispatchEvent(mk("pointermove", { x: at.x + 2, y: at.y })); await pause(250); view.dispatchEvent(mk("pointermove", { x: at.x + 1, y: at.y })); await pause(350); }
  else if ( op === "tab" ) out[a ?? "key"] = await press("Tab", b ?? {});
  else if ( op === "key" ) out[b ?? "key"] = await press(a);
  else if ( op === "field" ) {
    const input = document.body.appendChild(Object.assign(document.createElement("input"), { type: "text" }));
    input.focus();
    out[a] = await press("Tab", { target: input });
    input.remove();
  }
  else if ( op === "click" ) await clickAt(a ?? A.point, b ?? 0);
  else if ( op === "snap" ) out[a] = snap();
  else if ( op === "launched" ) out[a] = await launched();
  else if ( op === "outcome" ) {
    // Well under the connector's own wait for a script's answer (ten seconds for the whole call).
    for ( let i = 0; (i < 16) && !uses.length && !dialogs().length; i++ ) await pause(250);
    await pause(400);
    out[a] = { use: uses[0] ?? null, dialogs: dialogs(), targets: names(game.user.targets).sort(), shows: snap() };
  }
  else if ( op === "banner" ) {
    window.dasAimPile.banner ??= { was: game.settings.get("dnd5e-combat", "targetingBanner") };
    await game.settings.set("dnd5e-combat", "targetingBanner", a);
    await pause(300);
  }
  else if ( op === "close" ) await closeAim(A.point);
  else if ( op === "wait" ) await pause(a);
  else if ( op === "again" ) out[b ?? "again"] = await aimAgain(a);
  else if ( op === "window" ) out[a] = await tabInWindow();
  else if ( op === "scene" ) out[a] = await otherScene();
};
// A step that does not end (a window that never answers) is named, with what the client shows, before the caller's own time-out.
for ( const [index, step] of A.steps.entries() ) {
  const late = await Promise.race([play(step).then(() => false), pause(Math.max(500, (A.limit ?? 9000) - (Date.now() - T0))).then(() => true)]);
  if ( late ) { out.late = { index, op: step[0], dialogs: dialogs(), shows: snap() }; break; }
}
return out;`;

const TEARDOWN = String.raw`
if ( window.dasStackPin ) { await game.settings.set("dnd5e-combat", "stackUnfold", window.dasStackPin.was); delete window.dasStackPin; }
if ( window.dasAimPile?.banner ) await game.settings.set("dnd5e-combat", "targetingBanner", window.dasAimPile.banner.was);
if ( window.dasAimPile ) { Hooks.off("dnd5e.preUseActivity", window.dasAimPile.hook); clearInterval(window.dasAimPile.sweeper); delete window.dasAimPile; }
for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false });
return true;`;

/** GM page: a block of `A.w` × `A.h` free squares with a free ring around it, 3 to 7 squares from the Wizard and in its sight. */
const FREE_BLOCK = String.raw`
const me = canvas.tokens.get(A.mage);
const size = canvas.grid.size;
const others = canvas.tokens.placeables.filter(t => t !== me);
const rect = canvas.dimensions.sceneRect;
const backends = CONFIG.Canvas.polygonBackends;
const free = (x, y) => {
  const c = { x: x + (size / 2), y: y + (size / 2) };
  return rect.contains(c.x, c.y) && !others.some(t => t.bounds.pad(size / 4).contains(c.x, c.y))
    && !backends.sight.testCollision(me.center, c, { type: "sight", mode: "any" }) && !backends.move.testCollision(me.center, c, { type: "move", mode: "any" });
};
for ( let r = 3; r <= 7; r++ ) for ( let dx = -r; dx <= r; dx++ ) for ( let dy = -r; dy <= r; dy++ ) {
  if ( Math.max(Math.abs(dx), Math.abs(dy)) !== r ) continue;
  const x = me.document.x + (dx * size), y = me.document.y + (dy * size);
  let ok = true;
  for ( let i = -1; (i <= A.w) && ok; i++ ) for ( let j = -1; (j <= A.h) && ok; j++ ) if ( !free(x + (i * size), y + (j * size)) ) ok = false;
  if ( ok ) return { x, y, size };
}
return null;`;

/** GM page: the tokens of `A.tokens` (`{ name, i, j, side, elevation, sort, hidden, displayName, disposition, ac, dead }`), from a creature of the world. */
const BUILD = String.raw`
const pause = ms => new Promise(r => setTimeout(r, ms));
const actor = game.actors.get(A.actorId);
const ids = {};
for ( const t of A.tokens ) {
  const data = (await actor.getTokenDocument({ actorLink: false, hidden: !!t.hidden, disposition: t.disposition ?? -1, displayName: t.displayName ?? 50, name: t.name,
    x: A.at.x + ((t.i ?? 0) * A.at.size), y: A.at.y + ((t.j ?? 0) * A.at.size), width: t.side ?? 1, height: t.side ?? 1, elevation: t.elevation ?? 0,
    sort: t.sort ?? 0 })).toObject();
  const [doc] = await canvas.scene.createEmbeddedDocuments("Token", [data]);
  await pause(500);
  if ( Number.isFinite(t.ac) ) await doc.actor.update({ "system.attributes.ac.calc": "flat", "system.attributes.ac.flat": t.ac });
  if ( t.dead ) { await doc.actor.update({ "system.attributes.hp.value": 0 }); await pause(1500); }
  ids[t.name] = doc.id;
}
return ids;`;

/** GM page: the Wizard's items — its ranged attack, and the spells of `A.lend` (dnd5e identifiers) lent from a compendium when missing. */
const ITEMS = String.raw`
const actor = canvas.tokens.get(A.mage).actor;
const lent = [];
const find = id => actor.items.find(i => i.system?.identifier === id);
for ( const id of A.lend ) {
  if ( find(id) ) continue;
  for ( const pack of game.packs.filter(p => p.documentName === "Item") ) {
    const index = await pack.getIndex({ fields: ["system.identifier"] });
    const entry = index.find(e => (e.type === "spell") && (e.system?.identifier === id));
    if ( !entry ) continue;
    const [made] = await actor.createEmbeddedDocuments("Item", [(await pack.getDocument(entry._id)).toObject()]);
    lent.push(made.id);
    break;
  }
}
const items = {};
for ( const item of actor.items ) for ( const a of (item.system.activities ?? []) ) {
  if ( (a.type !== "attack") || ((a.attack?.type?.value !== "ranged") && !(Number(a.range?.value) > 5)) ) continue;
  if ( !items.attack || ((item.type === "weapon") && (items.attack.type !== "weapon")) ) items.attack = { item: item.id, activity: a.id, name: item.name, type: item.type };
}
for ( const id of A.lend ) {
  const spell = find(id);
  const act = spell ? (spell.system.activities.find(a => a.type !== "cast") ?? spell.system.activities.contents[0]) : null;
  if ( act ) items[id] = { item: spell.id, activity: act.id, name: spell.name, type: act.type };
}
return { lent, items };`;

/**
 * GM page: two trial cantrips on the Wizard, for the aims no item of the world gives without a spell slot or a preparation — one
 * creature that must be an enemy (`foes`), up to three creatures (`several`).
 */
const TRIALS = String.raw`
const actor = canvas.tokens.get(A.mage).actor;
const spell = (name, identifier, target, activity) => { const id = foundry.utils.randomID(); return { name, type: "spell", img: "icons/svg/fire.svg",
  system: { identifier, level: 0, method: "spell", activation: { type: "action" }, range: { value: "120", units: "ft" }, target, activities: { [id]: { _id: id, ...activity } } } }; };
const save = { type: "save", save: { ability: ["dex"], dc: { calculation: "spellcasting" } }, damage: { parts: [{ number: 1, denomination: 6, types: ["fire"] }] } };
const made = await actor.createEmbeddedDocuments("Item", [
  spell("Trial: foes only", "trial-foes-only-das", { affects: { type: "enemy", count: "1" } }, save),
  spell("Trial: several creatures", "trial-several-das", { affects: { type: "creature", count: "3" } }, { type: "utility" })]);
const entry = item => ({ item: item.id, activity: item.system.activities.contents[0].id, name: item.name, type: item.system.activities.contents[0].type });
// By identifier: the created documents do not always come back in the order they were asked for.
const one = identifier => entry(made.find(i => i.system.identifier === identifier));
return { ids: made.map(i => i.id), items: { foes: one("trial-foes-only-das"), several: one("trial-several-das") } };`;

/**
 * Sets the stage: the tokens placed, the Wizard's items, the runners of both clients. Returns null when the arena has no free block
 * (logged as not applicable). Everything is restored when the scenario ends.
 * @param {object} ctx
 * @param {{ tokens: object[], lend?: string[], w?: number, h?: number, before?: Function, trials?: boolean }} spec  `trials`: the two trial cantrips; `before({ actorId, script, mage })`: run before the tokens are placed
 */
export async function stage(ctx, { tokens, lend=[], w=3, h=2, before=null, trials=false }) {
  const { sceneId } = await ctx.scene();
  const script = async (code, args={}) => {
    const r = await ctx.call("run-script", { code: `const A = ${JSON.stringify(args)};\n${code}`, waitMs: 30000 });
    if ( r?.error ) throw new Error(r.error);
    return r?.result;
  };
  const mage = await ctx.token("Magicien");
  const at = await script(FREE_BLOCK, { mage: mage.id, w, h });
  if ( !at ) { ctx.log("no free block in the Wizard's sight: not applicable"); return null; }
  const actorId = await script(`return canvas.scene.tokens.find(t => (t.actor?.type === "npc") && (t.disposition === -1) && game.actors.has(t.actorId))?.actorId ?? game.actors.find(a => a.type === "npc")?.id ?? null;`);
  if ( !actorId ) throw new Error("no creature actor in the world");
  const paused = await script("const was = game.paused; if ( was ) game.togglePause(false, { broadcast: true }); return was;");
  ctx.restore(() => (paused ? script("game.togglePause(true, { broadcast: true }); return true;") : null));

  if ( before ) await before({ actorId, script, mage });
  const ids = await script(BUILD, { actorId, at, tokens });
  ctx.restore(() => script(`await canvas.scene.deleteEmbeddedDocuments("Token", A.ids.filter(id => canvas.scene.tokens.has(id))); return true;`, { ids: Object.values(ids) }));
  const { lent, items } = await script(ITEMS, { mage: mage.id, lend });
  if ( trials ) {
    const made = await script(TRIALS, { mage: mage.id });
    lent.push(...made.ids);
    Object.assign(items, made.items);
  }
  ctx.restore(() => (lent.length ? script(`const a = canvas.scene.tokens.get(A.mage)?.actor; await a?.deleteEmbeddedDocuments("Item", A.lent.filter(id => a.items.has(id))); return true;`, { mage: mage.id, lent }) : null));

  const cell = (i, j, side=1) => ({ x: at.x + ((i + (side / 2)) * at.size), y: at.y + ((j + (side / 2)) * at.size) });
  const base = { scene: sceneId, mage: mage.id, items, ids, centre: cell(0, 0) };
  const onTime = (who, result) => { if ( result?.late ) throw new Error(`${who}: step ${result.late.index} (${result.late.op}) did not end in time — ${JSON.stringify(result.late).slice(0, 700)}`); return result; };
  // The connector waits ten seconds for the GM's answer, whatever waitMs says: a call that would be late is named before that.
  const gm = async (code, args={}) => onTime("GM", await script(TOOLS + code, { ...base, limit: 9000, ...args }));
  const player = async (code, args={}) => onTime("player", await ctx.asPlayer(`const A = args;\n${TOOLS}${code}`, { ...base, limit: 25000, ...args }));
  ctx.restore(() => script(`${TOOLS.replace("await settle();", "")}${TEARDOWN}`, base));
  ctx.restorePlayer(`const A = args;\n${TOOLS.replace("await settle();", "")}${TEARDOWN}`, base);

  const home = { x: mage.x, y: mage.y };
  const back = () => script(`const d = canvas.scene.tokens.get(A.mage); if ( (Math.abs(d._source.x - A.home.x) > 1) || (Math.abs(d._source.y - A.home.y) > 1) ) { await d.update(A.home, { animate: false, teleport: true }); await new Promise(r => setTimeout(r, 900)); } return true;`,
    { mage: mage.id, home });
  ctx.restore(() => back());
  return { sceneId, mage, at, ids, items, cell, script, gm, player, back, sides: [["GM", gm], ["player", player]] };
}
