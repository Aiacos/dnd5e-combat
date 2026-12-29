/**
 * The automation badge and the table's reports (SPEC §9.2).
 *
 * The badge reads what the engine knows of an item through the same paths as it: `contentOf` (module < world < flag),
 * the identifiers it recognizes hard-coded (Multiattack, Unarmed Strike, Two-Weapon Fighting, its basic
 * actions), the attack variants read in the text (§18.8). The rest is classified from the item's activities
 * (core/content/automation.mjs).
 *
 * The reports live in a world setting, never on the item: during the session the GM ticks what caused a problem,
 * and at the end of the session reads their summary (and Claude too, through `api.reports`).
 */

import { MODULE_ID } from "../../constants.mjs";
import { automationOf } from "../../core/content/automation.mjs";
import { contentOf, identifierOf } from "./content.mjs";
import { variantPlanOf } from "../monsters/variants.mjs";
import { escapeCheckOf, restrainsWith } from "../effects/escape.mjs";
import { isMultiattackItem } from "../monsters/multiattack.mjs";
import { handledCodes } from "../../core/content/handled.mjs";

export const REPORTS_SETTING = "itemReports";
const REPORTS_VERSION = 1;

/**
 * What the engine handles for this item in its own code, without a content entry (core/content/handled.mjs): read by the
 * badge below and by the verdict (adapter/content/verdict.mjs). Codes only.
 * @param {Item} item
 * @param {string|null} [identifier]  the identifier already read (`identifierOf`), to avoid reading it twice
 * @returns {string[]}
 */
export function engineHandledOf(item, identifier=undefined) {
  if ( !item ) return [];
  const own = (identifier === undefined) ? (identifierOf(item).id ?? "") : (identifier ?? "");
  const npc = item.actor?.type === "npc";
  return handledCodes({
    identifier: own,
    basicAction: own.startsWith(`${MODULE_ID}-`),
    multiattack: isMultiattackItem(item),
    // A creature's Legendary Resistance: the engine spends the creature's uses on a failed save (adapter/monsters/legendary.mjs).
    legendaryResistance: own.startsWith("legendary-resistance"),
    variants: npc && !!variantPlanOf(item),
    escape: !!(restrainsWith(item) && escapeCheckOf(item)),   // §16.54: escape via the text's check
    activities: Array.from(item.system?.activities ?? [], a => a.type)
  });
}

/** Gear item types: with no activity or effect, they have nothing to play (not "manual"). */
const GEAR = new Set(["equipment", "loot", "container", "consumable", "tool", "weapon"]);

/** What the engine does with this item. */
export function automationOfItem(item) {
  const { identifier, entry, layers, withoutDas=false } = contentOf(item);
  const rules = entry ? Object.keys(entry) : [];
  // Handled in the engine's code: the same reading as the verdict. A spellcasting feature that only casts stays "auto" here
  // (the badge already says the common path resolves it).
  // On the world's "without DAS" list: used by dnd5e alone, so what the engine's code would do at use does not count either.
  if ( item && !withoutDas ) rules.push(...engineHandledOf(item, identifier ?? "").filter(code => code !== "castSpells"));
  const activities = Array.from(item?.system?.activities?.values?.() ?? []).map(a => ({
    type: a.type, roll: !!a.roll?.formula, effects: a.effects?.length ?? 0
  }));
  // AC of armor or a shield, dnd5e computes it on its own (CONFIG.DND5E.armorTypes: light, medium, heavy, shield).
  const armor = (item?.type === "equipment") && ((item.system.type?.value ?? "") in (CONFIG.DND5E?.armorTypes ?? {}));
  const passiveEffects = (item?.effects ?? []).filter(e => e.transfer && !e.disabled).length + (armor ? 1 : 0);
  const gear = GEAR.has(item?.type);
  return { ...automationOf({ rules, activities, passiveEffects, gear }), identifier, layers, withoutDas };
}

/** The world's reports: `{ uuid de l'item: { actor, actorUuid, item, identifier, note, at } }`. */
export function reports() {
  const stored = game.settings.get(MODULE_ID, REPORTS_SETTING);
  if ( !stored || (stored.v !== REPORTS_VERSION) ) return {};
  return stored.entries ?? {};
}

export const reportOf = item => (item?.uuid ? reports()[item.uuid] ?? null : null);

/** Places (or replaces) an item's report. GM only (world setting). */
export async function setReport(item, note="") {
  const entries = { ...reports() };
  entries[item.uuid] = { actor: item.actor?.name ?? "", actorUuid: item.actor?.uuid ?? null, item: item.name,
    identifier: contentOf(item).identifier, note: String(note ?? "").trim(), at: Date.now() };
  await game.settings.set(MODULE_ID, REPORTS_SETTING, { v: REPORTS_VERSION, entries });
  return entries[item.uuid];
}

/** Removes a report (by item uuid), or all with `null`. */
export async function clearReport(uuid) {
  const entries = (uuid === null) ? {} : { ...reports() };
  if ( uuid !== null ) delete entries[uuid];
  await game.settings.set(MODULE_ID, REPORTS_SETTING, { v: REPORTS_VERSION, entries });
}
