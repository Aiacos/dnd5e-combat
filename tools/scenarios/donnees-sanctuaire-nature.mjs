/**
 * §454: Nature's Sanctuary (Druid, Circle of the Land). The compendium (SRD 6.1 `classes24`, Player's Handbook 3.0.0) lost
 * the four effects of the feature; `dataFixes` recreates them and points each "Place Sanctuary" activity to the effect of its
 * terrain. A test actor receives the Handbook's feature (otherwise the SRD's): the active GM fixes it on creation — four
 * "Nature's Ward" effects (Half Cover + terrain Resistance), one activity = one effect. §456: the Handbook's Smite too
 * (the orphan id of "Sundering Blow" removed), and the "Player's Handbook 3.0.0 features and spells" analysis no longer
 * offers to replace these two fixed items (it compares with the fixed reference). Actor removed.
 */
const MODULE_ID = "dnd5e-combat";
const SOURCES = ["Compendium.dnd-players-handbook.classes.Item.phbdrdNaturesSan", "Compendium.dnd5e.classes24.Item.phbdrdNaturesSan"];
const LANDS = { dnd5eactivity000: ["h0xW0mOYF8frKgHf", "fire"], aNIM3GrB97GSNZHG: ["7YVMASgXswIFXNs2", "cold"],
  G1htmQaxEZ0kwRK0: ["Gqgjm2NswU6f7qVL", "lightning"], "0FT3EzkaLnht95Eo": ["LKxwXqkEIXJR2XAa", "poison"] };
const SPELLS = "Compendium.dnd-players-handbook.spells.Item.";
const BRUTAL = "Compendium.dnd-players-handbook.classes.Item.phbbrbBrutalStri";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "donnée premium — Sanctuaire de dame Nature (effets perdus recréés)",

  async run(ctx) {
    const api = (fn, args={}) => ctx.engine(fn, args, { timeoutMs: 60000 });
    let uuid = null, data = null;
    for ( const u of SOURCES ) {
      const res = await ctx.call("get-compendium-entry", { uuid: u }).catch(() => null);
      if ( res?.data ) { uuid = u; data = res.data; break; }
    }
    if ( !data ) { ctx.log("Sanctuaire de dame Nature not found (neither Handbook nor SRD 6.1): not applicable"); return; }
    ctx.log(`source: ${uuid}`);
    const actors = [];
    ctx.restore(() => api("diagnosticForget", { uuids: [], dropPack: false, actors }));
    const setting = await api("setting", { key: "dataFixes" });
    ctx.restore(() => api("setting", { key: "dataFixes", value: setting.before }));
    await api("setting", { key: "dataFixes", value: true });

    const { _id, folder, ownership, _stats, ...itemData } = JSON.parse(JSON.stringify(data));
    itemData._stats = { compendiumSource: uuid };
    ctx.expect(!(itemData.effects ?? []).length, `the compendium data has no effect (${(itemData.effects ?? []).length})`);
    const brutal = await ctx.call("get-compendium-entry", { uuid: BRUTAL }).catch(() => null);
    const items = [itemData];
    if ( brutal?.data ) {
      const { _id: bid, folder: bf, ownership: bo, _stats: bs, ...b } = JSON.parse(JSON.stringify(brutal.data));
      b._stats = { compendiumSource: BRUTAL };
      items.push(b);
    }
    // §459: two spells of the Handbook whose effect has disappeared.
    for ( const id of ["phbsplAntilifeSh", "phbsplDispelEvil"] ) {
      const s = await ctx.call("get-compendium-entry", { uuid: SPELLS + id }).catch(() => null);
      if ( !s?.data ) continue;
      const { _id: sid, folder: sf, ownership: so, _stats: ss, ...d } = JSON.parse(JSON.stringify(s.data));
      d._stats = { compendiumSource: SPELLS + id };
      items.push(d);
    }
    const created = await ctx.call("create-actor", { actorData: { name: "Sanctuaire (donnée)", type: "character",
      flags: { [MODULE_ID]: { scenario: "donnees-sanctuaire-nature" } }, items } });
    const actorId = created.id ?? created.actorId ?? created.actor?._id;
    if ( actorId ) actors.push(actorId);
    if ( !ctx.expect(!!actorId, "actor created with the feature") ) return;

    let item = null;
    for ( let i = 0; i < 40; i++ ) {
      await pause(500);
      item = ((await ctx.call("get-actor", { actorId })).items ?? []).find(it => it.system?.identifier === "natures-sanctuary");
      if ( (item?.effects ?? []).length >= 4 ) break;
    }
    const effects = item?.effects ?? [];
    ctx.log(`effects: ${effects.map(e => `${e.name} [${(e.statuses ?? []).join(",")}] ${(e.system?.changes ?? []).map(c => c.value).join(",")}`).join(" | ") || "none"}`);
    ctx.expect(effects.length === 4, `four « Nature's Ward » effects recreated (${effects.length})`);
    for ( const [activity, [effectId, type]] of Object.entries(LANDS) ) {
      const effect = effects.find(e => e._id === effectId);
      ctx.expect(!!effect && (effect.statuses ?? []).includes("coverHalf") && (effect.system?.changes ?? []).some(c => c.value === type),
        `${effect?.name ?? effectId}: partial cover and Resistance (${type})`);
      const ids = (item?.system?.activities?.[activity]?.effects ?? []).map(e => e._id);
      ctx.expect((ids.length === 1) && (ids[0] === effectId), `the ${item?.system?.activities?.[activity]?.name ?? activity} activity places only its effect (${ids.join(", ")})`);
    }
    if ( brutal?.data ) {
      let strike = null;
      for ( let i = 0; i < 20; i++ ) {
        strike = ((await ctx.call("get-actor", { actorId })).items ?? []).find(it => it.system?.identifier === "brutal-strike");
        if ( (strike?.system?.activities?.MP1qQsApCj19F2M5?.effects ?? []).length === 1 ) break;
        await pause(500);
      }
      const ids = (strike?.system?.activities?.MP1qQsApCj19F2M5?.effects ?? []).map(e => e._id);
      ctx.expect((ids.length === 1) && (ids[0] === "Q0ou16II1WEcCdyW"), `Coup brutal: « Sundering Blow » now cites only « Sundered » (${ids.join(", ")})`);
    }
    {
      let all = [];
      for ( let i = 0; i < 20; i++ ) {
        all = (await ctx.call("get-actor", { actorId })).items ?? [];
        const shell = all.find(it => it.system?.identifier === "antilife-shell");
        if ( !shell || (shell.effects ?? []).length ) break;
        await pause(500);
      }
      const shell = all.find(it => it.system?.identifier === "antilife-shell");
      const dispel = all.find(it => it.system?.identifier === "dispel-evil-and-good");
      if ( shell ) ctx.expect((shell.effects ?? []).some(e => e._id === "IrE5td3goSQtcc0U"), "Coquille antivie: its effect recreated");
      if ( dispel ) ctx.expect(!(dispel.system?.activities?.["0vS3We98acymzUXC"]?.effects ?? []).length, "Dissipation du mal et du bien: « Cast » no longer cites a missing effect");
    }
    if ( uuid.includes("dnd-players-handbook") ) {
      const scan = await api("diagnosticScan", { checks: ["phb3-items"] });
      const mine = (scan["phb3-items"] ?? []).filter(t => t.root?.uuid === `Actor.${actorId}`);
      ctx.log(`phb3-items: ${mine.map(t => t.text).join(" | ") || "nothing"}`);
      ctx.expect(!mine.length, "« Aptitudes et sorts du Manuel 3.0.0 » does not offer to replace the corrected items");
    }
  }
};
