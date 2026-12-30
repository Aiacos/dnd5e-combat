/**
 * §192 (batch 2): walking on the ceiling, on the "Climbing" scene of `dnd-6` (a vertical wall at x = 700, a "Ceiling" Surface
 * at 20 ft on the west half, a Surface floor, the Fighter against the wall, the Zombie just south of them).
 *  1. Without a feature (2024 rules): the ceiling is there (perch at 15 ft, 3 cells), but "Climb the ceiling" is not offered.
 *  2. Spider Climb lent and cast on themselves: the feature is recognized from the spell's effect; they gain the ceiling at once
 *     (elevation 15, `climb` mode, `ceiling` flag, "On the ceiling" status in place of "Climbing") and, the "Orient
 *     tokens" setting off, the active GM flips them (`texture.scaleY` −1, the original scale kept).
 *  3. They walk under the ceiling, away from the wall, to above the Zombie (3D occupancy); past the ceiling, no path.
 *  4. The Zombie's basic attack judges them out of reach (10 ft of void: gap of 2 cells): no approach ("tooHigh"), no card,
 *     the Zombie does not move.
 *  5. Back above their cell, they climb down the wall by one cell ("Climbing" status, turned upright), then drop:
 *     dnd5e fall, Prone, no grip status anymore, original scale restored.
 *  6. "House" rules, without the feature: "Climb the ceiling" is offered, at DC 20 Strength (Athletics); a failure leaves them
 *     on the ground, a success places them on the ceiling; slid by the GM off the ceiling, they fall ("no more ceiling").
 * Restores the rules, the orientation setting, the position, the mode, the scale, the HP; the caster's safety net takes the rest.
 */
