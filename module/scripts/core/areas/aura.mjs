/**
 * Auras passives (Aura de protection du paladin) : un effet que des créatures reçoivent tant
 * qu'elles se tiennent près d'une autre, et perdent en s'éloignant. dnd5e 6.0 ne sait le faire
 * que pour une zone posée par une activité ; son Aura de protection officielle ne touche que le
 * paladin. Fonctions pures, aucune dépendance à Foundry.
 */

import { alliedSides } from "../table/factions.mjs";

/**
 * @typedef {object} AuraSource
 * @property {string} token          UUID du token porteur de l'aura.
 * @property {string} key            Identifiant de l'aura (deux auras de même nom ne se cumulent pas).
 * @property {number} disposition
 * @property {boolean} inactive      Porteur neutralisé ou mort : l'aura est éteinte.
 * @property {number} radius         Dans la même unité que les distances fournies.
 * @property {"ally"|"enemy"|"any"|"summoner"} affects
 * @property {string[]} [summoners]  §403 : avec `summoner`, les tokens de celui qui a invoqué le porteur.
 * @property {{disposition: number|null, faction?: string|null}} [side]  #359: the side `ally` and `enemy` are judged from — the
 *   summoner's, for an aura a summon carries for it (`carrier`); without it, the carrier's own side.
 * @property {boolean} includeSelf   Le porteur reçoit-il lui aussi la copie ? (non s'il a déjà l'effet d'origine)
 * @property {number} value          Force de l'aura, pour départager deux auras de même nom.
 * @property {string[]} [types]      Seulement ces types de créature (« les morts-vivants de son choix »).
 * @property {boolean} [pair]        Faerun F8: a pair benefit — only an ally that is not Incapacitated (`inactive` on the candidate) receives it,
 *   and the bearer keeps its own copy only while at least one ally does ("you and that ally have…", Order's Resilience).
 */

/**
 * Does the bearer get a copy of its own aura? An `includeSelf` written in the declaration decides: `true`, the bearer gets it; `false`,
 * never (#352, §659, user's decision 2026-12-08: "allies only, never the bearer"). Without it, the bearer is presumed to carry the
 * item's effect, transferred by dnd5e — except an effect that one of the item's activities names, an "activity effect": dnd5e never
 * transfers it (6.1.2, `dnd5e.mjs:7093`, `prepareBaseData` / `isOnActivity`), so an ally aura copies it on its bearer too (Aura of
 * Warding of the Player's Handbook 3.0.0, whose resistances sat in the effect of its "Grant Resistances" activity; Discord, Ceddy,
 * 2026-12-05).
 * @param {{includeSelf?: boolean, affects?: string}} aura  The DECLARED aura (content, world, item flag), not filled with defaults.
 * @param {boolean} activityEffect  The copied effect is an activity effect of the item.
 */
export function bearerGetsCopy(aura, activityEffect) {
  if ( typeof aura.includeSelf === "boolean" ) return aura.includeSelf;
  return !!activityEffect && ((aura.affects ?? "ally") === "ally");
}

/**
 * Qui reçoit l'aura d'une source, parmi des tokens dont on connaît la distance à cette source.
 * `lineOfEffect` : false exclut (abri total entre les deux), null ou absent n'exclut pas ; `type` : type de créature.
 */
export function auraRecipients(source, candidates) {
  if ( source.inactive ) return [];
  const found = candidates.filter(c => {
    if ( c.token === source.token ) return source.includeSelf;
    if ( c.distance > source.radius + 1e-6 ) return false;
    // Une émanation est arrêtée par un abri total (règles 2024) : plancher, plafond, mur plein — P2 (§14.2).
    if ( c.lineOfEffect === false ) return false;
    if ( source.types?.length && !source.types.includes(c.type) ) return false;
    if ( source.pair && c.inactive ) return false;
    if ( source.affects === "summoner" ) return (source.summoners ?? []).includes(c.token);
    if ( source.affects === "ally" ) return alliedSides(c, source.side ?? source);     // §181 : factions, sinon dispositions
    if ( source.affects === "enemy" ) return !alliedSides(c, source.side ?? source);
    return true;
  });
  if ( source.pair && !found.some(c => c.token !== source.token) ) return [];
  return found.map(c => c.token);
}

/**
 * Ce que chaque token doit porter, toutes sources confondues. Deux auras de même nom ne se
 * cumulent pas : la plus forte l'emporte (règles 2024, « effets de même nom »).
 * @param {Array<{source: AuraSource, recipients: string[]}>} auras
 * @returns {Array<{target: string, key: string, source: string, value: number}>}
 */
export function wantedAuraEffects(auras) {
  const best = new Map();
  for ( const { source, recipients } of auras ) for ( const target of recipients ) {
    const slot = `${target}|${source.key}`;
    const current = best.get(slot);
    if ( !current || (source.value > current.value) ) best.set(slot, { target, key: source.key, source: source.token, value: source.value });
  }
  return Array.from(best.values());
}

/**
 * Écart entre les copies d'aura qui existent et celles qu'on veut.
 * @param {Array<{id: string, target: string, key: string, source: string, value: number}>} existing
 * @param {Array<{target: string, key: string, source: string, value: number}>} wanted
 * @returns {{create: object[], update: object[], remove: object[]}}
 */
export function planAuraChanges(existing, wanted) {
  const slot = e => `${e.target}|${e.key}`;
  const wantedBySlot = new Map(wanted.map(w => [slot(w), w]));
  const seen = new Set();
  const update = [];
  const remove = [];
  for ( const e of existing ) {
    const w = wantedBySlot.get(slot(e));
    if ( !w || seen.has(slot(e)) ) { remove.push(e); continue; }   // plus voulue, ou doublon
    seen.add(slot(e));
    if ( (w.source !== e.source) || (w.value !== e.value) ) update.push({ ...w, id: e.id });
  }
  const create = wanted.filter(w => !seen.has(slot(w)));
  return { create, update, remove };
}
