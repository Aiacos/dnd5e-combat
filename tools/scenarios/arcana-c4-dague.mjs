/**
 * Arcana Unleashed, bench campaign C4 (theme E, check 24): the Keyholes Dagger's weapon forms out of combat (`effectEnds` on an item
 * enchantment, lot 6, F4). The in-combat end (start of the wielder's next turn) is `arcana-keyholes-dagger` (V1, V5), played in the same
 * pass.
 *  24a. Transform Weapon (Three), Handaxe form (`T0MhUhLbFRREMOTE`): the enchantment carries `flags.dnd5e.enchantmentProfile` = that
 *       `…REMOTE` id.
 *  24c. Out of combat nothing ends it: a minute of world time, then ten, and a token move — the form is still on the dagger.
 * Arène de test: Magicien. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : dague
 * prêtée, position.
 */
import { aun, available, lend, readItem } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const TRANSFORM_THREE = "7FCeNl1Spd9T1DUU";
const FORM = "T0MhUhLbFRREMOTE";

export default {
  name: "Arcana Unleashed C4 — Keyholes Dagger : forme d'arme hors combat (profil distant, rien ne la fait tomber)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const home = await ctx.position(mage);
    const grid = await ctx.gridSize();
    ctx.restore(() => ctx.call("move-token", { tokenId: mage.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    const inCombat = (await ctx.call("run-script", { code: `return !!game.combats.find(c => c.combatants.some(x => x.tokenId === args.t));`,
      args: { t: mage.id } }))?.result;
    if ( !ctx.expect(!inCombat, "le Magicien est hors combat") ) return;

    const dagger = (await lend(ctx, mage, aun("items", "aunKeyholesDagoQ"), { ready: true })).itemId;
    const form = await ctx.engine("enchant", { tokenId: mage.id, itemId: dagger, activityId: TRANSFORM_THREE, targetItemId: dagger, profile: FORM });
    await pause(1200);
    const d1 = await readItem(ctx, mage, dagger);
    const effect = d1?.effects?.find(e => e.id === form?.effectId);
    ctx.log(`forme : ${JSON.stringify(effect)} ; arme de base ${d1?.baseItem}`);
    if ( !ctx.expect(!!effect, "Transform Weapon (Three) : la forme est posée sur la dague") ) return;
    ctx.expect(effect.profile === FORM, `l'enchantement porte enchantmentProfile = l'id distant (${effect.profile})`);

    await ctx.engine("advanceTime", { seconds: 60 });
    await pause(1500);
    ctx.expect((await readItem(ctx, mage, dagger))?.effects?.some(e => e.id === form.effectId), "hors combat, une minute plus tard : la forme est toujours là");
    await ctx.engine("advanceTime", { seconds: 600 });
    await ctx.call("move-token", { tokenId: mage.id, x: home.x + grid, y: home.y, elevation: home.elevation });
    await pause(2000);
    const d2 = await readItem(ctx, mage, dagger);
    ctx.expect(d2?.effects?.some(e => e.id === form.effectId), "dix minutes et un déplacement plus tard : la forme reste (pas de fin hors combat)");

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
