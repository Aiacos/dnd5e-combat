/**
 * Combat UI#53: spells granted with a free casting, and how the Bar shows them. Shared by the GM's scenario and the player's.
 * The code strings are bodies run in a client's page (`run-script` for the GM, `ctx.asPlayer` for a player).
 */
export const UI = "darsh-dnd-ui";
export const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";

/**
 * GM: creates on the actor `args.actorId` the spells `args.spells` (`{ id, max }`), with the changes dnd5e itself makes to a granted spell
 * (`SpellConfigurationData#applySpellChanges`: `max` uses per Long Rest, no slot required, a "forward" activity).
 */
export const GRANT = `const { SpellConfigurationData } = dnd5e.dataModels.advancement;
  const actor = game.actors.get(args.actorId);
  const out = [];
  for ( const { id, max } of args.spells ) {
    const doc = await fromUuid("${SPELLS}" + id);
    if ( !doc ) continue;
    const data = game.items.fromCompendium(doc, { keepId: false });
    if ( max ) new SpellConfigurationData({ ability: ["cha"], method: "spell", prepared: 2, uses: { max: String(max), per: "lr", requireSlot: false } })
      .applySpellChanges(data, { ability: "cha" });
    else foundry.utils.mergeObject(data, { system: { method: "spell", prepared: 2 } });
    const [item] = await actor.createEmbeddedDocuments("Item", [data]);
    out.push({ id: item.id, name: item.name, activities: item.system.activities.contents.map(a => a.type), uses: item.system.uses.value ?? null });
  }
  return out;`;

/**
 * Any client: the token `args.t` controlled, the cell of each item `args.ids`, wherever the Bar shows it: `{ tab, greyed, tip, engine }` —
 * greyed out or not, the reasons its tooltip tells, and what the engine says of each activity (by type).
 */
export const LOOK = `const pause = ms => new Promise(r => setTimeout(r, ms));
  const bar = game.modules.get("${UI}").api.bar;
  const token = canvas.tokens.get(args.t);
  if ( !token ) return { error: "token not drawn" };
  if ( !token.controlled || (canvas.tokens.controlled.length !== 1) ) token.control({ releaseOthers: true });
  for ( const end = Date.now() + 8000; (Date.now() < end) && ((bar.actor?.id !== token.actor.id) || !bar.layout); ) await pause(200);
  await pause(800);
  const out = {};
  const first = bar.tab;
  const tabs = [...bar.element.querySelectorAll("[data-tab]")].map(t => t.dataset.tab);
  const open = tab => bar.element.querySelector('[data-tab="' + CSS.escape(tab) + '"]')?.click();
  for ( const tab of [first, ...tabs.filter(t => t !== first)] ) {
    if ( args.ids.every(id => out[id]) ) break;
    open(tab);
    await pause(500);
    if ( args.step ) bar.refreshPosition();   // what a step of the token does (runtime/bar.mjs): the reasons alone, judged again
    for ( const id of args.ids ) {
      const cell = bar.element.querySelector('.ddu-cell[data-ref="Item.' + id + '"]');
      if ( !cell || out[id] ) continue;
      const tip = new DOMParser().parseFromString(cell.dataset.tooltipHtml ?? "", "text/html");
      out[id] = { tab, greyed: cell.classList.contains("ddu-cell--disabled"), tip: [...tip.querySelectorAll(".ddu-reason")].map(e => e.textContent) };
    }
  }
  open(first);
  const core = game.modules.get("dnd5e-combat").api.ui;
  for ( const id of args.ids ) (out[id] ??= { tab: null, greyed: null, tip: [] }).engine = Object.fromEntries(
    token.actor.items.get(id).system.activities.contents.map(a => [a.type, core.cell(a).issues]));
  return { actor: bar.actor?.name ?? null, cells: out };`;

/**
 * Any client: clicks the cell of the item `args.id` (tab `args.tab`), the token `args.t` its own target, and watches 6 s: the windows that
 * opened for this use (every new window on this client), and the usage card. Whatever opened is closed.
 */
export const CLICK = `const pause = ms => new Promise(r => setTimeout(r, ms));
  const bar = game.modules.get("${UI}").api.bar;
  canvas.tokens.get(args.t).setTarget(true, { releaseOthers: true });
  const first = bar.tab;
  bar.element.querySelector('[data-tab="' + CSS.escape(args.tab) + '"]')?.click();
  await pause(500);
  const cell = bar.element.querySelector('.ddu-cell[data-ref="Item.' + args.id + '"]');
  if ( !cell ) return { clicked: false };
  const titles = () => new Map([...foundry.applications.instances.values()].filter(a => a.rendered && a.hasFrame).map(a => [a.id, a]));
  const known = titles();
  const cards = new Set(game.messages.contents.map(m => m.id));
  const seen = {};
  cell.click();
  let card = null;
  for ( const end = Date.now() + 6000; Date.now() < end; await pause(100) ) {
    for ( const [id, a] of titles() ) if ( !known.has(id) && (a.element?.style.visibility !== "hidden") ) seen[id] ??= a.title + " [" + a.constructor.name + "]";
    card ??= game.messages.contents.find(m => !cards.has(m.id) && (m.type === "usage") && (m.getAssociatedItem?.()?.id === args.id))?.id ?? null;
  }
  for ( const id of Object.keys(seen) ) await foundry.applications.instances.get(id)?.close().catch(() => {});
  bar.element.querySelector('[data-tab="' + CSS.escape(first) + '"]')?.click();
  return { clicked: true, windows: Object.values(seen), card };`;
