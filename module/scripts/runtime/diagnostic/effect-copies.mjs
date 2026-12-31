/**
 * The two checks of the world diagnostic that copy missing effects from the compendiums: "phb-effects" (Player's Handbook features on
 * sheets) and "item-effects" (equipment without any effect). §884: what may be copied is decided effect by effect
 * (core/diagnostic/effect-roles.mjs, `copyPlan`) — a power is given only when the item's own original gives it all the time; one power among
 * several, or one that comes with the item's use, is never copied awake. What is left aside is listed with its reason.
 *
 * What is ticked (owner's decision, 2026-12-31): a line that only puts back effects asleep until something uses them (they change nothing on the sheet). A line that gives a power back is left
 * for the GM to tick: a GM who deleted the effect to write the bonus by hand leaves the same trace, and would get it twice.
 */
import { esc, loc, logQuiet } from "../shared.mjs";
import { rootOf } from "./backup.mjs";
import { fresh } from "./fresh.mjs";
import { rebuildBlockersOf, rebuildItem } from "./rebuild.mjs";
import { referenceReader } from "./reference.mjs";
import { markGiven, powerText } from "./powers.mjs";
import { contentOf } from "../../adapter/content/content.mjs";
import { localizeEffectNames } from "../../core/diagnostic/localize.mjs";
import { missingCitedIds, rebuiltWithEffects } from "../../core/diagnostic/no-loss.mjs";
import { copyPlan, withRiderFlags } from "../../core/diagnostic/effect-roles.mjs";
import { phbDifferences, phbShape } from "../../core/diagnostic/phb-update.mjs";
import { withDataFixes } from "../../core/content/data-fixes.mjs";

const t = (key, data) => loc(`Macro.RepairItems.${key}`, data);

/** §202: effects ready to copy, under the item's translated name when they bear its original one (core/diagnostic/localize.mjs). */
const readyToCopy = (reference, effects) => localizeEffectNames(effects, reference.flags?.babele?.originalName ?? null, reference.name);

const idsOf = data => new Set([...Object.keys(data.system?.activities ?? {}), ...(data.effects ?? []).map(e => e._id)]);

/** What to copy from this reference onto this item now, and what to leave aside. */
function planFor(item, reference, facts) {
  const data = item.toObject(), official = reference.toObject();
  const plan = copyPlan(data, official, { ...facts, cited: missingCitedIds(contentOf(item).entry, idsOf(data), idsOf(official)) });
  return { effects: readyToCopy(reference, plan.copy.map(c => c.effect)), left: plan.left,
    powers: readyToCopy(reference, plan.copy.filter(c => c.passive).map(c => c.effect)) };
}

const namesOf = effects => esc(effects.map(e => e.name).join(", "));

/** One sentence per reason for what is left aside, or "". */
function leftText(left) {
  return ["choice", "elsewhere", "text"].map(reason => [reason, left.filter(l => l.reason === reason).map(l => l.effect)])
    .filter(([, effects]) => effects.length).map(([reason, effects]) => t(`Left.${reason}`, { names: namesOf(effects) })).join(" ");
}

/** Creates these effects on an existing item; throws when dnd5e or another module refused one. */
async function copyEffects(item, effects) {
  await item.createEmbeddedDocuments("ActiveEffect", effects, { keepId: true });
  const refused = effects.filter(e => !item.effects.has(e._id));
  if ( refused.length ) throw new Error(t("EffectsRefused", { names: namesOf(refused) }));
  await markGiven(item, effects.map(e => e._id));
}

export const phbEffectsCheck = {
  id: "phb-effects", icon: "fa-solid fa-ankh",
  async scan(_items, whereOf) {
    const SOURCES = /^Compendium\.dnd-players-handbook\.(origins|classes|feats)\.Item\./;
    const reader = referenceReader();
    const tasks = [];
    for ( const actor of game.actors ) for ( const scanned of actor.items ) {
      if ( !SOURCES.test(scanned._stats?.compendiumSource ?? scanned.flags?.dnd5e?.sourceId ?? "") ) continue;
      const original = await reader.own(scanned);
      if ( !original?.doc.effects.size ) continue;
      const { doc, text } = original;
      // §438: an item from an older version whose identifier or activities changed (Handbook 3.0.0) is replaced (`phb3-items`);
      // copying the new effects onto it would mix the two forms. §456: compared with the reference as the engine corrects it.
      const fixed = withDataFixes(doc.toObject(), contentOf(doc).entry?.dataFixes).data;
      if ( phbDifferences(phbShape(scanned.toObject()), phbShape(fixed)).some(r => ["identifier", "activities"].includes(r)) ) continue;
      const plan = planFor(scanned, doc, { own: true, text });
      const left = leftText(plan.left);
      const root = rootOf(scanned), where = whereOf(scanned);
      if ( !plan.effects.length ) { if ( left ) tasks.push({ root, where, text: left }); continue; }
      const names = namesOf(plan.effects);
      tasks.push({ root, where, text: [names, plan.powers.length ? powerText(plan.powers) : "", left].filter(Boolean).join(" — "), preselect: !plan.powers.length,
        apply: async () => {
          const item = fresh(scanned);
          const now = planFor(item, doc, { own: true, text });
          if ( now.effects.length ) await copyEffects(item, now.effects);
          return names;
        } });
    }
    return tasks;
  }
};

