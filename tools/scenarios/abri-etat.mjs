/**
 * §620: a cover CONDITION on the target replaces the automatic cover calculation, and the engine's own "No cover" (`coverNone`) means
 * none at all. Arena: the Sorcerer, the Zombie 4 squares east of him.
 *  - "No cover" is a registered status, in dnd5e's exclusive "cover" group, with a translated name and its icon;
 *  - behind a solid wall (calculated: total cover), "No cover" on the Zombie: the verdict, the preview and the attack use no cover,
 *    the card says it comes from a condition;
 *  - Half Cover put by hand replaces "No cover" (exclusive group) and, still behind the wall, is the cover used (+2, already in the
 *    sheet's AC: nothing added twice);
 *  - wall removed, Three-Quarters Cover by hand: +5 where the calculation would give none; Total Cover by hand: cannot be hit;
 *  - an EFFECT giving Half Cover with "No cover" on top (they stack, effects are not in the exclusive toggle): "No cover" wins and the
 *    +2 dnd5e put in the AC is taken back.
 * Restores the Zombie's position, hit points and statuses, the setting, and removes the wall and the effect.
 */
const MODULE_ID = "dnd5e-combat";
const COVER = ["coverNone", "coverHalf", "coverThreeQuarters", "coverTotal"];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "cover conditions — \"No cover\", and a hand-set cover replaces the calculation (§620)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Ensorceleur", "Zombi"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur and Zombi required: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const g = await ctx.gridSize();
    const itemId = await ctx.itemId(sorc.id, "fire-bolt");
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);

    // The automatic cover must be on: it is what the conditions replace.
    const setting = await ctx.engine("setting", { key: "cover", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "cover", value: setting.before }).catch(() => {}));

    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const zHome = await ctx.position(zombi);
    const s = await ctx.position(sorc);
    ctx.restore(() => ctx.call("move-token", { tokenId: zombi.id, x: zHome.x, y: zHome.y, elevation: zHome.elevation }).catch(() => {}));
    await ctx.call("move-token", { tokenId: zombi.id, x: s.x + (4 * g), y: s.y, elevation: s.elevation ?? 0 });
    await pause(800);

    const statuses = () => script(`return [...(canvas.scene.tokens.get("${zombi.id}").actor.statuses ?? [])];`);
    const sheetAc = () => script(`return canvas.scene.tokens.get("${zombi.id}").actor.system.attributes.ac.value;`);
    const put = async (statusId, active=true) => {
      await ctx.call("set-status", { tokenId: zombi.id, statusId, active });
      await pause(500);
    };
    const clear = async () => { for ( const id of (await statuses() ?? []).filter(x => COVER.includes(x)) ) await put(id, false).catch(() => {}); };
    await clear();
    ctx.restore(clear);
    const baseAc = await sheetAc();

    const computed = () => ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id, itemId });
    const preview = () => ctx.engine("coverPreview", { attackerId: sorc.id, targetId: zombi.id, itemId });
    async function shoot(label) {
      const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
      const r = await ctx.settle(used.usageMessageId);
      const t = r.targets[0];
      await pause(600);
      // The verdict as the chat shows it: the lines of the result, or the tooltip of a compact row (`chatRows`).
      const card = await script(`return game.messages.contents.slice(-8).map(m => {
        const li = document.querySelector('#chat .chat-message[data-message-id="' + m.id + '"]');
        return li ? [li.textContent, ...[...li.querySelectorAll("[data-tooltip-text]")].map(e => e.dataset.tooltipText)].join(" ") : "";
      }).join(" | ").replace(/[ \t\n\r]+/g, " ");`) ?? "";
      ctx.log(`${label}: verdict AC ${t.ac}, cover ${t.cover?.degree ?? "—"}${t.cover?.manual ? " (condition)" : ""}, ${t.hit ? "hit" : `miss (${t.reason ?? "roll"})`}`);
      await ctx.setHp(zombi, hp0);
      return { ac: t.ac, cover: t.cover, hit: t.hit, reason: t.reason, total: r.attack?.roll?.total, card };
    }

    // 1. The status exists, beside dnd5e's three, in their exclusive group.
    const status = await script(`const s = CONFIG.statusEffects.coverNone; return s ? { name: s.name, img: s.img, group: s.exclusiveGroup ?? null,
      hud: s.hud !== false, others: ["coverHalf", "coverThreeQuarters", "coverTotal"].map(id => CONFIG.statusEffects[id]?.exclusiveGroup ?? null) } : null;`);
    ctx.expect(!!status && (status.group === "cover") && status.others.every(x => x === "cover") && status.hud,
      `"No cover" is a status of the exclusive cover group, shown on the token HUD (${JSON.stringify(status)})`);
    ctx.expect(!!status && !/^DND5ECOMBAT\./.test(status.name) && /cover-none\.svg$/.test(status.img), `its name is translated and it has its icon (${status?.name})`);
    const fromCondition = await script(`return game.i18n.localize("DND5ECOMBAT.Abri.Etat");`);

    // 2. A solid wall between the two (it stops movement, not sight): the calculation says total cover.
    const x = s.x + (2.5 * g);
    const created = await ctx.call("create-walls", { walls: [{ c: [x, s.y - (4 * g), x, s.y + (5 * g)].map(Math.round), sight: 0, light: 0, sound: 0 }] });
    const wallId = (created?.walls ?? []).map(w => w.id ?? w._id).find(Boolean);
    if ( !wallId ) throw new Error(`wall not created (${JSON.stringify(created).slice(0, 200)})`);
    let walled = true;
    const unwall = async () => { if ( walled ) { walled = false; await ctx.call("delete-scene-object", { type: "Wall", objectId: wallId }).catch(() => {}); await pause(800); } };
    ctx.restore(unwall);
    await pause(800);
    await ctx.call("update-scene-object", { type: "Wall", objectId: wallId, data: { [`flags.${MODULE_ID}.grateMode`]: "solid" } });
    await pause(600);
    let c = await computed();
    ctx.expect((c?.degree === "total") && !c.manual, `behind the wall, no condition: calculated total cover (${JSON.stringify(c)})`);

    // 3. "No cover" on the Zombie: none at all, whatever the wall says.
    await put("coverNone");
    c = await computed();
    ctx.expect((c?.degree === "none") && (c.manual === true) && (c.sources?.[0] === "manual"), `"No cover" behind the wall: no cover, from the condition (${JSON.stringify(c)})`);
    let p = await preview();
    ctx.expect((p?.degree === "none") && (p.manual === true), `the preview says the same (${JSON.stringify(p)})`);
    let shot = await shoot("\"No cover\" behind the wall");
    ctx.expect((shot.cover?.degree === "none") && (shot.cover?.manual === true) && (shot.ac === baseAc), `the attack is judged against the sheet's AC (${baseAc}), no cover`);
    ctx.expect(shot.reason !== "cover", "the attack is not stopped by the calculated total cover");
    ctx.expect(shot.card.includes(fromCondition), `the card says the cover comes from a condition (« ${fromCondition} » in: ${shot.card.slice(-300)})`);

    // 4. Half Cover by hand replaces "No cover" (exclusive group) and is the cover used, still behind the wall.
    await put("coverHalf");
    let now = await statuses();
    ctx.expect(now.includes("coverHalf") && !now.includes("coverNone"), `putting Half Cover removes "No cover" (${now.filter(x => COVER.includes(x)).join(", ")})`);
    ctx.expect((await sheetAc()) === baseAc + 2, "dnd5e counts the Half Cover condition in the sheet's AC (+2)");
    shot = await shoot("Half Cover by hand, behind the wall");
    ctx.expect((shot.cover?.degree === "half") && (shot.cover?.manual === true), "the cover used is the condition's (half), not the calculated total");
    ctx.expect(shot.ac === baseAc + 2, `+2 counted once (${baseAc} + 2 = ${shot.ac})`);
    ctx.expect(shot.card.includes(fromCondition), "the card says the cover comes from a condition");

    // 5. Wall removed: Three-Quarters Cover by hand where the calculation gives less; then Total Cover by hand.
    await unwall();
    await put("coverThreeQuarters");
    now = await statuses();
    ctx.expect(now.includes("coverThreeQuarters") && !now.includes("coverHalf"), "Three-Quarters Cover replaces Half Cover");
    shot = await shoot("Three-Quarters Cover by hand, no wall");
    ctx.expect((shot.cover?.degree === "threeQuarters") && (shot.cover?.manual === true) && (shot.ac === baseAc + 5), `three-quarters from the condition: AC ${baseAc} + 5 = ${shot.ac}`);
    await put("coverTotal");
    shot = await shoot("Total Cover by hand, no wall");
    ctx.expect((shot.hit === false) && (shot.reason === "cover") && (shot.cover?.manual === true), "Total Cover by hand: cannot be hit, from the condition");
    p = await preview();
    ctx.expect((p?.degree === "total") && (p.manual === true), "the preview shows the Total Cover condition");
    await clear();

    // 6. Half Cover given by an effect, "No cover" on top: "No cover" wins and dnd5e's +2 is taken back.
    const effectId = await script(`const actor = canvas.scene.tokens.get("${zombi.id}").actor;
      const [e] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Scenario: cover from an effect", img: "icons/svg/shield.svg", statuses: ["coverHalf"] }]);
      return e.id;`);
    ctx.restore(() => script(`const actor = canvas.scene.tokens.get("${zombi.id}").actor;
      if ( actor.effects.has("${effectId}") ) await actor.deleteEmbeddedDocuments("ActiveEffect", ["${effectId}"]); return true;`).catch(() => {}));
    await pause(500);
    await put("coverNone");
    now = await statuses();
    ctx.expect(now.includes("coverHalf") && now.includes("coverNone"), `the effect's Half Cover and "No cover" are both carried (${now.filter(x => COVER.includes(x)).join(", ")})`);
    c = await computed();
    ctx.expect((c?.degree === "none") && (c.inAc === 2), `"No cover" wins over the effect's Half Cover (${JSON.stringify(c)})`);
    shot = await shoot("\"No cover\" over a Half Cover effect");
    ctx.expect(shot.ac === baseAc, `the +2 in the sheet's AC is taken back (${baseAc + 2} - 2 = ${shot.ac})`);
  }
};
