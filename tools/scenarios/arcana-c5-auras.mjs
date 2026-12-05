/**
 * Arcana Unleashed, bench campaign C5 (family 2): Zone of Amicability, Aura of Evasion.
 *  Zone of Amicability (data fixes: the effect placed by casting, its d20 floor of 10 narrowed to influence checks by the change's
 *  dnd5e 6.1 condition): the Magicien casts it → the effect on him, enabled; every d20 forced to 1 — Persuasion and Deception: the d20
 *  counts 10; Athletics, a plain Charisma check, a Charisma save: 1.
 *  Aura of Evasion (`aura` 30 feet on allies and self while the spell lasts, `evasion: "effect"`): the Magicien casts it →
 *  - the Guerrier 25 feet away carries the aura's copy, the Clerc 50 feet away does not;
 *  - Burning Hands on the Guerrier, every die forced to 20 (save made): no damage; forced to 1 (save failed): half;
 *  - on the Magicien himself, save made: no damage;
 *  - the Guerrier Incapacitated, save made: half (no Evasion) — not Stunned, which fails Dexterity saves outright;
 *  - the Clerc, out of the aura, save made: half;
 *  - the concentration ended: the Guerrier's copy is gone; save made: half.
 * Arène de test: Magicien, Guerrier, Clerc, Ensorceleur (Burning Hands). Needs the module active in the bench's world copy:
 * `ACTIVER=dnd-arcana-unleashed`. Remis en état : sorts prêtés, effets, concentration, états, positions, PV.
 */
import { aun, available, lend } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const AMICABILITY = "pqmJKh0aNpDcsNW3";
const EVASION_CAST = "icBZdq2WvMCsaopA";

