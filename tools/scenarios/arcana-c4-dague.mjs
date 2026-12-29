/**
 * Arcana Unleashed, bench campaign C4 (theme E, check 24): the Keyholes Dagger's weapon forms out of combat (`effectEnds` on an
 * item enchantment, lot 6, F4). The in-combat end (start of the wielder's next turn) is `arcana-keyholes-dagger` (V1, V5), played
 * in the same pass.
 *  24a. Transform Weapon (Three), Handaxe form (`T0MhUhLbFRREMOTE`): the enchantment carries `flags.dnd5e.enchantmentProfile` =
 *  that
 *       `…REMOTE` id.
 *  24c. Out of combat nothing ends it: a minute of world time, then ten, and a token move — the form is still on the dagger.
 * Arène de test: Magicien. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Restored: lent
 * dagger, position.
 */
import { aun, available, lend, readItem } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const TRANSFORM_THREE = "7FCeNl1Spd9T1DUU";
const FORM = "T0MhUhLbFRREMOTE";

export default {
  name: "Arcana Unleashed C4 — Keyholes Dagger : forme d'arme hors combat (profil distant, rien ne la fait tomber)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactive: not applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const home = await ctx.position(mage);
    const grid = await ctx.gridSize();
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    const inCombat = (await ctx.call("run-script", { code: `return !!game.combats.find(c => c.combatants.some(x => x.tokenId === args.t));`,
      args: { t: mage.id } }))?.result;
    if ( !ctx.expect(!inCombat, "the Magicien is out of combat") ) return;

    const dagger = (await lend(ctx, mage, aun("items", "aunKeyholesDagoQ"), { ready: true })).itemId;
    const form = await ctx.engine("enchant", { tokenId: mage.id, itemId: dagger, activityId: TRANSFORM_THREE, targetItemId: dagger, profile: FORM });
    await pause(1200);
    const d1 = await readItem(ctx, mage, dagger);
    const effect = d1?.effects?.find(e => e.id === form?.effectId);
    ctx.log(`shape: ${JSON.stringify(effect)}; base weapon ${d1?.baseItem}`);
    if ( !ctx.expect(!!effect, "Transform Weapon (Three): the shape is placed on the dagger") ) return;
    ctx.expect(effect.profile === FORM, `the enchantment carries enchantmentProfile = the remote id (${effect.profile})`);

    await ctx.engine("advanceTime", { seconds: 60 });
    await pause(1500);
    ctx.expect((await readItem(ctx, mage, dagger))?.effects?.some(e => e.id === form.effectId), "out of combat, one minute later: the shape is still there");
    await ctx.engine("advanceTime", { seconds: 600 });
    await ctx.call("move-token", { tokenId: mage.id, x: home.x + grid, y: home.y, elevation: home.elevation });
    await pause(2000);
    const d2 = await readItem(ctx, mage, dagger);
    ctx.expect(d2?.effects?.some(e => e.id === form.effectId), "ten minutes and a move later: the shape remains (no end out of combat)");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
