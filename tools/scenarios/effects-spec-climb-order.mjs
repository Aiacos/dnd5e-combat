/**
 * Effects spec EFF-42 (journal §192, §193): the "Climbing" or "On the ceiling" status goes before the engine makes the creature fall —
 * the order read from the GM client's document hooks (the status effect deleted, dnd5e's "Falling" created, the elevation lowered),
 * on the « Escalade » scene of `dnd-6` (a wall, a ceiling Surface at 20 ft, the Guerrier against the wall). Rules "2024".
 *  1. Climbs 2 squares, lets go: the Climbing status is deleted before "Falling" is created and before the elevation goes down; the
 *     engine's log says « lets go of the wall (fell) ».
 *  2. Climbs again, is knocked Prone on the wall: the same order; the log says « falls off the wall (… fell) ».
 *  3. Spider Climb lent and cast on itself, on the ceiling, lets go: the On the ceiling status goes first, the same way.
 * Put back: the recorder, the rules, the position, the mode, the scale, the statuses, Hit Points, the spell.
 */
const MODULE_ID = "dnd5e-combat";
const SPIDER_CLIMB = "Compendium.dnd-players-handbook.spells.phbsplSpiderClim";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** On the GM client: each event, in order — a hold status deleted, "Falling" created, the elevation lowered. */
const RECORD = `
  if ( window.__dasClimbHooks ) for ( const [h, id] of window.__dasClimbHooks ) Hooks.off(h, id);
  const list = [];
  const mine = doc => doc?.parent?.id === args.actorId || doc?.parent?.token?.id === args.tokenId || doc?.id === args.tokenId;
  window.__dasClimbOrder = list;
  window.__dasClimbHooks = [
    ["deleteActiveEffect", Hooks.on("deleteActiveEffect", e => {
      if ( !mine(e) ) return;
      for ( const s of ["climbing", "ceiling"] ) if ( e.statuses?.has(s) ) list.push({ ev: "hold-off", status: s, t: performance.now() });
    })],
    ["createActiveEffect", Hooks.on("createActiveEffect", e => {
      if ( mine(e) && e.statuses?.has("falling") ) list.push({ ev: "falling", t: performance.now() });
    })],
    ["updateToken", Hooks.on("updateToken", (doc, changes) => {
      if ( (doc.id === args.tokenId) && ("elevation" in changes) ) list.push({ ev: "elevation", value: changes.elevation, t: performance.now() });
    })]
  ];
  return true;`;
const UNRECORD = "if ( window.__dasClimbHooks ) for ( const [h, id] of window.__dasClimbHooks ) Hooks.off(h, id); window.__dasClimbHooks = null; return true;";

