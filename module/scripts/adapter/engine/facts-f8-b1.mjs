/**
 * Heroes of Faerun F8, lot B1: the facts of Lords' Alliance Agent (and the shared mark readers of the lot). Kept apart from facts.mjs.
 */
import { inspirableAllies, spentThisTurn } from "../characters/inspire-allies.mjs";
import { areEnemies } from "../table/factions.mjs";

const tokenFor = (actor, token) => token ?? actor?.token ?? actor?.getActiveTokens?.(false, true)?.[0] ?? null;

/** Inspiring Strike: who may be inspired, and its once-per-turn key (runtime/engine/inspire-ally.mjs). */
const INSPIRING = { within: 30, units: "ft", perceives: true };
const INSPIRING_KEY = "inspiring-strike";

/** @returns {Record<string, Function>} */
export function lordsFacts({ self, selfToken, source, sourceToken, target, resolution, originItemOf }) {
  return {
    // The attack that just hit `source` (attackHits window: the creature hit is the source) was a Critical Hit.
    "hit.isCritical": want => {
      const uuid = tokenFor(source, sourceToken)?.uuid;
      const hit = (resolution?.targets ?? []).find(t => t.token === uuid);
      return (!!hit?.critical === want);
    },
    // Inspiring Strike was already used by the creature this turn.
    "self.inspiredThisTurn": want => (spentThisTurn(self, INSPIRING_KEY) === want),
    // An ally within 30 feet that lacks Heroic Inspiration exists (who sees or hears the creature is judged when the ally is picked).
    "self.canInspire": want => ((inspirableAllies(tokenFor(self, selfToken), INSPIRING).length > 0) === want),
    // The creature holds Heroic Inspiration.
    "self.hasInspiration": want => (!!self?.system?.attributes?.inspiration === want),
    // The target carries this mark (an effect of the engine's mark of that name) that comes from an item of the source — a creature is immune
    // to ONE creature's effect (Dragon's Terror: « immune to this effect for 24 hours »), not to every creature's.
    "target.hasMarkFrom": mark => (target?.effects ?? []).some(e => (e.flags?.["dnd5e-combat"]?.mark === mark) && (!!source) && (originItemOf(e)?.actor === source)),
    // The source is hostile to the creature itself.
    "source.hostileToSelf": want => {
      const a = tokenFor(self, selfToken), b = tokenFor(source, sourceToken);
      return ((!!a && !!b && areEnemies(a, b)) === want);
    }
  };
}
