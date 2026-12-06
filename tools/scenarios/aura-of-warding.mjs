/**
 * Aura of Warding (Oath of the Ancients 7, Player's Handbook 3.0.0), world `dnd-6`, Arène de test: "you and your allies have Resistance
 * to Necrotic, Psychic, and Radiant damage while in your Aura of Protection". Reported on Discord (Ceddy, 2026-12-05): neither the
 * paladin nor his allies got the resistances.
 * The Handbook's item carries its resistances in an effect that its "Grant Resistances" activity also names: dnd5e treats it as an
 * activity effect (`isOnActivity`) and never transfers it to the paladin, so the engine's aura copy has to cover the paladin too.
 * The Aura of Warding is lent to the Paladin; the Guerrier stands next to him, then 6 squares away:
 *  - the Paladin resists necrotic, psychic and radiant damage, through one copy of the aura (no duplicate);
 *  - the Guerrier, 5 feet away, resists them too; 30 feet away, no longer; the Paladin still does.
 * Not applicable without the Handbook module. Restores positions, the lent item and the copies.
 */
const WARDING = "Compendium.dnd-players-handbook.classes.Item.phbpdnWardingAur";
const TYPES = ["necrotic", "psychic", "radiant"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Aura of Warding — resistances for the paladin and the allies in his aura",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Paladin", "Guerrier"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const entry = await ctx.call("get-compendium-entry", { uuid: WARDING }).catch(() => null);
    if ( !entry?.data ) { ctx.log("Player's Handbook (dnd-players-handbook) absent: not applicable"); return; }
    const [pal, fighter] = await Promise.all(names.map(n => ctx.token(n)));
    const grid = await ctx.gridSize();
    const homes = new Map();
    for ( const t of [pal, fighter] ) homes.set(t.id, await ctx.position(t));
    ctx.restore(async () => {
      for ( const t of [pal, fighter] ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
      }
      await pause(1500);
      for ( const t of [pal, fighter] ) await ctx.removeEffectsFrom(t, "aura-of-warding").catch(() => {});
    });
    /** The damage types a token resists, read on its prepared actor (what the damage resolution reads). */
    const resists = async t => (await ctx.call("run-script", { code: `return Array.from(canvas.tokens.get(args.t)?.actor?.system?.traits?.dr?.value ?? []);`,
      args: { t: t.id } }))?.result ?? [];
    const before = new Map();
    for ( const t of [pal, fighter] ) before.set(t.id, await resists(t));
    ctx.log(`resistances before: ${JSON.stringify(Object.fromEntries([pal, fighter].map(t => [t.name, before.get(t.id)])))}`);
    const gains = async t => { const now = await resists(t); return TYPES.every(type => now.includes(type)); };

    const home = homes.get(pal.id);
    await ctx.call("move-token", { tokenId: fighter.id, x: home.x + grid, y: home.y, elevation: home.elevation ?? 0 });
    await pause(1500);
    await ctx.ensureItem(pal, WARDING);
    await pause(3000);

    const palCopies = await ctx.effectsFrom(pal, "aura-of-warding");
    ctx.log(`Paladin: ${JSON.stringify({ resists: await resists(pal), effects: palCopies })}`);
    ctx.expect(await gains(pal), "the Paladin resists necrotic, psychic and radiant damage");
    ctx.expect(palCopies.filter(e => !e.disabled).length === 1, `the Paladin carries one copy of the aura (${palCopies.length})`);
    ctx.log(`Guerrier at 5 ft: ${JSON.stringify({ resists: await resists(fighter), effects: await ctx.effectsFrom(fighter, "aura-of-warding") })}`);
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