export default {
  scene: "Escalade",
  name: "effects spec — the Climbing or On the ceiling status goes before the fall (wall, Prone on the wall, ceiling)",

  async run(ctx) {
    const hero = await ctx.token("Guerrier");
    const home = await ctx.position(hero);
    const hp0 = await ctx.hp(hero);
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args: { tokenId: hero.id, actorId: hero.actorId, ...args } }))?.result;
    const reset = async () => {
      await ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { movementAction: "walk", "texture.scaleY": 1,
        [`flags.${MODULE_ID}.climb`]: null, [`flags.${MODULE_ID}.ceilingFlip`]: null } }).catch(() => {});
      await ctx.call("move-token", { tokenId: hero.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      for ( const statusId of ["prone", "falling", "climbing", "ceiling"] ) await ctx.call("set-status", { tokenId: hero.id, statusId, active: false }).catch(() => {});
      await ctx.setHp(hero, hp0).catch(() => {});
      await pause(800);
    };
    const rules = await ctx.engine("setting", { key: "climbRules", value: "2024" });
    ctx.restore(() => ctx.engine("setting", { key: "climbRules", value: rules?.before ?? "2024" }));
    const facing = await ctx.engine("foreignSetting", { namespace: "core", key: "tokenAutoRotate", value: false });
    ctx.restore(() => ctx.engine("foreignSetting", { namespace: "core", key: "tokenAutoRotate", value: facing?.before ?? true }));
    ctx.restore(reset);
    ctx.restore(() => ctx.removeEffectsFrom(hero, "spider-climb"));
    ctx.restore(() => script(UNRECORD).catch(() => {}));
    const newLog = async before => (await ctx.engineLog()).filter(l => !before.has(l)).join("\n");

    /** Plays `fall` from a hold, then checks the order of the recorded events. */
    const fallOrder = async (label, hold, fall, logPattern) => {
      await pause(1500);
      const s = await ctx.engine("climbState", { tokenId: hero.id });
      if ( !ctx.expect(hold === "ceiling" ? s.ceilingStatus : s.status, `${label}: the ${hold === "ceiling" ? "On the ceiling" : "Climbing"} status is on`) ) return;
      const seen = new Set(await ctx.engineLog());
      await script(RECORD);
      await fall();
      let landed = false;
      for ( let i = 0; (i < 30) && !landed; i++ ) { await pause(400); landed = (await ctx.position(hero)).elevation === home.elevation; }
      await pause(1500);
      const list = (await script("return window.__dasClimbOrder ?? [];")) ?? [];
      await script(UNRECORD);
      const at = ev => list.findIndex(x => (x.ev === ev) && ((ev !== "hold-off") || (x.status === hold)));
      const off = at("hold-off"), falling = at("falling");
      const down = list.findIndex(x => (x.ev === "elevation") && (x.value < (home.elevation + 5)));
      ctx.expect(landed, `${label}: it fell to the ground`);
      ctx.expect((off >= 0) && (down > off), `${label}: the status is deleted before the elevation goes down (${JSON.stringify(list.map(x => x.status ?? x.value ?? x.ev))})`);
      ctx.expect((falling < 0) || (falling > off), `${label}: dnd5e's « Falling », if any, comes after the status is gone (${off} < ${falling})`);
      const log = await newLog(seen);
      ctx.expect(logPattern.test(log), `${label}: the engine's log (${log.split("\n").filter(l => /lets go|falls off/.test(l)).join(" | ") || "no line"})`);
    };

    // 1. Lets go of the wall.
    const up = await ctx.engine("climb", { tokenId: hero.id, cells: 2 });
    if ( ctx.expect(up.done && (up.after.elevation === home.elevation + 10), `climbs 2 squares (${up.after?.elevation} ft)`) ) {
      await fallOrder("lets go of the wall", "climbing", () => ctx.engine("dropDown", { tokenId: hero.id }), /lets go of the wall \(fell\)/);
    }
    await reset();

    // 2. Knocked Prone on the wall.
    const up2 = await ctx.engine("climb", { tokenId: hero.id, cells: 2 });
    if ( ctx.expect(up2.done && (up2.after.elevation === home.elevation + 10), `climbs 2 squares again (${up2.after?.elevation} ft)`) ) {
      await fallOrder("Prone on the wall", "climbing", () => ctx.call("set-status", { tokenId: hero.id, statusId: "prone", active: true }), /falls off the wall \(.*fell\)/);
    }
    await reset();

    // 3. On the ceiling.
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook absent: the ceiling part is not applicable"); return; }
    const spellId = await ctx.ensureItem(hero, SPIDER_CLIMB, { system: { method: "atwill" } });
    await ctx.use({ tokenId: hero.id, itemId: spellId, targetTokenIds: [hero.id], collectMs: 1500 });
    await pause(800);
    const ceil = await ctx.engine("climbCeiling", { tokenId: hero.id });
    if ( ctx.expect(ceil.done && ceil.onCeiling, `Spider Climb: on the ceiling (${ceil.after?.elevation} ft)`) ) {
      await fallOrder("lets go of the ceiling", "ceiling", () => ctx.engine("dropDown", { tokenId: hero.id }), /lets go of the ceiling \(fell\)/);
    }
  }
};
