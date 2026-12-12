/**
 * Aliases and role selectors (§579, §580), world `dnd-6`, « Arène de test »: one rule, written once, plays the same on a spell
 * whatever tool brought it. Synthetic content only: the Sorcerer's own Fire Bolt (SRD) and a copy of it.
 *
 *  - The Sorcerer is lent « Bolt of Fire (import) »: his Fire Bolt as an importer would bring it — another identifier
 *    (`bolt-of-fire-import`), another activity id, no compendium source.
 *  - A table registered as another module would: under `fire-bolt`, a rule that cites the attack by role (`noDamage: ["@attack"]`,
 *    the bolt hits and burns nothing), and the alias `bolt-of-fire-import → fire-bolt`.
 *  1. Before: the copy is read under its own identifier, with no rule; a hit deals damage.
 *  2. Table registered: the copy is read under `fire-bolt` (`from: "alias"`), the rule names ITS attack id; the original Fire Bolt
 *     reads the same rule with its own id. The verdict shows the alias, the layer, and nothing unresolved.
 *  3. In play: the copy hits and deals no damage — and so does the original. Same rule, same result.
 *  4. A second table citing an activity the spell does not have (`@save`): that rule is left out, told in the verdict (why: none);
 *     the same table cites the attack by its data (`@attack:ranged:fire`): resolved, and the verdict shows to which id
 *     (`unresolved`), the other rules still stand, and nothing fails.
 *  5. Tables withdrawn: the copy is itself again, and a hit deals damage.
 * Removes the lent item and the tables.
 */
const A = "scenario-alias-a";
const B = "scenario-alias-b";
const COPY = "bolt-of-fire-import";
const ENGINE = "fire-bolt";
const COPY_ACTIVITY = "importAttack0001";
const text = value => JSON.stringify(value);

