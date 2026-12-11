/**
 * Summons spec (prive/specs/SUMMONS.md), the engine's form and profile windows and the summons placed on cast, GM side, Arène de test.
 * Spells lent from the Player's Handbook to the Magicien; nothing consumed; summons placed at test squares (dnd5e's own placement
 * function replaced on the activity it hands to `dnd5e.preSummon`). "The engine's window" = a dialog with its "summon" button.
 *  1. Summon Beast (three forms): from the bar, the engine's window opens (witness); from the sheet, dnd5e's window and not the
 *     engine's (SUM-04); nothing to place — no window; the form already chosen, or the use confirmed — no window, and the chosen
 *     form is the one placed (SUM-05). The Magicien's player owners own his beast (SUM-20); the Zombi's beast gets no player owner (SUM-21).
 *  2. Animate Dead (a chosen count): from the sheet too, the engine's window opens (SUM-08); confirmed — no window (SUM-08). Create
 *     Undead from the bar: one form offered at level 6, three at level 8 (SUM-06).
 *  3. Elemental Weapon (several element profiles at its level): from the bar, the engine's profile window opens (SUM-13); from the
 *     sheet, dnd5e's window and not the engine's (SUM-14); its profile already chosen — none (SUM-14); Sylaene's Wild Shape from the bar —
 *     not the engine's profile window (SUM-14). Magic Weapon at level 2 (one profile): no profile window (SUM-14).
 *  4. Conjure Animals, Phantom Steed and Summon Undead from the bar: their creatures are placed on cast (SUM-15).
 *  5. In combat: Mage Hand and Arcane Eye placed — not in the combat, a Summon Beast placed — in it (SUM-30); Animate Dead's zombie
 *     joins with its own Initiative (SUM-29). The combat launch window's list offers neither object (SUM-31).
 * Restored: combat, windows, summoned tokens and their world actors, lent items.
 */
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** GM page: uses an item's activity with the given usage, no dialog, its summons placed at (x, y) → `{ profile, tokens }`. */
const USE = `
const token = canvas.scene.tokens.get(args.caster);
const activity = token.actor.items.get(args.item).system.activities.find(a => a.type === args.type);
const seen = { profile: null, tokens: [] };
const pre = Hooks.on("dnd5e.preSummon", (a, profile) => {
  if ( a.item?.id !== args.item ) return;
  seen.profile = profile?._id ?? null;
  a.getPlacement = async () => [{ x: args.x, y: args.y, elevation: 0, rotation: 0 }];
});
const post = Hooks.on("dnd5e.postSummon", (a, p, tokens) => { if ( a.item?.id === args.item ) seen.tokens = (tokens ?? []).map(t => t.id); });
try {
  activity.use(args.usage, { configure: false }).catch(err => console.error("summons-spec-windows", err));
  await new Promise(r => setTimeout(r, 4000));
} finally { Hooks.off("dnd5e.preSummon", pre); Hooks.off("dnd5e.postSummon", post); }
return seen;`;

/** GM page: places a summon activity's first form at the points, no dialog, nothing consumed → tokens. */
const PLACE = `
const token = canvas.scene.tokens.get(args.caster);
const activity = token.actor.items.get(args.item).system.activities.find(a => a.type === "summon");
await activity.use({ consume: false, create: { summons: false }, "dnd5e-combat": { confirmed: true, autoReact: "none", placeSummons: false } },
  { configure: false });
activity.getPlacement = async () => args.points.map(p => ({ x: p.x, y: p.y, elevation: 0, rotation: 0 }));
try {
  const created = await activity.placeSummons({ profile: activity.profiles[0]?._id });
  return (created ?? []).map(t => ({ id: t.id, name: t.name }));
} finally { delete activity.getPlacement; }`;

/** GM page: the non-GM users who own (level 3) a token's actor. */
const OWNERS = `const a = canvas.scene.tokens.get(args.id)?.actor;
return Object.entries(a?.ownership ?? {}).filter(([u, l]) => (l >= 3) && game.users.get(u) && !game.users.get(u).isGM).map(([u]) => game.users.get(u).name);`;

