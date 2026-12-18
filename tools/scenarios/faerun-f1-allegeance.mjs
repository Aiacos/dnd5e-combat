/**
 * Heroes of Faerun F1, Rogue (Soulknife of the Three) — Dread Allegiance (`dread-allegiance`, premium module `dnd-heroes-faerun`
 * 2.1.1): choose one of three dead gods; each gives a Resistance (Bane psychic, Bhaal poison, Myrkul necrotic) and a cantrip cast with
 * Intelligence (Minor Illusion, Blade Ward, Chill Touch); at the end of a Long Rest the choice may change. « Arène de test », the Roublard.
 * The activity is used as dnd5e's rest-card button does (`activity.use`, the profile in the usage, subsequent actions on).
 *  - data: the three Resistance effects are enabled on the item (dataFixes: they were disabled, so their copy never applied);
 *    before any choice no cantrip is in the spellbook and the Roublard resists nothing;
 *  - Bane: one rider activity and one Resistance effect, tied to the Bane profile; Minor Illusion shown, cast with Intelligence;
 *    Blade Ward and Chill Touch not shown; 10 psychic damage costs 5 Hit Points, 10 necrotic and 10 poison cost 10 (the opposites);
 *  - Bane again: still ONE copy of each (it used to double);
 *  - Myrkul: the Bane riders are gone (no Minor Illusion, psychic no longer resisted), Chill Touch shown, necrotic resisted;
 *  - Bhaal: Blade Ward shown, poison resisted, necrotic no longer;
 *  - the choice through the real usage dialog (no profile in the usage config): the window offers the three profiles, Bane picked in it and
 *    validated, with the same result as above (and the previous god's benefits gone);
 *  - a Long Rest without a click keeps the choice (the profile stays, the cantrip and the Resistance stay);
 *  - the rest card offers the Choose Allegiance button.
 * Restores: the lent item, Hit Points, the dataFixes setting.
 */
import { lend, openDialogs } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = "Compendium.dnd-heroes-faerun.options.Item.hofSotDreadAlleg";
const PROFILES = { bane: "roN3RVGI0Y9HPBX9", bhaal: "SW8oTdu4AU639nSU", myrkul: "a7XiJsIyYTkdF259" };
const SPELLS = { bane: "minor-illusion", bhaal: "blade-ward", myrkul: "chill-touch" };
const RESISTS = { bane: "psychic", bhaal: "poison", myrkul: "necrotic" };
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** In the GM client: the item's state, read once the profile has been switched. */
const READ = `
  const actor = canvas.tokens.get(args.t)?.actor;
  const item = actor?.items.get(args.i);
  if ( !item ) return null;
  const profiles = new Set(item.system.activities.find(a => a.type === "enchant").effects.map(e => e._id));
  const spells = actor.items.filter(s => s.type === "spell" && s.flags?.dnd5e?.cachedFor).map(s => ({ id: s.system.identifier,
    shown: !!s.system.linkedActivity?.displayInSpellbook, ability: s.system.linkedActivity?.spell?.ability ?? null }));
  return {
    resistanceDisabled: ["9r6LpubOo34JQvlP", "gpJcAeXbV5HwFfzu", "yVT0Gga2LnQAGJLc"].map(id => item.effects.get(id)?._source.disabled),
    profileFlags: item.effects.filter(e => profiles.has(e.id)).map(e => ({ id: e.id, chosen: !!e.getFlag("dnd5e", "enchantmentProfile") })),
    riderActivities: item.system.activities.filter(a => profiles.has(a.flags?.dnd5e?.dependentOn)).map(a => ({ name: a.name, on: a.flags.dnd5e.dependentOn })),
    riderEffects: item.effects.filter(e => profiles.has(e.flags?.dnd5e?.dependentOn)).map(e => ({ name: e.name, on: e.flags.dnd5e.dependentOn, disabled: e._source.disabled })),
    spells, dr: [...actor.system.traits.dr.value]
  };`;

