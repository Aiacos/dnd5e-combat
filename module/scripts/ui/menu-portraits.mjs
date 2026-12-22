/**
 * The column of portraits on the left of the context menu, one per element under the pointer (spec MNU-101 to MNU-109), and the line
 * that names the one the menu is about. Choosing a portrait only changes what the menu is about: no selection, no vision change. A
 * right-click on one selects its creature (MNU-110).
 */

import { stackStep } from "../core/table/menu-stack.mjs";
import { typingIn } from "../core/support/typing.mjs";
import { loc } from "../runtime/shared.mjs";
import { portraitOf, selectable } from "./menu-stack.mjs";

const iconOf = icon => {
  const i = document.createElement("i");
  i.className = icon;
  i.inert = true;
  return i;
};

function portraitButton(target, chosen, { pick, select, point }) {
  const { name, img, icon } = portraitOf(target);
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.kind = target.kind;
  button.setAttribute("aria-label", name);
  button.setAttribute("aria-pressed", String(chosen));
  if ( selectable(target) ) button.dataset.tooltipHtml = `${foundry.utils.escapeHTML(name)}<br>${loc("Menu.PortraitSelectionner")}`;
  else button.dataset.tooltipText = name;
  button.dataset.tooltipDirection = "LEFT";
  if ( img ) {
    const image = document.createElement("img");
    image.alt = "";
    image.draggable = false;
    image.addEventListener("error", () => image.replaceWith(iconOf("fa-solid fa-user")), { once: true });
    image.src = img;
    button.append(image);
  }
  else button.append(iconOf(icon));
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    if ( !chosen ) pick(target);
  });
  // MNU-110: a door, a neighbour's element or a creature this user does not own: nothing happens, and nothing says why.
  button.addEventListener("contextmenu", event => {
    event.preventDefault();
    event.stopPropagation();
    if ( selectable(target) ) select(target);
  });
  for ( const on of ["pointerenter", "focus"] ) button.addEventListener(on, () => point(target));
  for ( const off of ["pointerleave", "blur"] ) button.addEventListener(off, () => point(null));
  return button;
}

/**
 * The column, in its own container: the menu's direct buttons stay its entries.
 * @param {object[]} stack                    the targets (ui/menu-stack.mjs `stackOf`)
 * @param {object} current                    the one the menu is about, one of them
 * @param {{ pick: (target: object) => void, select: (target: object) => void, point: (target: object|null) => void }} on  a portrait
 *   was chosen; its creature is to be selected; the pointer or the keyboard is on one, or on none any more
 */
export function buildPortraits(stack, current, on) {
  const column = document.createElement("div");
  column.classList.add("dnd5e-combat-menu-portraits");
  column.setAttribute("role", "group");
  column.setAttribute("aria-label", loc("Menu.Superposes"));
  for ( const target of stack ) column.append(portraitButton(target, target === current, on));
  return column;
}

/**
 * MNU-122: the keyboard in the column of the open menu — Up and Down go from a portrait to the next, Enter (or Space) chooses the one
 * they are on. Everything else, and any key typed in a field, is left alone.
 * @param {HTMLElement} menu
 * @param {KeyboardEvent} event
 * @returns {"moved"|"chosen"|null}  null: not for the column
 */
export function portraitKey(menu, event) {
  if ( event.ctrlKey || event.altKey || event.metaKey || typingIn(event.target) ) return null;
  const buttons = [...menu.querySelectorAll(":scope > .dnd5e-combat-menu-portraits > button")];
  const focused = buttons.indexOf(document.activeElement);
  const next = stackStep((focused >= 0) ? focused : buttons.findIndex(b => b.getAttribute("aria-pressed") === "true"), buttons.length, event.key);
  if ( next !== null ) {
    buttons[next].focus();
    return "moved";
  }
  if ( (focused < 0) || !["Enter", " "].includes(event.key) ) return null;
  if ( !event.repeat ) buttons[focused].click();
  return "chosen";
}

/** MNU-104: the menu's first line, the name of what it is about. */
export function buildTargetName(current) {
  const line = document.createElement("div");
  line.classList.add("dnd5e-combat-menu-target");
  line.textContent = portraitOf(current).name;
  return line;
}
