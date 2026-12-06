/**
 * Floating hit point numbers: who sees them, and the GM's manual changes kept silent (2026-12-02, Discord request: a GM who fudges
 * NPC hit points saw every change shown to the players). World settings `floatHpPc`, `floatHpNpc` (everyone / GMs only / nobody) and
 * `floatHpGmSilent`; each client's decision is read from `api.floats.hpTrace()` (ui/feedback.mjs).
 *
 * A temporary scene with two linked tokens: an NPC no player owns, and a creature owned by « claude player » (a player character for
 * the setting). GM client, then the player client (bench only, `players: true`):
 *  1. defaults (everyone, everyone, silent): the GM edits the NPC's HP on the sheet → no number, GM nor player;
 *  2. the GM edits it through the token HP bar (`modifyTokenAttribute`) → no number;
 *  3. damage applied from a chat card (`applyDamage` with `originatingMessage`, as dnd5e's chat menu does) → shown on both clients;
 *     healing from a card → shown;
 *  4. an engine update marked `hpByEngine` → shown;
 *  5. NPCs « GMs only »: card damage on the NPC → GM yes, player no; the player character (« everyone ») → both;
 *  6. NPCs « nobody » → neither;
 *  7. the switch off: the GM's sheet edit shows again (NPCs back to « everyone »);
 *  8. the player edits their own creature's HP by hand → shown (only a GM's manual change is silent).
 * Each trace record also carries `silent`, the verdict the hook `dnd5e-combat.hpChange` publishes (2026-12-06: Combat UI's cards).
 * Put back: the settings, the scene and actors, the active and viewed scene.
 */

/** Player or GM side: wait for the test scene, then the trace records about one actor since `since`. */
const TRACE = `
  for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === args.scene)); i++ ) await new Promise(r => setTimeout(r, 150));
  const api = game.modules.get("dnd5e-combat")?.api;
  return { user: game.user.name, gm: game.user.isGM, onScene: canvas.scene?.id === args.scene,
    trace: (api?.floats?.hpTrace?.() ?? []).filter(r => (r.at >= args.since) && args.actors.includes(r.actor)) };`;

/** Player side: change the owned creature's HP by hand. */
const PLAYER_EDIT = `
  const actor = game.actors.get(args.actor);
  await actor.update({ "system.attributes.hp.value": actor.system.attributes.hp.value - 1 });
  return { done: true, user: game.user.name };`;

const sleep = ms => new Promise(r => setTimeout(r, ms));