export default {
  name: "faerun F1 — Allégeance terrible (Rejeton des Trois) : le choix du dieu, sa Résistance, son tour de magie, le changement, le Repos long",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Roublard") ) { ctx.log("Roublard requis : non applicable"); return; }
    const present = (await ctx.call("run-script", { code: `return !!game.packs.get("dnd-heroes-faerun.options");` }))?.result;
    if ( !present ) { ctx.log("dnd-heroes-faerun absent : non applicable"); return; }
    const rogue = await ctx.token("Roublard");
    const home = { pos: await ctx.position(rogue), hp: await ctx.hp(rogue) };
    const { before: fixes0 } = await ctx.engine("setting", { key: "dataFixes", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes0 }));
    ctx.restore(() => ctx.setHp(rogue, home.hp));
    const run = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;

    const itemId = (await lend(ctx, rogue, HOF)).itemId;
    const activityId = await run(`return canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.find(a => a.type === "enchant").id;`, { t: rogue.id, i: itemId });
    // The creation fixes are written by the active GM a moment after the item exists: read once they are there.
    let r = null;
    for ( let i = 0; i < 20; i++ ) { r = await run(READ, { t: rogue.id, i: itemId }); if ( r?.resistanceDisabled.every(d => d === false) ) break; await pause(500); }
    const state = () => run(READ, { t: rogue.id, i: itemId });
    /** The usage of the button on the rest card: the profile is passed, the engine's own prompts are not wanted. */
    const choose = async god => {
      const used = await run(`const act = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a);
        const r = await act.use({ enchantmentProfile: args.p, "${MODULE_ID}": { confirmed: true, autoReact: "none" } }, { configure: false }, {}); return !!r;`,
      { t: rogue.id, i: itemId, a: activityId, p: PROFILES[god] });
      await pause(3500);
      const s = await state();
      return { used, s };
    };
    /** The Hit Points an amount of damage of one type costs the Roublard (his Hit Points back afterwards). */
    const costOf = async type => run(`const a = canvas.tokens.get(args.t).actor; const max = a.system.attributes.hp.max;
      await a.update({ "system.attributes.hp.value": max, "system.attributes.hp.temp": 0 });
      await a.applyDamage([{ value: 10, type: args.type }]);
      const lost = max - a.system.attributes.hp.value;
      await a.update({ "system.attributes.hp.value": max }); return lost;`, { t: rogue.id, type });
    /** The usage as a player clicks it: dnd5e's own dialog, the profile picked in the window, the window validated. */
    const chooseInDialog = async god => {
      const known = await openDialogs(ctx);
      await run(`const act = canvas.tokens.get(args.t).actor.items.get(args.i).system.activities.get(args.a);
        window.__dreadUse = act.use({ "${MODULE_ID}": { confirmed: true, autoReact: "none" } }, { configure: true }, {}); return true;`,
      { t: rogue.id, i: itemId, a: activityId });
      let field = null;
      let answered = false;
      for ( let i = 0; (i < 20) && !answered; i++ ) {
        const { windows = [] } = await ctx.call("list-dialogs", { details: true, dialogsOnly: false, waitMs: 700 }).catch(() => ({}));
        for ( const w of windows.filter(x => !known.includes(x.id)) ) {
          field = (w.fields ?? []).find(f => f.name === "enchantmentProfile");
          if ( !field ) continue;
          await ctx.call("answer-dialog", { id: w.id, fields: { enchantmentProfile: PROFILES[god] }, button: "use" });
          answered = true;
        }
      }
      await pause(3500);
      return { field, answered, s: await state() };
    };
    const shownSpells = s => s.spells.filter(x => x.shown).map(x => x.id).sort();
    const lostBy = async god => {
      const out = {};
      for ( const type of ["psychic", "poison", "necrotic"] ) out[type] = await costOf(type);
      ctx.log(`${god}: damage cost ${JSON.stringify(out)}`);
      return out;
    };

    // --- Before any choice -------------------------------------------------------------------------------------------------------
    ctx.expect(r?.resistanceDisabled.every(d => d === false), `data : les trois effets de Résistance de l'objet sont activés (${JSON.stringify(r?.resistanceDisabled)})`);
    ctx.expect(shownSpells(r).length === 0, `avant tout choix : aucun tour de magie dans le grimoire (${JSON.stringify(shownSpells(r))})`);
    ctx.expect(r.dr.length === 0, `avant tout choix : aucune résistance (${JSON.stringify(r.dr)})`);

    // --- Bane --------------------------------------------------------------------------------------------------------------------
    const bane = await choose("bane");
    ctx.expect(bane.used, "Bane : l'activité s'utilise");
    ctx.expect(bane.s.profileFlags.find(p => p.id === PROFILES.bane)?.chosen === true, "Bane : le profil est celui qui est choisi");
    ctx.expect(bane.s.riderActivities.length === 1 && bane.s.riderActivities[0].on === PROFILES.bane, `Bane : une activité de lancer, rattachée à son profil (${JSON.stringify(bane.s.riderActivities)})`);
    ctx.expect(bane.s.riderEffects.length === 1 && bane.s.riderEffects[0].disabled === false, `Bane : un effet de Résistance, activé (${JSON.stringify(bane.s.riderEffects)})`);
    ctx.expect(JSON.stringify(shownSpells(bane.s)) === JSON.stringify([SPELLS.bane]), `Bane : Illusion mineure seule dans le grimoire (${JSON.stringify(shownSpells(bane.s))})`);
    ctx.expect(bane.s.spells.find(x => x.shown)?.ability === "int", `Bane : le tour de magie se lance avec l'Intelligence (${bane.s.spells.find(x => x.shown)?.ability})`);
    ctx.expect(JSON.stringify(bane.s.dr) === JSON.stringify(["psychic"]), `Bane : la seule résistance est psychique (${JSON.stringify(bane.s.dr)})`);
    const baneCost = await lostBy("bane");
    ctx.expect(baneCost.psychic === 5 && baneCost.poison === 10 && baneCost.necrotic === 10, "Bane : 10 psychiques coûtent 5 PV ; poison et nécrotique, 10 (les contraires)");

    // --- Bane again --------------------------------------------------------------------------------------------------------------
    const again = await choose("bane");
    ctx.expect(again.s.riderActivities.length === 1 && again.s.riderEffects.length === 1, `Bane choisi de nouveau : une seule copie de chaque (${again.s.riderActivities.length} / ${again.s.riderEffects.length})`);
    ctx.expect(again.s.spells.filter(x => x.id === SPELLS.bane && x.shown).length === 1, "Bane choisi de nouveau : un seul Illusion mineure dans le grimoire");

    // --- Myrkul ------------------------------------------------------------------------------------------------------------------
    const myrkul = await choose("myrkul");
    ctx.expect(myrkul.s.riderActivities.length === 1 && myrkul.s.riderActivities[0].on === PROFILES.myrkul, `Myrkul : les activités de Bane sont parties, celle de Myrkul est là (${JSON.stringify(myrkul.s.riderActivities)})`);
    ctx.expect(myrkul.s.riderEffects.length === 1 && myrkul.s.riderEffects[0].on === PROFILES.myrkul, `Myrkul : la Résistance de Bane est partie, celle de Myrkul est là (${JSON.stringify(myrkul.s.riderEffects)})`);
    ctx.expect(JSON.stringify(shownSpells(myrkul.s)) === JSON.stringify([SPELLS.myrkul]), `Myrkul : Contact glacial seul dans le grimoire (${JSON.stringify(shownSpells(myrkul.s))})`);
    ctx.expect(JSON.stringify(myrkul.s.dr) === JSON.stringify(["necrotic"]), `Myrkul : la seule résistance est nécrotique (${JSON.stringify(myrkul.s.dr)})`);
    const myrkulCost = await lostBy("myrkul");
    ctx.expect(myrkulCost.necrotic === 5 && myrkulCost.psychic === 10 && myrkulCost.poison === 10, "Myrkul : 10 nécrotiques coûtent 5 PV ; l'ancien psychique, plus rien (10)");

    // --- Bhaal -------------------------------------------------------------------------------------------------------------------
    const bhaal = await choose("bhaal");
    ctx.expect(JSON.stringify(shownSpells(bhaal.s)) === JSON.stringify([SPELLS.bhaal]), `Bhaal : Protection contre les lames seule dans le grimoire (${JSON.stringify(shownSpells(bhaal.s))})`);
    ctx.expect(JSON.stringify(bhaal.s.dr) === JSON.stringify([RESISTS.bhaal]), `Bhaal : la seule résistance est le poison (${JSON.stringify(bhaal.s.dr)})`);
    const bhaalCost = await lostBy("bhaal");
    ctx.expect(bhaalCost.poison === 5 && bhaalCost.necrotic === 10 && bhaalCost.psychic === 10, "Bhaal : 10 poison coûtent 5 PV ; l'ancien nécrotique, plus rien");

    // --- The choice through the real dialog ----------------------------------------------------------------------------------------
    const viaDialog = await chooseInDialog("bane");
    const offered = (viaDialog.field?.options ?? []).map(o => o.value).sort();
    ctx.expect(viaDialog.answered, "the usage dialog opens and is answered");
    ctx.expect(JSON.stringify(offered) === JSON.stringify(Object.values(PROFILES).sort()), `the window offers the three profiles (${JSON.stringify(offered)})`);
    ctx.expect(viaDialog.s.profileFlags.find(p => p.id === PROFILES.bane)?.chosen === true, "dialog: the profile picked in the window is the chosen one");
    ctx.expect(viaDialog.s.riderActivities.length === 1 && viaDialog.s.riderActivities[0].on === PROFILES.bane && viaDialog.s.riderEffects.length === 1,
      `dialog: one rider activity and one Resistance effect, tied to Bane (${JSON.stringify(viaDialog.s.riderActivities)})`);
    ctx.expect(JSON.stringify(shownSpells(viaDialog.s)) === JSON.stringify([SPELLS.bane]) && JSON.stringify(viaDialog.s.dr) === JSON.stringify(["psychic"]),
      `dialog: Minor Illusion alone, psychic the only Resistance, Bhaal's gone (${JSON.stringify(shownSpells(viaDialog.s))} ${JSON.stringify(viaDialog.s.dr)})`);
    await choose("bhaal");

    // --- Long Rest without a click ------------------------------------------------------------------------------------------------
    const since = await ctx.lastMessageId();
    await run(`await canvas.tokens.get(args.t).actor.longRest({ dialog: false, chat: true, newDay: true });`, { t: rogue.id });
    await pause(3000);
    const rested = await state();
    ctx.expect(rested.profileFlags.find(p => p.id === PROFILES.bhaal)?.chosen === true, "Repos long sans clic : le profil choisi reste");
    ctx.expect(JSON.stringify(shownSpells(rested)) === JSON.stringify([SPELLS.bhaal]) && JSON.stringify(rested.dr) === JSON.stringify([RESISTS.bhaal]),
      `Repos long sans clic : le tour de magie et la Résistance restent (${JSON.stringify(shownSpells(rested))} ${JSON.stringify(rested.dr)})`);
    const restCard = (await ctx.messagesSince(since)).find(m => m.type === "rest");
    const button = await run(`const m = game.messages.get(args.id); return m ? [...(m.system?.activations ?? [])] : null;`, { id: restCard?.id });
    ctx.expect(Array.isArray(button) && button.some(u => u.includes(activityId)), `la carte du Repos long propose le bouton « Choose Allegiance » (${JSON.stringify(button)})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `aucune erreur dans la console du MJ${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
