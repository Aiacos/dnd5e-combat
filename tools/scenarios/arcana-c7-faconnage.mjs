/**
 * Arcana Unleashed, bench campaign C7 (summary H, checks 47 and 48): sparing creatures from one's own area saves (`sculptSpells`).
 *  47. Evocation Sculptor (Evoker Archmage, `{ school: null, count: 5, self: true, area: true }`), the module's Archmage cast as an ally of
 *      the party: its Fireball on itself, six allies and the Bandit — itself and five allies succeed outright and take nothing
 *      (`save.auto: "sculpted"`), the sixth ally and the Bandit save as usual (forced 1: failed, damaged);
 *      a spell without an area (Sacred Flame, lent) on the Guerrier: no sparing, the save is rolled.
 *      The wizard's Sculpt Spells (`true`, lent to the Magicien) is unchanged: his Fireball (3rd level) spares 1 + 3 = 4 allies, not
 *      himself, not the Bandit.
 *  48. Boon Companions' Bands (`{ school: null, area: true, features: true, bonded: true }`), lent to the Magicien and the Guerrier:
 *      the Magicien's Burning Hands on the Guerrier, the Paladin and the Bandit — the Guerrier is spared, the two others save; one use
 *      spent on each band; cast again with no use left: the Guerrier saves as the others.
 *      An area feature too (`features`, `casterRules` on an item's activity): the bands reset and lent to the Moine and the Guerrier,
 *      the Moine's Breath Weapon (Exhale Cone) spares the Guerrier, not the Paladin.
 * Arène de test: Bramo, Guerrier, Paladin, Roublard, Clerc, Druide, Magicien, Moine, Bandit; the Evoker Archmage (the module's actor)
 * cast for the scenario. Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`.
 * Remis en état : items prêtés, Archimage, positions, PV.
 */
import { aun, available, captureConsole, lend } from "../lib/arcana.mjs";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const EVOKER = "Compendium.dnd-arcana-unleashed.actors.Actor.aunEvokerArchmag";
const SCULPT_SPELLS = "Compendium.dnd-players-handbook.classes.Item.phbwzdSculptSpel";
const SACRED_FLAME = "Compendium.dnd-players-handbook.spells.Item.phbsplSacredFlam";
const BANDS = aun("items", "aunBoonCompaniiL");
const EXHALE_CONE = "4sH1AHKZndhRFTkD";