const TYPES = new Set(["equipment", "weapon", "consumable", "tool", "loot", "container"]);

/**
 * The official item an equipment item is compared with. Its own original when it has effects; an original without any (the 2014 item, the
 * generic Ring of Elemental Command) is the answer for the powers — nothing to give — and leaves the namesakes for the effects its own
 * activities or its DAS rule look for.
 */
async function officialOf(item, reader) {
  const own = await reader.own(item);
  if ( own?.doc.effects.size ) return { ...own, own: true };
  const namesakes = (await reader.namesakes(item)).filter(d => (d.uuid !== own?.doc.uuid));
  // A generic item of the same compendium as its variants: its original says it all.
  if ( own && namesakes.some(d => d.pack === own.doc.pack) ) return null;
  return (namesakes.length === 1) && namesakes[0].effects.size ? { doc: namesakes[0], text: false, own: false }
    : (namesakes.length > 1) ? { several: namesakes } : null;
}

export const itemEffectsCheck = {
  id: "item-effects", icon: "fa-solid fa-hammer",
  async scan(items, whereOf) {
    const reader = referenceReader();
    const tasks = [];
    for ( const scanned of items ) {
      if ( !TYPES.has(scanned.type) ) continue;
      const official = await officialOf(scanned, reader).catch(logQuiet);
      if ( !official ) continue;
      const where = whereOf(scanned), root = rootOf(scanned);
      if ( official.several ) {
        if ( !scanned.effects.size && official.several.some(d => d.effects.size) ) {
          tasks.push({ root, where, text: t("Left.variants", { names: esc(official.several.map(d => d.name).join(", ")) }) });
        }
        continue;
      }
      const { doc, ...facts } = official;
      if ( scanned.effects.size ) {
        const absent = doc.effects.filter(e => !scanned.effects.has(e.id));
        if ( absent.length ) tasks.push({ root, where, text: t("LineDifferent", { where, names: namesOf(readyToCopy(doc, doc.toObject().effects)) }) });
        continue;
      }
      const plan = planFor(scanned, doc, facts);
      const left = leftText(plan.left);
      if ( !plan.effects.length ) { if ( left ) tasks.push({ root, where, text: left }); continue; }
      const names = namesOf(plan.effects);
      // dnd5e silently refuses enchantments added to an existing item (§54.4): rebuilt from its own data plus them, same id
      // (rebuild.mjs) — never while that would end a concentration or recreate cast spells (the preview says so).
      const enchantment = plan.effects.some(e => e.type === "enchantment");
      const blockedText = reasons => t("LineBlocked", { where, names, reasons: reasons.map(b => t(`Blocked.${b}`)).join(", ") });
      const blocked = enchantment ? rebuildBlockersOf(scanned) : [];
      if ( blocked.length ) { tasks.push({ root, where, text: blockedText(blocked) }); continue; }
      const text = [t("LineToCopy", { where, names }), enchantment ? t("RebuildNote") : "", plan.powers.length ? powerText(plan.powers) : "", left].filter(Boolean).join(" ");
      tasks.push({ root, where, text, preselect: !plan.powers.length,
        apply: async () => {
          const item = fresh(scanned);
          const { effects } = planFor(item, doc, facts);
          if ( !effects.length ) return t("LineCopied", { where, names });
          if ( !enchantment ) { await copyEffects(item, effects); return t("LineCopied", { where, names }); }
          const now = rebuildBlockersOf(item);
          if ( now.length ) throw new Error(blockedText(now));
          await rebuildItem(item, withRiderFlags(rebuiltWithEffects(item.toObject(), effects)));
          await markGiven(item, effects.map(e => e._id));
          return t("LineRebuilt", { where, names });
        } });
    }
    return tasks;
  }
};