export default {
  name: "summons spec — the form and profile windows, summons placed on cast, objects out of the combat (SUM-04, 05, 06, 08, 13, 14, 15, 20, 21, 29, 30, 31)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Magicien", "Zombi"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Magicien and Zombi required: not applicable"); return; }
    const [mage, zombi] = await Promise.all(["Magicien", "Zombi"].map(n => ctx.token(n)));
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 30000 })).result;
    const grid = await ctx.gridSize();
    const m = await ctx.position(mage);
    const tokens0 = new Set(tokens.map(t => t.id));
    const actors0 = new Set((await ctx.call("list-actors", {})).map(a => a.id));
    const windows0 = new Set(((await ctx.call("list-dialogs", {})).windows ?? []).map(w => w.id));
    ctx.restore(async () => {
      if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
      ctx.ownCombat = null;
      for ( const w of (await ctx.call("list-dialogs", {})).windows ?? [] ) {
        if ( !windows0.has(w.id) ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {});
      }
      await gm(`const a = canvas.scene.tokens.get(args.id)?.actor; if ( a?.concentration?.effects?.size ) await a.endConcentration(); return true;`, { id: mage.id }).catch(() => {});
      await pause(1500);
      for ( const t of await ctx.liveTokens() ) if ( !tokens0.has(t.id) ) await ctx.call("delete-scene-object", { type: "Token", objectId: t.id }).catch(() => {});
      for ( const a of (await ctx.call("list-actors", {})) ) {
        if ( !actors0.has(a.id) ) await ctx.call("trash-document", { documentType: "Actor", documentId: a.id }).catch(() => {});
      }
    });
    const lend = async id => ctx.ensureItem(mage, PHB + id);
    /** New windows since the start, after `ms`: `{ engine, others }`; every one closed. */
    const newWindows = async (ms=4000) => {
      await pause(ms);
      const list = ((await ctx.call("list-dialogs", {})).windows ?? []).filter(w => !windows0.has(w.id));
      for ( const w of list ) await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {});
      await pause(500);
      const engine = list.filter(w => (w.buttons ?? []).some(b => b.action === "summon"));
      return { engine, others: list.filter(w => !engine.includes(w)), titles: list.map(w => w.title).join(" | ") || "none" };
    };
    const square = (dx, dy) => ({ x: m.x + (dx * grid), y: m.y + (dy * grid) });
    const use = async (item, usage, at, type="summon") => gm(USE, { caster: mage.id, item, type, usage, ...at });

    // 1. Summon Beast.
    const beast = await lend("phbsplSummonBeas");
    const beastForms = (await ctx.engine("castFromBar", { tokenId: mage.id, itemId: beast, ...square(1, 2) })).profiles;
    const bar = await newWindows();
    ctx.expect(bar.engine.length === 1, `from the bar, the engine's form window opens (${bar.titles})`);
    await ctx.engine("castFromBar", { tokenId: mage.id, itemId: beast, sheet: true, ...square(1, 2) });
    const sheet = await newWindows();
    ctx.expect(!sheet.engine.length && (sheet.others.length > 0), `SUM-04: from the sheet, dnd5e's window and not the engine's (${sheet.titles})`);
    await use(beast, { consume: false, create: { summons: false } }, square(1, 2));
    const nothing = await newWindows(500);
    ctx.expect(!nothing.engine.length, `SUM-05: nothing to place — no form window (${nothing.titles})`);
    const second = beastForms[1]?.id;
    const chosen = await use(beast, { consume: false, create: { summons: true }, summons: { profile: second }, "dnd5e-combat": { summonForm: true } }, square(1, 2));
    const chosenWin = await newWindows(500);
    ctx.expect(!chosenWin.engine.length && (chosen?.profile === second) && (chosen?.tokens?.length > 0),
      `SUM-05: the form already chosen — no window, that form placed (${chosen?.profile} / ${second}, ${chosenWin.titles})`);
    const confirmed = await use(beast, { consume: false, create: { summons: true }, "dnd5e-combat": { confirmed: true } }, square(2, 2));
    const confirmedWin = await newWindows(500);
    ctx.expect(!confirmedWin.engine.length && (confirmed?.tokens?.length > 0), `SUM-05: the use confirmed — no window, a beast placed (${confirmedWin.titles})`);
    // SUM-20: the players who own the Magicien own his beast. SUM-21: the Zombi's (no player owner) gets no player owner.
    const casterOwners = await gm(OWNERS, { id: mage.id });
    const beastOwners = confirmed?.tokens?.[0] ? await gm(OWNERS, { id: confirmed.tokens[0] }) : null;
    ctx.expect(casterOwners.length > 0 && casterOwners.every(u => beastOwners?.includes(u)),
      `SUM-20: the Magicien's player owners own the summoned beast (${casterOwners.join(", ")} → ${beastOwners?.join(", ") ?? "no beast"})`);
    // dnd5e reuses the world actor it imported for the Magicien's beast, now owned by his player: that player is taken off it first.
    const base = await gm(`const t = canvas.scene.tokens.get(args.id); const a = game.actors.get(t?.actorId);
      if ( !a ) return null; const before = { ...a.ownership }; const next = Object.fromEntries(Object.entries(before)
        .filter(([u]) => (u === "default") || game.users.get(u)?.isGM)); await a.update({ ownership: next }, { diff: false, recursive: false });
      return { id: a.id, before };`, { id: confirmed?.tokens?.[0] });
    if ( base ) ctx.restore(() => gm(`await game.actors.get(args.id)?.update({ ownership: args.before }, { diff: false, recursive: false }); return true;`, base).catch(() => {}));
    const zombiBeast = await gm(USE, { caster: zombi.id, item: await ctx.ensureItem(zombi, PHB + "phbsplSummonBeas"), type: "summon",
      usage: { consume: false, create: { summons: true }, "dnd5e-combat": { confirmed: true } }, ...square(-2, 3) });
    await newWindows(500);
    const zombiOwners = zombiBeast?.tokens?.[0] ? await gm(OWNERS, { id: zombiBeast.tokens[0] }) : null;
    ctx.expect(!!zombiOwners && !(await gm(OWNERS, { id: zombi.id })).length && !zombiOwners.length,
      `SUM-21: no player owns the Zombi — its beast gets no player owner (${JSON.stringify(zombiOwners)})`);

    // 2. Animate Dead.
    const dead = await lend("phbsplAnimateDea");
    await ctx.engine("castFromBar", { tokenId: mage.id, itemId: dead, sheet: true, ...square(3, 2) });
    const deadSheet = await newWindows();
    ctx.expect(deadSheet.engine.length === 1, `SUM-08: a chosen count — from the sheet too, the engine's window opens (${deadSheet.titles})`);
    const deadConfirmed = await use(dead, { consume: false, create: { summons: true }, "dnd5e-combat": { confirmed: true } }, square(3, 2));
    const deadConfirmedWin = await newWindows(500);
    ctx.expect(!deadConfirmedWin.engine.length && (deadConfirmed?.tokens?.length > 0), `SUM-08: confirmed — no window, the undead placed (${deadConfirmedWin.titles})`);

    // 2b. SUM-06: Create Undead — the forms offered follow the cast level (one form at level 6, three at level 8).
    const createUndead = await lend("phbsplCreateUnde");
    const formsAt = async slot => {
      await ctx.engine("castFromBar", { tokenId: mage.id, itemId: createUndead, slot, ...square(3, 3) });
      // The forms are hidden radio inputs (ui/summon-form.mjs), counted in the open window on the GM page.
      let count = null;
      for ( let i = 0; (i < 10) && (count === null); i++ ) {
        await pause(600);
        count = await gm(`for ( const app of foundry.applications.instances.values() ) {
          const el = app.element; if ( el?.querySelector?.('button[data-action="summon"]') ) return el.querySelectorAll('input[name="profile"]').length; }
          return null;`);
      }
      await newWindows(300);
      return count;
    };
    const at6 = await formsAt("spell6");
    const at8 = await formsAt("spell8");
    ctx.expect((at6 === 1) && (at8 === 3), `SUM-06: Create Undead offers 1 form at level 6, 3 at level 8 (${at6}, ${at8})`);

    // 3. Elemental Weapon, Magic Weapon.
    const elemental = await lend("phbsplElementalW");
    await ctx.engine("castFromBar", { tokenId: mage.id, itemId: elemental, type: "enchant", ...square(1, 3) });
    const enchantBar = await newWindows();
    ctx.expect(enchantBar.engine.length === 1, `SUM-13: several element profiles, without dnd5e's window — the engine's profile window opens (${enchantBar.titles})`);
    await ctx.engine("castFromBar", { tokenId: mage.id, itemId: elemental, type: "enchant", sheet: true, ...square(1, 3) });
    const enchantSheet = await newWindows();
    ctx.expect(!enchantSheet.engine.length && (enchantSheet.others.length > 0), `SUM-14: from the sheet, dnd5e's window and not the engine's (${enchantSheet.titles})`);
    const elementalProfile = (await gm(`return canvas.scene.tokens.get(args.c).actor.items.get(args.i).system.activities.find(a => a.type === "enchant")?.profiles?.[1]?._id ?? null;`,
      { c: mage.id, i: elemental }));
    await use(elemental, { consume: false, enchantmentProfile: elementalProfile, "dnd5e-combat": { summonForm: true } }, square(1, 3), "enchant");
    const chosenProfile = await newWindows(500);
    ctx.expect(!chosenProfile.engine.length, `SUM-14: the profile already chosen — no profile window (${chosenProfile.titles})`);
    if ( tokens.some(t => t.name === "Sylaene") ) {
      const druid = await ctx.token("Sylaene");
      const wild = await gm(`return canvas.scene.tokens.get(args.id).actor.items.find(i => i.system.identifier === "wild-shape")?.id ?? null;`, { id: druid.id });
      if ( wild ) {
        await ctx.engine("castFromBar", { tokenId: druid.id, itemId: wild, type: "transform", ...square(1, 3) });
        const shape = await newWindows();
        ctx.expect(!shape.engine.length, `SUM-14: Wild Shape from the bar — not the engine's profile window (${shape.titles}; its own known-forms window: ${shape.others.some(w => (w.buttons ?? []).some(b => b.action === "pick"))})`);
      }
    }
    const magic = await lend("phbsplMagicWeapo");
    await ctx.engine("castFromBar", { tokenId: mage.id, itemId: magic, type: "enchant", ...square(1, 3) });
    const single = await newWindows();
    ctx.expect(!single.engine.length, `SUM-14: one profile at its level (Magic Weapon, level 2) — no profile window (${single.titles})`);

    // 4. Placed on cast.
    for ( const [id, label, at] of [["phbsplConjureAni", "Conjure Animals", square(-3, 2)], ["phbsplPhantomSte", "Phantom Steed", square(-3, -2)],
      ["phbsplSummonUnde", "Summon Undead", square(3, -2)]] ) {
      const item = await lend(id);
      const started = await ctx.engine("castFromBar", { tokenId: mage.id, itemId: item, ...at });
      if ( started.profiles.length > 1 ) {
        const asked = (await ctx.call("list-dialogs", { waitMs: 6000 })).windows?.find(w => !windows0.has(w.id) && (w.buttons ?? []).some(b => b.action === "summon"));
        if ( asked ) await ctx.call("answer-dialog", { id: asked.id, fields: { profile: started.profiles[0].id }, button: "summon" });
      }
      let captured = null;
      for ( let i = 0; (i < 20) && !captured?.tokens; i++ ) { await pause(500); captured = await ctx.engine("summonCaptured", {}); }
      ctx.expect((captured?.tokens?.length ?? 0) > 0, `SUM-15: ${label} places its creature on cast (${(captured?.tokens ?? []).map(t => t.name).join(", ") || "nothing"})`);
      await newWindows(500);
    }

    // 5. In combat.
    await ctx.startCombat([mage, zombi]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const inCombat = async ids => ((await state()).combatants ?? []).filter(c => ids.includes(c.tokenId));
    const placed = [];
    for ( const [id, at] of [["phbsplMageHand00", square(-1, -3)], ["phbsplArcaneEye0", square(0, -3)], ["phbsplSummonBeas", square(1, -3)]] ) {
      placed.push(...((await gm(PLACE, { caster: mage.id, item: await lend(id), points: [at] })) ?? []));
      await pause(1500);
    }
    const objects = placed.slice(0, -1);
    const beastToken = placed.at(-1);
    ctx.expect((objects.length === 2) && !(await inCombat(objects.map(t => t.id))).length,
      `SUM-30: Mage Hand and Arcane Eye placed in a started combat stay out of it (${objects.map(t => t.name).join(", ")})`);
    ctx.expect(!!beastToken && (await inCombat([beastToken.id])).length === 1, `SUM-30 witness: the beast placed then joins it (${beastToken?.name ?? "nothing"})`);
    // SUM-31: the combat launch window's list (`api.combatLaunch.candidates`) offers neither object.
    const offered = (await gm(`return Object.values(game.modules.get("dnd5e-combat").api.combatLaunch.candidates()).flat().map(e => e.id);`)) ?? [];
    ctx.expect(objects.length && objects.every(t => !offered.includes(t.id)),
      `SUM-31: the combat launch window does not offer Mage Hand or Arcane Eye (${offered.length} offered; the beast ${offered.includes(beastToken?.id) ? "offered" : "not offered"})`);
    const zombie = await use(dead, { consume: false, create: { summons: true }, summons: { profile: undefined }, "dnd5e-combat": { confirmed: true } }, square(2, -3));
    await pause(2000);
    const [entry] = await inCombat(zombie?.tokens ?? []);
    const mageEntry = (await inCombat([mage.id]))[0];
    ctx.expect(Number.isFinite(entry?.initiative) && (entry.initiative !== mageEntry?.initiative),
      `SUM-29: Animate Dead's undead joins the combat with its own Initiative (${entry?.initiative ?? "none"}; Magicien ${mageEntry?.initiative})`);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
