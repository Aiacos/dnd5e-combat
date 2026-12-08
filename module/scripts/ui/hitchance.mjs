/**
 * La chance de toucher près du curseur, façon BG3 (SPEC §15.3). `ui/pointer.mjs` décide quand
 * l'afficher (survol d'une cible avec l'attaque de base en combat, ou en mode visée) ; ici on ne
 * fait que la dessiner. Le calcul est dans adapter/attack/hitchance.mjs, la formule dans core/attack/hitchance.mjs.
 *
 * Ce que voit un joueur est un réglage de monde : pourcentage et CA (comme BG3), pourcentage seul,
 * ou rien. Le MJ voit toujours tout.
 */

import { MODULE_ID } from "../constants.mjs";
import { asPercent, hitChanceShows } from "../core/attack/hitchance.mjs";
import { hitChanceOf, saveChanceOf } from "../adapter/attack/hitchance.mjs";
import { coverPreviewOf } from "../adapter/attack/cover-preview.mjs";
import { coverPreviewText } from "../core/attack/cover-preview.mjs";
import { hideAttackLine, attackLineShown } from "./attack-line.mjs";
import { loc } from "../runtime/shared.mjs";
import { describeReason } from "./chat.mjs";
import { applyTheme } from "./theme.mjs";

const OFFSET = 18;
let badge = null;
/** #33 : la pastille posée sous un menu (son rectangle) au lieu de suivre le curseur ; null : au curseur. */
let anchor = null;

function element() {
  if ( badge ) return badge;
  badge = document.createElement("div");
  badge.classList.add("dnd5e-combat-hitchance");
  applyTheme(badge, { onMap: true });   // the suite's theme, dark on the map
  badge.hidden = true;
  document.body.append(badge);
  return badge;
}

/** Ce que ce client a le droit de voir : "full", "percent", "advantage" (#247 : les raisons d'avantage seules) ou "off". */
function reveal() {
  if ( !game.settings.get(MODULE_ID, "hitChance") ) return "off";
  return game.user.isGM ? "full" : game.settings.get(MODULE_ID, "hitChancePlayers");
}

function line(css, text) {
  const p = document.createElement("div");
  p.classList.add(css);
  p.textContent = text;
  return p;
}

/** #33 : l'aperçu de l'abri est-il en service (réglage de monde, désactivé par défaut) ? */
function previewOn() {
  try { return game.settings.get(MODULE_ID, "coverPreview") === true; } catch { return false; }
}

/** #33 : les lignes de l'aperçu de l'abri, ou null (réglage coupé, pas une attaque, canevas indisponible). */
function previewLines(attacker, target, activity, posA, attackMode=null) {
  if ( !previewOn() ) return null;
  let preview = null;
  try { preview = coverPreviewOf(attacker, target, activity, { posA, attackMode }); }
  catch(err) { console.warn(`${MODULE_ID} | cover preview`, err); }
  const text = coverPreviewText(preview, (key, data) => loc(key, data));
  if ( !text ) return null;
  const main = line("cover", text.main);
  main.classList.add(text.css);
  const icon = document.createElement("i");
  icon.className = `fa-solid ${text.css === "clear" ? "fa-shield" : (text.css === "total" ? "fa-ban" : "fa-shield-halved")}`;
  main.prepend(icon);
  return text.sub ? [main, line("cover-source", text.sub)] : [main];
}

/** La pastille est-elle affichée ? (#33 : rejouer le survol quand un token bouge) */
export function hitChanceShown() {
  return (!!badge && !badge.hidden) || attackLineShown();
}

function coverText(cover) {
  if ( !cover || (cover.degree === "none") ) return null;
  return (cover.bonus === null) ? loc("AbriTotal") : `${loc(`Abri.${cover.degree}`)} (+${cover.bonus})`;
}

/** Suit le curseur (à chaque mouvement, sans attendre le calcul, qui est bridé). */
export function placeHitChance(event) {
  if ( !badge || badge.hidden ) return;
  const { offsetWidth: w, offsetHeight: h } = badge;
  // #33 : sous le menu contextuel (au-dessus s'il n'y a pas la place), alignée sur son bord gauche.
  if ( anchor ) {
    const below = anchor.bottom + 4;
    badge.style.left = `${Math.max(4, Math.min(anchor.left, window.innerWidth - w - 4))}px`;
    badge.style.top = `${(below + h <= window.innerHeight - 4) ? below : Math.max(4, anchor.top - h - 4)}px`;
    return;
  }
  if ( !event ) return;
  badge.style.left = `${Math.min(event.clientX + OFFSET, window.innerWidth - w - 4)}px`;
  badge.style.top = `${Math.min(event.clientY + OFFSET, window.innerHeight - h - 4)}px`;
}

