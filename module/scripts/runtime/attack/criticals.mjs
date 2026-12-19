/**
 * §207: the critical hit options (adapter/attack/criticals.mjs) — their world settings, all off by default, and the query that has the active
 * GM draw a world table when a player hit. Core#26: the fumble table on a natural 1 — its settings, and its draw after the verdict.
 */
import { MODULE_ID } from "../../constants.mjs";
import { actsFor, needsCheck } from "../../core/engine/requests.mjs";
import { CRIT_MARGIN_SETTING, CRITICAL_MODE_SETTING, CRITICAL_TABLE_SETTING, CRITICAL_NPC_SETTING, CRITICAL_MODES, CRITICAL_TABLE_QUERY, drawHere,
  FUMBLE_MODE_SETTING, FUMBLE_TABLE_SETTING, FUMBLE_NPC_SETTING, FUMBLE_MODES, fumbleChoice, drawRuleTable } from "../../adapter/attack/criticals.mjs";
import { fumbleDraws } from "../../core/attack/rule-tables.mjs";
import { criticalExtraRolls } from "../../adapter/engine/messages.mjs";
import { applyMaximized } from "../../adapter/damage/maximize.mjs";
import { loc, log } from "../shared.mjs";

import { route } from "../router.mjs";

const key = (setting, part) => `DND5ECOMBAT.Reglage.${setting}.${part}`;

/** Un critique traité autrement (table, voisin) : noté sur la carte de dégâts — il reste un coup critique (jets de mort). */
function onPreRollDamage(config, dialog, message) {
  const kind = config?.[MODULE_ID]?.criticalHit;
  if ( kind ) foundry.utils.setProperty(message, `data.flags.${MODULE_ID}.criticalHit`, kind);
  return true;
}

/**
 * #269 (§545): one attack, several hit targets, only some of them Critical Hits (`rollDamageForAttack` set `criticalExtra`). The
 * damage rolls are normal; the extra critical dice join them here, after dnd5e configured the rolls (bonus dice, Piercer…) and
 * before they are evaluated: one message, one Dice So Nice animation. Marked apart, they are added to the critical targets only
 * (`readDamageMessage` → `damageRoll.critical` → `damageFor`).
 */
function onPostDamageConfiguration(rolls, config, dialog, message) {
  const extra = config?.[MODULE_ID]?.criticalExtra;
  if ( !extra?.tokens?.length || !Array.isArray(rolls) ) return true;
  const label = loc("CoupCritique.PartCritique", { names: (extra.names ?? []).join(", ") });
  const added = criticalExtraRolls(rolls, label);
  applyMaximized(added);   // F7: the extra critical dice of a roll taken at its maximum are at their maximum too
  rolls.push(...added);
  if ( message ) foundry.utils.setProperty(message, `data.flags.${MODULE_ID}.criticalFor`, extra.tokens);
  log(`critical dice apart for ${(extra.names ?? []).join(", ")}: ${added.map(r => r.formula).join(" + ") || "none"}`);
  return true;
}

/**
 * Active GM: the draw a player asked for (`kind`: "hit" critical hit table, "miss" fumble table). §472: from a player, in their own
 * actor's name only (the speaker is rebuilt from their sheet, not taken from the data).
 */
async function handleCriticalTable({ kind="hit", speaker=null }={}, { user=null }={}) {
  if ( !game.user.isGM ) return null;
  if ( needsCheck(user) ) {
    const actor = game.actors.get(speaker?.actor ?? "");
    const scene = game.scenes.get(speaker?.scene ?? "");
    const token = scene?.tokens.get(speaker?.token ?? "") ?? null;
    const who = token?.actor ?? actor;
    if ( !who || !actsFor(user, who) ) { console.warn(`${MODULE_ID} | criticalTable query from ${user.name} refused: the speaker is not theirs`); return null; }
    speaker = ChatMessage.implementation.getSpeaker(token ? { token } : { actor: who });
  }
  return drawHere({ kind: (kind === "miss") ? "miss" : "hit", speaker });
}

