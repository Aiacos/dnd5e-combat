/**
 * Initiative of a Hidden and of a Frightened creature (audit §821), EFF-07, EFF-48, ROL-20, VIS-73. Hidden by a successful Hide gives
 * Advantage on Initiative, as the Invisible condition it stands for; Frightened gives Disadvantage while the source of the fear is in
 * sight (Initiative is a Dexterity check). dnd5e 6.1.2 knows neither. "Arène des refus", every roll read on its message: mode, number of d20.
 *  1. From the tracker, the Guerrier: a plain roll (control); Hidden; Frightened by the Mage in sight; the Mage behind a wall: plain;
 *     Frightened with no known source: Disadvantage.
 *  2. Two states: Hidden and Invisible, two d20 and no more; Frightened and Poisoned, the same; Hidden with Frightened, Hidden with
 *     Surprised: one d20. The other states alone keep their Initiative: Invisible, Incapacitated, Surprised, Poisoned.
 *  3. Hidden stays as it was after the roll (same effect, same DC); the enemy who does not see the Guerrier is surprised (Disadvantage);
 *     no Advantage once the effect is disabled, nor with the engine's stealth rules off; Advantage with the BG3 ones.
 *  4. The other GM paths: "roll all", "roll NPCs", dnd5e's own Initiative button, the GM's roll request, the combat launch; dnd5e's
 *     roll window, which proposes the right mode; dnd5e's common roll for identical creatures (three Commoners, one Hidden rolls apart).
 *  5. From the player's client: the Initiative button, then the answer to the GM's request (what a roll window calls, no window
 *     clicked), then a mode forced there, which Hidden does not change.
 * Fixed for the run: dnd5e's Initiative rolled, not scored, one roll per creature. Restored: those settings, the effects, the wall, the
 * combats, the Commoners, who spotted the Guerrier (BG3 rules).
 */
const MODULE_ID = "dnd5e-combat";
const TAG = "das-initiative-states";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the GM's client. `states`: "hidden", "hidden-disabled", "frightened" (source unknown), "frightened:<token id>", or a status. */
const LIB = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const actorOf = id => canvas.scene.tokens.get(id).actor;
  const STATUSES = ["invisible", "incapacitated", "surprised", "poisoned", "frightened"];
  const clean = async actor => {
    const ids = actor.effects.filter(e => e.getFlag("world", "${TAG}") || e.getFlag("${MODULE_ID}", "hidden") || STATUSES.some(s => e.statuses.has(s))).map(e => e.id);
    if ( ids.length ) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
  };
  const put = async (id, states) => {
    const actor = actorOf(id);
    await clean(actor);
    const { hiddenEffectData } = await import("/modules/${MODULE_ID}/scripts/adapter/vision/hide.mjs");
    for ( const state of states ) {
      const [name, source] = state.split(":");
      if ( name.startsWith("hidden") ) {
        // DC 40: no passive Perception finds the creature during the run.
        const [effect] = await actor.createEmbeddedDocuments("ActiveEffect", [hiddenEffectData(40, "Hidden (scenario)")]);
        if ( name === "hidden-disabled" ) await effect.update({ disabled: true });
      }
      else if ( name === "frightened" ) {
        const item = source ? actorOf(source).items.contents[0].uuid : null;
        await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Fear (scenario)", img: "icons/svg/terror.svg", statuses: ["frightened"],
          flags: { world: { "${TAG}": true } }, ...(item ? { origin: item, system: { origin: { item } } } : {}) }]);
      }
      else await actor.toggleStatusEffect(name, { active: true });
    }
    await wait(500);
    if ( states.some(s => s.startsWith("hidden")) && !actor.effects.some(e => e.getFlag("${MODULE_ID}", "hidden")) ) throw new Error("the creature was found before its roll");
  };
  const fight = async ids => {
    const combat = await Combat.implementation.create({ scene: canvas.scene.id, active: true });
    await combat.createEmbeddedDocuments("Combatant", ids.map(id => ({ tokenId: id, sceneId: canvas.scene.id, actorId: canvas.scene.tokens.get(id).actorId })));
    return combat;
  };
  /** The Initiative rolls posted since, by token. */
  const read = (known, ids) => {
    const out = {};
    for ( const m of game.messages.filter(m => !known.has(m.id)) ) {
      const roll = m.rolls?.[0];
      if ( !(m.getFlag("core", "initiativeRoll") || m.getFlag("${MODULE_ID}", "groupRollResult")) || (roll?.dice?.[0]?.faces !== 20) ) continue;
      const id = ids.find(id => id === m.speaker.token) ?? ids.find(id => canvas.scene.tokens.get(id).actorId === m.speaker.actor);
      if ( id ) out[id] = { mode: roll.options.advantageMode ?? 0, dice: roll.dice[0].results.length, formula: roll.formula, rolls: (out[id]?.rolls ?? 0) + 1 };
    }
    return out;
  };
  const until = async (test, ms) => { for ( let t = 0; (t < ms) && !test(); t += 250 ) await wait(250); };
