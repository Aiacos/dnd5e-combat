/**
 * Conditions audit (journal §821), EFF-12, TRN-41, TRN-90 — an Incapacitated creature can't take a legendary action, whether it casts a
 * spell or not (Monster Manual 2024, "Parts of a Stat Block"). Test arena, a Death Knight placed for the scenario, in combat with the
 * Guerrier, on the Guerrier's turn; every use is `activity.use()` without dnd5e's own window (steps 3 and 5 are controls, true before the
 * rule too).
 *  1. No condition (control): Lunge opens no window, makes one card, spends one legendary action, and nothing of the turn budget.
 *  2. Incapacitated, Stunned, Paralyzed, Petrified, Unconscious: Lunge opens one window that gives the reason; given up: no card, no
 *     legendary action spent, nothing noted for the turn. Fell Word (a saving throw) the same.
 *  3. Dread Authority (a legendary action that casts Command), Stunned: one window, one line about it, as before.
 *  4. Stunned, "do it anyway": one card that carries the reason, one legendary action spent (#406), the GM told once, no second window; nor for the Dread Blade attack it announces.
 *  5. Stunned, what is not an action stays open: Legendary Resistance (the feature, then a failed Wisdom save turned into a success), a
 *     trait, a "special" and a lair activation lent for the scenario — no window.
 *  6. On its own turn, no condition: the only reason is the turn. The condition ended: Lunge goes through again.
 *  7. Out of combat, Stunned: the same window; an interface reads the reason (`api.ui.cell`: Lunge, Dread Authority), and none without
 *     the condition. Dead: the same window.
 * Fixed for the run: `refusalMode` window, `forcedAlerts` and `gmAlerts` on. Restored: those settings, the creature placed, the combat, the target.
 */