/** Un badge au curseur, sans chance de toucher : « Hors de portée », « Déjà visé » (§16.29). */
export function showBadge(event, text, { at=null }={}) {
  if ( reveal() === "off" ) return hideHitChance();
  anchor = at;
  const el = element();
  el.replaceChildren();
  el.classList.remove("good", "fair");
  el.classList.add("poor");
  el.append(line("percent", text));
  el.hidden = false;
  placeHitChance(event);
}

export function hideHitChance() {
  if ( badge ) badge.hidden = true;
  anchor = null;
  hideAttackLine();   // #33 : la ligne de visée part avec la pastille
}

/**
 * Affiche la chance qu'`attacker` touche `target` avec `activity`.
 * @param {PointerEvent} event
 * @param {TokenDocument} attacker
 * @param {TokenDocument} target
 * @param {Activity} activity
 * @param {object} [options]
 * @param {object} [options.posA]         Position de l'attaquant au bout de son approche.
 * @param {boolean} [options.outOfReach]  L'approche n'arrive pas à portée ce tour-ci.
 * @param {{advantage?: boolean, disadvantage?: boolean}} [options.keys]  Touches d'avantage / désavantage tenues.
 * @param {string|null} [options.attackMode]  Le mode d'attaque de dnd5e (« thrown »…), quand le menu le choisit.
 * @param {DOMRect|null} [options.at]         #33 : poser la pastille sous ce rectangle (le menu contextuel) plutôt qu'au curseur.
 */
export function showHitChance(event, attacker, target, activity, { posA, outOfReach=false, keys={}, attackMode=null, at=null }={}) {
  const level = reveal();
  if ( activity?.type !== "attack" ) return hideHitChance();
  // #33 : l'aperçu de l'abri s'affiche même quand la chance de toucher est cachée à ce client.
  const cover = previewLines(attacker, target, activity, posA, attackMode);
  if ( (level === "off") && !cover ) return hideHitChance();
  let info = null;
  if ( !outOfReach && (level !== "off") ) {
    try { info = hitChanceOf(attacker, target, activity, { posA, keys, attackMode }); }
    catch(err) { console.warn(`${MODULE_ID} | hit chance`, err); }
    if ( !info && !cover ) return hideHitChance();
  }

  const el = element();
  el.replaceChildren();
  el.classList.remove("good", "fair", "poor", "cover-only");
  const shows = hitChanceShows(level);
  if ( (level === "off") || (!outOfReach && !info) ) el.classList.add("cover-only");
  else if ( outOfReach ) {
    el.classList.add("poor");
    el.append(line("percent", loc("Toucher.HorsDatteinte")));
  }
  else {
    if ( shows.percent ) {
      const percent = asPercent(info.hit);
      el.classList.add(percent >= 60 ? "good" : percent >= 35 ? "fair" : "poor");
      el.append(line("percent", `${percent} %`));
      const crit = (info.critical > 0) && (info.critical < 0.005) ? "< 1" : asPercent(info.critical);
      if ( info.hit > 0 ) el.append(line("detail", loc("Toucher.Critique", { percent: crit })));
      // CA et abri : la CA seulement si le MJ la révèle aux joueurs. #33 : avec l'aperçu, l'abri a sa propre ligne.
      const coverNote = cover ? null : coverText(info.cover);
      if ( info.ac === null ) { if ( coverNote ) el.append(line("detail", coverNote)); }
      else if ( shows.ac ) el.append(line("detail", `${loc("Toucher.CA")} ${info.ac}${coverNote ? ` — ${coverNote}` : ""}`));
      else if ( coverNote ) el.append(line("detail", coverNote));
    }
    // #247 : les raisons seules — ni pourcentage ni couleur ; sans raison (et sans aperçu de l'abri), rien à montrer.
    else el.classList.add("cover-only");
    if ( cover ) el.append(...cover);
    const advantage = info.advantage.map(describeReason);
    const disadvantage = info.disadvantage.map(describeReason);
    if ( info.system.advantage ) advantage.push(loc("Toucher.Fiche"));
    if ( info.system.disadvantage ) disadvantage.push(loc("Toucher.Fiche"));
    if ( info.keys.advantage ) advantage.push(loc("Toucher.Touche"));
    if ( info.keys.disadvantage ) disadvantage.push(loc("Toucher.Touche"));
    if ( advantage.length ) el.append(line("advantage", loc("LabelValue", { label: loc("Avantage"), value: advantage.join(", ") })));
    if ( disadvantage.length ) el.append(line("disadvantage", loc("LabelValue", { label: loc("Desavantage"), value: disadvantage.join(", ") })));
    if ( advantage.length && disadvantage.length ) el.append(line("detail", loc("Toucher.SAnnulent")));
    if ( !shows.percent && !cover && !advantage.length && !disadvantage.length ) return hideHitChance();
  }
  if ( cover && !info ) el.append(...cover);
  anchor = at;
  el.hidden = false;
  placeHitChance(event);
}

