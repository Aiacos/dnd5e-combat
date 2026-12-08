/**
 * Arcana Unleashed, bench campaign C7 — lot 1: the data fixes (`dataFixes`, content/arcana-unleashed.mjs) that are only a corrected
 * value, read on items made from the module's packs (`fromCompendium`: their `_stats.compendiumSource` gives the identifier DAS knows
 * them by). Lot 1's bench list, checks 1, 2, 4, 5, 6 (the effect), 7, 8 (the effect and its activity), 11 (Staff of the Lost, the
 * Martialist's property), 13 and 14; the fixes of later lots on the same items read too (Lightning Ring C5, Martialist's Trip, lot 9).
 *  - A character created with the items (dataFixes on): the active GM fixes them at creation —
 *    Uncertain Footing ×0.5 (multiply, not add); Zone of Amicability's effect placed by the cast (not transferred, enabled, influence
 *    checks only); Bursting Shot range "any"; Seeking Shot without activation; Focused Strike's effect created; Spell Subterfuge's uses
 *    = the best of Int, Wis, Cha modifiers (+4 here); the five Potions of Dragon's Breath each with their one-minute effect, placed by
 *    "Drink"; Staff of the Lost bludgeoning; Martialist's Quarterstaff without Thrown, with its Trip activity and mark; Lightning Ring's
 *    Emanation prompted and its line's own duration.
 *  - The Celestial Vestige Companion imported: its Pact Bond carries the created effect (proficiency on checks and saves), applied to
 *    the actor; the other vestige companions' Pact Bond: no second effect.
 *  - The same items on a second character created with dataFixes off: unfixed; the world diagnostic ("Premium data fixed") lists them,
 *    and its repair fixes them.
 * Played elsewhere: Uncertain Footing in play (C6), Zone of Amicability (C5), Power Word Pain (C6), Seeking Shot (C6), Namer's Needle
 * (C1), Martialist's Quarterstaff (C3); Bursting Shot, Focused Strike, the potions, Mage Breaker, Staff of the Lost, Go to Ground:
 * `arcana-c7-lot1-objets` and `arcana-c7-lot1-aptitudes`.
 * Needs the module active in the bench's world copy: `ACTIVER=dnd-arcana-unleashed`. Remis en état : acteurs créés, réglage, sauvegardes
 * du diagnostic.
 */
import { aun, available } from "../lib/arcana.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const ITEMS = [aun("spells", "aunUncertainForz"), aun("spells", "aunZoneofAmicaC6"), aun("spells", "aunLightningRiWL"),
  aun("subclasses", "aunBurstingShot0"), aun("subclasses", "aunSeekingShot00"), aun("subclasses", "aunFocusedStrike"),
  aun("feats", "aunSpellSubterfu"), aun("items", "aunStaffoftheL1l"), aun("items", "aunMartialistsnF"),
  aun("items", "aunPotionofDra5c"), aun("items", "wD8HMsGpwLMLmxXu"), aun("items", "KWVxudq3rZX7pOCX"), aun("items", "IVlWA7gUBiNDWzp8"),
  aun("items", "6cNHLeZeZeb9DNaw")];
const BREATH = { black: "dasBreathBlack00", blue: "dasBreathBlue000", green: "dasBreathGreen00", red: "dasBreathRed0000", white: "dasBreathWhite00" };
const INFLUENCE = JSON.stringify({ k: "roll.skill", o: "in", v: ["dec", "itm", "prf", "per", "ani"] });