const MODULE_ID = "dnd5e-combat";
const TOLL = "Compendium.dnd-players-handbook.spells.Item.phbsplTolltheDea";
const CONDITIONS = ["incapacitated", "stunned", "paralyzed", "petrified", "unconscious"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const REASON = /incapacitated|neutralisé/i;

/** One use, as a click on the sheet: the legality windows it opens (each answered with `args.answer`), what it leaves behind. */
const USE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const actor = canvas.tokens.get(args.token).actor;
  const activity = actor.items.get(args.item).system.activities.contents[0];
  canvas.tokens.get(args.target).setTarget(true, { releaseOthers: true });
  const state = () => ({ legact: actor.system.resources.legact.value, legres: actor.system.resources.legres.value });
  const known = new Set(foundry.applications.instances.values());
  const cards = new Set(game.messages.map(m => m.id));
  const told = [];
  const hook = Hooks.on("${MODULE_ID}.forced", f => { told.push(f.reasons); });
  const before = state(), windows = [];
  activity.use({ subsequentActions: false }, { configure: false }, {}).catch(() => {});
  for ( let quiet = 0; quiet < 8; quiet++ ) {
    await wait(250);
    const app = [...foundry.applications.instances.values()].find(a => !known.has(a) && a.rendered && a.element?.querySelector('button[data-action="go"]'));
    if ( !app ) continue;
    known.add(app);
    windows.push([...app.element.querySelectorAll(".window-content li")].map(li => li.textContent.replace(/\\s+/g, " ").trim()));
    app.element.querySelector('button[data-action="' + args.answer + '"]').click();
    quiet = -1;
  }
  Hooks.off("${MODULE_ID}.forced", hook);
  const fresh = game.messages.filter(m => !cards.has(m.id));
  if ( fresh.some(m => m.type === "usage") ) await wait(3500);   // a use without a budget cost holds the creature's next one for 3 s (#418)
  return { windows, before, after: state(), told: told.length, noted: actor.getFlag("${MODULE_ID}", "legendaryTurn") ?? null,
    cards: fresh.filter(m => m.type === "usage").map(m => ({ overridden: m.getFlag("${MODULE_ID}", "overridden") ?? null })),
    alerts: fresh.filter(m => m.getFlag("${MODULE_ID}", "gmAlert")).length };`;

/** The creature as new: that one condition or none, no legendary action spent, nothing noted for the turn. */
const PREPARE = `
  const actor = canvas.tokens.get(args.token).actor;
  for ( const id of ["dead", "unconscious", "petrified", "paralyzed", "stunned", "incapacitated", "prone"] ) {
    if ( (id !== args.status) && actor.effects.some(e => e.statuses.has(id)) ) await actor.toggleStatusEffect(id, { active: false });
  }
  if ( args.status && !actor.statuses.has(args.status) ) await actor.toggleStatusEffect(args.status, { active: true });
  await actor.update({ "system.resources.legact.spent": 0, "system.resources.legres.spent": 0 });
  for ( const key of ["legendaryTurn", "legendaryWindow", "legendaryLocked"] ) if ( actor.getFlag("${MODULE_ID}", key) ) await actor.unsetFlag("${MODULE_ID}", key);
  await new Promise(r => setTimeout(r, 700));
  return [...actor.statuses];`;

export default {
  name: "an Incapacitated creature can't take a legendary action (§821)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !["Guerrier", "Clerc"].every(n => tokens.some(t => t.name === n)) ) { ctx.log("Guerrier or Clerc absent: not applicable"); return; }
    const fighter = await ctx.token("Guerrier"), cleric = await ctx.token("Clerc");
    const knight = (await ctx.cast({ "Legendary Death Knight": "mmDeathKnight000" }, { near: "Guerrier", disposition: -1 }))["Legendary Death Knight"];
    if ( !knight ) { ctx.log("Death Knight absent: not applicable"); return; }
    const gm = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 25000 }))?.result;
    for ( const [key, value] of [["refusalMode", "window"], ["forcedAlerts", true], ["gmAlerts", true]] ) {
      const kept = (await ctx.engine("setting", { key }))?.now;
      ctx.restore(() => ctx.engine("setting", { key, value: kept }));
      await ctx.engine("setting", { key, value });
    }
    ctx.restore(() => gm(`for ( const t of [...game.user.targets] ) t.setTarget(false, { releaseOthers: false }); return true;`));
    await ctx.closeWindowsAfter();

    const item = identifier => ctx.itemId(knight.id, identifier);
    const lunge = await item("lunge"), word = await item("fell-word"), authority = await item("dread-authority");
    const resistance = await item("legendary-resistance"), trait = await item("undead-restoration");
    const prepare = status => gm(PREPARE, { token: knight.id, status });
    const use = (id, answer="cancel") => gm(USE, { token: knight.id, target: fighter.id, item: id, answer });
    const said = r => `windows ${JSON.stringify(r?.windows)}, ${r?.cards?.length} card(s), legendary actions ${r?.before?.legact} → ${r?.after?.legact}`;
    const passes = (r, what, spent=1) => ctx.expect((r?.windows?.length === 0) && (r.cards.length === 1) && (r.after.legact === r.before.legact - spent), `${what}: no window, it goes through (${said(r)})`);
    const refused = (r, what) => ctx.expect((r?.windows?.length === 1) && (r.windows[0].filter(l => REASON.test(l)).length === 1) && (r.windows[0].length === 1)
      && !r.cards.length && (r.after.legact === r.before.legact) && !r.noted && !r.told, `${what}: one window with that reason alone; given up, nothing spent (${said(r)})`);

    // Combat, the Guerrier's turn.
    await ctx.startCombat([fighter, knight]);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId; };
    const order = (await state()).combatants;
    for ( const [t, value] of [[fighter, 20], [knight, 5]] ) await ctx.call("set-initiative", { combatantId: order.find(x => x.tokenId === t.id).id, value, combatId: ctx.ownCombat });
    const turnOf = async token => { for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1500); } return (await current()) === token.id; };
    if ( !ctx.expect(await turnOf(fighter), "combat: the Guerrier's turn") ) return;

    // 1. The control.
    const budget = async () => { const b = await ctx.engine("budget", { tokenId: knight.id }); return JSON.stringify([b?.action, b?.bonus, b?.reaction]); };
    await prepare(null);
    const whole = await budget();
    passes(await use(lunge), "1. no condition, Lunge");
    ctx.expect((await budget()) === whole, `1. the turn budget is untouched ([action, bonus, reaction] ${whole} → ${await budget()})`);

    // 2. Each condition.
    for ( const status of CONDITIONS ) {
      const statuses = await prepare(status);
      ctx.expect(statuses?.includes("incapacitated"), `2. ${status}: the creature is Incapacitated (${statuses})`);
      refused(await use(lunge), `2. ${status}, Lunge`);
    }
    await prepare("stunned");
    refused(await use(word), "2. stunned, Fell Word (a saving throw)");

    // 3. The legendary action that casts a spell.
    await prepare("stunned");
    refused(await use(authority), "3. stunned, Dread Authority (casts Command)");

    // 4. Done anyway.
    await prepare("stunned");
    const forced = await use(lunge, "go");
    ctx.expect((forced?.windows?.length === 1) && (forced.cards.length === 1) && forced.cards[0].overridden?.some(l => REASON.test(l)),
      `4. stunned, Lunge done anyway: one window, one card that carries the reason (${said(forced)}, ${JSON.stringify(forced?.cards)})`);
    ctx.expect(forced?.after?.legact === forced?.before?.legact - 1, `4. one legendary action spent, once (${forced?.before?.legact} → ${forced?.after?.legact})`);
    ctx.expect((forced?.told === 1) && (forced.alerts === 1), `4. the GM is told, once (${forced?.told} report, ${forced?.alerts} alert)`);

    const blade = await use(await item("dread-blade"));
    ctx.expect((blade?.windows?.length === 0) && (blade.cards.length === 1), `4. the Dread Blade attack it announced: no second window (${said(blade)})`);

    // 5. What is not an action.
    await prepare("stunned");
    const lend = type => gm(`const [i] = await canvas.tokens.get(args.token).actor.createEmbeddedDocuments("Item", [{ type: "feat", name: "Legendary test, " + args.type,
      system: { activities: { dasLegendaryTst0: { _id: "dasLegendaryTst0", type: "utility", activation: { type: args.type, value: 1, override: false } } } } }]); return i.id;`, { token: knight.id, type });
    const shield = await use(resistance);
    ctx.expect((shield?.windows?.length === 0) && (shield.cards.length === 1), `5. stunned, the Legendary Resistance feature: no window (${said(shield)}, resistances ${shield?.before?.legres} → ${shield?.after?.legres})`);
    passes(await use(trait), "5. stunned, a trait (no activation)", 0);
    passes(await use(await lend("special")), "5. stunned, a special activation", 0);
    passes(await use(await lend("lair")), "5. stunned, a lair action", 0);
    await prepare("stunned");
    const toll = await ctx.ensureItem(cleric, TOLL, { system: { method: "atwill" } });
    ctx.restore(() => gm(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`));
    await ctx.engine("rigD20", { face: 1, count: 2 });
    const cast = await ctx.use({ tokenId: cleric.id, itemId: toll, activityType: "save", targetTokenIds: [knight.id], usageConfig: { [MODULE_ID]: { legendary: "always" } } });
    const save = (await ctx.settle(cast.usageMessageId))?.targets?.find(t => t.token?.endsWith(knight.id))?.save;
    ctx.expect((save?.resisted === true) && (save.success === true), `5. stunned, a failed Wisdom save (${save?.total}) turned into a success by Legendary Resistance (${JSON.stringify(save)})`);

    // 6. The condition ended; then its own turn.
    await prepare(null);
    passes(await use(lunge), "6. the condition ended, Lunge");
    if ( ctx.expect(await turnOf(knight), "6. the Death Knight's own turn") ) {
      await prepare(null);
      const own = await ctx.engine("issues", { tokenId: knight.id, itemId: lunge });
      ctx.expect((own.length === 1) && !REASON.test(own[0]), `6. its own turn, no condition: the turn is the only reason (${own.join(" | ")})`);
    }

    // 7. Out of combat; dead.
    await ctx.endCombat();
    await prepare("stunned");
    refused(await use(lunge), "7. out of combat, stunned, Lunge");
    const cells = () => gm(`const items = canvas.tokens.get(args.token).actor.items, ui = game.modules.get("${MODULE_ID}").api.ui;
      return args.ids.map(id => ui.cell(items.get(id).system.activities.contents[0]).issues);`, { token: knight.id, ids: [lunge, authority, resistance] });
    const grey = await cells();
    ctx.expect((grey?.[0]?.length === 1) && REASON.test(grey[0][0]) && (grey[1].length === 1) && REASON.test(grey[1][0]) && !grey[2].length,
      `7. for an interface: Lunge and Dread Authority have the reason, Legendary Resistance none (${JSON.stringify(grey)})`);
    await prepare(null);
    const free = await cells();
    ctx.expect(free?.length && free.every(l => !l.length), `7. for an interface, no condition: no reason (${JSON.stringify(free)})`);
    await prepare("dead");
    refused(await use(lunge), "7. dead, Lunge");
  }
};
