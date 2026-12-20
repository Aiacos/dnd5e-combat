/**
 * Heroes of Faerûn, lot F0 (content/heroes-of-faerun.mjs): the value-only data fixes and the one `effectWhile`, on the module's own
 * items (`dnd-heroes-faerun` 2.1.1, pack `options`), played on the bench.
 *  - A character created with the ten items (dataFixes on): the active GM fixes them at creation. Read back: Mooncloak's effect link,
 *    Moon's Inspiration's dead link gone, Thunder Sphere resisting thunder, Energy Blast / Holy Star / Venomous Bite ranged (and the
 *    spell classification), Holy Star's two damage types, Silver Lance's choice, the seven Disadvantage modes of Fairy Trickster and
 *    Harper Teamwork, Purple Dragon Commandant's ally target.
 *  - The opposite: a second character whose items carry hand-set values (a force Thunder Sphere, a melee Energy Blast, a fire Holy
 *    Star, a melee Bite, one roll mode at 0, an enemy target, another link on Mooncloak): those stay.
 *  - Existing sheets: a third character made with dataFixes off keeps the faulty data; the world diagnostic lists it, repairs it
 *    (under its before/after guard: no item and no effect lost), and finds nothing left.
 *  - Genie's Splendor on a character (Dex +2, Cha +3): unarmored 15; with a Shield 17 (the rule allows it); in light armor 13 (15 with
 *    the Shield) and in heavy armor 18 (20 with the Shield), the custom Armor Class off each time, back to 15 when the armor comes off.
 *    dnd5e keeps the best formula, so only light armor shows the defect: the same feat without the engine's rule (another
 *    identifier) in leather gives 15.
 *  - Mooncloak cast (Arena of spells): dnd5e offers the Moonlight effect from the pack; applied as the chat card does, it lands once.
 *  - Silver Lance cast over a line holding an ally and two foes: the creatures-of-your-choice question opens; the spared ally is
 *    left out, the ally ticked is hit.
 * Restores: characters created, the settings, positions, hit points, the lent items and effects.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const HOF = id => `Compendium.dnd-heroes-faerun.options.Item.${id}`;
const IDS = {
  mooncloak: "hofAlustrielsMoo", "moons-inspiration": "hofComMoonsInspi", "effulgent-spheres": "hofElminstersEff",
  "holy-star-of-mystra": "hofHolyStarofMys", "sylunes-viper": "hofSylunesViper0", "silver-lance": "hofLaeralsSilver",
  "fairy-trickster": "hofFairyTrickste", "harper-teamwork": "hofHarperTeamwor", "purple-dragon-commandant": "hofPurpleDragonC",
  "genies-splendor": "hofOngGeniesSple"
};
const TEN = Object.keys(IDS);
const MOONLIGHT = "Compendium.dnd-heroes-faerun.effects.ActiveEffect.hofeffMoonlight0";
const SAVE_KEYS = [...["str", "dex", "con", "int", "wis", "cha"].map(a => `system.abilities.${a}.save.roll.mode`), "system.attributes.death.roll.mode"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Values set by hand before creation: the fixes must leave them. */
const HAND = {
  mooncloak: [["system.activities.ZUsvcO7aXBD8Z9xs.effects", [{ _id: "hofEffMoonlight0", uuid: "Compendium.dnd-heroes-faerun.effects.ActiveEffect.hofHandMade00000", level: {} }]]],
  "effulgent-spheres": [["effect:R2rdmvqYSGl1cHhD:system.changes.0.value", "force"], ["system.activities.waTx1EQN0rVbAgQs.attack.type.value", "melee"]],
  "holy-star-of-mystra": [["system.activities.y2TqbGhkeDe8oiei.damage.parts.0.types", ["fire"]]],
  "sylunes-viper": [["system.activities.f1nWOZVSG7Tv13yz.attack.type.value", "melee"]],
  "fairy-trickster": [["effect:qcGxA9i7QOy0g0Ak:system.changes.2.value", 0]],
  "purple-dragon-commandant": [["system.activities.oyIadFvvvNunWpZg.target.affects.type", "enemy"]]
};