export default {
  name: "floating hit point numbers: who sees them, GM's manual changes silent (GM and player)",
  players: true,

  async run(ctx) {
    const gm = async (code, args) => (await ctx.call("run-script", { code, ...(args ? { args } : {}), waitMs: 30000 }))?.result;
    const show = r => JSON.stringify(r);

    // Settings this scenario checks: fixed, then put back.
    const set = async (key, value) => {
      const r = await ctx.engine("setting", { key, value }).catch(err => ({ error: err.message }));
      return r;
    };
    for ( const [key, value] of [["floatSystem", true], ["floatHpPc", "all"], ["floatHpNpc", "all"], ["floatHpGmSilent", true]] ) {
      const before = await ctx.engine("setting", { key }).catch(() => null);
      if ( before && ("before" in before) ) ctx.restore(() => ctx.engine("setting", { key, value: before.before }));
      await set(key, value);
    }

    const setup = await gm(`
      const TEST = { "dnd5e-combat": { test: true } };
      await game.settings.set("dnd5e-combat", "feedbackText", true);
      const previous = { viewed: canvas.scene?.id ?? null, active: game.scenes.active?.id ?? null };
      const player = game.users.getName("claude player");
      if ( !player ) return { error: "no « claude player » user" };
      const scene = await Scene.create({ name: "DAS HP numbers (test)", width: 2000, height: 1000, padding: 0,
        grid: { size: 100, distance: 5, units: "ft" }, tokenVision: false, fog: { exploration: false },
        environment: { globalLight: { enabled: true } }, flags: TEST });
      const make = (name, ownership) => Actor.implementation.create({ name, type: "npc", img: "icons/svg/mystery-man.svg", ownership,
        system: { attributes: { hp: { value: 80, max: 80 } } }, flags: TEST });
      const npc = await make("DAS HP NPC", { default: 0 });
      const pc = await make("DAS HP PC", { default: 0, [player.id]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER });
      await scene.createEmbeddedDocuments("Token", [npc, pc].map((a, i) => ({ name: a.name, actorId: a.id, actorLink: true,
        x: 500 + (i * 600), y: 400 })));
      await scene.activate();
      await scene.view();
      for ( let i = 0; (i < 40) && !(canvas.ready && (canvas.scene?.id === scene.id)); i++ ) await new Promise(r => setTimeout(r, 150));
      return { previous, scene: scene.id, npc: npc.id, pc: pc.id, npcUuid: npc.uuid, pcUuid: pc.uuid, pcOwned: pc.hasPlayerOwner,
        npcOwned: npc.hasPlayerOwner };`);
    if ( !ctx.expect(setup?.npc && setup.pcOwned && !setup.npcOwned, `temporary scene, an NPC and a player-owned creature (${setup?.error ?? "ok"})`) ) return;
    ctx.restore(() => gm(`
      if ( args.previous.active ) await game.scenes.get(args.previous.active)?.activate();
      if ( args.previous.viewed ) await game.scenes.get(args.previous.viewed)?.view();
      await game.scenes.get(args.scene)?.delete();
      await Actor.implementation.deleteDocuments([args.npc, args.pc].filter(id => game.actors.get(id)));
      return true;`, setup).catch(err => ctx.log(`cleanup: ${err.message}`)));

    const actors = [setup.npcUuid, setup.pcUuid];
    // Act on the GM's client, wait for the decision (250 ms wait for the marker) on both clients, return both traces about `who`.
    const step = async (label, code, who) => {
      const since = Date.now() - 2000;
      const done = await gm(code, setup);
      await sleep(1200);
      const g = await gm(TRACE, { scene: setup.scene, since, actors });
      const p = await ctx.asPlayer(TRACE, { scene: setup.scene, since, actors });
      const pick = r => (r?.trace ?? []).filter(t => t.actor === who).at(-1) ?? null;
      const out = { gm: pick(g), player: pick(p), playerOnScene: p?.onScene, done };
      ctx.log(`${label}: ${show(out)}`);
      return out;
    };
    const npc = setup.npcUuid;
    const pc = setup.pcUuid;
    const hpDown = (id, n) => `const a = game.actors.get(args.${id}); await a.update({ "system.attributes.hp.value": a.system.attributes.hp.value - ${n} }); return true;`;
    const card = (id, value, type) => `
      const a = game.actors.get(args.${id});
      const msg = await ChatMessage.implementation.create({ content: "DAS HP numbers (test)", flags: { "dnd5e-combat": { test: true } } });
      await a.applyDamage([{ value: ${value}, type: "${type}" }], { isDelta: true, originatingMessage: msg });
      await msg.delete();
      return true;`;

    // The player's canvas must show the test scene before the first change (a client without a canvas decides nothing).
    const ready = await ctx.asPlayer(TRACE, { scene: setup.scene, since: Date.now(), actors });
    ctx.expect(ready?.onScene, `the player client shows the test scene before the first change (${ready?.onScene})`);
    await sleep(500);

    // 1. The GM edits the NPC's HP on the sheet (a plain update).
    let r = await step("GM sheet edit, NPC", hpDown("npc", 3), npc);
    ctx.expect(r.playerOnScene, `the player client shows the test scene (${r.playerOnScene})`);
    ctx.expect(r.gm && (r.gm.source === null) && (r.gm.shown === false), `GM sheet edit: no number on the GM's client (${show(r.gm)})`);
    ctx.expect(r.player && (r.player.shown === false), `GM sheet edit: no number on the player's client (${show(r.player)})`);
    ctx.expect(r.gm?.silent === true && r.player?.silent === true, `GM sheet edit: told silent on both clients (hook hpChange) (${show(r)})`);

    // 2. The GM uses the token HP bar.
    r = await step("GM token bar, NPC", `const a = game.actors.get(args.npc); await a.modifyTokenAttribute("attributes.hp", -2, true, true); return true;`, npc);
    ctx.expect(r.gm?.source === "bar" && r.gm.shown === false, `GM token bar: no number on the GM's client (${show(r.gm)})`);
    ctx.expect(r.player?.source === "bar" && r.player.shown === false, `GM token bar: no number on the player's client (${show(r.player)})`);
    ctx.expect(r.player?.silent === true, `GM token bar: told silent on the player's client (${show(r.player)})`);

    // 3. Damage, then healing, from a chat card.
    r = await step("card damage, NPC", card("npc", 4, "fire"), npc);
    ctx.expect(r.gm?.source === "applied" && r.gm.shown === true && r.gm.value === -4, `card damage: shown on the GM's client (${show(r.gm)})`);
    ctx.expect(r.player?.source === "applied" && r.player.shown === true, `card damage: shown on the player's client (${show(r.player)})`);
    ctx.expect(r.gm?.silent === false && r.player?.silent === false, `card damage: not silent (${show(r)})`);
    r = await step("card healing, NPC", card("npc", 3, "healing"), npc);
    ctx.expect(r.gm?.kind === "healing" && r.gm.shown === true && r.player?.shown === true,
      `card healing: shown on both clients (${show(r)})`);

    // 4. An engine update marked hpByEngine (the engine's direct writes: Relentless Rage, Undead Fortitude, shared coven HP…).
    r = await step("engine update, NPC",
      `const a = game.actors.get(args.npc); await a.update({ "system.attributes.hp.value": a.system.attributes.hp.value - 2 }, { "dnd5e-combat": { hpByEngine: true } }); return true;`, npc);
    ctx.expect(r.gm?.source === "engine" && r.gm.shown === true && r.player?.shown === true, `engine update: shown on both clients (${show(r)})`);

    // 5. NPCs for GMs only.
    await set("floatHpNpc", "gm");
    r = await step("NPCs GMs only, card damage on the NPC", card("npc", 5, "cold"), npc);
    ctx.expect(r.gm?.shown === true && r.gm.audience === "gm", `NPCs « GMs only »: the GM sees the NPC's damage (${show(r.gm)})`);
    ctx.expect(r.player?.shown === false && r.player.pc === false, `NPCs « GMs only »: the player does not (${show(r.player)})`);
    r = await step("NPCs GMs only, card damage on the player character", card("pc", 5, "cold"), pc);
    ctx.expect(r.gm?.shown === true && r.player?.shown === true && r.player.pc === true && r.player.audience === "all",
      `player characters « everyone »: both clients see the PC's damage (${show(r)})`);

    // 6. NPCs for nobody.
    await set("floatHpNpc", "none");
    r = await step("NPCs nobody, card damage on the NPC", card("npc", 2, "acid"), npc);
    ctx.expect(r.gm?.shown === false && r.player?.shown === false, `NPCs « nobody »: no client shows it (${show(r)})`);

    // 7. The switch off: the GM's manual change shows again.
    await set("floatHpNpc", "all");
    await set("floatHpGmSilent", false);
    r = await step("switch off, GM sheet edit, NPC", hpDown("npc", 3), npc);
    ctx.expect(r.gm?.shown === true && r.player?.shown === true, `GM's manual changes not silent: shown on both clients (${show(r)})`);
    ctx.expect(r.player?.silent === false, `switch off: the GM's manual change is not silent (${show(r.player)})`);
    await set("floatHpGmSilent", true);

    // 8. The player edits their own creature by hand.
    const since = Date.now() - 2000;
    const edit = await ctx.asPlayer(PLAYER_EDIT, { actor: setup.pc });
    await sleep(1200);
    const g = await gm(TRACE, { scene: setup.scene, since, actors });
    const p = await ctx.asPlayer(TRACE, { scene: setup.scene, since, actors });
    const gmSide = (g?.trace ?? []).filter(t => t.actor === pc).at(-1);
    const playerSide = (p?.trace ?? []).filter(t => t.actor === pc).at(-1);
    ctx.log(`player's own edit: ${show({ edit, gmSide, playerSide })}`);
    ctx.expect(edit?.user === "claude player" && gmSide?.shown === true && playerSide?.shown === true && gmSide.source === null,
      `the player's own change by hand is shown (only a GM's is silent) (${show({ gmSide, playerSide })})`);
  }
};
