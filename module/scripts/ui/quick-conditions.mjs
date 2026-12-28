/**
 * The GM's quick-conditions drawer, at the bottom of a token's context menu (user's request, 2026-12-04): the cover conditions,
 * one click each and exclusive of each other, then the GM's favourite conditions. A star opens the picker, where every status of
 * `CONFIG.statusEffects` (the system's and any module's) is added to the favourites or removed; a right-click on a favourite
 * removes it too.
 *
 * Settings, both internal (no row in a settings window): `quickConditionsOpen` (client: the drawer open or closed on this
 * machine) and `quickConditionFavourites` (user: each GM has their own list, found on any machine).
 */
import { MODULE_ID } from "../constants.mjs";
import { isUnpilotedObject } from "../adapter/table/unpiloted-object.mjs";
import { COVER_CONDITIONS, cleanFavourites, drawerModel, eligibleStatuses, toggleFavourite } from "../core/effects/quick-conditions.mjs";
import { toggleQuickCondition } from "../runtime/effects/quick-conditions.mjs";
import { loc } from "../runtime/shared.mjs";

export const DRAWER_OPEN_SETTING = "quickConditionsOpen";
export const FAVOURITES_SETTING = "quickConditionFavourites";

const read = (key, fallback) => { try { return game.settings.get(MODULE_ID, key); } catch { return fallback; } };

/** The GM's favourite conditions (status ids, in the order they were added). */
export const favouriteConditions = () => cleanFavourites(read(FAVOURITES_SETTING, []));

/** Adds a status to this GM's favourites or removes it (`on` absent: the opposite). Returns the new list. */
export async function setFavouriteCondition(id, on=undefined) {
  const next = toggleFavourite(favouriteConditions(), id, on);
  await game.settings.set(MODULE_ID, FAVOURITES_SETTING, next);
  return next;
}

/**
 * What the drawer offers for this token: `{ cover, favourites, others }`, each `[{ id, name, img, active, favourite? }]` (names
 * translated; `others`: the statuses that are neither, sorted by name), or null when there is no drawer (not a GM, no actor, an object
 * the engine does not pilot: MNU-03).
 * @param {Token|TokenDocument} target
 */
export function quickConditionsOf(target) {
  const token = target?.document ?? target;
  const actor = token?.actor;
  if ( !game.user.isGM || !actor || isUnpilotedObject(token) ) return null;
  const statuses = eligibleStatuses(CONFIG.statusEffects, { actorType: actor.type })
    .map(s => ({ ...s, name: game.i18n.localize(s.name) }));
  const model = drawerModel({ statuses, favourites: favouriteConditions(), active: actor.statuses, cover: COVER_CONDITIONS });
  model.others.sort((a, b) => a.name.localeCompare(b.name, game.i18n.lang));
  return model;
}

/**
 * The public reading of the drawer (`api.ui.quickConditions(token)`), for an interface that offers it elsewhere than on the map:
 * the same rows, plus `toggle(id)` (sets or removes the condition on that token; a cover condition replaces the others) and
 * `favourite(id, on?)` (this GM's favourites). Null when there is no drawer.
 */
export function quickConditionsFor(target) {
  const token = target?.document ?? target;
  const model = quickConditionsOf(token);
  if ( !model ) return null;
  return { ...model, toggle: id => toggleCondition(token, id), favourite: (id, on) => setFavouriteCondition(id, on) };
}

const toggleCondition = (token, id) => toggleQuickCondition(token, id, { group: COVER_CONDITIONS.includes(id) ? COVER_CONDITIONS : [] });

/* -------------------------------------------- */
/*  The drawer in the menu                      */
/* -------------------------------------------- */

let serial = 0;

function conditionButton(status, { pressed=null }={}) {
  const button = document.createElement("button");
  button.type = "button";
  button.classList.add("condition");
  button.dataset.status = status.id;
  button.dataset.tooltipText = status.name;
  button.setAttribute("aria-label", status.name);
  if ( pressed !== null ) {
    button.setAttribute("aria-pressed", String(pressed));
    button.classList.toggle("active", pressed);
  }
  if ( status.img ) {
    const img = document.createElement("img");
    img.src = status.img;
    img.alt = "";
    button.append(img);
  }
  else button.innerHTML = `<i class="fa-solid fa-circle-question"></i>`;
  return button;
}

function row(kind, label) {
  const element = document.createElement("div");
  element.classList.add("condition-row", kind);
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", label);
  return element;
}

/**
 * The drawer of `target`'s menu: a `<section class="quick-conditions">` to append to the menu, or null (not a GM, no actor).
 * It stays in the open menu while the GM clicks conditions; `onResize` is called when its height changes (the menu is put back
 * inside the window).
 * @param {TokenDocument} target
 * @param {{ onResize?: () => void }} [options]
 * @returns {HTMLElement|null}
 */
