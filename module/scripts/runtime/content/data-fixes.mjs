/**
 * O1 (SPEC §335): a premium item whose data is wrong (cost of an activity, charges, DC, damage, effect carried) is fixed as soon as
 * it is created by the active GM, at `createItem` / `createActor` (for an actor: its items, created with it without `createItem`),
 * and when an effect is placed on an existing item (`createActiveEffect`, `updateItem` with `effects`: ModifyItem advancement).
 * What already exists is fixed by the diagnostic ("Premium data fixed"). World setting `dataFixes`.
 */
import { MODULE_ID } from "../../constants.mjs";
import { DATA_FIXES_SETTING, dataFixPlanOf, applyDataFixes, dataFixesOn as enabled, withFormReaches } from "../../adapter/content/data-fixes.mjs";
import { route } from "../router.mjs";
import { log } from "../shared.mjs";

async function fix(items) {
  for ( const item of items ) {
    const plan = dataFixPlanOf(item);
    if ( !plan ) continue;
    await applyDataFixes(item, plan);
    log(`premium data fixed on creation: ${item.name} (${plan.fields.join(", ")})`);
  }
}

/** The items an unlinked token holds itself (`delta.items`), as its synthetic actor shows them. */
function ownItems(token) {
  const own = new Set((token._source?.delta?.items ?? []).map(i => i._id));
  return own.size ? (token.actor?.items.filter(i => own.has(i.id)) ?? []) : [];
}

export function registerDataFixes() {
  game.settings.register(MODULE_ID, DATA_FIXES_SETTING, {
    name: `DND5ECOMBAT.Reglage.${DATA_FIXES_SETTING}.Nom`, hint: `DND5ECOMBAT.Reglage.${DATA_FIXES_SETTING}.Aide`,
    scope: "world", config: true, type: Boolean, default: true
  });
  const executor = { executor: true };
  route("createItem", (item, options) => ((enabled() && !options?.[MODULE_ID]?.dataFix) ? fix([item]) : null),
    { ...executor, label: "premium data: item not fixed on creation" });
  route("createActor", actor => (enabled() ? fix([...actor.items]) : null), { ...executor, label: "premium data: creature items not fixed on creation" });
  // F5 brick 7: a summoned creature's token carries its own copy of the items (dnd5e's summon writes them into the token's delta) taken
  // before the world actor was fixed: the token's own items are fixed too (Blade of Disaster's rift, its attack range).
  route("createToken", token => (enabled() && !token.actorLink ? fix(ownItems(token)) : null), { ...executor, label: "premium data: token items not fixed on creation" });
  // Core#523: a form taken by a linked creature (Wild Shape, Polymorph, dnd5e's own transformation), on the client that takes it, just
  // before its sheet is created. An unlinked token has no such hook: adapter/spells/polymorph.mjs.
  route("dnd5e.transformActorV2", (_host, creature, data) => {
    if ( enabled() && Array.isArray(data?.items) ) data.items = withFormReaches(data.items, creature);
  }, { label: "premium data: reaches of a form not fixed" });
  // An effect put on an item that already exists (a ModifyItem advancement: Arcana Unleashed's Undead Thralls on Animate Dead) — created
  // as an effect, or saved with the item by the advancement flow (an item update carrying `effects`).
  const ours = options => !!options?.[MODULE_ID]?.dataFix;
  route("createActiveEffect", (effect, options) => ((enabled() && !ours(options) && (effect.parent?.documentName === "Item")) ? fix([effect.parent]) : null),
    { ...executor, label: "premium data: item not fixed when an effect is added" });
  route("updateItem", (item, changes, options) => ((enabled() && !ours(options) && ("effects" in (changes ?? {}))) ? fix([item]) : null),
    { ...executor, label: "premium data: item not fixed when its effects change" });
}