export default {
  name: "Arcana Unleashed C7 — façonnage : Evocation Sculptor (lui et 5 alliés), Sculpt Spells inchangé, Boon Companions' Bands (sort et aptitude)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const { tokens } = await ctx.scene();
    const need = ["Bramo", "Guerrier", "Paladin", "Roublard", "Clerc", "Druide", "Magicien", "Moine", "Bandit"];
    if ( !need.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis : non applicable`); return; }
    const by = {};
    for ( const n of need ) by[n] = await ctx.token(n);
    const allies = ["Bramo", "Guerrier", "Paladin", "Roublard", "Clerc", "Druide"].map(n => by[n]);
    const { Magicien: wizard, Moine: monk, Bandit: bandit, Guerrier: fighter, Paladin: paladin } = by;
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const homes = new Map();
    const keep = async t => { if ( !homes.has(t.id) ) homes.set(t.id, { token: t, ...(await ctx.position(t)), hp: await ctx.hp(t) }); };
    for ( const t of Object.values(by) ) await keep(t);
    const unrig = () => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`).catch(() => {});
    const rig = async (face, count=1) => { await unrig(); await ctx.engine("rigD20", { face, count }); };
    ctx.restore(async () => {
      await unrig();
      for ( const [id, h] of homes ) {
        await ctx.call("move-token", { tokenId: id, x: h.x, y: h.y, elevation: h.elevation }).catch(() => {});
        await ctx.setHp(h.token, h.hp).catch(() => {});
      }
    });
    const rect = await script(`const r = canvas.dimensions.sceneRect; return { x: r.x, y: r.y };`);
    const anchor = { x: rect.x + (24 * grid), y: rect.y + (36 * grid) };
    const place = (t, dx, dy=0) => ctx.call("move-token", { tokenId: t.id, x: anchor.x + (dx * grid), y: anchor.y + (dy * grid), elevation: 0 });
    /** Everyone out of the way, two rows below the block. */
    const park = async () => { let i = 0; for ( const t of Object.values(by) ) await place(t, i++, 8); };
    const log = await captureConsole(ctx);
    const errorsOf = async () => { const e = await ctx.clientErrors(); return e.map(x => x.message ?? x.text).join(" | ").slice(0, 300); };
    /** An area use of `caster` over `inside` (laid in a block from the anchor): the resolution's line per creature, by name. */
    const blast = async (caster, itemId, inside, { activityId=null, face=1 }={}) => {
      await park();
      for ( let i = 0; i < inside.length; i++ ) await place(inside[i], i % 4, Math.floor(i / 4));
      for ( const t of inside ) await ctx.setHp(t, 200);
      await pause(1200);
      await rig(face, 20);
      const rows = Math.ceil(inside.length / 4);
      const r = await ctx.use({ tokenId: caster.id, itemId, ...(activityId ? { activityId } : {}), consume: false, targetTokenIds: inside.map(t => t.id),
        area: { shape: "rectangle", x: anchor.x + 2, y: anchor.y + 2, width: (4 * grid) - 4, height: (rows * grid) - 4 } }).catch(err => ({ error: err.message }));
      const res = r?.usageMessageId ? await ctx.settle(r.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      // The region goes once the resolution is over: deleted before, the engine's own updates of it failed ("undefined id").
      if ( r?.regionId ) await ctx.call("delete-scene-object", { type: "Region", objectId: r.regionId }).catch(() => {});
      await unrig();
      await pause(1200);
      if ( !res?.targets?.length ) ctx.log(`console : ${JSON.stringify(await log.lines(30))}`);
      await log.clear();
      const lines = Object.fromEntries((res?.targets ?? []).map(x => [x.name, { save: x.save, applied: x.damage?.applied ?? null }]));
      return { error: r?.error ?? null, lines };
    };
    const sculpted = line => line?.save?.auto === "sculpted";
    const rolled = line => !!line && !sculpted(line) && (line.save?.success === false);
    const usesOf = (t, itemId) => script(`const i = canvas.tokens.get(args.t)?.actor?.items.get(args.i); return i ? { spent: i.system.uses.spent, value: i.system.uses.value } : null;`, { t: t.id, i: itemId });
    const drop = (t, itemId) => script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete(); return true;`, { t: t.id, i: itemId });

    // --- 47. Evocation Sculptor ------------------------------------------------------------------------------------------------------------
    const cast = await ctx.cast({ "Archimage évocateur": EVOKER }, { near: "Bramo", disposition: 1 });
    const archmage = cast["Archimage évocateur"];
    if ( ctx.expect(!!archmage, "l'Archimage évocateur est posé (allié)") ) {
      await keep(archmage);
      by.Archmage = archmage;
      const fireball = await ctx.itemId(archmage.id, "fireball");
      const a = await blast(archmage, fireball, [archmage, ...allies, bandit]);
      ctx.log(`Boule de feu de l'Archimage : ${JSON.stringify(a)}`);
      const spared = allies.filter(t => sculpted(a.lines[t.name]));
      ctx.expect(sculpted(a.lines[archmage.name]), "47 — l'Archimage lui-même réussit d'office (sculpted)");
      ctx.expect(spared.length === 5, `cinq alliés réussissent d'office, sans dégâts (${spared.map(t => t.name).join(", ")})`);
      ctx.expect(spared.every(t => !a.lines[t.name]?.applied), "aucun dégât sur les épargnés");
      const sixth = allies.find(t => !spared.includes(t));
      ctx.expect(rolled(a.lines[sixth?.name]), `le sixième allié (${sixth?.name}) fait sa sauvegarde (ratée, forcée)`);
      ctx.expect(rolled(a.lines[bandit.name]) && (a.lines[bandit.name]?.applied > 0), "le Bandit fait sa sauvegarde et subit les dégâts");

      const flame = (await lend(ctx, archmage, SACRED_FLAME)).itemId;
      await place(archmage, 0, 4); await place(fighter, 1, 4); await ctx.setHp(fighter, 200);
      await pause(1000);
      await rig(1, 4);
      const r = await ctx.use({ tokenId: archmage.id, itemId: flame, consume: false, targetTokenIds: [fighter.id] }).catch(err => ({ error: err.message }));
      const res = r?.usageMessageId ? await ctx.settle(r.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
      await unrig();
      const line = (res?.targets ?? []).find(x => x.name === fighter.name);
      ctx.log(`Flamme sacrée de l'Archimage : ${JSON.stringify({ error: r?.error ?? null, save: line?.save ?? null })}`);
      ctx.expect(!!line && !sculpted(line) && (line.save?.success === false), "un sort sans gabarit : rien d'épargné, la sauvegarde est jouée");
      await park();
      await ctx.call("move-token", { tokenId: archmage.id, x: anchor.x + (12 * grid), y: anchor.y + (8 * grid), elevation: 0 });
    }

    // --- Sculpt Spells (wizard, `true`) ----------------------------------------------------------------------------------------------------
    const sculpt = (await lend(ctx, wizard, SCULPT_SPELLS)).itemId;
    const wizardFireball = await ctx.itemId(wizard.id, "fireball");
    const w = await blast(wizard, wizardFireball, [wizard, ...allies, bandit]);
    ctx.log(`Boule de feu du Magicien (Façonneur de sorts) : ${JSON.stringify(w)}`);
    const wSpared = allies.filter(t => sculpted(w.lines[t.name]));
    ctx.expect(wSpared.length === 4, `Façonneur de sorts inchangé : 1 + 3 = 4 alliés épargnés (${wSpared.map(t => t.name).join(", ")})`);
    ctx.expect(!sculpted(w.lines[wizard.name]), "le magicien lui-même n'est pas épargné");
    ctx.expect(rolled(w.lines[bandit.name]), "le Bandit fait sa sauvegarde");
    await drop(wizard, sculpt);

    // --- 48. Boon Companions' Bands ----------------------------------------------------------------------------------------------------------
    const bandW = (await lend(ctx, wizard, BANDS, { ready: true })).itemId;
    const bandF = (await lend(ctx, fighter, BANDS, { ready: true })).itemId;
    const hands = await ctx.itemId(wizard.id, "burning-hands");
    const b1 = await blast(wizard, hands, [fighter, paladin, bandit]);
    const used = { wizard: await usesOf(wizard, bandW), fighter: await usesOf(fighter, bandF) };
    ctx.log(`Mains brûlantes, anneaux : ${JSON.stringify({ ...b1, used })}`);
    ctx.expect(sculpted(b1.lines[fighter.name]), "48 — le porteur de l'autre anneau est épargné");
    ctx.expect(rolled(b1.lines[paladin.name]) && rolled(b1.lines[bandit.name]), "le Paladin et le Bandit font leur sauvegarde");
    ctx.expect((used.wizard?.spent === 1) && (used.fighter?.spent === 1), `une utilisation dépensée sur chaque anneau (${used.wizard?.spent} / ${used.fighter?.spent})`);
    const b2 = await blast(wizard, hands, [fighter, paladin, bandit]);
    ctx.log(`Mains brûlantes, anneaux vides : ${JSON.stringify(b2)}`);
    ctx.expect(rolled(b2.lines[fighter.name]), "sans utilisation : le Guerrier n'est pas épargné");
    await drop(wizard, bandW);
    await script(`await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.update({ "system.uses.spent": 0 }); return true;`, { t: fighter.id, i: bandF });
    const bandM = (await lend(ctx, monk, BANDS, { ready: true })).itemId;
    const breath = await ctx.itemId(monk.id, "breath-weapon");
    const b3 = await blast(monk, breath, [fighter, paladin, bandit], { activityId: EXHALE_CONE });
    ctx.log(`Souffle du Moine, anneaux : ${JSON.stringify({ ...b3, used: { monk: await usesOf(monk, bandM), fighter: await usesOf(fighter, bandF) } })}`);
    ctx.expect(sculpted(b3.lines[fighter.name]), "une aptitude de zone (Souffle) : le Guerrier est épargné aussi");
    ctx.expect(rolled(b3.lines[paladin.name]), "le Paladin fait sa sauvegarde");

    const errors = await errorsOf();
    ctx.expect(!errors, `aucune erreur dans la console du MJ${errors ? ` — ${errors}` : ""}`);
  }
};