export default {
  name: "Arcana Unleashed C5 — auras : Zone of Amicability (plancher 10 en influence), Aura of Evasion (Dérobade dans l'aura)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Magicien", "Guerrier", "Clerc", "Ensorceleur"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const mage = await ctx.token("Magicien");
    const fighter = await ctx.token("Guerrier");
    const cleric = await ctx.token("Clerc");
    const sorc = await ctx.token("Ensorceleur");
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const all = [mage, fighter, cleric, sorc];
    const homes = new Map();
    for ( const t of all ) homes.set(t.id, { ...(await ctx.position(t)), hp: await ctx.hp(t) });
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    const endConcentration = () => script(`for ( const e of canvas.tokens.get(args.t)?.actor?.effects.filter(e => e.statuses.has("concentrating")) ?? [] ) await e.delete(); return true;`, { t: mage.id });
    const regions = [];
    ctx.restore(async () => {
      await unrig();
      for ( const id of regions ) await ctx.call("delete-scene-object", { type: "Region", objectId: id }).catch(() => {});
      await endConcentration().catch(() => {});
      await ctx.removeEffectsFrom(mage, "zone-of-amicability", "aura-of-evasion").catch(() => {});
      for ( const t of [fighter, cleric] ) await ctx.removeEffectsFrom(t, "aura-of-evasion").catch(() => {});
      await ctx.call("set-status", { tokenId: fighter.id, statusId: "incapacitated", active: false }).catch(() => {});
      for ( const t of all ) {
        const h = homes.get(t.id);
        await ctx.call("move-token", { tokenId: t.id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp).catch(() => {});
      }
    });

    // --- Zone of Amicability -------------------------------------------------------------------------------------------------------------
    const zone = (await lend(ctx, mage, aun("spells", "aunZoneofAmicaC6"))).itemId;
    await pause(1500);
    const z = await ctx.use({ tokenId: mage.id, itemId: zone, activityId: AMICABILITY, consume: false }).catch(err => ({ error: err.message }));
    await pause(2500);
    const effects = await ctx.effectsFrom(mage, "zone-of-amicability");
    ctx.log(`Zone of Amicability : ${JSON.stringify({ error: z?.error ?? null, effects: effects.map(e => ({ effect: e.effect, disabled: e.disabled })) })}`);
    if ( ctx.expect(effects.some(e => !e.disabled), "lancé : l'effet est sur le Magicien, actif") ) {
      const d20 = async args => { await rig(1, 1); const r = await ctx.engine("rollCheck", { tokenId: mage.id, ...args }).catch(err => ({ error: err.message })); await unrig(); await pause(800); return r; };
      const save = async () => { await rig(1, 1); const r = await ctx.engine("rollSave", { tokenId: mage.id, ability: "cha" }).catch(err => ({ error: err.message })); await unrig(); await pause(800); return r; };
      const per = await d20({ skill: "per" }), dec = await d20({ skill: "dec" }), ath = await d20({ skill: "ath" }), cha = await d20({ ability: "cha" }), sv = await save();
      ctx.log(`d20 forcés à 1 : Persuasion ${per?.d20}, Tromperie ${dec?.d20}, Athlétisme ${ath?.d20}, Charisme ${cha?.d20}, sauvegarde ${sv?.d20}`);
      ctx.expect(per?.d20 === 10, `Persuasion : le d20 compte 10 (${per?.d20}, ${per?.formula})`);
      ctx.expect(dec?.d20 === 10, `Tromperie : le d20 compte 10 (${dec?.d20})`);
      ctx.expect(ath?.d20 === 1, `Athlétisme : pas de plancher (${ath?.d20})`);
      ctx.expect(cha?.d20 === 1, `test de Charisme simple : pas de plancher (${cha?.d20})`);
      ctx.expect(sv?.d20 === 1, `sauvegarde de Charisme : pas de plancher (${sv?.d20})`);
    }
    await ctx.removeEffectsFrom(mage, "zone-of-amicability").catch(() => {});

    // --- Aura of Evasion ---------------------------------------------------------------------------------------------------------------------
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (4 * grid), y: rect.y + (24 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    await place(mage, 0); await place(fighter, 5, 0); await place(cleric, 10, 0); await place(sorc, 5, 6);
    await pause(1200);
    const aura = (await lend(ctx, mage, aun("spells", "aunAuraofEvasiIJ"))).itemId;
    await pause(1000);
    const a = await ctx.use({ tokenId: mage.id, itemId: aura, activityId: EVASION_CAST, consume: false }).catch(err => ({ error: err.message }));
    if ( a?.regionId ) regions.push(a.regionId);
    await pause(3500);
    const carries = async t => (await ctx.effectsFrom(t, "aura-of-evasion")).some(e => !e.disabled);
    const onMage = await carries(mage), onFighter = await carries(fighter), onCleric = await carries(cleric);
    ctx.log(`Aura of Evasion : ${JSON.stringify({ error: a?.error ?? null, mage: onMage, fighter: onFighter, cleric: onCleric })}`);
    ctx.expect(onMage && onFighter, "lancée : le Magicien et le Guerrier (7,5 m) portent l'aura");
    ctx.expect(!onCleric, "le Clerc à 15 m n'est pas dans l'aura");
    const burn = (await ctx.itemId(sorc.id, "burning-hands").catch(() => null)) ?? (await lend(ctx, sorc, "Compendium.dnd-players-handbook.spells.Item.phbsplBurningHan")).itemId;
    /** Burning Hands on `t` alone (its square), every die forced to `face`: { success, total, applied, half }. */
    const hands = async (t, face) => {
      await ctx.setHp(t, 200);
      const hp0 = await ctx.hp(t);
      const box = await ctx.box(t);
      await rig(face, 12);
      const used = await ctx.use({ tokenId: sorc.id, itemId: burn, activityType: "save", consume: false, targetTokenIds: [], area: { shape: "rectangle", ...box } }).catch(err => ({ error: err.message }));
      if ( used?.regionId ) regions.push(used.regionId);
      const r = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await unrig();
      await pause(1500);
      const target = r?.targets?.find(x => x.name === t.name);
      const damage = used?.usageMessageId ? (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "damage") : null;
      const total = (damage?.rolls ?? []).reduce((sum, roll) => sum + (roll.total ?? 0), 0);
      // The damage the engine applied (its resolution): the Hit Points themselves stop at the creature's maximum and at 0.
      // No damage at all (Evasion): the resolution writes none — counted 0 when the Hit Points did not move.
      const unchanged = (await ctx.hp(t)) === hp0;
      return { success: target?.save?.success ?? null, total, applied: target?.damage?.applied ?? (unchanged ? 0 : null), error: used?.error ?? null };
    };
    const show = (label, h) => ctx.log(`${label} : ${JSON.stringify(h)}`);
    let h = await hands(fighter, 20); show("Guerrier, réussite", h);
    ctx.expect((h.success === true) && (h.applied === 0), `Guerrier dans l'aura, sauvegarde réussie : aucun dégât (${h.applied} sur ${h.total})`);
    h = await hands(fighter, 1); show("Guerrier, échec", h);
    ctx.expect((h.success === false) && (h.applied === Math.floor(h.total / 2)), `Guerrier dans l'aura, sauvegarde ratée : la moitié (${h.applied} sur ${h.total})`);
    h = await hands(mage, 20); show("Magicien, réussite", h);
    ctx.expect((h.success === true) && (h.applied === 0), `le lanceur lui-même, sauvegarde réussie : aucun dégât (${h.applied} sur ${h.total})`);
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "incapacitated", active: true });
    await pause(1000);
    h = await hands(fighter, 20); show("Guerrier Neutralisé, réussite", h);
    ctx.expect((h.success === true) && (h.applied === Math.floor(h.total / 2)), `Guerrier Neutralisé : pas de Dérobade, la moitié (${h.applied} sur ${h.total})`);
    await ctx.call("set-status", { tokenId: fighter.id, statusId: "incapacitated", active: false });
    h = await hands(cleric, 20); show("Clerc hors de l'aura, réussite", h);
    ctx.expect((h.success === true) && (h.applied === Math.floor(h.total / 2)), `le Clerc hors de l'aura : la moitié (${h.applied} sur ${h.total})`);
    await endConcentration();
    await pause(2500);
    ctx.expect(!(await carries(fighter)), "fin de la concentration : la copie du Guerrier est retirée");
    h = await hands(fighter, 20); show("Guerrier, sort fini, réussite", h);
    ctx.expect((h.success === true) && (h.applied === Math.floor(h.total / 2)), `sort fini : plus de Dérobade, la moitié (${h.applied} sur ${h.total})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
