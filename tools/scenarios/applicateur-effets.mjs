/**
 * §628 — The GM's effect applier (user's request, 2026-12-04), driven through its real window (engine function `effectApplier`,
 * which opens it by the public `api.ui.effectApplier` and clicks its buttons):
 *  1. the entry « Apply an effect… » is in the GM's menu on a creature; the world setting `effectApplierMenu` removes it;
 *  2. the window wears the suite's theme and lists statuses and compendium effects; its index of one SRD compendium holds exactly
 *     the effects its documents hold, each with a name;
 *  3. an SRD spell's effect, searched by name and applied to two tokens: one bare copy each — enabled, no origin, marked with its
 *     source, the same changes and the effect's own duration; applied again, it is replaced, never stacked;
 *  4. durations: « end of its next turn », a custom one; an invalid custom value cannot be applied;
 *  5. « Remove » takes the last application back;
 *  6. a status goes the system's way, with the chosen duration, and is taken back the same;
 *  7. an immune creature is left out, with a warning, unless the GM ticks « apply to immune creatures too »;
 *  8. a double-click applies a row with its own duration.
 * Restored: the setting, the window closed, every effect the applier placed and the statuses used.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const PACK = "dnd5e.spells24";

export default {
  name: "effect applier — GM menu entry and its setting, index, bare copy on two tokens, durations, undo, statuses, immunity",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const a = tokens.find(t => t.name === "Zombi");
    const b = tokens.find(t => t.name === "Guerrier");
    if ( !a || !b ) { ctx.log("Zombi and Guerrier required: not applicable"); return; }
    const script = (code, waitMs=8000) => ctx.call("run-script", { code, waitMs }).then(r => r?.result);
    const applier = (args={}) => ctx.engine("effectApplier", args);
    const ids = JSON.stringify([a.id, b.id]);
    // What the applier placed on the two tokens, and their statuses.
    const read = () => script(`
      return ${ids}.map(id => { const actor = canvas.scene.tokens.get(id).actor; return {
        statuses: Array.from(actor.statuses),
        immune: Array.from(actor.system.traits?.ci?.value ?? []),
        placed: actor.effects.filter(e => e.getFlag("${MODULE_ID}", "applied")).map(e => ({ id: e.id, name: e.name, from: e.getFlag("${MODULE_ID}", "applied").from,
          origin: e.origin ?? null, systemOrigin: e.system?.origin?.item ?? e.system?.origin?.actor ?? null, disabled: e.disabled, transfer: e.transfer,
          changes: (e._source.system?.changes ?? e._source.changes ?? []).length, duration: e._source.duration })),
        status: Object.fromEntries(actor.effects.filter(e => e.statuses.size && !e.getFlag("${MODULE_ID}", "applied")).map(e => [Array.from(e.statuses)[0], e._source.duration]))
      }; });`);
    const clean = () => script(`
      for ( const id of ${ids} ) {
        const actor = canvas.scene.tokens.get(id).actor;
        const placed = actor.effects.filter(e => e.getFlag("${MODULE_ID}", "applied")).map(e => e.id);
        if ( placed.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", placed);
        for ( const status of ["prone", "poisoned"] ) if ( actor.statuses.has(status) ) await actor.toggleStatusEffect(status, { active: false });
      }
      return true;`);

    const shown = await ctx.engine("setting", { key: "effectApplierMenu", value: true });
    ctx.restore(async () => {
      await applier({ close: true }).catch(() => {});
      await clean().catch(() => {});
      await ctx.engine("setting", { key: "effectApplierMenu", value: shown.before }).catch(() => {});
    });
    await clean();

    // 1. The menu entry and its setting.
    const label = await script(`return game.i18n.localize("DND5ECOMBAT.Applicateur.Menu");`);
    let menu = await ctx.engine("menu", { tokenId: b.id, targetId: a.id });
    ctx.expect(menu.labels.includes(label), `the GM's menu on ${a.name} offers « ${label} »`);
    await ctx.engine("setting", { key: "effectApplierMenu", value: false });
    menu = await ctx.engine("menu", { tokenId: b.id, targetId: a.id });
    ctx.expect(!menu.labels.includes(label), "setting off: the entry is gone");
    await ctx.engine("setting", { key: "effectApplierMenu", value: true });

    // 2. The window and its index.
    let r = await applier({ open: true, tokenIds: [a.id, b.id] });
    ctx.expect(r.window && r.classes.includes("das-themed"), `the window opens with the suite's theme (${r.classes.join(" ")})`);
    ctx.expect(r.targets.includes(a.name) && r.targets.includes(b.name), `it names its targets (« ${r.targets} »)`);
    ctx.expect((r.indexed > 50) && (r.info?.packs > 0), `index: ${r.indexed} rows from ${r.info?.packs} compendiums in ${r.info?.ms} ms`);
    ctx.expect(r.rows.length && !r.selected && !r.apply, "a list, nothing picked, no « Apply » yet");
    const index = await script(`
      const pack = game.packs.get("${PACK}");
      if ( !pack ) return null;
      const { effectRows } = await import("/modules/${MODULE_ID}/scripts/adapter/effects/effect-applier.mjs");
      const rows = (await effectRows()).rows.filter(row => row.pack === "${PACK}");
      const docs = await pack.getDocuments();
      const real = docs.flatMap(d => d.effects.map(e => e.uuid));
      const missing = real.filter(uuid => !rows.some(row => row.uuid === uuid));
      const typed = docs.flatMap(d => d.effects.map(e => [e.uuid, e._source.type, e._source.transfer]));
      const wrong = typed.filter(([uuid, type, transfer]) => { const row = rows.find(x => x.uuid === uuid); return row && ((row.type !== type) || (row.transfer !== transfer)); });
      return { rows: rows.length, real: real.length, missing: missing.length, unnamed: rows.filter(row => !row.name || !row.img).length, wrong: wrong.length };`, 20000);
    if ( !index ) ctx.log(`compendium ${PACK} absent: index not compared`);
    else {
      ctx.expect((index.rows === index.real) && !index.missing && (index.real > 0), `${PACK}: ${index.rows} rows for ${index.real} effects in its documents (${index.missing} missing)`);
      ctx.expect(!index.unnamed && !index.wrong, `each row has its name and icon, its type and « transfer » are the document's (${index.unnamed} unnamed, ${index.wrong} wrong)`);
    }

    // 3. An SRD spell's effect on two tokens.
    r = await applier({ search: "bless", kind: "spell" });
    const row = r.rows.find(x => x.key.startsWith(`Compendium.${PACK}.`)) ?? r.rows.find(x => x.key.startsWith("Compendium.dnd5e."));
    ctx.expect(r.rows.length > 0, `« bless » among the spells: ${r.total} rows (${r.rows.slice(0, 4).map(x => `${x.name} — ${x.from}`).join(" | ")})`);
    if ( !row ) ctx.log("no SRD effect named « bless »: steps 3 to 5 not applicable");
    else {
      r = await applier({ pick: row.key });
      ctx.expect((r.selected === row.key) && (r.presets.length === 14) && r.presets.find(p => p.id === "own")?.on, `« ${row.name} » picked: 14 durations, its own first (« ${r.presets[0]?.label} »)`);
      ctx.expect(r.warnings.length >= 1, `the GM is told its item's automations do not follow (« ${r.warnings.join(" / ")} »)`);
      ctx.expect(r.apply && !r.apply.disabled && r.apply.label.includes("2"), `« ${r.apply?.label} »`);
      const source = await script(`const e = await fromUuid(${JSON.stringify(row.key)}); return { changes: (e._source.system?.changes ?? e._source.changes ?? []).length, duration: e._source.duration };`);
      r = await applier({ preset: "own", apply: true });
      await pause(300);
      let state = await read();
      ctx.expect((r.last?.applied.length === 2) && state.every(s => s.placed.length === 1), `applied to both (${state.map(s => s.placed.length).join(" + ")} copies)`);
      const ok = state.every(s => s.placed.every(e => (e.from === row.key) && !e.origin && !e.systemOrigin && !e.disabled && !e.transfer && (e.changes === source.changes)));
      ctx.expect(ok && (source.changes > 0), `each copy is bare: enabled, no origin, marked with its source, ${source.changes} change(s) as the original (${JSON.stringify(state[0].placed[0])})`);
      ctx.expect(state.every(s => (s.placed[0]?.duration?.value === source.duration?.value) && (s.placed[0]?.duration?.units === source.duration?.units)),
        `the effect's own duration (${JSON.stringify(source.duration)})`);
      const first = state.map(s => s.placed[0]?.id);
      await applier({ apply: true });
      await pause(300);
      state = await read();
      ctx.expect(state.every((s, i) => (s.placed.length === 1) && (s.placed[0].id !== first[i])), "applied again: replaced, not stacked");

      // 4. Durations.
      await applier({ preset: "targetEnd", apply: true });
      await pause(300);
      state = await read();
      ctx.expect(state.every(s => (s.placed.length === 1) && (s.placed[0].duration?.expiry === "targetEnd") && (s.placed[0].duration?.value == null)),
        `« end of its next turn »: ${JSON.stringify(state[0].placed[0]?.duration)}`);
      r = await applier({ preset: "custom", custom: { units: "hours", expiry: "turnEnd", value: 3 }, apply: true });
      await pause(300);
      state = await read();
      ctx.expect(state.every(s => (s.placed[0]?.duration?.value === 3) && (s.placed[0].duration.units === "hours") && (s.placed[0].duration.expiry === "turnEnd")),
        `custom, 3 hours ending at a turn's end: ${JSON.stringify(state[0].placed[0]?.duration)}`);
      r = await applier({ custom: { value: 0 }, apply: true });
      ctx.expect(r.applyRefused && r.apply.disabled, "a custom value of 0 cannot be applied");

      // 5. Undo.
      r = await applier({ custom: { value: 3 } });
      ctx.expect(!!r.lastLine && r.lastLine.includes(row.name), `« ${r.lastLine} »`);
      r = await applier({ undo: true });
      await pause(300);
      state = await read();
      ctx.expect(state.every(s => !s.placed.length) && !r.last, "« Remove »: the last application is taken back from both");
    }

    // 6. A status, with a duration.
    r = await applier({ search: "", kind: "status" });
    ctx.expect(r.rows.some(x => x.key === "status:prone") && r.rows.every(x => x.key.startsWith("status:")), `the statuses alone (${r.total})`);
    r = await applier({ pick: "status:prone", preset: "minute", apply: true });
    await pause(300);
    let state = await read();
    ctx.expect(state.every(s => s.statuses.includes("prone")), "Prone set on both");
    ctx.expect(state.every(s => (s.status.prone?.value === 1) && (s.status.prone?.units === "minutes")), `for 1 minute (${JSON.stringify(state[0].status.prone)})`);
    ctx.expect(!r.warnings.length, "a status needs no warning");
    r = await applier({ undo: true });
    await pause(300);
    state = await read();
    ctx.expect(state.every(s => !s.statuses.includes("prone")), "taken back");

    // 7. Immunity.
    const immune = state.map(s => s.immune.includes("poisoned"));
    if ( immune.filter(Boolean).length !== 1 ) ctx.log(`immunity to Poisoned: ${immune.join(", ")} — exactly one immune creature needed, step not applicable`);
    else {
      const [resists, takes] = immune[0] ? [0, 1] : [1, 0];
      r = await applier({ pick: "status:poisoned", preset: "own" });
      ctx.expect(r.forceBox && (r.warnings.length === 1) && r.apply.label.includes("1"), `the immune creature is announced and left out (« ${r.warnings[0]} », « ${r.apply.label} »)`);
      r = await applier({ apply: true });
      await pause(300);
      state = await read();
      ctx.expect(state[takes].statuses.includes("poisoned") && !("poisoned" in state[resists].status) && (r.last?.skipped.length === 1), "Poisoned set on the other one only");
      r = await applier({ force: true, apply: true });
      await pause(300);
      state = await read();
      // dnd5e keeps an immune actor out of `actor.statuses`: the forced effect is read on the actor itself.
      ctx.expect(state.every(s => "poisoned" in s.status), "« apply to immune creatures too »: the effect is on both");
    }

    // 8. Double-click.
    await clean();
    r = await applier({ doubleClick: "status:prone" });
    await pause(300);
    state = await read();
    ctx.expect(state.every(s => s.statuses.includes("prone")) && (r.last?.name?.length > 0), "a double-click applies the row");
    r = await applier({ close: true });
  }
};
