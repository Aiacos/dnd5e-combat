/**
 * Attaques multiples d'un monstre vues depuis la fiche (SPEC §18.6, M1) : le plan se lit dans le texte ANGLAIS d'origine
 * de l'item, que Babele garde dans `flags.babele.originalPayload.description` quand il traduit (vu sur les fiches du
 * monde `ravenloft`, Babele 2.9.1, `script/actor/actor-translation.js:150-163`) ; sans Babele, la description elle-même.
 *
 * Les clés d'une utilisation (core/monsters/multiattack.mjs) :
 *  - l'item : `id:<id>`, `name:<nom anglais>` (`flags.babele.originalName`, sinon le nom) ;
 *  - l'identifiant dnd5e : `identifier:<id>` (un plan déclaré par `multiattackPlan` cite ainsi les capacités d'un module de créatures) ;
 *  - l'activité : `activity:<id>` ; une activité d'attaque porte aussi `kind:attack` (`ANY_ATTACK`, « effectue deux attaques »), et
 *    `kind:melee` ou `kind:ranged` selon `attack.type.value` (« makes two melee attacks », B01) ;
 *  - un sort lancé par « Incantation » : dnd5e en crée une copie sur l'acteur, marquée `flags.dnd5e.cachedFor` =
 *    uuid relatif de l'activité d'incantation, et `_stats.compendiumSource` = le sort d'origine (activity/cast.mjs:118-145).
 *    On y lit l'item parent (`id:`), l'activité d'incantation (`activity:`) et le sort (`spell:`).
 */

import { parseMultiattack, expandPlan, multiattackStatus, isMultiattackId, declaredPlan, ANY_ATTACK, MELEE_ATTACK, RANGED_ATTACK } from "../../core/monsters/multiattack.mjs";
import { identifierOf, contentOf } from "../content/content.mjs";

/** L'identifiant résolu de l'item, en clé de plan (`identifier:<id>`), ou rien. */
const identifierKey = item => { const { id } = identifierOf(item); return id ? [`identifier:${id}`] : []; };

const englishName = item => String(item?.flags?.babele?.originalName ?? item?.name ?? "").toLowerCase();

/** Le parent d'une copie de sort : « .mmSpellcasting00.Activity.NdueMCpXRc7fLDFa ». */
function castOrigin(item) {
  const cached = item?.flags?.dnd5e?.cachedFor;
  const m = typeof cached === "string" ? cached.match(/([A-Za-z0-9]{16})\.Activity\.([A-Za-z0-9]{16})$/) : null;
  return m ? { item: m[1], activity: m[2] } : null;
}

/** Les clés d'une utilisation de cette activité. */
export function useKeysOf(activity) {
  const item = activity?.item;
  if ( !item ) return null;
  const name = englishName(item);
  // #436 : « Swipe (Dire Wolf or Hybrid Form Only) » sur la fiche, « Swipe » dans le texte — le nom sans sa précision vaut aussi.
  const short = name.replace(/\s*\([^()]*\)$/, "");
  const keys = [`id:${item.id}`, `name:${name}`, ...(short && (short !== name) ? [`name:${short}`] : []), ...identifierKey(item), `activity:${activity.id}`];
  const origin = castOrigin(item);
  if ( origin ) keys.push(`id:${origin.item}`, `activity:${origin.activity}`);
  const source = item._stats?.compendiumSource;
  if ( (item.type === "spell") && source ) keys.push(`spell:${source}`);
  // Une attaque, quelle qu'elle soit : « effectue deux attaques » d'un texte traduit qui ne dit pas lesquelles.
  if ( activity.type === "attack" ) keys.push(ANY_ATTACK);
  // « makes two melee attacks » : la sorte d'attaque de l'activité (dnd5e 6 : `attack.type.value`, « melee » ou « ranged »).
  const reach = (activity.type === "attack") ? activity.attack?.type?.value : null;
  if ( reach === "melee" ) keys.push(MELEE_ATTACK);
  else if ( reach === "ranged" ) keys.push(RANGED_ATTACK);
  return [...new Set(keys)];
}

