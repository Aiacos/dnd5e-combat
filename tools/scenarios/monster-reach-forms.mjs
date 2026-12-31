/**
 * Core#523: a creature whose reach is missing in the compendium, taken as a form. The transformed sheet keeps no trace of the creature it
 * became, so the reach is written while the form is taken. Temporary scene. For each form, the click attack is played as in
 * `monster-reach-empty` (from 10 ft without moving, then from further away).
 *  1. Wild Shape of a druid (linked token) into a Giant Constrictor Snake;
 *  2. Polymorph on an enemy (unlinked token, its save forced to 1) into a Plesiosaurus, picked in dnd5e's own list;
 *  3. dnd5e's own transformation of a linked creature (« Transform » of the sheet), into dnd5e's Giant Venomous Snake;
 *  4. contrary: the setting `dataFixes` off, the same transformation leaves the reach empty.
 * Puts back: the scene, the actors and forms, the setting.
 */
import { openStage, MM, pause } from "../lib/creature-stage.mjs";
import { checkReach, VICTIM } from "../lib/monster-reach.mjs";

const MODULE_ID = "dnd5e-combat";
const G = 100, BITE = "mmBite0000000000";
const VENOMOUS = "Compendium.dnd5e.actors24.Actor.mmGiantVenomousS";
const PHB = "Compendium.dnd-players-handbook";

const DRUID = `const own = async (uuid, system) => { const d = game.items.fromCompendium(await fromUuid(uuid)); foundry.utils.mergeObject(d, { system }); return d; };
  const actor = await Actor.implementation.create({ name: "DAS stage Druid", type: "character", prototypeToken: { actorLink: true, disposition: -1 },
    system: { attributes: { hp: { value: 40, max: 40 } } },
    items: [await own("${PHB}.classes.Item.phbdrdDruid00000", { levels: 8 }), await own("${PHB}.classes.Item.phbdrdWildShape0", {})] });
  const doc = await actor.getTokenDocument({ x: ${20 * G}, y: ${10 * G}, name: "Druid", actorLink: true, disposition: -1 });
  const [token] = await game.scenes.get(args.scene).createEmbeddedDocuments("Token", [doc.toObject()]);
  return { actor: actor.id, token: token.id, item: actor.items.find(i => i.system.identifier === "wild-shape")?.id ?? null };`;

/** The transformation dnd5e offers on a sheet, without the engine's Wild Shape or Polymorph. */
const TRANSFORM = `const a = canvas.scene.tokens.get(args.t).actor;
  await a.transformInto(await fromUuid(args.form), undefined, { renderSheet: false }); return true;`;
const REVERT = `const a = canvas.scene.tokens.get(args.t)?.actor; if ( a?.isPolymorphed ) await a.revertOriginalForm({ renderSheet: false }); return true;`;
const SHAPE = `const a = canvas.scene.tokens.get(args.t)?.actor;
  return { shaped: !!a?.isPolymorphed, actor: a?.id ?? null, bite: a?.items.get("${BITE}")?._source.system.range?.reach ?? null };`;
const LIST = `const b = [...foundry.applications.instances.values()].find(a => a.rendered && a.constructor.name === "CompendiumBrowser");
  if ( !b ) { [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector('button[data-action="pick1"]'))?.element.querySelector('button[data-action="pick0"]')?.click(); return false; }
  b.selected.add(args.form); await b.close(); return true;`;

