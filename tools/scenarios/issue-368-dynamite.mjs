/**
 * #368: Stick of Dynamite (Dungeon Master's Guide). The engine's data fix of the bundle's damage ("each stick after the first adds
 * 1d6": the data's `(3 + @scaling)d6` gave 4d6 for a single stick, §363) used to write a path through the list index
 * (`damage.parts.0.custom.formula`): Foundry rebuilt the whole list from that one field, the part lost its dice and damage type.
 * Arena (Guerrier), dataFixes on:
 *  - data: a stick created from the compendium keeps every field of its damage part, only the formula changes to `(2 + @scaling)d6`;
 *  - damage: the bundle's roll, built by dnd5e as for a use, is 3d6 for one stick and 5d6 for three (`scaling: 2`), of the
 *    compendium's damage type;
 *  - repair: a stick damaged as the old fix did is listed by the world diagnostic (« data-fixes ») and repaired whole.
 * Restores the setting, forgets the diagnostic backup and removes the stick.
 */
const MODULE_ID = "dnd5e-combat";
const STICK = "Compendium.dnd-dungeon-masters-guide.equipment.Item.dmgDynamiteStick";
const BUNDLE = "4aJqDXopO4psnUXg";
const PARTS = `system.activities.${BUNDLE}.damage.parts`;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "issue-368 — Stick of Dynamite: the data fix keeps the damage part's dice and type; one stick 3d6, three sticks 5d6",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Guerrier") ) { ctx.log("Guerrier missing: not applicable"); return; }
    if ( !JSON.stringify((await ctx.call("list-compendiums", {}).catch(() => null)) ?? "").includes("dnd-dungeon-masters-guide.equipment") ) {
      ctx.log("Dungeon Master's Guide missing: not applicable"); return;
    }
    const fighter = await ctx.token("Guerrier");
    const fixes = await ctx.engine("setting", { key: "dataFixes" });
    ctx.restore(() => ctx.engine("setting", { key: "dataFixes", value: fixes.before }));
    await ctx.engine("setting", { key: "dataFixes", value: true });

    // The compendium's part, as the book ships it.
    const { data: source } = await ctx.call("get-compendium-entry", { uuid: STICK });
    const book = source?.system?.activities?.[BUNDLE]?.damage?.parts?.[0];
    if ( !ctx.expect(!!book, `the compendium stick has its bundle damage part (${JSON.stringify(book ?? null)})`) ) return;
    ctx.log(`book part: ${JSON.stringify(book)}`);

    // A fresh stick on the fighter (the fix runs on creation).
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: fighter.id });
    for ( const i of ((await ctx.call("get-actor", { actorId: tok.actorId })).items ?? []).filter(i => i.system?.identifier === source.system?.identifier) ) {
      await ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId: i._id }).catch(() => {});
    }
    const stick = await ctx.ensureItem(fighter, STICK);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId: stick }).catch(() => {}));
    await pause(1500);
    const parts = (await ctx.engine("itemData", { tokenId: fighter.id, itemId: stick, paths: [PARTS] }))?.[PARTS];
    const fixed = parts?.[0];
    ctx.expect(parts?.length === 1, `one damage part (${parts?.length})`);
    ctx.expect(fixed?.custom?.formula === "(2 + @scaling)d6", `the formula is fixed: ${fixed?.custom?.formula}`);
    ctx.expect(fixed?.custom?.enabled === book.custom?.enabled, `custom formula still ${book.custom?.enabled ? "on" : "off"} (${fixed?.custom?.enabled})`);
    const types = t => JSON.stringify([...(t ?? [])].sort());
    ctx.expect(types(fixed?.types) === types(book.types), `the damage type is kept: ${types(fixed?.types)} (book ${types(book.types)})`);
    ctx.expect((fixed?.number ?? null) === (book.number ?? null) && (fixed?.denomination ?? null) === (book.denomination ?? null),
      `the dice are kept: ${fixed?.number}d${fixed?.denomination} (book ${book.number}d${book.denomination})`);

    // The bundle's damage as dnd5e builds it for a use with `scaling` extra sticks: the scaled clone of the item (`@scaling` comes from
    // `flags.dnd5e.scaling`, dnd5e item.mjs `scalingIncrease`), then `getDamageConfig` and the evaluated DamageRoll.
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);
    const item = `canvas.scene.tokens.get("${fighter.id}").actor.items.get("${stick}")`;
    const throwWith = scaling => script(`const clone = ${item}.clone({ "flags.dnd5e.scaling": ${scaling} }, { keepId: true });
      clone.prepareData();
      const config = clone.system.activities.get("${BUNDLE}").getDamageConfig({ scaling: ${scaling} });
      const r = config.rolls[0];
      if ( !r ) return { error: "no damage roll" };
      const roll = new CONFIG.Dice.DamageRoll(r.parts.join(" + "), r.data, r.options);
      await roll.evaluate();
      return { formula: roll.dice.map(d => d.number + "d" + d.faces).join(" + "), types: [r.options.type, ...(r.options.types ?? [])].filter(Boolean) };`)
      .then(r => r ?? { error: "script failed" });
    const kind = book.types?.[0];
    for ( const [scaling, dice] of [[0, 3], [2, 5]] ) {
      const r = await throwWith(scaling);
      ctx.expect(new RegExp(`\\b${dice}d6\\b`).test(r.formula ?? ""), `${scaling + 1} stick(s): ${dice}d6 (${r.error ?? r.formula})`);
      if ( kind ) ctx.expect((r.types ?? []).includes(kind), `${scaling + 1} stick(s): ${kind} damage (${JSON.stringify(r.types)})`);
    }

    // A stick damaged by the old fix (the book's part, then the old update through `parts.0`), repaired by the world diagnostic.
    const quiet = `{ "${MODULE_ID}": { dataFix: true } }`;
    await script(`const it = ${item}; await it.update({ "${PARTS}": ${JSON.stringify([book])} }, ${quiet});
      await it.update({ "${PARTS}.0.custom.formula": "(2 + @scaling)d6" }, ${quiet}); return true;`);
    const damaged = (await ctx.engine("itemData", { tokenId: fighter.id, itemId: stick, paths: [PARTS] }))?.[PARTS]?.[0];
    ctx.log(`damaged part: ${JSON.stringify(damaged)}`);
    ctx.expect(!damaged?.types?.length, `the old update through parts.0 still damages the part (types ${JSON.stringify(damaged?.types)})`);
    const scan = await ctx.engine("diagnosticScan", { checks: ["data-fixes"] });
    const task = (scan["data-fixes"] ?? []).find(t => /Dynamite/i.test(`${t.text}`) && t.root?.uuid?.includes(tok.actorId));
    if ( !ctx.expect(!!task, `the diagnostic lists the damaged stick (${(scan["data-fixes"] ?? []).length} task(s))`) ) return;
    const repair = await ctx.engine("diagnosticRepair", { checks: ["data-fixes"], roots: [task.root.uuid] });
    if ( repair?.backup?.uuid ) ctx.restore(() => ctx.engine("diagnosticForget", { uuids: [repair.backup.uuid] }));
    const repaired = (await ctx.engine("itemData", { tokenId: fighter.id, itemId: stick, paths: [PARTS] }))?.[PARTS];
    ctx.expect(JSON.stringify(repaired?.map(p => [p.custom?.enabled, p.custom?.formula, p.number, p.denomination, p.types]))
      === JSON.stringify([[book.custom?.enabled, "(2 + @scaling)d6", book.number, book.denomination, book.types]]),
    `the diagnostic repairs the stick whole (${JSON.stringify(repaired)})`);
  }
};
