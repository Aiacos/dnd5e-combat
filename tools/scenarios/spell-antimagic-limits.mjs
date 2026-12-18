/**
 * Spells spec SPL-120, SPL-121, SPL-122 (§436): what the engine does at the edge of an Antimagic Field. « Arène des refus », GM side,
 * spells lent from the Player's Handbook. The Mage des refus casts the Field (10-ft Emanation) at its place; the Clerc and the Guerrier
 * des refus are moved out of it first.
 *  1. SPL-122: casting the Field posts the GM alert that names summoned creatures (setting `gmAlerts` fixed on); opposite, Sacred
 *     Flame afterwards posts no such alert.
 *  2. SPL-120: the Clerc, outside, casts Sacred Flame on the Mannequin, inside: unaffected (reason `antimagic`), Hit Points unchanged,
 *     and the card says "inside <field>"; opposite, on the Guerrier, outside: affected, nothing said.
 *  3. SPL-121, arriving: the Guerrier's Misty Step into the Field is refused; opposite, a jump that stays outside is accepted.
 *  4. SPL-121, leaving and forcing: the Mage's Misty Step (the click path) out of the Field opens the refusal window with the Field's
 *     reason; "Use anyway": the Mage is teleported.
 * Positions, effects, regions and Hit Points are put back.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const FIELD_ALERT = /summoned creatures|les invocations/i;
const INSIDE = /unaffected: inside|non affecté : dans/i;
const NO_TELEPORT = /no one can teleport|Téléportation : impossible/i;

export default {
  name: "spells spec — Antimagic Field: GM alert for summons, unaffected target named on the card, teleport in or out refused and forceable",
  scene: "Arène des refus",

  async run(ctx) {
    const [mage, cleric, fighter, dummy] = await Promise.all(["Mage des refus", "Clerc des refus", "Guerrier des refus", "Mannequin des refus"]
      .map(n => ctx.token(n)));
    const all = [mage, cleric, fighter, dummy];
    const grid = await ctx.gridSize();
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;
    const where = async t => (await ctx.call("get-scene-object", { type: "Token", objectId: t.id })).data;
    const blink = (t, x, y) => script(`await canvas.scene.tokens.get(args.id).move([{ x: args.x, y: args.y, elevation: 0, action: "blink" }],
      { "${MODULE_ID}": { cleared: true } }); return true;`, { id: t.id, x, y });
    const homes = new Map();
    const effects0 = new Map();
    for ( const t of all ) {
      homes.set(t.id, { pos: await where(t), hp: await ctx.hp(t) });
      effects0.set(t.id, new Set((await ctx.effects(t)).map(e => e._id ?? e.id)));
    }
    const legality = async (who, ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${who.name}`));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => {
      const d = await legality(mage, 300);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
      for ( const t of all ) {
        for ( const e of (await ctx.effects(t)).filter(e => !effects0.get(t.id).has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { documentType: "Actor", id: t.actorId, effectId: e._id ?? e.id }).catch(() => {});
        }
        const h = homes.get(t.id);
        await blink(t, h.pos.x, h.pos.y).catch(() => {});
        await ctx.setHp(t, h.hp);
      }
      await pause(1500);
    });
    const was = await ctx.engine("setting", { key: "gmAlerts", value: true });
    ctx.restore(() => ctx.engine("setting", { key: "gmAlerts", value: was.before }).catch(() => {}));
    const lend = (t, id) => ctx.ensureItem(t, PHB + id, { system: { method: "atwill" } });

    const m = homes.get(mage.id).pos;
    await blink(cleric, m.x + 7 * grid, m.y);
    await blink(fighter, m.x + 6 * grid, m.y);
    await pause(1200);

    // 1. The Field, and its GM alert.
    const field = await lend(mage, "phbsplAntimagicF");
    let since = await ctx.lastMessageId();
    const used = await ctx.engine("use", { tokenId: mage.id, itemId: field, activityType: "utility" });
    for ( const r of used.regions ?? [] ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: r.id }).catch(() => {}));
    if ( used.messageId ) await ctx.settle(used.messageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(2500);
    const alertsOf = messages => messages.map(x => x.flags?.[MODULE_ID]?.gmAlert?.text ?? "").filter(text => FIELD_ALERT.test(text));
    const fieldAlerts = alertsOf(await ctx.messagesSince(since));
    ctx.expect(fieldAlerts.length === 1, `casting the Field: one GM alert naming summoned creatures (${fieldAlerts.join(" | ") || "none"})`);
    const statuses = async t => new Set((await ctx.effects(t)).flatMap(e => e.statuses ?? []));
    if ( !ctx.expect((await statuses(dummy)).has("antimagic") && !(await statuses(fighter)).has("antimagic") && !(await statuses(cleric)).has("antimagic"),
      "the Mannequin is inside the Field, the Guerrier and the Clerc outside") ) return;

    // 2. Sacred Flame from outside: the Mannequin inside is unaffected and the card says why; the Guerrier outside is affected.
    const flame = await ctx.ensureItem(cleric, `${PHB}phbsplSacredFlam`);
    // The card as dnd5e renders it now (`renderHTML` fires `dnd5e.renderChatMessage`, where the engine adds its rows).
    const cardText = id => script(`const el = await game.messages.get(args.id)?.renderHTML?.(); return el?.outerHTML ?? "";`, { id });
    const flameOn = async target => {
      const at = await ctx.lastMessageId();
      const u = await ctx.use({ tokenId: cleric.id, itemId: flame, activityType: "save", targetTokenIds: [target.id], consume: false });
      const r = u?.usageMessageId ? await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null) : null;
      await pause(1500);
      const entry = r?.targets?.find(t => String(t.token ?? "").endsWith(target.id)) ?? null;
      return { entry, text: u?.usageMessageId ? await cardText(u.usageMessageId) : "", messages: await ctx.messagesSince(at) };
    };
    await ctx.setHp(dummy, 999);
    const inside = await flameOn(dummy);
    ctx.expect(inside.entry?.unaffected?.reason === "antimagic", `the Mannequin, inside: unaffected (${JSON.stringify(inside.entry?.unaffected ?? null)})`);
    ctx.expect((await ctx.hp(dummy)) === 999, "the Mannequin's Hit Points are unchanged");
    ctx.expect(INSIDE.test(inside.text), `the card says it is inside the Field (${inside.text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(-300)})`);
    ctx.expect(!alertsOf(inside.messages).length, "opposite: Sacred Flame posts no Field alert");
    await ctx.setHp(fighter, homes.get(fighter.id).hp);
    const outside = await flameOn(fighter);
    ctx.expect(!!outside.entry && !outside.entry.unaffected, `opposite, the Guerrier outside: affected (${JSON.stringify(outside.entry?.unaffected ?? null)})`);
    ctx.expect(!INSIDE.test(outside.text), "opposite: the card names no Field");

    // 3. Arriving: the Guerrier's Misty Step into the Field is refused; staying outside is accepted.
    const fighterMisty = await lend(fighter, "phbsplMistyStep0");
    const into = await ctx.engine("teleport", { tokenId: fighter.id, itemId: fighterMisty, x: m.x, y: m.y + grid });
    ctx.expect(into?.accepted === false, `Misty Step into the Field: refused (${JSON.stringify(into)})`);
    const issues = await script(`const { teleportIssues } = await import("/modules/${MODULE_ID}/scripts/runtime/movement/teleport.mjs");
      const doc = canvas.scene.tokens.get(args.id); const activity = doc.actor.items.get(args.item).system.activities.contents[0];
      return teleportIssues(activity, doc, { x: args.x, y: args.y }).map(i => i.line);`, { id: fighter.id, item: fighterMisty, x: m.x, y: m.y + grid });
    ctx.expect((issues ?? []).some(l => NO_TELEPORT.test(l)), `the reason is the Field (${(issues ?? []).join(" | ")})`);
    const away = await ctx.engine("teleport", { tokenId: fighter.id, itemId: fighterMisty, x: m.x + 9 * grid, y: m.y });
    ctx.expect(away?.accepted === true, `opposite, a jump that stays outside: accepted (${JSON.stringify(away)})`);

    // 4. Leaving, on the click path: the refusal window with the Field's reason; forced, the Mage goes.
    const mageMisty = await lend(mage, "phbsplMistyStep0");
    since = await ctx.lastMessageId();
    await script(`const { teleportSelf } = await import("/modules/${MODULE_ID}/scripts/runtime/movement/teleport.mjs");
      const activity = canvas.scene.tokens.get(args.id).actor.items.get(args.item).system.activities.contents[0];
      teleportSelf(activity).catch(err => console.error(err)); return true;`, { id: mage.id, item: mageMisty });
    await pause(1500);
    const spot = { x: m.x + 4 * grid, y: m.y + grid };
    await ctx.engine("teleportPick", { x: spot.x + grid / 2, y: spot.y + grid / 2 });
    const d = await legality(mage);
    const text = [d?.title, d?.content, d?.text].filter(Boolean).join(" ");
    ctx.expect(!!d && NO_TELEPORT.test(text), `Misty Step out of the Field: the window gives the Field's reason (${text.slice(0, 200)})`);
    if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "go" });
    await pause(2500);
    const landed = await where(mage);
    ctx.expect((landed.x === spot.x) && (landed.y === spot.y), `forced: the Mage is teleported (${landed.x},${landed.y} / ${spot.x},${spot.y})`);
    const forcedAlerts = (await ctx.messagesSince(since)).filter(x => x.flags?.[MODULE_ID]?.gmAlert);
    ctx.expect(forcedAlerts.length >= 1, `forced: the GM is told (${forcedAlerts.length})`);

    // 5. SPL-87: turning the concentration effect off ends it, and the Field's region goes with it (it was there until then).
    const regionIds = (used.regions ?? []).map(r => r.id);
    const regionsLeft = async () => (await Promise.all(regionIds.map(id => ctx.call("get-scene-object", { type: "Region", objectId: id })
      .then(r => !!r?.data).catch(() => false)))).filter(Boolean).length;
    const concentration = async () => (await ctx.effects(mage)).find(e => (e.statuses ?? []).includes("concentrating")) ?? null;
    const held = await concentration();
    if ( ctx.expect(!!held && (await regionsLeft()) > 0, `before: the Mage concentrates and the Field's region is there (${regionIds.length})`) ) {
      await ctx.call("upsert-embedded-effect", { documentType: "Actor", id: mage.actorId, effectData: { disabled: true },
        match: { path: "_id", value: held._id ?? held.id } });
      await pause(2500);
      ctx.expect(!(await concentration()), "the concentration effect turned off is deleted");
      ctx.expect((await regionsLeft()) === 0, `the Field's region is removed (${await regionsLeft()} left)`);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