/**
 * Affiche la chance que `target` rate la sauvegarde de `activity` (§15.3) : le pourcentage d'échec, du point de vue du
 * lanceur ; le DD et le bonus de la cible si le MJ les révèle (réglage « pourcentage et CA ») ; avantage, désavantage,
 * échec d'office, immunité, Résistance légendaire.
 */
export function showSaveChance(event, caster, target, activity, { outOfReach=false }={}) {
  const level = reveal();
  // #247 : « advantage » ne montre rien d'une sauvegarde — ses raisons parlent de la cible (une résistance, un état), pas du
  // lanceur.
  if ( !hitChanceShows(level).percent || (activity?.type !== "save") ) return hideHitChance();
  let info = null;
  if ( !outOfReach ) {
    try { info = saveChanceOf(caster, target, activity); }
    catch(err) { console.warn(`${MODULE_ID} | saving throw failure chance`, err); }
    if ( !info ) return hideHitChance();
  }
  const el = element();
  el.replaceChildren();
  el.classList.remove("good", "fair", "poor");
  if ( outOfReach ) {
    el.classList.add("poor");
    el.append(line("percent", loc("Toucher.HorsDatteinte")));
  }
  else {
    const percent = asPercent(info.fail);
    el.classList.add(percent >= 60 ? "good" : percent >= 35 ? "fair" : "poor");
    el.append(line("percent", loc("Sauvegarde.Echec", { percent })));
    const ability = game.i18n.localize(CONFIG.DND5E.abilities[info.ability]?.label ?? info.ability);
    const sign = n => (n >= 0 ? `+${n}` : `${n}`);
    const dice = info.dice.map(d => `${d.sign < 0 ? "-" : "+"}${d.number}d${d.faces}`).join("");
    if ( level === "full" ) el.append(line("detail", loc("Sauvegarde.DD", { dc: info.dc, ability, bonus: `${sign(info.bonus)}${dice}` })));
    else el.append(line("detail", ability));
    if ( info.immune ) el.append(line("detail", loc("Sauvegarde.Immunise")));
    if ( info.autoFail ) el.append(line("disadvantage", loc("Sauvegarde.AutoEchec",
      { status: game.i18n.localize(CONFIG.DND5E.conditionTypes[info.autoFail]?.name ?? info.autoFail) })));
    const reason = key => loc(`Sauvegarde.Raison.${key}`);
    if ( info.advantage.length ) el.append(line("advantage", loc("LabelValue", { label: loc("Avantage"), value: info.advantage.map(reason).join(", ") })));
    if ( info.disadvantage.length ) el.append(line("disadvantage", loc("LabelValue", { label: loc("Desavantage"), value: info.disadvantage.map(reason).join(", ") })));
    if ( info.advantage.length && info.disadvantage.length ) el.append(line("detail", loc("Toucher.SAnnulent")));
    if ( (info.legendary > 0) && (level === "full") ) el.append(line("detail", loc("Sauvegarde.Legendaire", { n: info.legendary })));
  }
  el.hidden = false;
  placeHitChance(event);
}

export function registerHitChance() {
  // #33 : l'aperçu de l'abri dans la pastille — décidé par le MJ pour la table, désactivé par défaut.
  game.settings.register(MODULE_ID, "coverPreview", { scope: "world", config: true, type: Boolean, default: false,
    name: "DND5ECOMBAT.Reglage.coverPreview.Nom", hint: "DND5ECOMBAT.Reglage.coverPreview.Aide" });
  game.settings.register(MODULE_ID, "hitChance", { scope: "client", config: true, type: Boolean, default: true,
    name: "DND5ECOMBAT.Reglage.hitChance.Nom", hint: "DND5ECOMBAT.Reglage.hitChance.Aide" });
  game.settings.register(MODULE_ID, "hitChancePlayers", { scope: "world", config: true, type: String, default: "full",
    name: "DND5ECOMBAT.Reglage.hitChancePlayers.Nom", hint: "DND5ECOMBAT.Reglage.hitChancePlayers.Aide",
    choices: {
      full: "DND5ECOMBAT.Reglage.hitChancePlayers.full",
      percent: "DND5ECOMBAT.Reglage.hitChancePlayers.percent",
      advantage: "DND5ECOMBAT.Reglage.hitChancePlayers.advantage",
      off: "DND5ECOMBAT.Reglage.hitChancePlayers.off"
    } });
}