`;

export default {
  name: "Initiative — Hidden gives Advantage, Frightened gives Disadvantage, on every way to roll it (audit §821)",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const [fighter, mage, dummy] = await Promise.all(["Guerrier", "Mage", "Mannequin"].map(n => ctx.token(`${n} des refus`)));
    const gm = async (code, args={}) => {
      const r = await ctx.call("run-script", { code: `${LIB}\n${code}`, args, waitMs: 28000 });
      if ( r?.error ) ctx.log(`script: ${JSON.stringify(r.error).slice(0, 300)}`);
      return r?.result;
    };
    const known = await gm(`return game.combats.contents.map(c => c.id);`);
    if ( await gm(`return game.combats.some(c => c.active || (c.scene?.id === canvas.scene.id));`) ) { ctx.log("a combat is already open: not applicable"); return; }
    const all = [fighter.id, mage.id, dummy.id];
    const endCombats = () => gm(`for ( const c of game.combats.contents.filter(c => !args.known.includes(c.id)) ) await c.delete(); return true;`, { known });
    ctx.restore(async () => { await endCombats(); await gm(`for ( const id of args.all ) await clean(actorOf(id)); return true;`, { all }); });
    const settings = await gm(`const was = {};
      for ( const [k, v] of Object.entries({ initiativeScore: "none", initiativeGroupRoll: false }) ) { was[k] = game.settings.get("dnd5e", k); if ( was[k] !== v ) await game.settings.set("dnd5e", k, v); }
      return was;`);
    ctx.restore(() => gm(`for ( const [k, v] of Object.entries(args.settings) ) await game.settings.set("dnd5e", k, v); return true;`, { settings }));
    const stealthRules = async value => ctx.engine("setting", { key: "stealthRules", value });
    const rulesBefore = (await ctx.engine("setting", { key: "stealthRules" }))?.now;
    ctx.restore(() => stealthRules(rulesBefore));
    await stealthRules("2024");

    const said = r => (r ? `mode ${r.mode}, ${r.dice} d20, ${r.rolls} roll(s), ${r.formula}` : "no roll");
    const check = (r, mode, what) => ctx.expect((r?.mode === mode) && (r.dice === (mode ? 2 : 1)) && (r.rolls === 1),
      `${what}: ${{ "1": "Advantage", "0": "a plain roll", "-1": "Disadvantage" }[mode]} (${said(r)})`);

    /** The Guerrier's Initiative rolled by the GM from the tracker, in these states. */
    const tracker = (states, { token=fighter }={}) => gm(`await put(args.id, args.states);
      const known = new Set(game.messages.map(m => m.id)), combat = await fight([args.id]);
      try { await combat.rollInitiative([combat.combatants.contents[0].id]); await wait(400); return read(known, [args.id])[args.id]; }
      finally { await combat.delete(); await clean(actorOf(args.id)); }`, { id: token.id, states });

    // 1. One state.
    check(await tracker([]), 0, "no state, tracker");
    check(await tracker(["hidden"]), 1, "Hidden, tracker");
    const afraid = `frightened:${mage.id}`;
    const sees = async () => (await ctx.engine("sees", { observerId: fighter.id, targetId: mage.id }))?.sees;
    ctx.expect((await sees()) === true, "setup: the Guerrier sees the Mage, source of the fear");
    check(await tracker([afraid]), -1, "Frightened, source in sight, tracker");
    const wall = await gm(`const g = canvas.grid.size, a = canvas.scene.tokens.get(args.a), b = canvas.scene.tokens.get(args.b), y = ((a.y + b.y) / 2) + (g / 2);
      const [w] = await canvas.scene.createEmbeddedDocuments("Wall", [{ c: [a.x - (10 * g), y, a.x + (10 * g), y] }]); await wait(1200); return w.id;`, { a: fighter.id, b: mage.id });
    const dropWall = () => gm(`await canvas.scene.walls.get(args.wall)?.delete(); await wait(800); return true;`, { wall });
    ctx.restore(dropWall);
    ctx.expect((await sees()) === false, "setup: a wall between them, the source is out of sight");
    check(await tracker([afraid]), 0, "Frightened, source out of sight, tracker");
    check(await tracker(["frightened"]), -1, "Frightened, no known source, tracker");
    await dropWall();

    // 2. Two states, and the states that do not change.
    check(await tracker(["hidden", "invisible"]), 1, "Hidden and Invisible, never twice");
    check(await tracker([afraid, "poisoned"]), -1, "Frightened and Poisoned, never twice");
    check(await tracker(["hidden", afraid]), 0, "Hidden and Frightened cancel out");
    check(await tracker(["hidden", "surprised"]), 0, "Hidden and Surprised cancel out");
    for ( const [state, mode] of [["invisible", 1], ["incapacitated", -1], ["surprised", -1], ["poisoned", -1]] ) check(await tracker([state]), mode, `${state} alone, unchanged`);

    // 3. The Hidden effect itself.
    const ambush = await gm(`await put(args.a, ["hidden"]);
      const hidden = () => actorOf(args.a).effects.filter(e => e.getFlag("${MODULE_ID}", "hidden")).map(e => [e.id, e.getFlag("${MODULE_ID}", "hidden").dc, e.disabled].join());
      const known = new Set(game.messages.map(m => m.id)), before = hidden(), combat = await fight([args.a, args.b]);
      try { await combat.rollInitiative(combat.combatants.map(c => c.id)); await wait(1500);
        return { rolls: read(known, [args.a, args.b]), before, after: hidden(), invisible: actorOf(args.a).statuses.has("invisible") }; }
      finally { await combat.delete(); await clean(actorOf(args.a)); }`, { a: fighter.id, b: dummy.id });
    check(ambush?.rolls[fighter.id], 1, "Hidden from the Mannequin, the Guerrier");
    check(ambush?.rolls[dummy.id], -1, "the Mannequin, surprised by the hidden Guerrier");
    ctx.expect((ambush?.before.length === 1) && (ambush.before.join() === ambush.after.join()) && !ambush.invisible, `still Hidden after the roll, same DC, never Invisible (${JSON.stringify([ambush?.before, ambush?.after])})`);
    check(await tracker(["hidden-disabled"]), 0, "the Hidden effect disabled");
    await stealthRules("off");
    check(await tracker(["hidden"]), 0, "stealth left to the GM (setting off)");
    await stealthRules("bg3");
    check(await tracker(["hidden"]), 1, "Hidden with the BG3 stealth rules");
    await stealthRules("2024");
    // The BG3 rules noted on the token who spotted the Guerrier: with the 2024 ones, they would find it at once.
    await gm(`await canvas.scene.tokens.get(args.id).unsetFlag("${MODULE_ID}", "stealth"); return true;`, { id: fighter.id });

    // 4. The other ways to roll, from the GM.
    const byGM = (code, states, ids=all) => gm(`for ( const [id, s] of Object.entries(args.states) ) await put(id, s);
      const known = new Set(game.messages.map(m => m.id)), got = n => () => Object.keys(read(known, args.ids)).length >= n;
      const combat = args.launch ? null : await fight(args.ids);
      try { ${code} await wait(400); return read(known, args.ids); }
      finally { for ( const c of game.combats.contents.filter(c => !args.known.includes(c.id)) ) await c.delete(); for ( const id of args.ids ) await clean(actorOf(id)); }`,
      { states, ids, known, launch: /combatLaunch/.test(code) });
    // The Mage and the Guerrier are allies: neither is surprised by the other. The Mannequin is, by the hidden Guerrier.
    let r = await byGM(`await combat.rollAll();`, { [fighter.id]: ["hidden"], [mage.id]: [`frightened:${fighter.id}`], [dummy.id]: ["invisible"] });
    check(r?.[fighter.id], 1, "roll all, the Guerrier Hidden");
    check(r?.[mage.id], -1, "roll all, the Mage Frightened by the Guerrier");
    check(r?.[dummy.id], 0, "roll all, the Mannequin Invisible, surprised by the hidden Guerrier");
    const ways = { "roll NPCs": `await combat.rollNPC();`, "dnd5e's Initiative button": `await actorOf(args.ids[0]).rollInitiativeDialog({}, { configure: false });`,
      "the GM's roll request": `const { requestGroupRoll } = await import("/modules/${MODULE_ID}/scripts/runtime/rolls/group-roll.mjs");
        await Promise.race([requestGroupRoll({ actors: [actorOf(args.ids[0])], type: "initiative", combat: combat.id }), wait(12000)]);`,
      "the combat launch": `await game.modules.get("${MODULE_ID}").api.combatLaunch.launch({ participants: [{ uuid: canvas.scene.tokens.get(args.ids[0]).uuid }], npcAuto: true });
        await until(got(1), 8000);` };
    for ( const [way, code] of Object.entries(ways) ) {
      check((await byGM(code, { [dummy.id]: [] }, [dummy.id]))?.[dummy.id], 0, `${way}, the Mannequin with no state`);
      check((await byGM(code, { [dummy.id]: ["hidden"] }, [dummy.id]))?.[dummy.id], 1, `${way}, the Mannequin Hidden`);
      check((await byGM(code, { [dummy.id]: [`frightened:${mage.id}`] }, [dummy.id]))?.[dummy.id], -1, `${way}, the Mannequin Frightened`);
    }

    // dnd5e's roll window: the button it proposes, then that button clicked.
    const windowed = `const known = new Set(foundry.applications.instances.keys()); actorOf(args.ids[0]).rollInitiativeDialog();
      let app = null; await until(() => app = [...foundry.applications.instances.values()].find(a => !known.has(a.id) && a.element?.querySelector('button[data-action="advantage"]')), 6000);
      const button = app?.element.querySelector("button[autofocus]"); proposed = button?.dataset.action ?? null; button?.click(); await until(got(1), 6000);`;
    for ( const [states, mode, action] of [[["hidden"], 1, "advantage"], [[`frightened:${mage.id}`], -1, "disadvantage"], [["hidden", `frightened:${mage.id}`], 0, "normal"]] ) {
      const out = await gm(`let proposed = null; await put(args.ids[0], args.states);
        const posted = new Set(game.messages.map(m => m.id)), got = n => () => Object.keys(read(posted, args.ids)).length >= n, combat = await fight(args.ids);
        try { ${windowed} await wait(400); return { proposed, roll: read(posted, args.ids)[args.ids[0]] }; }
        finally { await combat.delete(); await clean(actorOf(args.ids[0])); }`, { ids: [dummy.id], states });
      ctx.expect(out?.proposed === action, `dnd5e's window, ${states.length === 2 ? "Hidden and Frightened" : action}: it proposes "${action}" (${out?.proposed})`);
      check(out?.roll, mode, "that button clicked");
    }

    // dnd5e's common roll: three identical, unlinked creatures.
    const { "Initiative Commoner": first } = await ctx.cast({ "Initiative Commoner": "mmCommoner000000" }, { near: "Mannequin des refus", disposition: -1 });
    const twins = first ? await gm(`const t = canvas.scene.tokens.get(args.id), data = t.toObject(), g = canvas.grid.size; delete data._id;
      const made = await canvas.scene.createEmbeddedDocuments("Token", [2, 4].map(n => ({ ...data, x: t.x + (n * g) }))); return made.map(m => m.id);`, { id: first.id }) : [];
    ctx.restore(() => gm(`const ids = args.ids.filter(id => canvas.scene.tokens.has(id)); if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Token", ids); return true;`, { ids: twins }));
    if ( ctx.expect(twins?.length === 2, "setup: three unlinked Commoners") ) {
      const trio = [first.id, ...twins];
      const common = await gm(`await game.settings.set("dnd5e", "initiativeGroupRoll", true); await put(args.trio[1], ["hidden"]);
        const known = new Set(game.messages.map(m => m.id)), combat = await fight(args.trio);
        try { await combat.rollNPC(); await wait(600); const of = id => combat.combatants.find(c => c.tokenId === id).initiative;
          return { rolls: read(known, args.trio), values: args.trio.map(of) }; }
        finally { await combat.delete(); await clean(actorOf(args.trio[1])); await game.settings.set("dnd5e", "initiativeGroupRoll", false); }`, { trio });
      check(common?.rolls[trio[1]], 1, "common roll, the Hidden Commoner rolls apart");
      const others = [trio[0], trio[2]].map(id => common?.rolls[id]).filter(Boolean);
      check((others.length === 1) ? others[0] : null, 0, "common roll, one roll for the two others");
      ctx.expect(Number.isFinite(common?.values[0]) && (common.values[2] === common.values[0]), `common roll, both have its result (${JSON.stringify(common?.values)})`);
    }

    // 5. The player.
    const who = await ctx.asPlayer(`if ( canvas.scene?.id !== args.scene ) { await game.scenes.get(args.scene).view(); await new Promise(r => setTimeout(r, 4000)); }
      window.__dasMode = null;
      window.__dasInitiative = Hooks.on("${MODULE_ID}.groupRollPrompt", prompt => { prompt.result = prompt.roll({ mode: window.__dasMode }); });
      return { gm: game.user.isGM, owner: !!game.actors.get(args.actor)?.isOwner };`, { scene: sceneId, actor: fighter.actorId });
    ctx.restorePlayer(`Hooks.off("${MODULE_ID}.groupRollPrompt", window.__dasInitiative); return true;`);
    if ( !ctx.expect(who?.owner && !who.gm, `a player's client that owns the Guerrier (${JSON.stringify(who)})`) ) return;
    const asPlayer = async (states, { request=false, mode=null }={}) => {
      const start = await gm(`await put(args.id, args.states); const known = game.messages.map(m => m.id); const combat = await fight([args.id]); await wait(800); return { known, combat: combat.id };`, { id: fighter.id, states });
      if ( request ) {
        await ctx.asPlayer(`window.__dasMode = args.mode; return true;`, { mode });
        await gm(`const { requestGroupRoll } = await import("/modules/${MODULE_ID}/scripts/runtime/rolls/group-roll.mjs");
          await Promise.race([requestGroupRoll({ actors: [actorOf(args.id)], type: "initiative", combat: args.combat }), wait(12000)]); return true;`, { id: fighter.id, combat: start.combat });
      }
      else await ctx.asPlayer(`await game.actors.get(args.actor).rollInitiativeDialog({}, { configure: false }); return true;`, { actor: fighter.actorId });
      await pause(1200);
      const out = await gm(`const m = game.messages.contents.filter(m => !args.known.includes(m.id)).find(m => m.rolls?.length);
        const r = read(new Set(args.known), [args.id])[args.id]; return r ? { ...r, player: !m.author.isGM } : null;`, { known: start.known, id: fighter.id });
      await endCombats();
      await gm(`await clean(actorOf(args.id)); return true;`, { id: fighter.id });
      if ( !out?.player ) ctx.expect(false, `rolled by the player (${JSON.stringify(out)})`);
      return out;
    };
    for ( const request of [false, true] ) {
      const way = request ? "the player answers the GM's request" : "the player's Initiative button";
      check(await asPlayer([], { request }), 0, `${way}, no state`);
      check(await asPlayer(["hidden"], { request }), 1, `${way}, Hidden`);
      check(await asPlayer([afraid], { request }), -1, `${way}, Frightened`);
      check(await asPlayer(["hidden", afraid], { request }), 0, `${way}, Hidden and Frightened`);
    }
    check(await asPlayer(["hidden"], { request: true, mode: "disadvantage" }), -1, "Disadvantage forced in the request's window, Hidden");
    check(await asPlayer(["hidden"], { request: true, mode: "advantage" }), 1, "Advantage forced in the request's window, Hidden");
  }
};
