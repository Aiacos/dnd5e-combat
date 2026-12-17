/** Reads, from a dnd5e effect and the update aimed at it, the facts `core/effects/template-expiry.mjs` decides on. */

/** The facts of an update to `effect` (`changes`: the update's diff). */
export function templateExpiryFacts(effect, changes) {
  const item = effect?.parent?.documentName === "Item" ? effect.parent : null;
  const flags = effect?.flags?.dnd5e ?? {};
  return {
    marksExpired: foundry.utils.getProperty(changes ?? {}, "duration.expired") === true,
    onItem: !!item,
    type: effect?.type ?? "base",
    appliedEnchantment: !!effect?.isAppliedEnchantment,
    transfer: !!effect?.transfer,
    byActivity: !!item && [...(item.system?.activities ?? [])].some(a => (a.effects ?? []).some(e => e?._id === effect.id)),
    profileOn: !!flags.enchantmentProfile || !!flags.dependentOn
  };
}