/** In the GM client: what the checks read on an actor's items, by identifier (as DAS names them: `identify`). */
const READ = `
  const actor = game.actors.get(args.a);
  if ( !actor ) return null;
  const { identifierOf } = await import("/modules/${MODULE_ID}/scripts/adapter/content/content.mjs").catch(() => ({}));
  const out = {};
  for ( const item of actor.items ) {
    const id = identifierOf ? identifierOf(item).id : (item.system.identifier || item.name);
    const src = item._source;
    out[id] = { name: item.name, usesMax: item.system.uses?.max ?? null, usesFormula: src.system?.uses?.max ?? null,
      properties: [...(item.system.properties ?? [])], damageTypes: [...(src.system?.damage?.base?.types ?? [])],
      activities: Object.fromEntries(Object.entries(src.system?.activities ?? {}).map(([k, a]) => [k, { name: a.name, activation: a.activation?.type ?? null,
        range: a.range?.units ?? null, prompt: a.target?.prompt ?? null, durationOverride: a.duration?.override ?? null,
        effects: (a.effects ?? []).map(e => e._id) }])),
      effects: Object.fromEntries((src.effects ?? []).map(e => [e._id, { name: e.name, transfer: e.transfer, disabled: e.disabled,
        duration: e.duration ?? null, changes: (e.system?.changes ?? e.changes ?? []).map(c => ({ key: c.key, type: c.type, value: c.value, conditions: c.conditions ?? null })) }])) };
  }
  out["@applied"] = actor.appliedEffects.map(e => e.name);
  return out;`;

