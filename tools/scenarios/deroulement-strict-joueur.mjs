/**
 * Turn spec TRN-62 (§417): "Strict" (`refusalMode`) on the PLAYER side — real "claude player" client, owner of the Mage des refus, opened
 * by the test bench (`players: true`). "Arène des refus" (`node tools/arene-refus.mjs`): the player casts Fire Bolt from their client at
 * the Cible lointaine (155 ft, out of range).
 *  1. Strict: the refusal window opens on the player's client with the reasons and "Give up" only (no "Use anyway"); given up, nothing
 *     goes.
 *  2. Opposite, "Window": the same window on the player's client offers "Use anyway"; given up, nothing goes.
 * The GM side of both modes is `deroulement-refus`. The setting is put back.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Action impossible, Strict: the player can only give up, the window keeps \"Use anyway\" in Window mode",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    const { sceneId } = await ctx.scene();
    const mage = await ctx.token("Mage des refus");
    const far = await ctx.token("Cible lointaine des refus");
    const bolt = await ctx.ensureItem(mage, `${PHB}phbsplFireBolt00`);
    const { data: mtok } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const before = (await ctx.engine("setting", { key: "refusalMode" }))?.now ?? "level";
    const mode = value => ctx.engine("setting", { key: "refusalMode", value });
    ctx.restore(() => mode(before));
    const closeAll = () => ctx.asPlayer(`for ( const app of foundry.applications.instances.values() ) {
        if ( app.element?.classList?.contains("dnd5e-combat-legality") ) await app.close();
      } return true;`).catch(() => null);
    ctx.restore(closeAll);

    const who = await ctx.asPlayer(`
      const scene = game.scenes.get(args.scene);
      if ( canvas.scene?.id !== scene.id ) { await scene.view(); await new Promise(r => setTimeout(r, 4000)); }
      const actor = game.actors.get(args.actor);
      return { gm: game.user.isGM, owner: !!actor?.isOwner, activeGM: !!game.users.activeGM };`, { scene: sceneId, actor: mtok.actorId });
    if ( !ctx.expect(!who?.gm && who?.owner && who?.activeGM, `a player client owning the Mage, an active GM (${JSON.stringify(who)})`) ) return;

    /** The player targets the far dummy and casts from the item, as a click on the sheet: nothing confirmed beforehand. */
    const castAsPlayer = () => ctx.asPlayer(`
      const token = canvas.tokens.get(args.token);
      canvas.tokens.get(args.far).setTarget(true, { releaseOthers: true });
      const activity = token.actor.items.get(args.item).system.activities.find(a => a.type === "attack");
      activity.use();
      return true;`, { token: mage.id, far: far.id, item: bolt });
    /** The engine's legality window on the player's client: its buttons and text, or null. */
    const playerWindow = () => ctx.asPlayer(`
      for ( let i = 0; i < 12; i++ ) {
        const app = [...foundry.applications.instances.values()].find(a => a.element?.classList?.contains("dnd5e-combat-legality"));
        if ( app ) return { buttons: [...app.element.querySelectorAll("button[data-action]")].map(b => b.dataset.action),
          text: app.element.innerText.slice(0, 300) };
        await new Promise(r => setTimeout(r, 500));
      }
      return null;`);

    for ( const value of ["strict", "window"] ) {
      await mode(value);
      await pause(1000);
      const since = await ctx.lastMessageId();
      await castAsPlayer();
      const w = await playerWindow();
      if ( !ctx.expect(!!w, `${value}: the refusal window opens on the player's client`) ) { await closeAll(); continue; }
      if ( value === "strict" ) {
        ctx.expect(!w.buttons.includes("go") && w.buttons.includes("cancel"), `strict: only "Give up" for the player (${w.buttons.join(", ")})`);
      } else {
        ctx.expect(w.buttons.includes("go") && w.buttons.includes("cancel"), `opposite, window: "Use anyway" offered to the player (${w.buttons.join(", ")})`);
      }
      ctx.expect(/range|portée/i.test(w.text), `${value}: the reason is shown (${w.text.replace(/\s+/g, " ").slice(0, 120)})`);
      await closeAll();
      await pause(2000);
      const after = await ctx.messagesSince(since);
      ctx.expect(!after.some(m => ["usage", "attack"].includes(m.type)), `${value}: given up, nothing goes (${after.map(m => m.type).join(", ") || "no message"})`);
    }
  }
};