/** In the GM client: an actor's items read from their source, by identifier. */
const READ = `
  const actor = game.actors.get(args.a);
  if ( !actor ) return null;
  const out = {};
  for ( const item of actor.items ) {
    const s = item._source.system;
    const acts = Object.fromEntries(Object.entries(s.activities ?? {}).map(([k, a]) => [k, { attack: a.attack?.type ?? null, parts: (a.damage?.parts ?? []).map(p => [...(p.types ?? [])]),
      target: a.target?.affects?.type ?? null, effects: (a.effects ?? []).map(e => ({ id: e._id, uuid: e.uuid ?? null })) }]));
    const prepared = Object.fromEntries([...item.system.activities ?? []].map(a => [a.id, { type: a.attack?.type?.value ?? null, classification: a.attack?.type?.classification ?? null }]));
    out[item.system.identifier] = { acts, prepared, choice: s.target?.affects?.choice ?? null, effects: item._source.effects.length,
      eff: Object.fromEntries(item._source.effects.map(e => [e._id, { disabled: e.disabled, changes: (e.system?.changes ?? []).map(c => [c.key, c.value]) }])) };
  }
  return out;`;

export default {
  name: "faerun-f0 — Heroes of Faerûn lot F0: data fixes read back, hand-set values kept, diagnostic, Genie's Splendor, Mooncloak, Silver Lance",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 60000 });
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const present = await script(`return !!game.packs.get("dnd-heroes-faerun.options") && !!game.packs.get("dnd-heroes-faerun.effects");`);
    if ( !present ) { ctx.log("dnd-heroes-faerun missing: not applicable"); return; }
    const actors = [];
    ctx.restore(() => api("diagnosticForget", { uuids: [], dropPack: false, actors }));
    ctx.restore(() => script(`for ( const id of args.ids ) await game.actors.get(id)?.delete(); return true;`, { ids: actors }));
    const setting = await api("setting", { key: "dataFixes" });
    ctx.restore(() => api("setting", { key: "dataFixes", value: setting.before }));
    await api("setting", { key: "dataFixes", value: true });

    /** A character carrying the ten items (minus `skip`), with hand-set values when asked; its id. */
    const make = async (name, { hand=false, skip=[], system={} }={}) => {
      const id = await script(`
        const items = [];
        for ( const uuid of args.uuids ) { const doc = await fromUuid(uuid); if ( doc ) items.push(game.items.fromCompendium(doc, { keepId: false })); }
        if ( args.hand ) for ( const data of items ) for ( const [path, value] of (args.hand[data.system.identifier] ?? []) ) {
          const m = path.match(/^effect:(\\w+):(.*)$/);
          if ( m ) foundry.utils.setProperty(data.effects.find(e => e._id === m[1]), m[2], value); else foundry.utils.setProperty(data, path, value);
        }
        const actor = await Actor.implementation.create({ name: args.name, type: "character", items, system: args.system,
          flags: { "${MODULE_ID}": { scenario: "faerun-f0-donnees" } } });
        return actor?.id ?? null;`, { uuids: TEN.filter(i => !skip.includes(i)).map(i => HOF(IDS[i])), name, hand: hand ? HAND : null, system });
      if ( id ) actors.push(id);
      return id;
    };
    const read = id => script(READ, { a: id });
    /**
     * The fixes of a sheet are written one item after the other (the creation hook is not awaited by whoever creates the actor), the
     * last ones about 100 ms after the first: a value that is already right in the premium data (Purple Dragon Commandant's Strength
     * twin targets an ally from the start) cannot tell that they are over. The signal is the Core's own plan: the sheet is settled when
     * the world diagnostic has nothing left to fix on it (what the fixes leave on purpose, a hand-set value, is not in the plan).
     */
    const pending = async id => ((await api("diagnosticScan", { checks: ["data-fixes"] }))["data-fixes"] ?? []).filter(t => t.root?.uuid === `Actor.${id}`).length;
    const settled = async (id, test) => {
      let r = null;
      for ( let i = 0; i < 40; i++ ) {
        r = await read(id);
        if ( r && test(r) && ((await pending(id)) === 0) ) { r = await read(id); break; }
        await pause(500);
      }
      return r;
    };
    const fixedNow = r => r["silver-lance"]?.choice === true && r["purple-dragon-commandant"] && Object.values(r["purple-dragon-commandant"].acts).some(a => a.target === "ally") ;

    /** The ten items' checks; `label` prefixes them. */
    const checkFixed = (r, label) => {
      const a = (id, act) => r[id]?.acts?.[act];
      const link = a("mooncloak", "ZUsvcO7aXBD8Z9xs")?.effects?.[0];
      ctx.expect(link?.uuid === MOONLIGHT, `${label} Mooncloak: effect linked to the module's Moonlight (${JSON.stringify(link)})`);
      ctx.expect((a("moons-inspiration", "r5uxsrRfriTV142Q")?.effects ?? []).length === 0, `${label} Moon's Inspiration: no link to the missing effect`);
      const thunder = r["effulgent-spheres"]?.eff?.R2rdmvqYSGl1cHhD?.changes;
      ctx.expect(JSON.stringify(thunder) === JSON.stringify([["system.traits.dr.value", "thunder"]]), `${label} Thunder Sphere: Resistance to thunder (${JSON.stringify(thunder)})`);
      for ( const [id, act, name] of [["effulgent-spheres", "waTx1EQN0rVbAgQs", "Energy Blast"], ["holy-star-of-mystra", "y2TqbGhkeDe8oiei", "Holy Star"],
        ["sylunes-viper", "f1nWOZVSG7Tv13yz", "Venomous Bite"]] ) {
        ctx.expect(a(id, act)?.attack?.value === "ranged", `${label} ${name}: ranged (source ${JSON.stringify(a(id, act)?.attack)})`);
        const p = r[id]?.prepared?.[act];
        ctx.expect((p?.type === "ranged") && (p?.classification === "spell"), `${label} ${name}: prepared as a ranged spell attack (${JSON.stringify(p)})`);
      }
      ctx.expect(JSON.stringify(a("holy-star-of-mystra", "y2TqbGhkeDe8oiei")?.parts) === '[["force","radiant"]]', `${label} Holy Star: Force or Radiant (${JSON.stringify(a("holy-star-of-mystra", "y2TqbGhkeDe8oiei")?.parts)})`);
      ctx.expect(r["silver-lance"]?.choice === true, `${label} Silver Lance: creatures of the caster's choice`);
      for ( const [id, effect] of [["fairy-trickster", "qcGxA9i7QOy0g0Ak"], ["harper-teamwork", "BaE0kAZ4BsdIqdx6"]] ) {
        const changes = r[id]?.eff?.[effect]?.changes ?? [];
        ctx.expect(changes.length === 7 && changes.every(([k, v], i) => (k === SAVE_KEYS[i]) && (Number(v) === -1)), `${label} ${id}: seven Disadvantage modes (${JSON.stringify(changes.map(c => c[1]))})`);
      }
      ctx.expect(a("purple-dragon-commandant", "oyIadFvvvNunWpZg")?.target === "ally", `${label} Purple Dragon Commandant: Dexterity version targets an ally`);
    };

    // --- Creation, dataFixes on ---------------------------------------------------------------------------------------------------
    const fixedId = await make("F0 fixed");
    if ( !ctx.expect(!!fixedId, "character created with the ten items") ) return;
    const fixed = await settled(fixedId, fixedNow);
    ctx.log(`items read: ${Object.keys(fixed ?? {}).join(", ")}`);
    ctx.expect(TEN.every(i => !!fixed?.[i]), "the ten items are on the sheet");
    checkFixed(fixed ?? {}, "created:");

    // --- The opposite: hand-set values stay ---------------------------------------------------------------------------------------
    const handId = await make("F0 by hand", { hand: true });
    const hand = await settled(handId, fixedNow);
    const h = (id, act) => hand?.[id]?.acts?.[act];
    ctx.expect(!!fixedNow(hand ?? {}), "by hand: the untouched items were fixed in the same pass (the fixes did run)");
    ctx.expect(h("mooncloak", "ZUsvcO7aXBD8Z9xs")?.effects?.[0]?.uuid?.endsWith("hofHandMade00000"), "by hand: Mooncloak's link left alone");
    ctx.expect(JSON.stringify(hand?.["effulgent-spheres"]?.eff?.R2rdmvqYSGl1cHhD?.changes) === '[["system.traits.dr.value","force"]]', "by hand: Thunder Sphere left at force");
    ctx.expect(h("effulgent-spheres", "waTx1EQN0rVbAgQs")?.attack?.value === "melee", "by hand: Energy Blast left at melee");
    ctx.expect(JSON.stringify(h("holy-star-of-mystra", "y2TqbGhkeDe8oiei")?.parts) === '[["fire"]]', "by hand: Holy Star damage types left");
    ctx.expect(h("sylunes-viper", "f1nWOZVSG7Tv13yz")?.attack?.value === "melee", "by hand: Venomous Bite left at melee");
    ctx.expect(JSON.stringify(hand?.["fairy-trickster"]?.eff?.qcGxA9i7QOy0g0Ak?.changes?.map(c => Number(c[1]))) === "[1,1,0,1,1,1,1]", "by hand: Fairy Trickster's modes left as they were");
    ctx.expect(h("purple-dragon-commandant", "oyIadFvvvNunWpZg")?.target === "enemy", "by hand: Purple Dragon Commandant's target left");

    // --- Existing sheets: dataFixes off at creation, then the world diagnostic -----------------------------------------------------
    await api("setting", { key: "dataFixes", value: false });
    const rawId = await make("F0 unfixed");
    await pause(2500);
    await api("setting", { key: "dataFixes", value: true });
    const raw = await read(rawId);
    ctx.expect(raw?.["silver-lance"]?.choice === false && raw?.["sylunes-viper"]?.acts?.f1nWOZVSG7Tv13yz?.attack?.value === "", "setting off at creation: the data stays faulty");
    const before = Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k, [Object.keys(v.acts).length, v.effects]]));
    const scan = await api("diagnosticScan", { checks: ["data-fixes"] });
    const mine = (scan["data-fixes"] ?? []).filter(t => t.root?.uuid === `Actor.${rawId}`);
    ctx.log(`diagnostic "premium data": ${mine.map(t => t.text).join(" | ")}`);
    ctx.expect(mine.length >= 9, `the diagnostic lists the items to fix (${mine.length}, nine carry a value fix)`);
    const repaired = await api("diagnosticRepair", { checks: ["data-fixes"], roots: [`Actor.${rawId}`] });
    const backup = repaired?.backup?.uuid ?? repaired?.backup ?? null;
    if ( typeof backup === "string" ) ctx.restore(() => api("diagnosticForget", { uuids: [backup], dropPack: true, actors: [] }));
    ctx.log(`repair: ${JSON.stringify({ backup, ok: (repaired?.results ?? []).filter(r => r.ok).length, ko: (repaired?.results ?? []).filter(r => !r.ok).map(r => r.line) })}`);
    await pause(1500);
    const repairedRead = await read(rawId);
    checkFixed(repairedRead ?? {}, "diagnostic:");
    const after = Object.fromEntries(Object.entries(repairedRead ?? {}).map(([k, v]) => [k, [Object.keys(v.acts).length, v.effects]]));
    // Fairy Trickster's repair also creates its Faerie Trod Trotter effect (lot F8 B2): one effect more, nothing lost.
    const expected = JSON.parse(JSON.stringify(before));
    if ( expected["fairy-trickster"] ) expected["fairy-trickster"][1] += 1;
    ctx.expect(JSON.stringify(after) === JSON.stringify(expected), `repair: no item, activity or effect lost (${JSON.stringify(expected) === JSON.stringify(after) ? "same counts" : "counts differ"})`);
    const again = await api("diagnosticScan", { checks: ["data-fixes"] });
    ctx.expect(!(again["data-fixes"] ?? []).some(t => t.root?.uuid === `Actor.${rawId}`), "after the repair: nothing left to fix");

    // --- Genie's Splendor: Armor Class unarmored, with a Shield, in light armor ---------------------------------------------------
    const splendor = await script(`
      const doc = await fromUuid(args.uuid);
      const own = game.items.fromCompendium(doc, { keepId: false });
      const twin = game.items.fromCompendium(doc, { keepId: false });
      twin.name = "Genie's Splendor (no rule)"; twin.system.identifier = "genies-splendor-no-rule"; twin._stats = {};
      const actor = await Actor.implementation.create({ name: "F0 Genie", type: "character", items: [own],
        system: { abilities: { dex: { value: 14 }, cha: { value: 16 } }, traits: { armorProf: { value: ["lgt", "med", "hvy", "shl"] } } }, flags: { "${MODULE_ID}": { scenario: "faerun-f0-donnees" } } });
      const control = await Actor.implementation.create({ name: "F0 Genie (no rule)", type: "character", items: [twin],
        system: { abilities: { dex: { value: 14 }, cha: { value: 16 } }, traits: { armorProf: { value: ["lgt", "med", "hvy", "shl"] } } }, flags: { "${MODULE_ID}": { scenario: "faerun-f0-donnees" } } });
      return { actor: actor.id, control: control.id };`, { uuid: HOF(IDS["genies-splendor"]) });
    actors.push(splendor.actor, splendor.control);
    const ac = async id => script(`const a = game.actors.get(args.id); const e = a.effects.contents.concat(a.items.contents.flatMap(i => i.effects.contents)).find(e => /Splendor/.test(e.name));
      const ac = a.system.attributes.ac;
      return { ac: ac.value, calc: ac.calc, disabled: e?.disabled ?? null, untrained: a.effects.some(x => x.getFlag("dnd5e-combat", "untrainedShield")), base: ac.base, shield: ac.shield, armor: ac.armor, gear: a.items.filter(i => i.type === "equipment").map(i => i.name + ":" + i.system.equipped) };`, { id });
    const gear = (id, data) => script(`const a = game.actors.get(args.id); return (await a.createEmbeddedDocuments("Item", [args.data]))[0].id;`, { id, data });
    const unequip = (id, itemId) => script(`await game.actors.get(args.id).items.get(args.item)?.update({ "system.equipped": false }); return true;`, { id, item: itemId });
    // A reading counts once it is stable: the same after a pause longer than the Core's armor-training sync (200 ms), so a shield
    // penalty that is about to land cannot be missed. Every accepted reading also shows no untrained-shield effect.
    const wait = async (id, test) => {
      let r = null;
      for ( let i = 0; i < 20; i++ ) {
        r = await ac(id);
        if ( test(r) ) {
          await pause(700);
          const again = await ac(id);
          if ( test(again) && (again.ac === r.ac) && (again.disabled === r.disabled) && (again.untrained === r.untrained) ) { r = again; break; }
          r = again;
        } else await pause(400);
      }
      ctx.expect(!r.untrained, `no untrained-shield effect on the character (AC ${r.ac})`);
      return r;
    };

    let r = await wait(splendor.actor, x => x.ac === 15);
    ctx.expect(r.ac === 15, `Genie's Splendor unarmored: AC 15 = 10 + Dex 2 + Cha 3 (got ${r.ac})`);
    const shield = await gear(splendor.actor, { name: "F0 Shield", type: "equipment", system: { type: { value: "shield" }, armor: { value: 2 }, equipped: true } });
    r = await wait(splendor.actor, x => x.ac === 17);
    ctx.expect(r.ac === 17 && r.disabled === false, `with a Shield: the benefit stays, AC 17 (got ${r.ac}, effect disabled: ${r.disabled})`);
    const leather = await gear(splendor.actor, { name: "F0 Leather", type: "equipment", system: { type: { value: "light" }, armor: { value: 11 }, equipped: true } });
    r = await wait(splendor.actor, x => (x.disabled === true) && (x.ac === 15));
    ctx.expect(r.disabled === true && r.ac === 15, `in light armor with the Shield: the custom AC is off, AC 15 = leather 11 + Dex 2 + Shield 2 (got ${r.ac}, disabled ${r.disabled}; ${JSON.stringify(r)})`);
    await unequip(splendor.actor, shield);
    r = await wait(splendor.actor, x => (x.disabled === true) && (x.ac === 13));
    ctx.expect(r.ac === 13 && r.disabled === true, `in light armor alone: AC 13, not the custom 15 (got ${r.ac})`);
    await unequip(splendor.actor, leather);
    r = await wait(splendor.actor, x => x.ac === 15);
    ctx.expect(r.ac === 15 && r.disabled === false, `armor off again: back to AC 15 (got ${r.ac}, disabled ${r.disabled})`);
    const plate = await gear(splendor.actor, { name: "F0 Plate", type: "equipment", system: { type: { value: "heavy" }, armor: { value: 18, dex: 0 }, equipped: true } });
    r = await wait(splendor.actor, x => (x.disabled === true) && (x.ac === 18));
    ctx.expect(r.ac === 18 && r.disabled === true, `in heavy armor: the custom AC is off, AC 18 (got ${r.ac}, disabled ${r.disabled})`);
    await script(`await game.actors.get(args.id).items.get(args.item).update({ "system.equipped": true }); return true;`, { id: splendor.actor, item: shield });
    r = await wait(splendor.actor, x => (x.disabled === true) && (x.ac === 20));
    ctx.expect(r.ac === 20 && r.disabled === true, `in heavy armor with the Shield: AC 20, effect off (got ${r.ac}, disabled ${r.disabled})`);
    await unequip(splendor.actor, shield);
    await unequip(splendor.actor, plate);
    r = await wait(splendor.actor, x => (x.disabled === false) && (x.ac === 15));
    ctx.expect(r.ac === 15 && r.disabled === false, `heavy armor and Shield off: back to AC 15, effect on (got ${r.ac}, disabled ${r.disabled})`);

    await gear(splendor.control, { name: "F0 Leather", type: "equipment", system: { type: { value: "light" }, armor: { value: 11 }, equipped: true } });
    await pause(2000);
    r = await wait(splendor.control, () => true);
    ctx.log(`same feat without the engine rule, in leather: AC ${r.ac} (calc ${r.calc})`);
    ctx.expect(r.ac === 15, `the contrary: without the rule the custom AC (15) wins over the leather 13 (got ${r.ac})`);

    // --- Arena of spells: Mooncloak, Silver Lance ----------------------------------------------------------------------------------
    const { tokens } = await ctx.scene();
    const need = ["Lanceur", "Allié", "Cible", "Cible voisine"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} required: casts not played`); return; }
    const caster = await ctx.token("Lanceur");
    const ally = await ctx.token("Allié");
    const foe = await ctx.token("Cible");
    const foe2 = await ctx.token("Cible voisine");
    const grid = await ctx.gridSize();
    const home = await ctx.position(ally);
    ctx.restore(() => ctx.call("move-token", { tokenId: ally.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
    for ( const t of [ally, foe, foe2] ) { const hp = await ctx.hp(t); ctx.restore(() => ctx.setHp(t, hp)); }
    const zc = await api("setting", { key: "zoneChoice", value: "mixed" });
    ctx.restore(() => api("setting", { key: "zoneChoice", value: zc?.before ?? "never" }));

    // Mooncloak: the effect lands on the caster.
    await ctx.ensureItem(caster, HOF(IDS.mooncloak), { system: { method: "atwill" } });
    await pause(2500);
    ctx.restore(() => ctx.removeEffectsFrom(caster, "mooncloak").catch(() => {}));
    const cloak = await ctx.use({ tokenId: caster.id, identifier: "mooncloak", activityId: "ZUsvcO7aXBD8Z9xs", targetTokenIds: [caster.id], consume: false })
      .catch(err => ({ used: false, reason: err.message }));
    ctx.expect(!!cloak?.used, `Mooncloak cast (${cloak?.reason ?? "ok"})`);
    // What dnd5e sees now: the activity offers the effect, resolved from the module's `effects` pack (before the fix: nothing).
    const seen = await script(`const item = canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === "mooncloak");
      const act = item.system.activities.get("ZUsvcO7aXBD8Z9xs");
      const direct = await Promise.all(act.effects.map(async e => { const x = await e.getEffect(); return x ? [x.name, x.type] : null; }));
      return { applicable: (act.applicableEffects ?? []).map(e => e._id), direct };`, { t: caster.id });
    ctx.expect(JSON.stringify(seen?.direct) === '[["Moonlight","base"]]' && (seen?.applicable ?? []).length === 1, `Mooncloak: dnd5e offers the Moonlight effect, resolved from the pack (${JSON.stringify(seen)})`);
    // The cast itself (the Core's pipeline): logged, not asserted. Placing a remote effect of a self-range utility cast is not part of lot F0.
    await pause(2500);
    const placed = (await ctx.effects(caster)).filter(e => /Moonlight/i.test(e.name ?? ""));
    ctx.log(`Mooncloak cast through the Core: ${placed.length} Moonlight effect(s) placed by the cast itself (the caster carries ${JSON.stringify((await ctx.effects(caster)).map(e => e.name))})`);
    // Applied as the chat card's effect tray does (dnd5e `effect-application`, what the Core calls too): it lands on the caster, once.
    const landed = await script(`const actor = canvas.tokens.get(args.t).actor; const item = actor.items.find(i => i.system.identifier === "mooncloak");
      const act = item.system.activities.get("ZUsvcO7aXBD8Z9xs"); const effect = await act.effects[0].getEffect();
      const tray = document.createElement("effect-application"); tray.chatMessage = game.messages.get(args.m);
      await tray._applyEffectToActor(effect, actor);
      const here = actor.effects.filter(e => /Moonlight/i.test(e.name));
      return { count: here.length, resist: [...actor.system.traits.dr.value].sort() };`, { t: caster.id, m: cloak?.usageMessageId });
    ctx.expect(landed?.count === 1, `Mooncloak: the Moonlight effect lands on the caster (${JSON.stringify(landed)})`);
    ctx.expect(["cold", "lightning", "radiant"].every(t => (landed?.resist ?? []).includes(t)), `Mooncloak: the caster resists cold, lightning and radiant (${JSON.stringify(landed?.resist)})`);
    ctx.restore(() => ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t).actor; await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => /Moonlight/i.test(e.name)).map(e => e.id)); return true;`, args: { t: caster.id } }));

    // Silver Lance over a line: ally at 2 squares, foes at 4 and 5.
    await ctx.ensureItem(caster, HOF(IDS["silver-lance"]), { system: { method: "atwill" } });
    await pause(2500);
    const lent = await script(`const i = canvas.tokens.get(args.t).actor.items.find(i => i.system.identifier === "silver-lance");
      return { choice: i?._source.system.target?.affects?.choice ?? null, acts: Object.keys(i?._source.system.activities ?? {}) };`, { t: caster.id });
    ctx.expect(lent?.choice === true, `Silver Lance lent to the caster: choice true (${JSON.stringify(lent)})`);
    const origin = await ctx.position(caster);
    await ctx.call("move-token", { tokenId: ally.id, x: origin.x + 2 * grid, y: origin.y, elevation: origin.elevation });
    await pause(800);
    const cast = () => ctx.use({ tokenId: caster.id, identifier: "silver-lance", activityType: "save",
      area: { shape: "rectangle", x: origin.x + grid, y: origin.y, width: 24 * grid, height: grid } });
    const fieldsOf = d => (d.fields ?? []).filter(f => /^pick\d+$/.test(f.name ?? ""));
    const label = f => String(f.label ?? f.text ?? f.title ?? f.name ?? "");
    const usingWith = async (answer) => {
      const seen = [];
      const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
      let done = false;
      const using = cast().catch(err => ({ used: false, reason: err.message })).finally(() => { done = true; });
      for ( let after = 0; after < 3; ) {
        const rr = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1500, details: true }).catch(() => null);
        for ( const d of rr?.windows ?? [] ) {
          known.add(d.id); seen.push(d);
          const params = answer(d);
          if ( params ) await ctx.call("answer-dialog", { id: d.id, ...params }).catch(() => {});
        }
        if ( done ) after++;
      }
      return { used: await using, seen };
    };
    const names = async res => (res?.targets ?? []).map(t => t.name).sort();
    // The row's name: by its label, longest first so "Cible voisine" is not read as "Cible".
    const pick = wanted => d => {
      const fields = fieldsOf(d);
      if ( !fields.length ) return null;
      const chosen = {};
      for ( const f of fields ) { const l = label(f); const name = ["Cible voisine", "Allié", "Cible"].find(n => l.includes(n)); chosen[f.name] = wanted.includes(name); }
      return { fields: chosen, button: "ok" };
    };

    const a = await usingWith(pick(["Cible"]));
    ctx.log(`dialogs: ${a.seen.map(d => `${d.title} [${fieldsOf(d).map(label).join(" / ")}]`).join(" | ")}`);
    ctx.expect(a.seen.some(d => fieldsOf(d).length), "Silver Lance: the creatures-of-your-choice question opens");
    if ( a.used?.usageMessageId ) {
      const got = await names(await ctx.settle(a.used.usageMessageId));
      ctx.expect(got.length === 1 && got[0] === "Cible", `chosen foe only: the other foe and the spared ally are left out (${got.join(", ")})`);
    } else ctx.expect(false, `Silver Lance not cast: ${a.used?.reason}`);
    await pause(1500);
    const b = await usingWith(pick(["Cible", "Allié"]));
    if ( b.used?.usageMessageId ) {
      const got = await names(await ctx.settle(b.used.usageMessageId));
      ctx.expect(got.includes("Cible") && got.includes("Allié") && !got.includes("Cible voisine"), `foe and ally ticked: both are hit, the other foe is not (${got.join(", ")})`);
    } else ctx.expect(false, `Silver Lance (second cast) not cast: ${b.used?.reason}`);
    for ( const t of [ally, foe, foe2] ) {
      ctx.restore(() => ctx.call("run-script", { code: `const a = canvas.tokens.get(args.t)?.actor; if ( a?.statuses.has("prone") ) await a.toggleStatusEffect("prone", { active: false }); return true;`, args: { t: t.id } }));
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
