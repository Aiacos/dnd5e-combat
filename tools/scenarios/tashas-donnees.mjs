/**
 * Core#63, Tasha's module data fixes (content/tashas.mjs, item-fixes.mjs `laser-rifle`): the active GM fixes them at creation.
 * The premium module `dnd-tashas-cauldron` is not installed on the bench, so its documents are simulated: world data carrying the
 * identifier and the faulty value the module ships (4.0.0 / 4.1.1, as read by the PR's author). What is checked:
 *  - the Dungeon Master's Guide's own Laser Rifle (compendium): its reload activities are still added, its radiant type unchanged;
 *  - a Laser Rifle with no damage type (the Tasha's copy): radiant;
 *  - Dream of the Blue Veil 10 hours → 6; Ghost Step Tattoo, Atlas, Baba Yaga's Pestle: Long Rest → dawn, same amount;
 *  - Duplicitous Manuscript attunement "" → required, a hand-set "optional" left alone;
 *  - Demonomicon of Iggwilv: the six charged cast activities → save DC 20, the at-will one untouched.
 * Restored: the actor created, the `dataFixes` setting.
 */
const SCENARIO = { name: "tashas-donnees — Tasha's data fixes (simulated) and the Laser Rifle at creation" };
const MODULE_ID = "dnd5e-combat";
const DMG_PACK = "dnd-dungeon-masters-guide.equipment";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const CHARGED = ["GnZ4T0k0U1ZsdSUB", "c2xNnWOnzi6EY9bg", "bqFmTlXGyO0D9DgX", "nio6lUMR0AmPh2il", "qObf2poBoLV5wxvB", "21JKQSToH8cPy7jV"];
const AT_WILL = "WZKWEXqZd2n1GnEF";

const castActivity = (id, name) => ({ _id: id, type: "cast", name, activation: { type: "action" },
  spell: { uuid: null, challenge: { attack: null, save: null, override: false } } });

const SIMULATED = [
  { name: "Dream of the Blue Veil (sim)", type: "spell", system: { identifier: "dream-of-the-blue-veil", level: 7,
    duration: { value: "10", units: "hour" } } },
  { name: "Ghost Step Tattoo (sim)", type: "equipment", system: { identifier: "ghost-step-tattoo",
    uses: { max: "3", recovery: [{ period: "lr", type: "recoverAll" }] } } },
  { name: "Atlas of Endless Horizons (sim)", type: "equipment", system: { identifier: "atlas-of-endless-horizons",
    uses: { max: "3", recovery: [{ period: "lr", type: "formula", formula: "1d3" }] } } },
  { name: "Baba Yaga's Pestle (sim)", type: "weapon", system: { identifier: "baba-yagas-pestle",
    uses: { max: "12", recovery: [{ period: "lr", type: "formula", formula: "12" }] } } },
  { name: "Duplicitous Manuscript (sim)", type: "equipment", system: { identifier: "duplicitous-manuscript", attunement: "" } },
  { name: "Teeth of Dahlver-Nar (sim, by hand)", type: "equipment", system: { identifier: "teeth-of-dahlver-nar", attunement: "optional" } },
  { name: "Demonomicon of Iggwilv (sim)", type: "equipment", system: { identifier: "demonomicon-of-iggwilv",
    activities: Object.fromEntries([...CHARGED.map((id, i) => [id, castActivity(id, `Charged ${i + 1}`)]),
      [AT_WILL, castActivity(AT_WILL, "At will")]]) } }
];

