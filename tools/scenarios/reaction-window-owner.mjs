/**
 * Reactions spec REA-11 (§38.6, §418): the reaction window opens for the player of the creature that reacts; never for the attacking
 * player. « Arène des refus » (`node tools/arene-refus.mjs`), a real player client (« claude player », owner of the Guerrier des
 * refus, opened by the test bench: `players: true`), in combat: the Guerrier (20) beside the Mannequin des refus (10, a GM creature).
 * A test feat lent to the Mannequin, its rule set in the world overlay: { on: "isAttacked", do: [{ type: "use", activity }] }.
 *  1. The player attacks the Mannequin with the Guerrier's greatsword (the « before the attack » window runs on the attacker's client):
 *     the Mannequin's window opens at the GM, not at the attacking player.
 *  2. The Mannequin (moved by the GM) leaves the Guerrier's reach: the Guerrier's Opportunity Attack window opens at its player, not
 *     at the GM.
 * The third case — no player connected, the window opens at the active GM — is the scenario `deroulement-reactions` (played without
 * a player client). Every window is declined. `refusalMode` off for the run (the Mannequin moves outside its turn). Puts back
 * positions, Hit Points, settings, the test feat, the overlay and the combat.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const FEAT = "essai-reaction-qui-repond-das";
const ACTIVITY = "essaiReactQui001";
const RULE = { triggers: [{ on: "isAttacked", do: [{ type: "use", activity: ACTIVITY }] }] };

export default {
  name: "reactions REA-11 — the window opens for the reacting creature's player, never for the attacking player",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const fighter = await ctx.token("Guerrier des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const sword = await ctx.itemId(fighter.id, "greatsword");
    if ( !ctx.expect(!!sword, "the Guerrier has its greatsword") ) return;
    const script = async (code, args={}) => (await ctx.call("run-script", { waitMs: 8000, args, code }))?.result;
    const grid = await ctx.gridSize();
    const where = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data;
    const home = { fighter: await where(fighter), dummy: await where(dummy) };
    const place = (t, x, y) => script(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, action: "blink" }], { "${MODULE_ID}": { cleared: true } }); return true;`, { id: t.id, x, y });
    ctx.restore(() => place(fighter, home.fighter.x, home.fighter.y).catch(() => {}));
    ctx.restore(() => place(dummy, home.dummy.x, home.dummy.y).catch(() => {}));
    const hp = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp));

    const settings = {};
    for ( const key of ["reactionPrompts", "refusalMode"] ) settings[key] = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(async () => { for ( const [key, value] of Object.entries(settings) ) await ctx.engine("setting", { key, value }).catch(() => {}); });
    await ctx.engine("setting", { key: "reactionPrompts", value: "ask" });
    await ctx.engine("setting", { key: "refusalMode", value: "off" });

    const itemData = { name: "Test: react when attacked", type: "feat", img: "icons/svg/shield.svg",
      system: { identifier: FEAT, activities: { [ACTIVITY]: { _id: ACTIVITY, type: "utility", name: "React",
        activation: { type: "reaction", value: 1 }, range: { units: "self" } } } } };
    await ctx.call("upsert-actor-item", { actorId: dummy.actorId, itemData, match: { path: "system.identifier", value: FEAT } });
    const lent = await ctx.itemId(dummy.id, FEAT);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: dummy.actorId, itemId: lent }).catch(() => {}));
    const { before } = await ctx.engine("overrideContent", { identifier: FEAT, entry: RULE });
    ctx.restore(() => ctx.engine("overrideContent", { identifier: FEAT, entry: before }).catch(() => {}));

    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = canvas.tokens.get(args.fighter)?.actor;
      return { user: game.user.name, gm: game.user.isGM, activeGM: game.users.activeGM?.name ?? null, owner: !!actor?.isOwner,
        active: !!game.modules.get("${MODULE_ID}")?.api?.active };`, { scene: sceneId, fighter: fighter.id });
    ctx.log(`player client: ${JSON.stringify(who)}`);
    if ( !ctx.expect(!who.gm && who.owner && who.activeGM && who.active, "a player client owning the Guerrier, an active GM, the Core active") ) return;

    // Side by side, the Mannequin east of the Guerrier; in combat, the Guerrier's turn.
    const side = { x: home.fighter.x + grid, y: home.fighter.y };
    await place(dummy, side.x, side.y);
    await pause(800);
    const state = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
    const current = async () => { const c = await state(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
    await ctx.startCombat([fighter, dummy]);
    const combat = await state();
    for ( const [t, n] of [[fighter, 20], [dummy, 10]] ) {
      await ctx.call("set-initiative", { combatantId: combat.combatants.find(x => x.tokenId === t.id).id, value: n, combatId: ctx.ownCombat });
    }
    for ( let i = 0; (i < 3) && ((await current()) !== fighter.id); i++ ) { await ctx.call("previous-turn", { combatId: ctx.ownCombat }); await pause(1500); }
    if ( !ctx.expect((await current()) === fighter.id, "combat: the Guerrier's turn") ) return;

    /** A reaction window of `name` at the GM, declined; or null. */
    const atGm = async (name, ms) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 800 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${name}`) && (w.buttons ?? []).some(b => b.action === "none"));
        if ( d ) { await ctx.call("answer-dialog", { id: d.id, button: "none" }).catch(() => {}); return d.title; }
      }
      return null;
    };
    /** A reaction window at the player (class `dnd5e-combat-reaction`), declined; its title, or null. */
    const atPlayer = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(600) ) {
        const title = await ctx.asPlayer(`
          const w = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.classList?.contains("dnd5e-combat-reaction"));
          if ( !w ) return null;
          const title = w.title;
          w.element.querySelector('button[data-action="none"]')?.click();
          return title;`);
        if ( title ) return title;
      }
      return null;
    };
    ctx.restore(async () => { await atPlayer(300).catch(() => {}); for ( const t of [fighter, dummy] ) await atGm(t.name, 300); });

    // 1. The player attacks: the Mannequin's window opens at the GM, not at the player.
    const attack = ctx.asPlayer(`
      try {
        canvas.tokens.get(args.dummy)?.setTarget(true, { releaseOthers: true });
        const item = canvas.tokens.get(args.fighter).actor.items.get(args.sword);
        const activity = item.system.activities.find(a => a.type === "attack");
        await activity.use({ "${MODULE_ID}": { confirmed: true } }, { configure: false }, {});
        return { ok: true };
      } catch(err) { return { error: String(err?.message ?? err).slice(0, 300) }; }`, { dummy: dummy.id, fighter: fighter.id, sword });
    const [gmSide, playerSide] = await Promise.all([atGm(dummy.name, 12000), atPlayer(12000)]);
    const used = await attack;
    ctx.expect(!used?.error, `the player attacks with the Guerrier (${JSON.stringify(used)})`);
    ctx.expect(!!gmSide, `REA-11: the Mannequin's « before the attack » window opens at the GM (${gmSide ?? "none"})`);
    ctx.expect(!playerSide, `REA-11: never at the attacking player${playerSide ? ` (« ${playerSide} » opened at the player)` : ""}`);
    await pause(4000);

    // 2. The Mannequin leaves the Guerrier's reach: the Guerrier's window opens at its player, not at the GM.
    await place(fighter, home.fighter.x, home.fighter.y);
    await place(dummy, side.x, side.y);
    await pause(1000);
    const move = ctx.engine("move", { tokenId: dummy.id, point: { x: side.x + 3 * grid + grid / 2, y: side.y + grid / 2 }, stopAfterMs: 15000 },
      { timeoutMs: 30000 }).catch(() => null);
    const [player2, gm2] = await Promise.all([atPlayer(12000), atGm(fighter.name, 12000)]);
    await move;
    ctx.expect(!!player2, `REA-11: the Guerrier's Opportunity Attack window opens at its player (${player2 ?? "none"})`);
    ctx.expect(!gm2, `REA-11: not at the GM while the player is connected${gm2 ? ` (« ${gm2} »)` : ""}`);
    await pause(2000);

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