export default {
  name: "Core#523: a form whose reach is missing in the compendium attacks from its printed reach (Wild Shape, Polymorph, dnd5e's transformation)",

  async run(ctx) {
    const stage = await openStage(ctx, { Victim: VICTIM, Caster: { uuid: MM("mmCommoner000000"), at: [5, 5], disposition: 1 },
      Ogre: { uuid: MM("mmOgre0000000000"), at: [20, 25], disposition: -1 } });
    if ( !stage ) return;
    const { gm, built } = stage;
    const until = async (name, test) => {
      let s = null;
      for ( let i = 0; i < 30; i++ ) { s = await gm(SHAPE, { t: built.tokens[name] }); if ( test(s) ) break; await pause(700); }
      return s;
    };
    const revert = name => gm(REVERT, { t: built.tokens[name] });
    ctx.restore(async () => { for ( const n of ["Druid", "Ogre"] ) if ( built.tokens[n] ) await revert(n); });

    // 1. Wild Shape.
    const druid = await gm(DRUID, { scene: built.scene });
    if ( !ctx.expect(!!druid?.item, "the druid is placed with Wild Shape") ) return;
    built.actors.Druid = druid.actor; built.tokens.Druid = druid.token;
    await stage.place("Ogre", [5, 30]);
    await ctx.use({ tokenId: druid.token, itemId: druid.item, activityType: "transform", consume: false,
      usageConfig: { transform: { profile: MODULE_ID }, [MODULE_ID]: { wildForm: MM("mmGiantConstrict") } } });
    let s = await until("Druid", x => x.shaped);
    ctx.log(`Wild Shape: ${JSON.stringify(s)}`);
    if ( ctx.expect(s.shaped, "1. the druid takes the form") ) await checkReach(ctx, stage, "Druid", BITE, 10);
    await revert("Druid");
    await until("Druid", x => !x.shaped);
    await stage.place("Druid", [5, 35]);

    // 2. Polymorph.
    const spell = await gm(`const d = game.items.fromCompendium(await fromUuid(args.u)); d.system.method = "atwill"; d.system.prepared = 1;
      return (await canvas.scene.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [d]))[0].id;`, { t: built.tokens.Caster, u: `${PHB}.spells.Item.phbsplPolymorph0` });
    await ctx.engine("rigD20", { face: 1, count: 1 });
    const using = ctx.use({ tokenId: built.tokens.Caster, itemId: spell, activityType: "save", targetTokenIds: [built.tokens.Ogre], consume: false });
    let picked = false;
    for ( let i = 0; (i < 40) && !picked; i++ ) { await pause(700); picked = await gm(LIST, { form: MM("mmPlesiosaurus00") }); }
    await using;
    ctx.expect(picked, "2. the list of forms opens after the failed save");
    s = await until("Ogre", x => x.shaped);
    ctx.log(`Polymorph: ${JSON.stringify(s)}`);
    if ( ctx.expect(s.shaped, "2. the ogre takes the form") ) await checkReach(ctx, stage, "Ogre", BITE, 10);
    await gm(`await canvas.scene.tokens.get(args.t).actor.endConcentration(); return true;`, { t: built.tokens.Caster });
    await pause(3000);
    // The true form of an unlinked creature is a new token.
    await gm(`const ids = canvas.scene.tokens.filter(t => t.name.startsWith("Ogre")).map(t => t.id); await canvas.scene.deleteEmbeddedDocuments("Token", ids); return true;`);
    delete built.tokens.Ogre;

    // 3. dnd5e's own transformation, and 4. the setting off.
    await gm(TRANSFORM, { t: druid.token, form: VENOMOUS });
    s = await until("Druid", x => x.shaped);
    ctx.log(`dnd5e's transformation: ${JSON.stringify(s)}`);
    if ( ctx.expect(s.shaped, "3. the druid is transformed by dnd5e") ) await checkReach(ctx, stage, "Druid", BITE, 10);
    await revert("Druid");
    await until("Druid", x => !x.shaped);
    const setting = await ctx.engine("setting", { key: "dataFixes" });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: setting.before }));
    await ctx.engine("setting", { key: "dataFixes", value: false });
    await gm(TRANSFORM, { t: druid.token, form: VENOMOUS });
    s = await until("Druid", x => x.shaped);
    ctx.expect(s.shaped && (s.bite === null), `4. setting off: the form's reach stays empty (${JSON.stringify(s)})`);
    await stage.done();
  }
};