export default {
  name: "alias-selecteurs — an imported copy recognized through an alias, a rule that cites its attack by role",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const { data: tok } = await ctx.call("get-scene-object", { type: "Token", objectId: sorc.id });
    const actor = await ctx.call("get-actor", { actorId: tok.actorId });
    const bolt = (actor.items ?? []).find(i => i.system?.identifier === ENGINE);
    if ( !bolt ) { ctx.log("the Sorcerer has no Fire Bolt: not applicable"); return; }
    const official = Object.values(bolt.system.activities ?? {}).find(a => a.type === "attack");
    if ( !official ) { ctx.log("this Fire Bolt has no attack activity: not applicable"); return; }

    // --- The copy, as an importer would bring it ------------------------------------------------------------------------
    const { _id, folder, ownership, _stats, flags, ...data } = bolt;
    const itemData = { ...data, name: "Bolt of Fire (import)",
      system: { ...data.system, identifier: COPY, activities: { [COPY_ACTIVITY]: { ...official, _id: COPY_ACTIVITY } } } };
    await ctx.call("upsert-actor-item", { actorId: tok.actorId, itemData, match: { path: "system.identifier", value: COPY } });
    const copyId = await ctx.itemId(sorc.id, COPY);
    ctx.restore(() => ctx.call("remove-embedded-item", { documentType: "Actor", id: tok.actorId, itemId: copyId }).catch(() => {}));
    ctx.restore(() => ctx.engine("contentTable", { source: A }).catch(() => {}));
    ctx.restore(() => ctx.engine("contentTable", { source: B }).catch(() => {}));
    await ctx.engine("contentTable", { source: A });
    await ctx.engine("contentTable", { source: B });
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));

    const read = async itemId => (await ctx.engine("verdict", { tokenId: sorc.id, itemId }))[0];
    /** Fires until a hit (six tries): what the hit did to the target. */
    const hit = async itemId => {
      for ( let shot = 1; shot <= 6; shot++ ) {
        await ctx.setHp(zombi, hp0);
        const used = await ctx.use({ tokenId: sorc.id, itemId, activityType: "attack", targetTokenIds: [zombi.id] });
        const r = await ctx.settle(used.usageMessageId);
        if ( !r.targets[0]?.hit ) continue;
        await new Promise(done => setTimeout(done, 1500));
        return { lost: hp0 - await ctx.hp(zombi), rolled: !!r.damageRoll };
      }
      return null;
    };

    // --- 1. Before ---------------------------------------------------------------------------------------------------------
    let v = await read(copyId);
    const activities = Object.keys((await ctx.engine("itemData", { tokenId: sorc.id, itemId: copyId, paths: ["system.activities"] }))["system.activities"] ?? {});
    ctx.expect(text(activities) === text([COPY_ACTIVITY]), `the copy carries its own activity id (${activities.join(", ")}; the original: ${official._id})`);
    ctx.expect(v.verdict.identifier === COPY && v.verdict.identifierFrom === "item" && v.verdict.status === "data",
      `before: the copy is read under its own identifier, data only (${v.verdict.identifier}, ${v.verdict.identifierFrom}, ${v.verdict.status})`);
    const plain = await hit(copyId);
    if ( !plain ) { ctx.expect(false, "no hit in six tries (before)"); return; }
    ctx.expect(plain.lost > 0, `before: a hit deals damage (${plain.lost} hp)`);

    // --- 2. The table: one rule by role, one alias ------------------------------------------------------------------------------
    const reg = await ctx.engine("contentTable", { source: A, table: { [ENGINE]: { noDamage: ["@attack"] } }, aliases: { [COPY]: ENGINE } });
    ctx.expect((reg.accepted ?? []).includes(ENGINE) && (reg.aliases ?? []).includes(COPY) && !reg.rejectedAliases?.length && !reg.aliasConflicts?.length,
      `table registered: 1 rule, 1 alias (${text({ accepted: reg.accepted, aliases: reg.aliases, rejected: reg.rejectedAliases })})`);
    v = await read(copyId);
    ctx.expect(v.verdict.identifier === ENGINE && v.verdict.identifierFrom === "alias" && v.verdict.alias === COPY,
      `the copy is read under "${v.verdict.identifier}" (${v.verdict.identifierFrom} of ${v.verdict.alias})`);
    ctx.expect(text(v.entry?.noDamage) === text([COPY_ACTIVITY]), `the rule names the copy's own attack (${text(v.entry)})`);
    ctx.expect(v.verdict.status === "rules" && v.verdict.layers.length === 1 && v.verdict.layers[0].source === A && !v.verdict.unresolved.length,
      `verdict: rules, brought by ${v.verdict.layers[0]?.source}, nothing unresolved`);
    ctx.expect(text((v.verdict.selectors ?? []).map(s => [s.selector, s.id])) === text([["@attack", COPY_ACTIVITY]]),
      `the verdict shows what each selector designates (${text(v.verdict.selectors)})`);
    const original = await read(bolt._id);
    ctx.expect(text(original.entry?.noDamage) === text([official._id]) && original.verdict.identifierFrom !== "alias",
      `the original reads the same rule with its own id (${text(original.entry?.noDamage)}, ${original.verdict.identifierFrom})`);

    // --- 3. In play: the same result on both -----------------------------------------------------------------------------------------
    const onCopy = await hit(copyId);
    const onOriginal = await hit(bolt._id);
    if ( !onCopy || !onOriginal ) ctx.expect(false, `no hit in six tries (copy: ${!!onCopy}, original: ${!!onOriginal})`);
    else {
      ctx.expect(onCopy.lost === 0 && !onCopy.rolled, `in play, the copy: a hit, no damage (${onCopy.lost} hp, damage rolled: ${onCopy.rolled})`);
      ctx.expect(onOriginal.lost === 0 && !onOriginal.rolled, `in play, the original: a hit, no damage (${onOriginal.lost} hp, damage rolled: ${onOriginal.rolled})`);
    }

    // --- 4. A rule for an activity the spell does not have ---------------------------------------------------------------------------
    await ctx.engine("contentTable", { source: B, table: { [ENGINE]: { curesOn: "@save", endsOnUse: ["@attack:ranged:fire"],
      usageLimits: { "@attack": { oncePerTurn: true }, "@save": { oncePerTurn: true } } } } });
    v = await read(copyId);
    const lost = v.verdict.unresolved.map(u => `${u.source}:${u.key}:${u.selector}:${u.reason}`).sort();
    ctx.expect(text(lost) === text([`${B}:curesOn:@save:none`, `${B}:usageLimits:@save:none`]), `unresolved, told in the verdict with why (${lost.join(", ")})`);
    ctx.expect(text(v.entry?.endsOnUse) === text([COPY_ACTIVITY]) && (v.verdict.selectors ?? []).some(s => s.selector === "@attack:ranged:fire" && s.id === COPY_ACTIVITY),
      `by its data: "@attack:ranged:fire" is the copy's attack (${text(v.entry?.endsOnUse)})`);
    ctx.expect(!("curesOn" in (v.entry ?? {})) && text(Object.keys(v.entry?.usageLimits ?? {})) === text([COPY_ACTIVITY])
      && text(v.entry?.noDamage) === text([COPY_ACTIVITY]),
      `the rule without its activity is left out, the others stand (${text(v.entry)})`);
    ctx.expect(text([...v.read].sort()) === text([...v.verdict.keys].sort()), "verdict keys = keys read by contentOf");

    // --- 5. Withdrawn ----------------------------------------------------------------------------------------------------------------
    await ctx.engine("contentTable", { source: B });
    await ctx.engine("contentTable", { source: A });
    v = await read(copyId);
    ctx.expect(v.verdict.identifier === COPY && v.verdict.identifierFrom === "item" && !v.entry, `tables withdrawn: the copy is "${v.verdict.identifier}" again, no rule`);
    const after = await hit(copyId);
    ctx.expect(!!after && after.lost > 0, `tables withdrawn: a hit deals damage again (${after?.lost} hp)`);
  }
};