/**
 * Le catalogue de la fiche : les clés qui désignent un même item (id et nom), et chaque activité d'incantation avec
 * son sort. Le parent « Incantation » n'est PAS mêlé à ses sorts : « remplacer par un sort précis » n'admet pas les autres.
 */
function catalogOf(actor) {
  const catalog = [];
  for ( const item of actor.items ) {
    catalog.push([`id:${item.id}`, `name:${englishName(item)}`, ...identifierKey(item)]);
    for ( const activity of item.system.activities?.values?.() ?? [] ) {
      if ( (activity.type === "cast") && activity.spell?.uuid ) catalog.push([`activity:${activity.id}`, `spell:${activity.spell.uuid}`]);
    }
  }
  return catalog;
}

/** Le texte anglais d'un item : celui d'avant Babele s'il y en a un. */
export function englishDescription(item) {
  return item?.flags?.babele?.originalPayload?.description ?? item?.system?.description?.value ?? "";
}

/** L'item est-il des Attaques multiples ? */
export function isMultiattackItem(item) {
  return isMultiattackId(identifierOf(item).id);
}

/**
 * Le plan d'Attaques multiples d'un PNJ, ou null (pas un PNJ, pas d'Attaques multiples, texte illisible).
 * @param {Actor5e} actor
 */
export function multiattackOf(actor) {
  if ( actor?.type !== "npc" ) return null;
  // L'identifiant résolu (source, nom anglais d'origine, nom) : une fiche importée sans identifiant ou traduite compte aussi.
  const item = actor.items.find(isMultiattackItem);
  if ( !item ) return null;
  // B01 : un plan déclaré dans le contenu (`multiattackPlan`, module de créatures, surcouche du monde) l'emporte sur la lecture du texte.
  const declared = declaredPlan(contentOf(item).entry?.multiattackPlan);
  if ( declared ) return expandPlan(declared, catalogOf(actor));
  // Les noms de la fiche : un texte traduit sans [[/item]] cite ses capacités en clair (« trois attaques avec ses lames A et/ou B »).
  // Le nom affiché et, sous Babele, le nom anglais d'origine (le texte d'origine dit « Thorn », la fiche « Épine »).
  const names = actor.items.filter(i => i !== item).flatMap(i => [[i.name, `id:${i.id}`],
    ...(i.flags?.babele?.originalName ? [[i.flags.babele.originalName, `id:${i.id}`]] : [])]);
  // Lot 4 (F2): a summoned creature counts its attacks at the level it was summoned at (`flags.dnd5e.summon.level`).
  const summonLevel = Number(actor.flags?.dnd5e?.summon?.level) || null;
  return expandPlan(parseMultiattack(englishDescription(item), { names, summonLevel }), catalogOf(actor));
}

/**
 * §18.19 : ce qui reste des Attaques multiples ouvertes ce tour (`budget.multi`), item par item — uuids des items encore
 * jouables (`left`), de ceux du plan qui n'ont plus rien (`spent`), et les noms des premiers. null sans plan ouvert.
 * @param {Actor5e} actor
 * @param {{plan: object, used: string[][]}|null} multi
 */
export function multiattackLeft(actor, multi) {
  if ( !actor || !multi?.plan ) return null;
  const candidates = actor.items.map(item => ({
    id: item.uuid, name: item.name,
    uses: Array.from(item.system.activities?.values?.() ?? []).map(useKeysOf).filter(Boolean)
  })).filter(c => c.uses.length);
  const { left, spent } = multiattackStatus(multi.plan, multi.used ?? [], candidates);
  return { left: new Set(left), spent: new Set(spent), names: candidates.filter(c => left.includes(c.id)).map(c => c.name) };
}
