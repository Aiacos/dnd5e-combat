/**
 * A timed effect an item carries as a template for its activities (Strike Fear's Terrify, a creature's breath) is never in force on the
 * item: V14's expiry must not mark it expired, because dnd5e then deletes it and the feature loses what it applies. The update that
 * marks it expired is refused (rule: `core/effects/template-expiry.mjs`). Copies on targets, effects on actors and enchantments expire
 * as before.
 */

import { refusesTemplateExpiry } from "../../core/effects/template-expiry.mjs";
import { templateExpiryFacts } from "../../adapter/effects/template-expiry.mjs";
import { route } from "../router.mjs";

function onPreUpdateEffect(effect, changes) {
  return !refusesTemplateExpiry(templateExpiryFacts(effect, changes));
}

export function registerTemplateExpiry() {
  route("preUpdateActiveEffect", onPreUpdateEffect, { cancellable: true, label: "item effect template: expired by V14" });
}