const MODULE_ID = "dnd5e-combat";
const SPIDER_CLIMB = "Compendium.dnd-players-handbook.spells.phbsplSpiderClim";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  scene: "Escalade",
  name: "plafond — Pattes d'araignée, marche au plafond, hors d'allonge, retournement, descente, chute, DD 20 maison",

  async run(ctx) {
    const packs = await ctx.call("list-compendiums", {}).catch(() => null);
    if ( !JSON.stringify(packs ?? "").includes("dnd-players-handbook.spells") ) { ctx.log("Player's Handbook missing: not applicable"); return; }
    const hero = await ctx.token("Guerrier");
    const zombi = await ctx.token("Zombi");
    const home = await ctx.position(hero);
    const hp0 = await ctx.hp(hero);
    const state = () => ctx.engine("climbState", { tokenId: hero.id });
    const reset = async () => {
      await ctx.call("update-scene-object", { type: "Token", objectId: hero.id, data: { movementAction: "walk", "texture.scaleY": 1,
        [`flags.${MODULE_ID}.climb`]: null, [`flags.${MODULE_ID}.ceilingFlip`]: null } }).catch(() => {});
      await ctx.call("move-token", { tokenId: hero.id, x: home.x, y: home.y, elevation: 0 }).catch(() => {});
      for ( const statusId of ["prone", "falling", "climbing", "ceiling"] ) await ctx.call("set-status", { tokenId: hero.id, statusId, active: false }).catch(() => {});
      await ctx.setHp(hero, hp0).catch(() => {});
      await pause(600);
    };
    const rules = await ctx.engine("setting", { key: "climbRules", value: "2024" });
    ctx.restore(() => ctx.engine("setting", { key: "climbRules", value: rules?.before ?? "2024" }));
    // §246: without the core's automatic rotation, the token on the ceiling is flipped (`ceilingFlip`).
    const facing = await ctx.engine("foreignSetting", { namespace: "core", key: "tokenAutoRotate", value: false });
    ctx.restore(() => ctx.engine("foreignSetting", { namespace: "core", key: "tokenAutoRotate", value: facing?.before ?? true }));
    ctx.restore(reset);
    ctx.restore(() => ctx.removeEffectsFrom(hero, "spider-climb"));
    const statusesOf = async () => (await ctx.effects(hero)).filter(e => !e.disabled).flatMap(e => e.statuses ?? []);
    /** dnd5e's roll window at the GM (house rules): it is confirmed; not found, the engine rolls without a window at the delay. */
    const answerRoll = async () => {
      for ( let i = 0; i < 15; i++ ) {
        const { windows = [] } = await ctx.call("list-dialogs", {}).catch(() => ({}));
        const w = windows.find(w => /RollConfiguration/i.test(w.className ?? "") || /athl/i.test(w.title ?? ""));
        if ( w ) {
          for ( const button of ["roll", "normal", "Roll", "Normal"] ) {
            if ( await ctx.call("answer-dialog", { id: w.id, button }).then(() => true).catch(() => false) ) return true;
          }
          await ctx.call("answer-dialog", { id: w.id, close: true }).catch(() => {});
          return true;
        }
        await pause(400);
      }
      return false;
    };

    // 1. Without a feature: a ceiling, but no menu entry (2024 rules).
    let s = await state();
    if ( !ctx.expect((s.perch === 15) && (s.ceiling?.cells === 3) && s.walls.length, `on the ground against the wall, under a ceiling at 20 ft: perch at ${s.perch} ft, ${s.ceiling?.cells} squares`) ) return;
    ctx.expect(!s.walksCeilings && !s.canCeiling, `without the feature, « Grimper au plafond » is not offered (feature ${s.walksCeilings}, offered ${s.canCeiling})`);

    // 2. Spider Climb cast on themselves: the feature comes from the spell's effect.
    const spellId = await ctx.ensureItem(hero, SPIDER_CLIMB, { system: { method: "atwill" } });
    await ctx.use({ tokenId: hero.id, itemId: spellId, targetTokenIds: [hero.id], collectMs: 1500 });
    await pause(800);
    s = await state();
    if ( !ctx.expect(s.walksCeilings && s.canCeiling, `Pattes d'araignée in effect: feature ${s.walksCeilings}, « Grimper au plafond » offered ${s.canCeiling} (here ${s.walksCeilingsHere}, mode ${s.movementAction}, fall ${s.fallReason}, perch ${s.perch}, statuses ${(s.statuses ?? []).join("/")})`) ) return;
    const up = await ctx.engine("climbCeiling", { tokenId: hero.id });
    if ( !ctx.expect(up.done && (up.after.elevation === 15) && (up.after.movementAction === "climb") && up.onCeiling,
      `reaches the ceiling: elevation ${up.after.elevation}, mode ${up.after.movementAction}, on the ceiling ${up.onCeiling}`) ) return;
    await pause(1500);
    s = await state();
    ctx.expect(s.ceilingStatus && !s.status, `status « Au plafond » ${s.ceilingStatus ? "set" : "absent"}, « En escalade » ${s.status ? "still there" : "removed"}`);
    ctx.expect((s.scaleY === -1) && (s.flip?.scaleY === 1), `orientation flipped: token upside down (scaleY ${s.scaleY}, origin ${s.flip?.scaleY ?? "—"})`);
    ctx.expect(!s.canClimb && s.canDown, `on the ceiling: no more « Grimper au mur » (${s.canClimb}), « Descendre le long du mur » offered (${s.canDown})`);

    // 3. Walk under the ceiling, away from the wall, then above the Zombie; beyond the ceiling, no path.
    const away = { i: up.after.cell.i, j: up.after.cell.j - 2 };
    const far = await ctx.engine("move", { tokenId: hero.id, cell: away });
    ctx.expect((far.after.cell.j === away.j) && (far.after.elevation === 15) && (far.after.movementAction === "climb"),
      `walks under the ceiling two squares from the wall: square (${far.after.cell.i}, ${far.after.cell.j}), elevation ${far.after.elevation}, mode ${far.after.movementAction}`);
    const beyond = await ctx.engine("plan", { tokenId: hero.id, cell: { i: up.after.cell.i, j: up.after.cell.j + 2 } });
    ctx.expect(!beyond.found || !beyond.arrives, `beyond the ceiling (behind the wall): no path (found ${beyond.found}, arrives ${beyond.arrives ?? "—"})`);
    const zc = (await ctx.engine("movement", { tokenId: zombi.id })).position.cell;
    const over = await ctx.engine("move", { tokenId: hero.id, cell: zc });
    ctx.expect((over.after.cell.i === zc.i) && (over.after.cell.j === zc.j) && (over.after.elevation === 15), `on the ceiling above the Zombi: square (${over.after.cell.i}, ${over.after.cell.j}), elevation ${over.after.elevation}`);
    s = await state();
    ctx.expect(s.onCeiling && s.ceilingStatus && (s.scaleY === -1), `still on the ceiling after the walk (status ${s.ceilingStatus}, scaleY ${s.scaleY})`);

    // 4. The Zombie's basic attack: out of reach, no approach, no card.
    const since = await ctx.lastMessageId();
    const reach = await ctx.engine("reachCheck", { tokenId: zombi.id, targetId: hero.id, engage: true, approach: true });
    ctx.expect(reach.tooHigh && (reach.gap === 2) && (reach.vertical === 2) && reach.status?.out,
      `seen from the Zombi (${reach.weapon}): gap ${reach.gap} squares of which ${reach.vertical} of empty space, too high ${reach.tooHigh}, out of range ${reach.status?.out}`);
    ctx.expect((reach.approach?.arrived === false) && (reach.approach?.reason === "tooHigh") && !reach.moved,
      `the approach refuses (${reach.approach?.reason ?? "—"}) and the Zombi does not move (${reach.moved ? "moved" : "did not move"})`);
    const cards = (await ctx.messagesSince(since)).filter(m => m.type === "attack" || m.rolls?.length);
    ctx.expect((reach.engaged?.messages === 0) && !cards.length, `basic attack refused: ${reach.engaged?.messages ?? "?"} message, ${cards.length} attack card`);

    // 5. Back above their cell; descent of one cell along the wall; voluntary fall.
    const back = await ctx.engine("move", { tokenId: hero.id, cell: up.after.cell });
    ctx.expect((back.after.cell.j === up.after.cell.j) && (back.after.elevation === 15), `comes back above its square (elevation ${back.after.elevation})`);
    const down = await ctx.engine("climbDown", { tokenId: hero.id, cells: 1 });
    await pause(1500);
    s = await state();
    ctx.expect(down.done && (down.after.elevation === 10) && (down.after.movementAction === "climb") && !s.onCeiling,
      `goes down one square along the wall: elevation ${down.after.elevation}, mode ${down.after.movementAction}, on the ceiling ${s.onCeiling}`);
    ctx.expect(s.status && !s.ceilingStatus && (s.scaleY === 1) && !s.flip, `on the wall: « En escalade » ${s.status}, « Au plafond » ${s.ceilingStatus}, set upright again (scaleY ${s.scaleY})`);
    const upAgain = await ctx.engine("climbCeiling", { tokenId: hero.id });
    ctx.expect(upAgain.done && (upAgain.after.elevation === 15) && upAgain.onCeiling, `regains the ceiling from the wall (elevation ${upAgain.after.elevation})`);
    await pause(1500);
    const before = await ctx.lastMessageId();
    const drop = await ctx.engine("dropDown", { tokenId: hero.id });
    await pause(4000);
    const hp1 = await ctx.hp(hero);
    const card = (await ctx.messagesSince(before)).find(m => (m.type === "damage") && m.rolls?.length);
    const dmg = card?.rolls?.[0]?.total ?? null;
    ctx.expect(drop.done && (drop.after.elevation === home.elevation) && (drop.after.movementAction !== "climb"), `drops from the ceiling: elevation ${drop.after.elevation}, mode ${drop.after.movementAction}`);
    ctx.expect(!!card && (hp0 - hp1 === dmg), `15 ft fall: dnd5e damage card (${dmg ?? "none"}), applied (HP ${hp0} → ${hp1})`);
    const statuses = await statusesOf();
    s = await state();
    ctx.expect(statuses.includes("prone") && !s.status && !s.ceilingStatus && !s.falling, `À terre; no more « En escalade », « Au plafond » nor « En chute » (${statuses.join(", ") || "no status"})`);
    ctx.expect((s.scaleY === 1) && !s.flip, `original scale restored after the fall (scaleY ${s.scaleY})`);
    await reset();

    // 6. "House" rules, without the feature: DC 20.
    await ctx.removeEffectsFrom(hero, "spider-climb");
    await ctx.call("remove-embedded-item", { documentType: "Actor", id: hero.actorId, itemId: spellId }).catch(() => {});
    await ctx.engine("setting", { key: "climbRules", value: "house" });
    await pause(400);
    s = await state();
    ctx.expect(!s.walksCeilings && s.canCeiling, `house rules, without the feature: « Grimper au plafond » offered (${s.canCeiling})`);
    const seen = { success: false, failure: false };
    for ( let n = 0; (n < 10) && !(seen.success && seen.failure); n++ ) {
      const pending = ctx.engine("climbCeiling", { tokenId: hero.id }, { timeoutMs: 90000 });
      await answerRoll();
      const r = await pending;
      await pause(1200);
      const now = await state();
      if ( r.done ) {
        seen.success = true;
        ctx.expect(now.onCeiling && (now.position.elevation === 15) && now.ceilingStatus, `DC 20 check passed: on the ceiling (${now.position.elevation} ft, status ${now.ceilingStatus})`);
        // Slid by the GM where there is no more ceiling (behind the wall, a `displace`): they fall.
        await ctx.call("move-token", { tokenId: hero.id, x: home.x + 200, y: home.y, elevation: 15 });
        let fell = null;
        for ( let i = 0; (i < 30) && !fell; i++ ) { await pause(500); const c = await state(); if ( c.position.elevation === home.elevation ) fell = c; }
        ctx.expect(!!fell && !fell.onCeiling && !fell.climbing && (fell.scaleY === 1), `with no ceiling above: falls (elevation ${fell?.position.elevation ?? "—"}, mode ${fell?.position.movementAction ?? "—"}, scaleY ${fell?.scaleY ?? "—"})`);
      }
      else {
        seen.failure = true;
        ctx.expect(!now.climbing && (now.position.elevation === home.elevation), `DC 20 check failed: stays on the ground (${now.position.elevation} ft, mode ${now.position.movementAction})`);
      }
      await reset();
    }
    ctx.log(`house rules: success ${seen.success ? "seen" : "not seen"}, failure ${seen.failure ? "seen" : "not seen"} (random rolls)`);
  }
};
