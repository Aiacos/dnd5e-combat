/**
 * Vision spec (prive/specs/VISION.md) — the refusals tied to vision go through the legality window and can be forced (§62, §15.2, §408), in the
 * « Arène des refus » (`node tools/arene-refus.mjs` first). The Mage des refus (player character) acts without confirmation, so the window
 * opens on the GM's client (the one acting here).
 *  1. VIS-71 — in combat, the Mage takes the Hide action while the Mannequin (an enemy at its side) sees it: the window names the Mannequin;
 *     « Use anyway »: the usage card is marked `overridden` with that reason.
 *  2. VIS-67 — out of combat, the Mannequin Hidden (engine effect, DC 30, so no passive Perception finds it): Ray of Frost at it is refused
 *     in the same window (« hidden »), and forced: the card carries the reason.
 *  3. VIS-170 — the Cible lointaine Hidden too, 155 ft away: one window lists both reasons (out of range, hidden), forced together.
 *  4. VIS-170 — Hex (needs a creature the caster sees, lent at will) at the Mannequin, Hidden and Ethereal: one window, two vision reasons
 *     (not seen, another plane; a target already not seen gets no « hidden » line besides, runtime/turn/turn.mjs), forced together.
 * Settings fixed (`stealthRules` 2024, `passivePerception` auto, `forcedAlerts` on, `etherealPlane` on) and restored; effects removed.
 */
const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const MARK = "Hidden (vision-refus-forces)";
const HEX = "Compendium.dnd-players-handbook.spells.phbsplHex0000000";

export default {
  name: "vision-refus-forces — Hide while seen, a Hidden target, two reasons in one window: refused, then forced (Vision spec)",
  scene: "Arène des refus",

  async run(ctx) {
    const mage = await ctx.token("Mage des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const far = await ctx.token("Cible lointaine des refus");
    for ( const [key, value] of [["stealthRules", "2024"], ["passivePerception", "auto"], ["forcedAlerts", true], ["etherealPlane", true]] ) {
      const was = (await ctx.engine("setting", { key })).now;
      ctx.restore(() => ctx.engine("setting", { key, value: was }));
      await ctx.engine("setting", { key, value });
    }

    const legality = async (ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => / — Mage des refus$/.test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => {
      const d = await legality(500);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
    });
    const usages = messages => messages.filter(m => (m.type === "usage") && (m.flags?.[MODULE_ID]?.overridden?.length));
    /** Uses the item, forces the window, gives back `{ window, reasons }` (reasons: the marked card's). */
    const forced = async (itemId, activityType, targets=[]) => {
      const since = await ctx.lastMessageId();
      await ctx.call("use-activity", { tokenId: mage.id, itemId, activityType, configure: false, targetTokenIds: targets.map(x => x.id),
        usageConfig: { [MODULE_ID]: { autoReact: "none" } } }).catch(() => null);
      const d = await legality();
      if ( !d ) return { window: null, reasons: [] };
      await ctx.call("answer-dialog", { id: d.id, button: "go" });
      await pause(3000);
      return { window: d, reasons: usages(await ctx.messagesSince(since))[0]?.flags?.[MODULE_ID]?.overridden ?? [] };
    };
    const hide = async token => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: token.id });
      const { sceneId } = await ctx.scene();
      const target = data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${token.id}.Actor.${data.actorId}` };
      ctx.restore(() => ctx.removeEffectsNamed(token, new RegExp(MARK.replace(/[()]/g, "\\$&"))));
      await ctx.call("upsert-embedded-effect", { ...target, effectData: { name: MARK, img: "icons/svg/cowled.svg", transfer: false, disabled: false,
        statuses: ["invisible"], changes: [], flags: { [MODULE_ID]: { hidden: { dc: 30 } } } } });
    };

    const unhideMage = async () => {
      for ( const e of ((await ctx.call("get-actor", { actorId: mage.actorId })).effects ?? []).filter(x => x.flags?.[MODULE_ID]?.hidden) ) {
        await ctx.call("remove-embedded-effect", { documentType: "Actor", id: mage.actorId, effectId: e._id }).catch(() => {});
      }
    };
    ctx.restore(unhideMage);

    // 1. Hide while the Mannequin sees the Mage.
    await ctx.startCombat([mage, dummy]);
    let hideItem = null;
    for ( const until = Date.now() + 6000; !hideItem && (Date.now() < until); await pause(400) ) {
      hideItem = ((await ctx.call("get-actor", { actorId: mage.actorId })).items ?? []).find(i => i.flags?.[MODULE_ID]?.basicAction === "hide");
    }
    if ( ctx.expect(!!hideItem, `the Hide action is given to the Mage in combat (${hideItem?.name ?? "missing"})`) ) {
      const seen = await forced(hideItem._id, "utility");
      ctx.expect(!!seen.window && seen.window.text?.includes(dummy.name), `Hide while seen: the window names the enemy who sees (« ${(seen.window?.text ?? "no window").slice(0, 160)} »)`);
      ctx.expect(seen.reasons.some(x => x.includes(dummy.name)), `forced: the card carries the reason (${seen.reasons.join(" | ") || "none"})`);
    }
    if ( ctx.ownCombat ) await ctx.call("end-combat", { combatId: ctx.ownCombat }).catch(() => {});
    // The forced Hide may have hidden the Mage: that state is taken off before the next steps.
    await unhideMage();
    await pause(1000);

    // 2. A Hidden target whose square is unknown.
    const ray = await ctx.itemId(mage.id, "ray-of-frost");
    await hide(dummy);
    await pause(1000);
    const one = await forced(ray, "attack", [dummy]);
    ctx.expect(!!one.window && /cach|hidden/i.test(one.window.text ?? ""), `Ray of Frost at the Hidden Mannequin: refused in the legality window (« ${(one.window?.text ?? "no window").slice(0, 160)} »)`);
    ctx.expect(one.reasons.length === 1, `forced: the card carries the one reason (${one.reasons.join(" | ") || "none"})`);

    // 3. Two reasons in one window: out of range and Hidden.
    await hide(far);
    await pause(1000);
    const two = await forced(ray, "attack", [far]);
    ctx.expect(!!two.window, "Ray of Frost at the Hidden Cible lointaine: one legality window");
    ctx.expect(two.reasons.length === 2, `forced: both reasons on the card, out of range and Hidden (${two.reasons.join(" | ") || "none"})`);

    // 4. Three vision reasons in one window: Hex (« a creature you can see ») at the Mannequin, Hidden and on the Ethereal Plane.
    const hex = await ctx.ensureItem(mage, HEX, { system: { method: "atwill" } });
    ctx.restore(() => ctx.removeEffectsNamed(mage, /concentr/i));
    ctx.restore(() => ctx.removeEffectsNamed(dummy, /hex|maléfice/i));
    ctx.restore(() => ctx.call("set-status", { tokenId: dummy.id, statusId: "ethereal", active: false }).catch(() => {}));
    await ctx.call("set-status", { tokenId: dummy.id, statusId: "ethereal", active: true });
    await pause(1000);
    const three = await forced(hex, undefined, [dummy]);
    ctx.expect(!!three.window, "Hex at the Hidden, Ethereal Mannequin: one legality window");
    ctx.expect(three.reasons.length === 2, `forced: two reasons on the card, not seen and another plane (${three.reasons.join(" | ") || "none"})`);
    await ctx.call("set-status", { tokenId: dummy.id, statusId: "ethereal", active: false });

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
