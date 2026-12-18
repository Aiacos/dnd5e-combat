/**
 * Un sort lancé « dans la même action », sans emplacement (clé `freeCast` : Intervention divine). L'activité de l'aptitude, qui
 * coûte l'action et l'utilisation, retient le lancement sur le lanceur (`flags["dnd5e-combat"].freeCast`) ; le sort suivant qui
 * convient part sans emplacement et sans coût d'action (core/characters/free-cast.mjs), puis la retenue est oubliée. Les composantes
 * matérielles ne sont pas vérifiées par le moteur : rien à lever. Inscrit avant registerTurn, comme la Métamagie.
 * Heroes of Faerun F5, brick 6: the rule's filters (`spells`, `school`, `list`, `castTime`) and the cast level its `level` sets (a
 * character's level; an NPC has none, its spell keeps its own level), preset in the usage configuration (dnd5e reads `spell.slot` to
 * scale the spell, dnd5e.mjs `_prepareUsageScaling`, after this hook).
 */

import { MODULE_ID } from "../../constants.mjs";
import { freeCastApplies, freeCastHeld, freeCastLevel } from "../../core/characters/free-cast.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { currentTurnKey } from "../../adapter/turn/turn.mjs";
import { route } from "../router.mjs";
import { log, loc, notice } from "../shared.mjs";

const ruleOf = activity => {
  const rule = activity?.item ? contentOf(activity.item).entry?.freeCast : null;
  return (rule && (rule.activity === activity.id)) ? rule : null;
};

/** Le lancement gratuit que cet acteur retient encore, avec sa règle, ou null. */
function heldBy(actor) {
  const held = actor?.getFlag?.(MODULE_ID, "freeCast");
  if ( !freeCastHeld(held, { turn: currentTurnKey(), now: game.time?.worldTime ?? 0 }) ) return null;
  const item = actor.items.get(held.item);
  const rule = item ? contentOf(item).entry?.freeCast : null;
  return rule ? { rule, item } : null;
}

/**
 * Brick 6: is the spell on this class's spell list (dnd5e's registry `dnd5e.registry.spellLists`), whatever class it is cast as?
 * Registry not ready, or a spell without identifier: the class it is filed under.
 */
function onClassList(item, cls) {
  const registry = globalThis.dnd5e?.registry?.spellLists;
  const list = registry?.ready ? registry.forType("class", cls) : null;
  const id = item?.system?.identifier;
  if ( list?.identifiers && id ) return list.identifiers.has(id);
  return (item?.system?.sourceClass || null) === cls;
}

const spellFacts = (activity, rule) => ({ isSpell: activity.item?.type === "spell", level: Number(activity.item?.system?.level) || 0,
  activation: activity.activation?.type ?? null, sourceClass: activity.item?.system?.sourceClass || null,
  identifier: activity.item?.system?.identifier || null, school: activity.item?.system?.school || null,
  onList: rule?.list ? onClassList(activity.item, rule.list) : false });

function onPreUse(activity, usageConfig) {
  const actor = activity?.actor;
  const held = actor ? heldBy(actor) : null;
  if ( !held || !freeCastApplies(held.rule, spellFacts(activity, held.rule)) ) return true;
  const ours = (usageConfig[MODULE_ID] ??= {});
  ours.freeCast = held.item.id;
  if ( !ours.cost ) ours.cost = "free";
  usageConfig.consume = { ...((typeof usageConfig.consume === "object") ? usageConfig.consume : {}), spellSlot: false };
  const level = freeCastLevel(held.rule, Number(actor.system?.details?.level) || 0, Number(activity.item.system?.level) || 0);
  if ( level ) usageConfig.spell = { ...(usageConfig.spell ?? {}), slot: `spell${level}` };
  log(`${actor.name}: ${activity.item.name} cast through ${held.item.name}, no slot, same action${level ? `, at level ${level}` : ""}`);
  return true;
}

async function onPostUse(activity, usageConfig) {
  const actor = activity?.actor;
  if ( !actor?.isOwner ) return;
  const rule = ruleOf(activity);
  if ( rule ) {
    await actor.setFlag(MODULE_ID, "freeCast", { item: activity.item.id, turn: currentTurnKey(), at: game.time?.worldTime ?? 0 });
    const token = actor.getActiveTokens?.(false, true)?.[0];
    if ( token ) notice(token, loc("LancementGratuit.Retenu", { item: activity.item.name }), "gain");
    log(`${actor.name}: ${activity.item.name}, the next spell of level ${rule.maxLevel} or lower is cast without a slot`);
    return;
  }
  if ( usageConfig?.[MODULE_ID]?.freeCast && actor.getFlag(MODULE_ID, "freeCast") ) await actor.unsetFlag(MODULE_ID, "freeCast");
}

export function registerFreeCast() {
  route("dnd5e.preUseActivity", onPreUse, { cancellable: true, label: "free cast: spell not modified" });
  route("dnd5e.postUseActivity", (activity, usageConfig) => onPostUse(activity, usageConfig), { label: "free cast not held" });
}
