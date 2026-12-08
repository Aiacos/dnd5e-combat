/**
 * The mark of an item on the world's "without DAS" list (runtime/table/vanilla.mjs), seen by every user: a player reads on the item why
 * DAS does nothing for it. Two places:
 *  - the item's row in the lists of an actor sheet (inventory, features, spells: `[data-item-id] > .item-row .item-name`, the
 *    row the automation badge and the weapon mastery badge already decorate — ui/automation.mjs, ui/mastery.mjs);
 *  - the header of the item's own sheet, under its name (dnd5e templates/items/header.hbs: `.sheet-header .document-name`).
 * The list is a world setting: its `onChange` runs on every client and calls the hook `dnd5e-combat.withoutDasList`, on which
 * the open sheets are decorated again, in place (nothing is rendered again: a field being typed keeps its text).
 *
 * §635: the use card of a listed item wears the same mark, at the end of its subtitle line (dnd5e's card header:
 * `.card-header .name-stacked > .subtitle`), for every user who sees the card. The card carries its own flag, written when it was
 * made (runtime/table/vanilla.mjs `usedFromList`): a one-off "Use without DAS" has none, and a card keeps its mark when the item is later
 * taken off the list — it says how that use was played.
 *
 * `renderBaseActorSheet` / `renderItemSheet5e`: ApplicationV2 calls `render<Class>` for each class of the chain, so every dnd5e
 * actor sheet and item sheet (containers included).
 */

import { withoutDasOf } from "../adapter/content/content.mjs";
import { WITHOUT_DAS_HOOK, usedFromList } from "../runtime/table/vanilla.mjs";
import { route } from "../runtime/router.mjs";
import { loc } from "../runtime/shared.mjs";

export const MARK = "das-without-das-mark";

/** The mark itself: a small pill, its tooltip says it in plain words. Not a control: a click on it is the row's. */
function mark() {
  const el = document.createElement("span");
  el.className = MARK;
  el.dataset.tooltipText = loc("SansDAS.Marque.Aide");
  el.dataset.tooltipDirection = "UP";
  el.setAttribute("aria-label", loc("SansDAS.Marque.Aide"));
  const icon = document.createElement("i");
  icon.className = "fa-solid fa-dice-d20";
  el.append(icon, loc("SansDAS.Marque.Court"));
  return el;
}

/** The rows of an actor sheet: one mark after the name of each listed item. */
export function markRows(app, element) {
  if ( !element?.querySelectorAll ) return;
  element.querySelectorAll(`[data-item-id] .${MARK}`).forEach(n => n.remove());
  const items = app?.document?.items;
  if ( !items?.get ) return;
  for ( const row of element.querySelectorAll("[data-item-id]") ) {
    const item = items.get(row.dataset.itemId);
    if ( !item || !withoutDasOf(item) ) continue;
    const name = row.querySelector(":scope > .item-row .item-name");
    if ( !name ) continue;
    const title = name.querySelector(":scope > .name");
    if ( title ) title.after(mark());
    else name.append(mark());
  }
}

/** The item's own sheet: one mark under its name. */
export function markItemSheet(app, element) {
  if ( !element?.querySelectorAll ) return;
  element.querySelectorAll(`.sheet-header .${MARK}`).forEach(n => n.remove());
  const item = app?.document;
  if ( (item?.documentName !== "Item") || !withoutDasOf(item) ) return;
  element.querySelector(".sheet-header .document-name")?.after(mark());
}

/** The use card of an item that was listed when it was used: one mark in the card's header, on its subtitle line. */
export function markCard(message, html) {
  const root = (html?.querySelector) ? html : html?.[0];
  if ( !root?.querySelectorAll ) return;
  root.querySelectorAll(`.${MARK}`).forEach(n => n.remove());
  if ( !usedFromList(message) ) return;
  const names = root.querySelector(".card-header .name-stacked");
  if ( !names ) return;
  (names.querySelector(":scope > .subtitle") ?? names).append(mark());
}

/** The list changed: the open sheets take or lose their marks. */
function refresh() {
  for ( const app of foundry.applications.instances.values() ) {
    const kind = app?.document?.documentName;
    if ( !app.element ) continue;
    if ( kind === "Actor" ) markRows(app, app.element);
    else if ( kind === "Item" ) markItemSheet(app, app.element);
  }
}

export function registerVanillaMark() {
  // `always`: the router skips the hooks of what was just used without DAS (adapter/table/vanilla-state.mjs); a mark is never skipped.
  const opts = label => ({ always: true, level: "warn", label: `without DAS mark: ${label}` });
  route("renderBaseActorSheet", (app, element) => markRows(app, element), opts("sheet rows not marked"));
  route("renderItemSheet5e", (app, element) => markItemSheet(app, element), opts("item sheet not marked"));
  route("dnd5e.renderChatMessage", (message, html) => markCard(message, html), opts("use card not marked"));
  route(WITHOUT_DAS_HOOK, () => refresh(), opts("open sheets not refreshed"));
}
