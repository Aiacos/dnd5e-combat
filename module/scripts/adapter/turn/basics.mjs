/**
 * Les items d'actions de base (content/actions.mjs) côté Foundry : les construire, les reconnaître,
 * savoir ce qui manque à un acteur. Un item « feat » à une activité « utilitaire » qui coûte une
 * action : dnd5e le lance comme n'importe quel autre, le moteur en tire l'effet sur le budget
 * (runtime/turn/turn.mjs, `basicAction` du cœur).
 */

import { MODULE_ID } from "../../constants.mjs";
import { BASIC_ACTIONS } from "../../content/actions.mjs";
import { contentOf, identifierOf } from "../content/content.mjs";
import { basicKindsFor, hasPaidForm, takesKind } from "../../core/turn/basic-kinds.mjs";
import { familiarBasicKinds } from "../../core/summons/familiar.mjs";

/** La clé d'action de base d'un item (« dash »…), ou null. */
export function basicActionOf(item) {
  const kind = item?.getFlag?.(MODULE_ID, "basicAction") ?? null;
  return kind && BASIC_ACTIONS[kind] ? kind : null;
}

/** L'activité dépense-t-elle une ressource (utilisations, point de crédo…) selon sa donnée ? */
const spendsResource = activity => (activity?.consumption?.targets ?? []).length > 0;

/**
 * Ce que le contenu déclare pour cette activité (`basicActions`), la forme payée ou gratuite choisie d'après ce qu'elle dépense
 * (core/turn/basic-kinds.mjs) ; null si rien.
 */
export function declaredBasicsOf(activity) {
  if ( !activity?.item ) return null;
  return basicKindsFor(contentOf(activity.item).entry?.basicActions?.[activity.id] ?? null, spendsResource(activity));
}

/** Cette utilisation est-elle la forme gratuite d'une activité qui en a deux (le Pas du vent sans point : pas de saut doublé) ? */
export function isFreeForm(activity) {
  if ( !activity?.item ) return false;
  return hasPaidForm(contentOf(activity.item).entry?.basicActions?.[activity.id]) && !spendsResource(activity);
}

/**
 * L'action de base que prend une activité : celle de son item d'action de base, sinon celle que le contenu déclare pour elle
 * (`basicActions` : Ruse du Roublard, « Se cacher » par une action Bonus — §20).
 */
export function basicActionOfActivity(activity, chosen=null) {
  if ( !activity?.item ) return null;
  const declared = declaredBasicsOf(activity);
  // §65 : une action au choix (Échappée agile) — celle que l'auteur a choisie à l'utilisation, sinon aucune.
  if ( declared?.choose ) return declared.choose.includes(chosen) ? chosen : null;
  return basicActionOf(activity.item) ?? declared;
}

/** Does this use of `activity` take the basic action `kind` (alone or among a declared list)? */
export function takesBasicAction(activity, kind, chosen=null) {
  return takesKind(basicActionOfActivity(activity, chosen), kind);
}

/** §65 : les actions de base parmi lesquelles l'auteur choisit à l'utilisation de cette activité, ou null. */
export function basicChoiceOf(activity) {
  const declared = declaredBasicsOf(activity);
  return Array.isArray(declared?.choose) ? declared.choose : null;
}

