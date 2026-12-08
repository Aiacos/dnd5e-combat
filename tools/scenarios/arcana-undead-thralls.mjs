/**
 * Arcana Unleashed, V3 (lot 0 bench list): Undead Thralls (Necromancer 6) and Animate Dead. The feature raises the spell's effective
 * level by 1: 3 undead with a level 3 slot, 5 with a level 4 one. Its ModifyItem advancement (`TQyDraJOy8HtXiZL`) puts on Animate Dead
 * a remote enchantment (`WyUCK5w0TSWq7i7N`) that overrides the summon activity's profiles and adds HP and necrotic damage bonuses.
 * Its override is not valid JSON (a comma is missing between the two profiles), and Foundry V14 does not parse a whole-array override
 * anyway: dnd5e left one empty profile, nothing could be animated (bench, 2026-12-04). DAS fixes it (`dataFixes` with `effectSource` on
 * `animate-dead`, applied when the effect is put on the spell): the spell keeps its own profiles, each counting `3 + @scaling.increase * 2`.
 * Arène de test, Magicien: Animate Dead (Player's Handbook) and Undead Thralls lent (sources kept).
 *  1. Without the feature: the number DAS offers (its `summonCountAt`, the content's `@item.level * 2 - 5` for these profiles without
 *     a count): 1 at slot 3, 3 at slot 4 — unchanged.
 *  2. The advancement played as dnd5e plays it: the profiles are fixed (Skeleton and Zombie kept), dnd5e's count and the number DAS
 *     offers are 3 at slot 3 and 5 at slot 4; the HP and damage bonuses are there.
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : items prêtés (et l'enchantement).
 */
import { applyModifyItem, aun, available, lend } from "../lib/arcana.mjs";

const ANIMATE_DEAD = "Compendium.dnd-players-handbook.spells.Item.phbsplAnimateDea";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Arcana Unleashed — Undead Thralls : Animation des morts garde ses profils, 3 et 5 morts-vivants (V3)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien absent : non applicable"); return; }
    const mage = await ctx.token("Magicien");
    const spell = await lend(ctx, mage, ANIMATE_DEAD);
    const feat = await lend(ctx, mage, aun("subclasses", "aunUndeadThralls"));
    const read = async () => (await ctx.call("run-script", { code: `
      const item = canvas.tokens.get(args.t)?.actor?.items.get(args.i);
      const a = item?.system.activities.find(x => x.type === "summon");
      if ( !a ) return null;
      const data = a.getRollData?.() ?? item.getRollData();
      const count = (p, increase) => {
        if ( !p.count ) return 1;
        try { return new Roll(String(p.count), { ...data, scaling: { increase, value: increase + 1 } }).evaluateSync().total; }
        catch(err) { return "error: " + err.message; }
      };
      // The number DAS offers (§385, §387): its own function, with the content's formula.
      const { summonCountAt } = await import("/modules/dnd5e-combat/scripts/adapter/summons/summons.mjs");
      const rule = "@item.level * 2 - 5";   // content/summons.mjs, animate-dead (summon.chooseCount)
      return { profiles: a.profiles.map(p => ({ name: p.name ?? null, uuid: p.uuid ?? null, count: p.count ?? null, at3: count(p, 0), at4: count(p, 1),
          das3: summonCountAt(a, p, 3, rule), das4: summonCountAt(a, p, 4, rule) })),
        bonuses: { hp: a.bonuses?.hp ?? "", attackDamage: a.bonuses?.attackDamage ?? "" }, effects: item.effects.map(e => e.name) };`,
    args: { t: mage.id, i: spell.itemId } }))?.result;

    const before = await read();
    ctx.log(`Animation des morts avant : ${JSON.stringify(before)}`);
    if ( !ctx.expect((before?.profiles?.length ?? 0) >= 2, "sans l'aptitude : le sort a ses profils Squelette et Zombi") ) return;
    ctx.expect(before.profiles.every(p => (p.das3 === 1) && (p.das4 === 3)), `sans l'aptitude : DAS propose 1 mort-vivant au niveau 3, 3 au niveau 4 (${before.profiles.map(p => `${p.das3}/${p.das4}`).join(", ")})`);
    const made = await applyModifyItem(ctx, mage, feat.itemId, "TQyDraJOy8HtXiZL");
    const mine = made.filter(m => m.item === spell.itemId);
    ctx.log(`avancement joué : ${JSON.stringify(made)}`);
    if ( !ctx.expect(mine.length === 1, "l'enchantement d'Undead Thralls est posé sur Animation des morts") ) return;
    await pause(2500);   // the active GM fixes the effect's data when it is created (runtime/content/data-fixes.mjs)
    const after = await read();
    ctx.log(`Animation des morts après : ${JSON.stringify(after)}`);

    const kept = (after?.profiles ?? []).filter(p => p.uuid);
    ctx.expect(kept.length >= 2, `les profils Squelette et Zombi restent (${(after?.profiles ?? []).map(p => p.name ?? p.uuid ?? "vide").join(", ")})`);
    const at3 = kept.map(p => p.at3), at4 = kept.map(p => p.at4);
    ctx.expect(kept.length && kept.every(p => p.at3 === 3), `emplacement 3 (niveau effectif 4) : 3 morts-vivants (${at3.join(", ") || "aucun profil"})`);
    ctx.expect(kept.length && kept.every(p => p.at4 === 5), `emplacement 4 (niveau effectif 5) : 5 morts-vivants (${at4.join(", ") || "aucun profil"})`);
    ctx.expect(kept.length && kept.every(p => (p.das3 === 3) && (p.das4 === 5)), `DAS propose 3 puis 5 morts-vivants (${kept.map(p => `${p.das3}/${p.das4}`).join(", ") || "aucun profil"})`);
    ctx.expect(!!after?.bonuses?.hp && !!after?.bonuses?.attackDamage, `bonus de PV et de dégâts nécrotiques posés (${JSON.stringify(after?.bonuses)})`);
  }
};
