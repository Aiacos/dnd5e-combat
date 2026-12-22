/**
 * The column of portraits on the left of the context menu, one per element under the pointer (spec MNU-101 to MNU-109), and the line
 * that names the one the menu is about. Choosing a portrait only changes what the menu is about: no selection, no vision change.
 */

import { loc } from "../runtime/shared.mjs";
import { portraitOf } from "./menu-stack.mjs";

const iconOf = icon => {
  const i = document.createElement("i");
  i.className = icon;
  i.inert = true;
  return i;
};

function portraitButton(target, chosen, pick) {
  const { name, img, icon } = portraitOf(target);
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.kind = target.kind;
  button.setAttribute("aria-label", name);
  button.setAttribute("aria-pressed", String(chosen));
  button.dataset.tooltip = name;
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
  return button;
}

/**
 * The column, in its own container: the menu's direct buttons stay its entries.
 * @param {object[]} stack                    the targets (ui/menu-stack.mjs `stackOf`)
 * @param {object} current                    the one the menu is about, one of them
 * @param {(target: object) => void} pick     a portrait was chosen
 */
export function buildPortraits(stack, current, pick) {
  const column = document.createElement("div");
  column.classList.add("dnd5e-combat-menu-portraits");
  column.setAttribute("role", "group");
  column.setAttribute("aria-label", loc("Menu.Superposes"));
  for ( const target of stack ) column.append(portraitButton(target, target === current, pick));
  return column;
}

/** MNU-104: the menu's first line, the name of what it is about. */
export function buildTargetName(current) {
  const line = document.createElement("div");
  line.classList.add("dnd5e-combat-menu-target");
  line.textContent = portraitOf(current).name;
  return line;
}