export function buildQuickConditionsDrawer(target, { onResize=() => {} }={}) {
  if ( !quickConditionsOf(target) ) return null;
  const section = document.createElement("section");
  section.classList.add("quick-conditions");
  const bodyId = `dnd5e-combat-quick-conditions-${++serial}`;

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.classList.add("drawer-toggle");
  toggle.setAttribute("aria-controls", bodyId);
  toggle.innerHTML = `<i class="fa-solid fa-chevron-right"></i> <span></span>`;
  toggle.querySelector("span").textContent = loc("Tiroir.Titre");

  const body = document.createElement("div");
  body.classList.add("drawer-body");
  body.id = bodyId;
  section.append(toggle, body);

  let picking = false;
  let pending = false;

  const setOpen = open => {
    section.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.querySelector("i").className = open ? "fa-solid fa-chevron-down" : "fa-solid fa-chevron-right";
    body.hidden = !open;
  };

  /** One gesture at a time: the buttons wait for the document to be written, then show the new state. */
  const act = async fn => {
    if ( pending ) return;
    pending = true;
    section.classList.add("pending");
    try { await fn(); }
    catch(err) { console.error(`${MODULE_ID} | quick conditions`, err); }
    finally {
      pending = false;
      section.classList.remove("pending");
      if ( section.isConnected ) paint();
    }
  };

  const paint = () => {
    const model = quickConditionsOf(target);
    const focused = document.activeElement?.closest?.(".quick-conditions") === section ? document.activeElement.dataset : null;
    body.replaceChildren();
    if ( !model ) return;

    const cover = row("cover", loc("Tiroir.Abri"));
    for ( const status of model.cover ) {
      const button = conditionButton(status, { pressed: status.active });
      button.addEventListener("click", () => act(() => toggleCondition(target, status.id)));
      cover.append(button);
    }
    if ( model.cover.length ) body.append(cover);

    const favourites = row("favourites", loc("Tiroir.Favoris"));
    for ( const status of model.favourites ) {
      const button = conditionButton(status, { pressed: status.active });
      button.addEventListener("click", () => act(() => toggleCondition(target, status.id)));
      // A right-click takes it out of the favourites (the picker does it too).
      button.addEventListener("contextmenu", event => {
        event.preventDefault();
        act(() => setFavouriteCondition(status.id, false));
      });
      favourites.append(button);
    }
    const edit = document.createElement("button");
    edit.type = "button";
    edit.classList.add("condition", "edit");
    edit.dataset.edit = "favourites";
    edit.dataset.tooltipText = loc("Tiroir.Choisir");
    edit.setAttribute("aria-label", loc("Tiroir.Choisir"));
    edit.setAttribute("aria-expanded", String(picking));
    edit.classList.toggle("active", picking);
    edit.innerHTML = `<i class="${picking ? "fa-solid" : "fa-regular"} fa-star"></i>`;
    edit.addEventListener("click", () => { picking = !picking; paint(); });
    favourites.append(edit);
    body.append(favourites);

    if ( picking ) {
      const picker = document.createElement("div");
      picker.classList.add("picker");
      const hint = document.createElement("p");
      hint.classList.add("picker-hint");
      hint.textContent = loc("Tiroir.Aide");
      const all = row("all", loc("Tiroir.Choisir"));
      for ( const status of [...model.favourites, ...model.others] ) {
        const button = conditionButton(status, { pressed: status.favourite });
        button.classList.add("pick");
        button.addEventListener("click", () => act(() => setFavouriteCondition(status.id)));
        all.append(button);
      }
      picker.append(hint, all);
      body.append(picker);
    }

    // The keyboard stays where it was after a repaint.
    if ( focused ) {
      const again = focused.status ? body.querySelector(`button[data-status="${CSS.escape(focused.status)}"]`)
        : (focused.edit ? body.querySelector("button[data-edit]") : null);
      again?.focus();
    }
    onResize();
  };

  toggle.addEventListener("click", () => {
    const open = !section.classList.contains("open");
    setOpen(open);
    if ( open ) paint();
    else onResize();
    game.settings.set(MODULE_ID, DRAWER_OPEN_SETTING, open).catch(err => console.warn(`${MODULE_ID} | quick conditions drawer`, err));
  });

  const open = read(DRAWER_OPEN_SETTING, false) === true;
  setOpen(open);
  if ( open ) paint();
  return section;
}

export function registerQuickConditions() {
  game.settings.register(MODULE_ID, DRAWER_OPEN_SETTING, { scope: "client", config: false, type: Boolean, default: false });
  game.settings.register(MODULE_ID, FAVOURITES_SETTING, { scope: "user", config: false, type: Array, default: [] });
}
