/**
 * §626: house rule `coverProne` — a Prone creature gives no cover to others, unless it is larger than both the attacker and the target.
 * Arena: the Sorcerer, the Zombie 4 squares east of him, the Fighter standing on the line between them (all Medium).
 *  - rule off, Fighter standing or Prone: Half Cover from a creature (2024 rules);
 *  - rule on, Fighter standing: Half Cover; Fighter Prone: no cover, in the verdict of an attack too;
 *  - rule on, Fighter Prone and made Large (larger than both): Half Cover again;
 *  - the Zombie made Large too (the Fighter is larger than the attacker only): no cover.
 * Restores positions, hit points, the Prone condition, the sizes and both settings.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "cover — house rule: a Prone creature gives no cover unless larger (§626)",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( ["Ensorceleur", "Zombi", "Guerrier"].some(n => !tokens.some(t => t.name === n)) ) { ctx.log("Ensorceleur, Zombi and Guerrier required: not applicable"); return; }
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const fighter = await ctx.token("Guerrier");
    const g = await ctx.gridSize();
    const itemId = await ctx.itemId(sorc.id, "fire-bolt");
    const script = code => ctx.call("run-script", { code }).then(r => r?.result);

    const cover = await ctx.engine("setting", { key: "cover", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "cover", value: cover.before }).catch(() => {}));
    const rule = await ctx.engine("setting", { key: "coverProne", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "coverProne", value: rule.before }).catch(() => {}));
    const setRule = async value => { await ctx.engine("setting", { key: "coverProne", value }); await pause(400); };

    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const s = await ctx.position(sorc);
    for ( const [token, dx] of [[zombi, 4], [fighter, 2]] ) {
      const home = await ctx.position(token);
      ctx.restore(() => ctx.call("move-token", { tokenId: token.id, x: home.x, y: home.y, elevation: home.elevation }).catch(() => {}));
      await ctx.call("move-token", { tokenId: token.id, x: s.x + (dx * g), y: s.y, elevation: s.elevation ?? 0 });
    }
    await pause(800);

    const prone = async active => { await ctx.call("set-status", { tokenId: fighter.id, statusId: "prone", active }); await pause(500); };
    const wasProne = await script(`return canvas.scene.tokens.get("${fighter.id}").actor.statuses.has("prone");`);
    ctx.restore(() => ctx.call("set-status", { tokenId: fighter.id, statusId: "prone", active: !!wasProne }).catch(() => {}));
    const sizes = await script(`return ["${sorc.id}", "${zombi.id}", "${fighter.id}"].map(id => canvas.scene.tokens.get(id).actor.system.traits.size);`);
    if ( sizes.some(x => x !== "med") ) { ctx.log(`the three creatures must be Medium (${sizes.join(", ")}): not applicable`); return; }
    const resize = (size, token=fighter) => script(`await canvas.scene.tokens.get("${token.id}").actor.update({ "system.traits.size": "${size}" }); return true;`);
    ctx.restore(() => resize("med").catch(() => {}));
    ctx.restore(() => resize("med", zombi).catch(() => {}));

    const computed = () => ctx.engine("cover", { attackerId: sorc.id, targetId: zombi.id, itemId });
    const half = c => (c?.degree === "half") && (c.byCreature === true);
    const none = c => !c || (c.degree === "none");

    // 1. Rule off: a creature in between covers, standing or lying.
    await prone(false);
    let c = await computed();
    ctx.expect(half(c), `rule off, Fighter standing: Half Cover from a creature (${JSON.stringify(c)})`);
    await prone(true);
    c = await computed();
    ctx.expect(half(c), `rule off, Fighter Prone: still Half Cover (${JSON.stringify(c)})`);

    // 2. Rule on: standing covers, Prone does not.
    await setRule(true);
    await prone(false);
    c = await computed();
    ctx.expect(half(c), `rule on, Fighter standing: Half Cover (${JSON.stringify(c)})`);
    await prone(true);
    c = await computed();
    ctx.expect(none(c), `rule on, Fighter Prone, same size as both: no cover (${JSON.stringify(c)})`);
    const baseAc = await script(`return canvas.scene.tokens.get("${zombi.id}").actor.system.attributes.ac.value;`);
    const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
    const t = (await ctx.settle(used.usageMessageId)).targets[0];
    ctx.expect((t.ac === baseAc) && none(t.cover), `the attack is judged against AC ${baseAc}, without cover (AC ${t.ac}, cover ${t.cover?.degree ?? "—"})`);
    await ctx.setHp(zombi, hp0);

    // 3. Rule on, a Prone creature larger than the attacker and the target: it covers.
    await resize("lg");
    await pause(500);
    c = await computed();
    ctx.expect(half(c), `rule on, Fighter Prone and Large: Half Cover again (${JSON.stringify(c)})`);

    // 4. Larger than the attacker only (the target is Large too): not enough.
    await resize("lg", zombi);
    await pause(500);
    c = await computed();
    ctx.expect(none(c), `rule on, Fighter Prone and Large, target Large too: no cover (${JSON.stringify(c)})`);
  }
};