/**
 * Core#26: after the verdict of an attack (the `echo` command, on the active GM, after Dice So Nice): a natural 1 that stayed one may
 * draw the fumble table, in the attacker's name. Does not wait (the question goes to the attacker's screen); the miss is unchanged.
 * @param {object} resolution  The resolution, `attack.roll` judged.
 * @param {ChatMessage|null} carrier  The message that carries it: its speaker is the attacker's.
 */
export function offerFumbleTable(resolution, carrier=null) {
  if ( resolution?.attack?.roll?.isFumble !== true ) return;
  (async () => {
    const activity = await fromUuid(resolution.activity ?? "");
    if ( !activity ) return;
    const target = fromUuidSync(resolution.targets?.find(t => !t.unaffected)?.token ?? "", { strict: false });
    const choice = await fumbleChoice(activity, target);
    if ( !fumbleDraws(resolution.attack.roll, choice) ) { log(`${activity.actor?.name}: natural 1, plain miss`); return; }
    const speaker = carrier?.speaker?.actor ? { ...carrier.speaker } : ChatMessage.implementation.getSpeaker({ actor: activity.actor });
    const text = await drawRuleTable("miss", { speaker });
    log(`${activity.actor?.name}: natural 1, fumble table drawn${text ? ` — ${text}` : ""}`);
  })().catch(err => console.error(`${MODULE_ID} | fumble table interrupted`, err));
}

export function registerCriticals() {
  game.settings.register(MODULE_ID, CRIT_MARGIN_SETTING, {
    name: key(CRIT_MARGIN_SETTING, "Nom"), hint: key(CRIT_MARGIN_SETTING, "Aide"), scope: "world", config: true,
    type: Number, range: { min: 0, max: 20, step: 1 }, default: 0
  });
  game.settings.register(MODULE_ID, CRITICAL_MODE_SETTING, {
    name: key(CRITICAL_MODE_SETTING, "Nom"), hint: key(CRITICAL_MODE_SETTING, "Aide"), scope: "world", config: true, type: String,
    choices: Object.fromEntries(CRITICAL_MODES.map(m => [m, key(CRITICAL_MODE_SETTING, m)])), default: "standard"
  });
  game.settings.register(MODULE_ID, CRITICAL_TABLE_SETTING, {
    name: key(CRITICAL_TABLE_SETTING, "Nom"), hint: key(CRITICAL_TABLE_SETTING, "Aide"), scope: "world", config: true, type: String, default: ""
  });
  game.settings.register(MODULE_ID, CRITICAL_NPC_SETTING, {
    name: key(CRITICAL_NPC_SETTING, "Nom"), hint: key(CRITICAL_NPC_SETTING, "Aide"), scope: "world", config: true, type: Boolean, default: false
  });
  // Core#26: the fumble table on a natural 1 (attack rolls only), same three settings as the critical hit table.
  game.settings.register(MODULE_ID, FUMBLE_MODE_SETTING, {
    name: key(FUMBLE_MODE_SETTING, "Nom"), hint: key(FUMBLE_MODE_SETTING, "Aide"), scope: "world", config: true, type: String,
    choices: Object.fromEntries(FUMBLE_MODES.map(m => [m, key(FUMBLE_MODE_SETTING, m)])), default: "off"
  });
  game.settings.register(MODULE_ID, FUMBLE_TABLE_SETTING, {
    name: key(FUMBLE_TABLE_SETTING, "Nom"), hint: key(FUMBLE_TABLE_SETTING, "Aide"), scope: "world", config: true, type: String, default: ""
  });
  game.settings.register(MODULE_ID, FUMBLE_NPC_SETTING, {
    name: key(FUMBLE_NPC_SETTING, "Nom"), hint: key(FUMBLE_NPC_SETTING, "Aide"), scope: "world", config: true, type: Boolean, default: false
  });
  // Un joueur ne peut pas marquer tiré le résultat d'une table du monde : le MJ actif tire à sa place, au nom de l'attaquant.
  route("dnd5e.preRollDamageV2", onPreRollDamage, { cancellable: true, label: "critical hit: noted on the damage card" });
  route("dnd5e.postDamageRollConfiguration", onPostDamageConfiguration,
    { cancellable: true, label: "critical hit: extra dice apart for the critical targets (#269)" });
  CONFIG.queries[CRITICAL_TABLE_QUERY] = handleCriticalTable;
}
