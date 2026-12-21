/**
 * §207: two critical hit options, both off by default (GitHub issue #5) — house rules, not the 2024 ones.
 *  - `critMargin`: a hit that beats the target's AC by at least this gap is critical (0: no; "AC + 10"). Judged in the verdict
 *    (core/engine/action.mjs, `beatsAcBy`); the gap is read at the attack roll (runtime/engine/engine-messages.mjs).
 *  - `criticalMode`: on a critical hit, "standard" (dnd5e's doubled dice, as without the option), "choice" (the attacker chooses, on
 *    their screen, between the standard critical and the table) or "table" (always the table). The table (`criticalTable`: uuid or
 *    name of a world table) is drawn in chat, and the damage is then that of a normal hit; the GM applies what it says.
 *    "maxDice" (#278): no table; the roll stays normal and each critical die adds its maximum once (1d8 + 3 becomes 1d8 + 8 + 3).
 *    `criticalNpc`: the option applies to NPCs too (otherwise their critical hits stay standard).
 * The hook `dnd5e-combat.criticalHit` (`Hooks.callAll`, before the question) receives `{ actor, activity, target, mode }`: a neighbour
 * may change `mode` ("standard", "table", or "plain": normal damage, the critical's effect being its own business).
 *
 * Core#26: the mirror option on a natural 1 — `fumbleMode` ("off", "choice", "table"), `fumbleTable`, `fumbleNpc`. Attack rolls only
 * (weapon and spell attacks); the natural 1 still misses, the table only adds its result. Hook `dnd5e-combat.criticalMiss`, same shape.
 * Both tables share the code below (`RULE_TABLES` in core/attack/rule-tables.mjs).
 */
import { MODULE_ID } from "../../constants.mjs";
import { CRITICAL_MODES, FUMBLE_MODES, RULE_TABLES, tableModeFor, parseTableRef } from "../../core/attack/rule-tables.mjs";
import { timedWait } from "../table/dialogs.mjs";
import { askChoice } from "../engine/choices.mjs";
import { logQuiet } from "../../quiet.mjs";

export { CRITICAL_MODES, FUMBLE_MODES };
export const CRIT_MARGIN_SETTING = "critMargin";
export const CRITICAL_MODE_SETTING = RULE_TABLES.hit.mode;
export const CRITICAL_TABLE_SETTING = RULE_TABLES.hit.table;
export const CRITICAL_NPC_SETTING = RULE_TABLES.hit.npc;
export const FUMBLE_MODE_SETTING = RULE_TABLES.miss.mode;
export const FUMBLE_TABLE_SETTING = RULE_TABLES.miss.table;
export const FUMBLE_NPC_SETTING = RULE_TABLES.miss.npc;
/** The query that has the active GM draw a world table for a player (payload `{ kind, speaker }`, `kind` "hit" by default). */
export const CRITICAL_TABLE_QUERY = `${MODULE_ID}.criticalTable`;

const read = (key, fallback) => {
  try { return game.settings.get(MODULE_ID, key) ?? fallback; } catch { return fallback; }
};
const t = (kind, key, data) => {
  const path = `DND5ECOMBAT.${RULE_TABLES[kind].text}.${key}`;
  return data ? game.i18n.format(path, data) : game.i18n.localize(path);
};

/** The gap of the `critMargin` setting (0: off). */
export function critMargin() {
  const n = Number(read(CRIT_MARGIN_SETTING, 0));
  return (Number.isFinite(n) && (n > 0)) ? Math.floor(n) : 0;
}

/** The table of a kind ("hit", "miss"), from its setting: by uuid (compendium tables too), else by name among the world tables. */
export async function ruleTable(kind) {
  const ref = parseTableRef(read(RULE_TABLES[kind].table, ""));
  if ( !ref ) return null;
  const byUuid = ref.uuid ? await fromUuid(ref.uuid).catch(logQuiet) : null;
  const table = byUuid ?? game.tables.getName(ref.name) ?? null;
  return (table?.documentName === "RollTable") ? table : null;
}

/** The critical hit table of the setting. null if none. */
export const criticalTable = () => ruleTable("hit");

/** The mode a kind's setting gives this attacker (its "off" value for an NPC when the NPC box is unticked). */
export function ruleTableMode(kind, actor) {
  const rule = RULE_TABLES[kind];
  return tableModeFor(kind, { mode: read(rule.mode, rule.off), isCharacter: actor?.type === "character", npc: !!read(rule.npc, false) });
}

/**
 * The common start of both options: the setting's mode, the public hook (a listener may change `decision.mode`), then the table check —
 * a mode that needs the table without one falls back to "off", with a warning for the GM. Returns the final mode.
 */
async function decide(kind, hook, activity, target) {
  const actor = activity?.actor ?? null;
  const decision = { actor, activity, target, mode: ruleTableMode(kind, actor) };
  Hooks.callAll(`${MODULE_ID}.${hook}`, decision);
  const mode = decision.mode;
  if ( ((mode === "table") || (mode === "choice")) && !(await ruleTable(kind)) ) {
    console.warn(`${MODULE_ID} | ${hook}: table not found (setting "${RULE_TABLES[kind].table}")`);
    if ( game.user.isGM ) ui.notifications.warn(t(kind, "SansTable"));
    return RULE_TABLES[kind].off;
  }
  return mode;
}

