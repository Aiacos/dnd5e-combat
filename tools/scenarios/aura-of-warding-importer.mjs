/**
 * Aura of Warding brought by D&D Beyond Importer (ddb-importer 7.6.4), world `dnd-6`, Arène de test: "you and your allies have
 * Resistance to Necrotic, Psychic, and Radiant damage while in your Aura of Protection". Reported on Discord (Ceddy, 2026-12-08): with
 * an imported sheet, the allies get Aura of Protection but not the resistances of Aura of Warding.
 * ddb-importer builds the feature with its `AuraOf` enricher: one utility activity "Place Aura" (an ally template sized by the paladin's
 * scale, a dnd5e `applyActiveEffect` behavior) whose effect is `standalone` — taken OFF the item and stored in the importer's own
 * effects compendium; the paladin's own resistances come from a trait advancement. So the item carries the identifier and no effect:
 * the engine's rule, which copied the Handbook's effect `eJVeoCZ0lno8xK6O`, found nothing to copy and let dnd5e's behavior hold the
 * aura (§438), which only acts when the activity is used.
 * The item is built here with that shape (no Handbook needed) and lent to the Paladin; the Guerrier stands next to him, then 6 squares
 * away:
 *  - the Paladin resists necrotic, psychic and radiant damage, through one copy of the aura;
 *  - the Guerrier, 5 feet away, resists them too; 30 feet away, no longer; the Paladin still does.
 * Restores positions, the item and the copies.
 */
const IDENTIFIER = "aura-of-warding";
const ACTIVITY = "ddbPlaceAuraWard";
// Name as a constant: the bench and the reference take the first two-space indented "name:" as the scenario's title.
const ITEM_NAME = "Aura of Warding";
const TYPES = ["necrotic", "psychic", "radiant"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The importer's item: identifier, one "Place Aura" activity with an applyActiveEffect behavior, no effect of its own. */
const SETUP = `
const actor = canvas.scene.tokens.get(args.token).actor;
const had = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.toObject());
if ( had.length ) await actor.deleteEmbeddedDocuments("Item", had.map(i => i._id));
const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat", img: "icons/magic/defensive/shield-barrier-glowing-blue.webp",
  flags: { ddbimporter: { dndbeyond: {}, is2014: false, is2024: true } },
  system: { identifier: args.identifier, type: { value: "class", subtype: "" }, requirements: "Paladin 7",
    description: { value: "<p>Resistance to Necrotic, Psychic, and Radiant damage in your Aura of Protection.</p>" },
    activities: { [args.activity]: { _id: args.activity, type: "utility", name: "Place Aura", activation: { type: "special" },
      target: { template: { contiguous: false, type: "radius", size: "@scale.paladin.aura-of-protection", units: "ft" }, affects: { type: "ally" } },
      behaviors: [{ type: "applyActiveEffect", config: { effects: ["Compendium.world.ddb-2024-effects.ActiveEffect.ddbAuraWarding00"] } }] } } },
  effects: [] }]);
return { itemId: item.id, effects: item.effects.size, behaviors: item.system.activities.get(args.activity)?.behaviors?.length ?? 0, had };
`;
const CLEANUP = `
const actor = canvas.scene.tokens.get(args.token)?.actor;
if ( !actor ) return false;
const ids = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
if ( args.had?.length ) await actor.createEmbeddedDocuments("Item", args.had, { keepId: true });
return true;
`;

export default {
  name: "Aura of Warding from D&D Beyond Importer — resistances for the paladin and the allies in his aura",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Paladin", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [pal, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [pal, fighter] ) homes.set(t.id, await ctx.position(t));
    const script = (code, args) => ctx.call("run-script", { code, args }).then(r => r?.result);
    let had = [];
    ctx.restore(async () => {
      for ( const t of [pal, fighter] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
      }
      await pause(1500);
      for ( const t of [pal, fighter] ) await ctx.removeEffectsFrom(t, IDENTIFIER).catch(() => {});
      await script(CLEANUP, { token: pal.id, identifier: IDENTIFIER, had }).catch(() => {});
    });
    /** The damage types a token resists, read on its prepared actor (what the damage resolution reads). */
    const resists = async t => (await script(`return Array.from(canvas.tokens.get(args.t)?.actor?.system?.traits?.dr?.value ?? []);`, { t: t.id })) ?? [];
    const before = new Map();
    for ( const t of [pal, fighter] ) before.set(t.id, await resists(t));
    ctx.log(`resistances before: ${JSON.stringify(Object.fromEntries([pal, fighter].map(t => [t.name, before.get(t.id)])))}`);
    const gains = async t => { const now = await resists(t); return TYPES.every(type => now.includes(type)); };

    const home = homes.get(pal.id);
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + grid, y: home.y, elevation: home.elevation ?? 0 });
    await pause(1500);
    const made = await script(SETUP, { token: pal.id, identifier: IDENTIFIER, activity: ACTIVITY, name: ITEM_NAME });
    had = made?.had ?? [];
    ctx.log(`importer-shaped item: ${JSON.stringify({ itemId: made?.itemId, effects: made?.effects, behaviors: made?.behaviors })}`);
    ctx.expect(!!made?.itemId && (made.effects === 0) && (made.behaviors === 1), "the item has the importer's shape: no effect, one applyActiveEffect behavior");
    await pause(3000);

    const palCopies = await ctx.effectsFrom(pal, IDENTIFIER);
    ctx.log(`Paladin: ${JSON.stringify({ resists: await resists(pal), effects: palCopies })}`);
    ctx.expect(await gains(pal), "the Paladin resists necrotic, psychic and radiant damage");
    ctx.expect(palCopies.filter(e => !e.disabled).length === 1, `the Paladin carries one copy of the aura (${palCopies.length})`);
    ctx.log(`Guerrier at 5 ft: ${JSON.stringify({ resists: await resists(fighter), effects: await ctx.effectsFrom(fighter, IDENTIFIER) })}`);
    ctx.expect(await gains(fighter), "the Guerrier, 5 feet away, resists necrotic, psychic and radiant damage");

    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + (6 * grid), y: home.y, elevation: home.elevation ?? 0 });
    await pause(3000);
    const far = await resists(fighter);
    ctx.expect(!TYPES.some(type => far.includes(type) && !before.get(fighter.id).includes(type)),
      `the Guerrier, 30 feet away, no longer resists them (${JSON.stringify(far)})`);
    ctx.expect(await gains(pal), "the Paladin still resists them");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