export default {
  name: "Arcana Unleashed C7 — lot 1 : correctifs de données relus (création, vestige céleste, diagnostic du monde)",

  async run(ctx) {
    if ( !(await available(ctx)) ) { ctx.log("dnd-arcana-unleashed inactif : non applicable (ACTIVER=dnd-arcana-unleashed)"); return; }
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 60000 });
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const actors = [];
    ctx.restore(() => api("diagnosticForget", { uuids: [], dropPack: false, actors }));
    const setting = await api("setting", { key: "dataFixes" });
    ctx.restore(() => api("setting", { key: "dataFixes", value: setting.before }));
    await api("setting", { key: "dataFixes", value: true });
    const identity = await script(`return !!(await import("/modules/${MODULE_ID}/scripts/adapter/content/content.mjs").catch(() => null))?.identifierOf;`);
    if ( !identity ) ctx.log("adapter/content/content.mjs#identifierOf absent : identifiants lus sur system.identifier ou le nom");

    /** A character carrying the items, made as dnd5e imports them; its id. */
    const make = name => script(`
      const items = [];
      for ( const uuid of args.items ) { const doc = await fromUuid(uuid); if ( doc ) items.push(game.items.fromCompendium(doc, { keepId: false })); }
      const actor = await Actor.implementation.create({ name: args.name, type: "character", items,
        system: { abilities: { int: { value: 10 }, wis: { value: 14 }, cha: { value: 18 } } },
        flags: { "${MODULE_ID}": { scenario: "arcana-c7-lot1-donnees" } } });
      return actor?.id ?? null;`, { items: ITEMS, name });
    const read = id => script(READ, { a: id });
    /** Waits until the creation fixes are written (the GM fixes after `createActor`). */
    const settled = async (id, test) => {
      let r = null;
      for ( let i = 0; i < 30; i++ ) { r = await read(id); if ( r && test(r) ) break; await pause(500); }
      return r;
    };

    /** The lot 1 checks on one actor's read; `label` prefixes them. */
    const checkAll = (r, label) => {
      const at = (id, f) => { try { return f(r[id]); } catch { return undefined; } };
      const footing = at("uncertain-footing", i => i.effects.AnCCtvz0Cgz1YOrj.changes[0]);
      ctx.expect((footing?.type === "multiply") && (Number(footing?.value) === 0.5), `${label} Uncertain Footing : Vitesse ×0,5 (${JSON.stringify(footing)})`);
      const zone = at("zone-of-amicability", i => i.effects.xMfVFUtbWjFfsElv);
      ctx.expect((zone?.transfer === false) && (zone?.disabled === false), `${label} Zone of Amicability : effet ni transféré ni désactivé (${zone?.transfer}/${zone?.disabled})`);
      ctx.expect(at("zone-of-amicability", i => i.activities.pqmJKh0aNpDcsNW3.effects.includes("xMfVFUtbWjFfsElv")) === true, `${label} … posé par le lancer`);
      ctx.expect(zone?.changes?.[0]?.conditions === INFLUENCE, `${label} … plancher 10 aux seuls tests d'influence (${zone?.changes?.[0]?.conditions})`);
      ctx.expect(at("lightning-ring", i => i.activities.Yhx2AFaGBY6MwU7K.prompt) === true, `${label} Lightning Ring : l'émanation est posée (prompt)`);
      ctx.expect(at("lightning-ring", i => i.activities.shTMZl9XHsTOkcmx.durationOverride) === true, `${label} Lightning Ring : la ligne a sa propre durée`);
      ctx.expect(at("bursting-shot", i => i.activities["3fRAWcVNR3YF3G69"].range) === "any", `${label} Bursting Shot : portée « any » (gabarit posé à la main)`);
      ctx.expect(at("seeking-shot", i => i.activities.Bfjr6gQxrMknU9yG.activation) === "", `${label} Seeking Shot : pas d'action à part`);
      const focused = at("focused-strike", i => i.effects["5tmVtEA1YGthZBlb"]);
      ctx.expect(!!focused && (focused.transfer === false), `${label} Focused Strike : l'effet existe, posé sur la cible (${JSON.stringify(focused && { name: focused.name, transfer: focused.transfer })})`);
      ctx.expect(/max\(@abilities\.int\.mod, @abilities\.wis\.mod, @abilities\.cha\.mod, 0\)/.test(at("spell-subterfuge", i => String(i.usesFormula)) ?? ""), `${label} Spell Subterfuge : la formule des utilisations`);
      ctx.expect(at("spell-subterfuge", i => i.usesMax) === 4, `${label} … max = meilleur mod. Int/Sag/Cha (+4) (${at("spell-subterfuge", i => i.usesMax)})`);
      for ( const [colour, effectId] of Object.entries(BREATH) ) {
        const p = r[`potion-of-dragons-breath-${colour}`];
        const e = p?.effects?.[effectId];
        const minute = e && (((e.duration?.value === 1) && (e.duration?.units === "minutes")) || (e.duration?.seconds === 60));
        ctx.expect(!!minute && (p?.activities?.sro7HJpSckaMT4SR?.effects ?? []).includes(effectId), `${label} Potion of Dragon's Breath (${colour}) : effet d'1 min posé par « Drink » (${JSON.stringify(e?.duration ?? null)})`);
      }
      const staff = at("staff-of-the-lost", i => i.damageTypes);
      ctx.expect((staff?.length === 1) && (staff[0] === "bludgeoning"), `${label} Staff of the Lost : dégâts contondants (${JSON.stringify(staff)})`);
      const quarter = r["martialists-quarterstaff"];
      ctx.expect(!!quarter && !quarter.properties.includes("thr"), `${label} Martialist's Quarterstaff : sans Lancer (${quarter?.properties?.join(",")})`);
      ctx.expect(!!quarter?.activities?.dasMartialTrip00 && !!quarter?.effects?.dasMartialTripMk, `${label} … avec l'activité Trip et sa marque`);
    };

    // --- Creation, dataFixes on ----------------------------------------------------------------------------------------------------------
    const fixedId = await make("Lot 1 corrigé (C7)");
    if ( fixedId ) actors.push(fixedId);
    if ( !ctx.expect(!!fixedId, "personnage créé avec les objets du module") ) return;
    const fixed = await settled(fixedId, r => (r["staff-of-the-lost"]?.damageTypes ?? []).length && r["potion-of-dragons-breath-white"]?.effects?.dasBreathWhite00
      && r["martialists-quarterstaff"]?.activities?.dasMartialTrip00);
    ctx.log(`objets lus : ${Object.keys(fixed ?? {}).join(", ")}`);
    checkAll(fixed ?? {}, "création :");

    // --- The Celestial Vestige Companion -------------------------------------------------------------------------------------------------
    const vestiges = await script(`
      const pack = game.packs.get("dnd-arcana-unleashed.actors");
      const idx = await pack.getIndex();
      return idx.filter(e => / Vestige Companion$/.test(e.name)).map(e => ({ id: e._id, name: e.name }));`);
    ctx.log(`compagnons vestiges : ${JSON.stringify(vestiges)}`);
    const made = await script(`
      const out = [];
      for ( const v of args.list ) {
        const doc = await fromUuid("Compendium.dnd-arcana-unleashed.actors.Actor." + v.id);
        const data = game.actors.fromCompendium(doc, { keepId: false });
        data.flags = foundry.utils.mergeObject(data.flags ?? {}, { "${MODULE_ID}": { scenario: "arcana-c7-lot1-donnees" } });
        const a = await Actor.implementation.create(data);
        out.push({ id: a.id, name: v.name });
      }
      return out;`, { list: vestiges ?? [] });
    for ( const m of made ?? [] ) actors.push(m.id);
    await pause(2500);
    for ( const m of made ?? [] ) {
      const r = await settled(m.id, x => !/Celestial/.test(m.name) || x["celestial-pact-bond"]?.effects?.dasPactBondCeles);
      const bond = r?.["celestial-pact-bond"] ?? r?.["pact-bond"] ?? null;
      const effects = Object.keys(bond?.effects ?? {});
      if ( /Celestial/.test(m.name) ) {
        const e = bond?.effects?.dasPactBondCeles;
        ctx.expect(!!e && e.transfer && (e.changes ?? []).some(c => /ability\.check\.proficiency/.test(c.key)) && (e.changes ?? []).some(c => /ability\.save\.proficiency/.test(c.key)),
          `13 — Celestial Vestige : Pact Bond porte l'effet créé (maîtrise tests et JS) (${JSON.stringify(e?.changes ?? null)})`);
        ctx.expect((r?.["@applied"] ?? []).includes("Pact Bond"), `… appliqué à l'acteur (${(r?.["@applied"] ?? []).join(", ")})`);
      } else {
        ctx.expect(!effects.includes("dasPactBondCeles") && (effects.length <= 1), `${m.name} : Pact Bond inchangé, pas de doublon (${effects.join(", ") || "aucun effet"})`);
      }
    }

    // --- Existing items: dataFixes off at creation, then the world diagnostic ------------------------------------------------------------
    await api("setting", { key: "dataFixes", value: false });
    const rawId = await make("Lot 1 non corrigé (C7)");
    if ( rawId ) actors.push(rawId);
    await pause(2500);
    await api("setting", { key: "dataFixes", value: true });
    const raw = await read(rawId);
    ctx.expect(!(raw?.["staff-of-the-lost"]?.damageTypes ?? []).length && (raw?.["bursting-shot"]?.activities?.["3fRAWcVNR3YF3G69"]?.range === "self"),
      "réglage coupé à la création : la donnée reste fausse (Staff of the Lost sans type, Bursting Shot « self »)");
    const scan = await api("diagnosticScan", { checks: ["data-fixes"] });
    const mine = (scan["data-fixes"] ?? []).filter(t => t.root?.uuid === `Actor.${rawId}`);
    ctx.log(`diagnostic « données premium » : ${mine.map(t => t.text).join(" | ")}`);
    ctx.expect(mine.length >= 14, `14 — le diagnostic liste les objets à corriger (${mine.length})`);
    const repaired = await api("diagnosticRepair", { checks: ["data-fixes"], roots: [`Actor.${rawId}`] });
    const backup = repaired?.backup?.uuid ?? repaired?.backup ?? null;
    if ( typeof backup === "string" ) ctx.restore(() => api("diagnosticForget", { uuids: [backup], dropPack: true, actors: [] }));
    ctx.log(`réparation : ${JSON.stringify({ backup, ok: (repaired?.results ?? []).filter(r => r.ok).length, ko: (repaired?.results ?? []).filter(r => !r.ok).map(r => r.line) })}`);
    await pause(1500);
    checkAll((await read(rawId)) ?? {}, "diagnostic :");
    const again = await api("diagnosticScan", { checks: ["data-fixes"] });
    ctx.expect(!(again["data-fixes"] ?? []).some(t => t.root?.uuid === `Actor.${rawId}`), "après réparation : plus rien à corriger");
  }
};