/**
 * How a critical hit is handled, on the attacker's client, before the damage roll: "standard" (doubled dice), "table" (table drawn,
 * normal damage) or "plain" (normal damage, a neighbour handles it). Without the option: "standard".
 * @param {Activity} activity
 * @param {TokenDocument|null} target
 * @returns {Promise<"standard"|"maxDice"|"table"|"plain">}
 */
export async function criticalChoice(activity, target) {
  const actor = activity?.actor ?? null;
  // §207: on the attacker's client, on a critical hit, before the damage: `(decision)`, `{ actor, activity, target, mode }`. A listener
  // may change `decision.mode`: "standard" (doubled dice), "choice", "table" or "plain" (normal damage, the effect being its own).
  const mode = await decide("hit", "criticalHit", activity, target);
  if ( mode === "plain" ) return "plain";
  if ( mode === "choice" ) {
    const picked = await timedWait({
      window: { title: t("hit", "Titre", { name: actor?.name ?? "" }) },
      content: `<p>${t("hit", "Question", { name: target?.name ?? "" })}</p>`,
      buttons: [
        { action: "standard", label: t("hit", "Standard"), icon: "fa-solid fa-dice", default: true },
        { action: "table", label: t("hit", "Table"), icon: "fa-solid fa-table-list" }
      ]
    }, { fallback: "standard", awaiting: { actor, kind: "choice" } });
    return (picked === "table") ? "table" : "standard";
  }
  if ( mode === "table" ) return "table";
  return (mode === "maxDice") ? "maxDice" : "standard";
}

/** #278: does a critical hit of this actor add the maximum of each critical die (`criticalMode` "maxDice"; NPCs only with `criticalNpc`)? */
export const criticalMaximizes = actor => ruleTableMode("hit", actor) === "maxDice";

/**
 * Core#26: whether a natural 1 draws the fumble table — on the active GM (the engine's executor), after the verdict. "choice" asks
 * the attacker on their screen (the GM for an NPC, or when nobody answers: then a plain miss). Returns "table" or "off".
 * @param {Activity} activity
 * @param {TokenDocument|null} target
 * @returns {Promise<"table"|"off">}
 */
export async function fumbleChoice(activity, target) {
  const actor = activity?.actor ?? null;
  // Core#26: on the active GM, on a natural 1 attack roll, after the verdict: `(decision)`, `{ actor, activity, target, mode }`. A
  // listener may change `decision.mode`: "off" (plain miss), "choice", "table" or "plain" (no table, the effect being its own).
  const mode = await decide("miss", "criticalMiss", activity, target);
  if ( mode === "table" ) return "table";
  if ( (mode !== "choice") || !actor ) return "off";
  const answer = await askChoice(actor, {
    actor: actor.uuid,
    item: activity?.item?.name ?? "",
    prompt: t("miss", "Question", { name: target?.name ?? "" }),
    options: [
      { id: "off", label: t("miss", "Rate"), icon: "fa-solid fa-xmark" },
      { id: "table", label: t("miss", "Table"), icon: "fa-solid fa-table-list" }
    ]
  });
  return (answer?.id === "table") ? "table" : "off";
}

/**
 * Draws the table of a kind. A compendium table is drawn here; a world table by a GM (the active GM otherwise): without replacement,
 * the core marks the drawn result (`RollTable#draw`, documents/roll-table.mjs:109), which a player cannot write.
 * Returns the result's text, or null.
 */
export async function drawRuleTable(kind, { speaker=null }={}) {
  const table = await ruleTable(kind);
  if ( !table ) return null;
  if ( table.pack || game.user.isGM ) return drawHere({ kind, table, speaker });
  const gm = game.users.activeGM;
  if ( !gm ) return null;
  return gm.query(CRITICAL_TABLE_QUERY, { kind, speaker }, { timeout: 15000 }).catch(logQuiet);
}

/** Draws the critical hit table (see drawRuleTable). */
export const drawCriticalTable = options => drawRuleTable("hit", options);

/** The draw, in chat, in the attacker's name. */
export async function drawHere({ kind="hit", table=null, speaker=null }={}) {
  if ( !RULE_TABLES[kind] ) return null;
  table ??= await ruleTable(kind);
  if ( !table ) return null;
  const draw = await table.draw({ displayChat: false });
  const results = draw?.results ?? [];
  if ( draw?.roll ) {
    await table.toMessage(results, { roll: draw.roll, messageData: { speaker: speaker ?? ChatMessage.implementation.getSpeaker(),
      flavor: t(kind, "Tirage", { table: table.name }), flags: { [MODULE_ID]: { [RULE_TABLES[kind].flag]: true } } } });
  }
  return results.map(r => r.name || r.description || r.text || "").filter(Boolean).join(" ; ") || null;
}