/** Attaque à mains nues 2024 : une arme « naturelle », une attaque et la sauvegarde « Lutte / Bousculade ». */
function unarmedStrikeData(def, text) {
  const effectText = key => game.i18n.localize(`DND5ECOMBAT.Action.unarmed.Effet.${key}`);
  const target = { affects: { type: "creature", count: "1" }, prompt: false };
  const effects = Object.entries(def.effects).map(([key, e]) => ({
    _id: e.id, name: effectText(key), img: e.img, transfer: false, disabled: false, showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    statuses: e.status ? [e.status] : [], changes: [],
    flags: e.push ? { [MODULE_ID]: { push: e.push } } : {}
  }));
  return {
    name: text("Nom"),
    type: "weapon",
    img: def.img,
    system: {
      identifier: def.identifier,
      description: { value: `<p>${text("Texte")}</p>` },
      type: { value: "natural", baseItem: "" },
      proficient: 1,
      equipped: false,
      range: { reach: 5, units: "ft" },
      damage: { base: { number: null, denomination: 0, types: ["bludgeoning"], custom: { enabled: true, formula: "1 + @abilities.str.mod" } } },
      activities: {
        [def.activityId]: {
          _id: def.activityId, type: "attack", activation: { type: "action", value: 1 }, target,
          attack: { ability: "str", type: { value: "melee", classification: "unarmed" } },
          damage: { includeBase: true, parts: [] }
        },
        [def.saveActivityId]: {
          _id: def.saveActivityId, type: "save", name: text("Lutte"), activation: { type: "action", value: 1 }, target,
          range: { override: true, units: "touch" },
          effects: effects.map(e => ({ _id: e._id, onSave: false })),
          damage: { parts: [], onSave: "none" },
          save: { ability: ["str", "dex"], dc: { calculation: "str", formula: "" } }
        }
      }
    },
    effects,
    flags: { [MODULE_ID]: { basicAction: "unarmed" } }
  };
}

/** Les données d'item d'une action de base, dans la langue de ce client. */
export function basicActionData(kind) {
  const def = BASIC_ACTIONS[kind];
  const text = key => game.i18n.localize(`DND5ECOMBAT.Action.${kind}.${key}`);
  if ( kind === "unarmed" ) return unarmedStrikeData(def, text);
  return {
    name: text("Nom"),
    type: "feat",
    img: def.img,
    system: {
      identifier: `dnd5e-combat-${kind}`,
      description: { value: `<p>${text("Texte")}</p>` },
      activities: {
        [def.activityId]: { _id: def.activityId, type: "utility", activation: { type: "action", value: 1 }, ...(def.activity ?? {}) }
      }
    },
    flags: { [MODULE_ID]: { basicAction: kind } }
  };
}

/**
 * Les actions de base qu'un acteur n'a pas encore. Une attaque à mains nues de classe (Moine, Barbare) tient lieu de la nôtre.
 * §107 : un familier (`familiar`) n'a que celles qui n'attaquent pas.
 */
export function missingBasicActions(actor, { familiar=false }={}) {
  const owned = new Set(actor.items.map(basicActionOf).filter(Boolean));
  const identifiers = new Set(actor.items.map(i => identifierOf(i).id).filter(Boolean));
  const allowed = new Set(familiar ? familiarBasicKinds(BASIC_ACTIONS) : Object.keys(BASIC_ACTIONS));
  return Object.entries(BASIC_ACTIONS)
    .filter(([kind, def]) => allowed.has(kind) && !owned.has(kind) && !(def.identifier && identifiers.has(def.identifier)))
    .map(([kind]) => kind);
}

/** L'item d'attaque à mains nues d'un acteur (le nôtre ou celui d'une classe), ou undefined. */
const unarmedStrikeOf = actor => actor?.items.find(i => (i.type === "weapon") && (identifierOf(i).id === "unarmed-strike"));

/** La sauvegarde « Lutte / Bousculade » de l'attaque à mains nues d'un acteur (la nôtre ou celle d'une classe), ou null. */
export function grappleShoveOf(actor) {
  return unarmedStrikeOf(actor)?.system.activities?.find(a => a.type === "save") ?? null;
}

/** L'attaque à mains nues d'un acteur, ou null. */
export function unarmedAttackOf(actor) {
  return unarmedStrikeOf(actor)?.system.activities?.find(a => a.type === "attack") ?? null;
}

/** L'activité de Soutien (action de base) d'un acteur, ou null. */
export function helpActivityOf(actor) {
  const item = actor?.items.find(i => basicActionOf(i) === "help");
  return item?.system.activities?.contents?.[0] ?? null;
}

/** Une poussée portée par un effet d'activité (« repoussé » de la Bousculade), ou null. */
export function pushOf(effect) {
  return effect?.getFlag?.(MODULE_ID, "push") ?? effect?.flags?.[MODULE_ID]?.push ?? null;
}