export default {
  ...SCENARIO,

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 60000 });
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 }))?.result;
    const tashas = await script(`return !!game.modules.get("dnd-tashas-cauldron")?.active;`);
    ctx.log(tashas ? "dnd-tashas-cauldron active (its own documents are not used here)" : "dnd-tashas-cauldron absent: documents simulated");
    const setting = await api("setting", { key: "dataFixes" });
    ctx.restore(() => api("setting", { key: "dataFixes", value: setting.before }));
    await api("setting", { key: "dataFixes", value: true });

    // The Guide's Laser Rifle, and a copy of it without damage type (the Tasha's one).
    const rifle = await script(`
      const pack = game.packs.get(args.pack);
      if ( !pack ) return null;
      const index = await pack.getIndex();
      const e = index.find(i => i.name === "Laser Rifle") ?? index.find(i => /laser rifle/i.test(i.name));
      if ( !e ) return null;
      const doc = await pack.getDocument(e._id);
      return { uuid: doc.uuid, data: game.items.fromCompendium(doc, { keepId: false }) };`, { pack: DMG_PACK });
    const items = [...SIMULATED];
    if ( rifle ) {
      const copy = foundry_clone(rifle.data);
      delete copy._stats; copy.flags = {};
      copy.name = "Laser Rifle (Tasha's sim)";
      copy.system.identifier = "laser-rifle";
      copy.system.damage.base.types = [];
      items.push({ ...rifle.data, name: "Laser Rifle (Guide)" }, copy);
    } else ctx.log("Dungeon Master's Guide absent: Laser Rifle not checked");

    const actorId = await script(`
      const actor = await Actor.implementation.create({ name: "Tasha's data fixes", type: "npc", items: args.items,
        flags: { "${MODULE_ID}": { scenario: "tashas-donnees" } } });
      return actor?.id ?? null;`, { items });
    if ( !ctx.expect(!!actorId, "test actor created") ) return;
    ctx.restore(() => script(`await game.actors.get(args.a)?.delete(); return true;`, { a: actorId }));

    const READ = `
      const actor = game.actors.get(args.a);
      const out = {};
      for ( const item of actor.items ) { const s = item._source.system;
        out[item.name] = { duration: s.duration?.value ?? null, recovery: s.uses?.recovery ?? null, attunement: s.attunement ?? null,
          types: s.damage?.base?.types ?? null, activities: Object.fromEntries(Object.entries(s.activities ?? {}).map(([k, a]) =>
            [k, { type: a.type, challenge: a.spell?.challenge ?? null }])) }; }
      return out;`;
    const expectations = r => [
      [r["Dream of the Blue Veil (sim)"]?.duration === "6", "Dream of the Blue Veil: 6 hours", r["Dream of the Blue Veil (sim)"]?.duration],
      ...["Ghost Step Tattoo (sim)", "Atlas of Endless Horizons (sim)", "Baba Yaga's Pestle (sim)"].map(n =>
        [r[n]?.recovery?.[0]?.period === "dawn", `${n}: recovery at dawn`, r[n]?.recovery]),
      [r["Atlas of Endless Horizons (sim)"]?.recovery?.[0]?.formula === "1d3", "Atlas: still 1d3", r["Atlas of Endless Horizons (sim)"]?.recovery],
      [r["Duplicitous Manuscript (sim)"]?.attunement === "required", "Duplicitous Manuscript: attunement required", r["Duplicitous Manuscript (sim)"]?.attunement],
      ...CHARGED.map(id => { const c = r["Demonomicon of Iggwilv (sim)"]?.activities?.[id]?.challenge;
        return [(c?.save === 20 || c?.save === "20") && c?.override === true, `Demonomicon ${id}: save DC 20`, c]; }),
      ...(rifle ? [[JSON.stringify(r["Laser Rifle (Tasha's sim)"]?.types) === '["radiant"]', "Laser Rifle (Tasha's): radiant", r["Laser Rifle (Tasha's sim)"]?.types]] : [])
    ];
    let r = null;
    for ( let i = 0; i < 40; i++ ) {
      await pause(500);
      r = await script(READ, { a: actorId });
      if ( expectations(r).every(([ok]) => ok) ) break;
    }
    for ( const [ok, label, got] of expectations(r) ) ctx.expect(ok, `${label} (got ${JSON.stringify(got)})`);

    // What must not move.
    const teeth = r["Teeth of Dahlver-Nar (sim, by hand)"]?.attunement;
    ctx.expect(teeth === "optional", `Teeth of Dahlver-Nar set "optional" by hand: left alone (got ${JSON.stringify(teeth)})`);
    const atWill = r["Demonomicon of Iggwilv (sim)"]?.activities?.[AT_WILL]?.challenge;
    ctx.expect(atWill?.override === false, `Demonomicon at-will activity: own DC kept (got ${JSON.stringify(atWill)})`);
    if ( rifle ) {
      const guide = r["Laser Rifle (Guide)"];
      ctx.expect(JSON.stringify(guide?.types) === '["radiant"]', `Laser Rifle (Guide): radiant unchanged (got ${JSON.stringify(guide?.types)})`);
      ctx.expect(Object.keys(guide?.activities ?? {}).some(k => k.startsWith("dasReloadAction")), "Laser Rifle (Guide): reload activity added");
      ctx.expect(Object.keys(r["Laser Rifle (Tasha's sim)"]?.activities ?? {}).some(k => k.startsWith("dasReloadAction")),
        "Laser Rifle (Tasha's): reload activity added too");
    }
  }
};

/** Plain deep copy (the item data comes back from the client as JSON). */
function foundry_clone(o) { return JSON.parse(JSON.stringify(o)); }
