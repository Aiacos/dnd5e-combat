/**
 * §436 (continued): in an Antimagic Field, a spell that dnd5e refuses without any hook (`requireMagic`) stays forceable from the
 * DAS · Combat UI bar and from the sheet. `dnd-6` world, arena; Antimagic Field and Fire Bolt lent from the Player's
 * Handbook (at will).
 *  1. The Wizard casts the Field (placement without engine click): status `antimagic`.
 *  2. Bar (`darsh-dnd-ui` `api.mcp.barUse`, like a click on the cell): Fire Bolt → the "do it anyway" window;
 *     "Give up": no card, no alert; "Use anyway": card marked `overridden` (the field's reason), alert to the GM.
 *  3. Sheet (`item.use`, like a click on the dnd5e sheet): same window; "Give up": the item's card, as dnd5e would have
 *     shown it, without alert; "Use anyway": card marked, alert to the GM.
 * Restores positions, effects, HP.
 */
const MODULE_ID = "dnd5e-combat";
const PHB = "Compendium.dnd-players-handbook.spells.Item.";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const FIELD_REASON = /no spell can be cast|aucun sort/i;

export default {
  name: "antimagie — sort forcé depuis la Barre de Combat UI et depuis la fiche",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const names = ["Magicien", "Bandit"];
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required: not applicable`); return; }
    const [mage, bandit] = await Promise.all(names.map(n => ctx.token(n)));
    const homes = new Map();
    for ( const t of [mage, bandit] ) homes.set(t.id, { pos: await ctx.position(t), hp: await ctx.hp(t),
      effects: new Set((await ctx.effects(t)).map(e => e._id ?? e.id)) });
    const sceneId = (await ctx.scene()).sceneId;
    const targetOf = async t => {
      const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: t.id });
      return data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${t.id}.Actor.${data.actorId}` };
    };
    const legality = async (ms=8000) => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => (w.title ?? "").endsWith(` — ${mage.name}`));
        if ( d ) return d;
      }
      return null;
    };
    ctx.restore(async () => {
      const d = await legality(300);
      if ( d ) await ctx.call("answer-dialog", { id: d.id, button: "cancel" }).catch(() => {});
      for ( const t of [mage, bandit] ) {
        const h = homes.get(t.id);
        const target = await targetOf(t);
        for ( const e of (await ctx.effects(t)).filter(e => !h.effects.has(e._id ?? e.id)) ) {
          await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
        }
        await ctx.call("move-token", { tokenId: t.id, x: h.pos.x, y: h.pos.y, elevation: h.pos.elevation }).catch(() => {});
        await ctx.setHp(t, h.hp);
      }
      await pause(1500);
    });
    const grid = await ctx.gridSize();
    const m = homes.get(mage.id).pos;
    await ctx.call("move-token", { tokenId: bandit.id, x: m.x + 3 * grid, y: m.y, elevation: 0 });
    await pause(1200);
    const lend = id => ctx.ensureItem(mage, PHB + id, { system: { method: "atwill" } });
    const statuses = async t => new Set((await ctx.effects(t)).flatMap(e => e.statuses ?? []));

    // 1. The Field.
    const field = await lend("phbsplAntimagicF");
    const used = await ctx.engine("use", { tokenId: mage.id, itemId: field, activityType: "utility" });
    for ( const r of used.regions ?? [] ) ctx.restore(() => ctx.call("delete-scene-object", { type: "Region", objectId: r.id }).catch(() => {}));
    if ( used.messageId ) await ctx.settle(used.messageId, { timeoutMs: 30000 }).catch(() => null);
    await pause(2500);
    if ( !ctx.expect((await statuses(mage)).has("antimagic"), "the Magicien carries the « antimagic » status") ) return;

    const bolt = await lend("phbsplFireBolt00");
    const alerts = messages => messages.filter(msg => msg.flags?.[MODULE_ID]?.gmAlert);
    const usages = messages => messages.filter(msg => (msg.type === "usage") && (msg.flags?.[MODULE_ID]?.overridden?.length));
    const itemCards = messages => messages.filter(msg => msg.type === "item");
    const attempt = async (start, button) => {
      const since = await ctx.lastMessageId();
      await start();
      const d = await legality();
      if ( !d ) return null;
      await ctx.call("answer-dialog", { id: d.id, button });
      if ( button === "go" ) {
        const more = await legality(2500);   // another reason (no target designated…): overridden too
        if ( more ) await ctx.call("answer-dialog", { id: more.id, button: "go" });
      }
      if ( button !== "go" ) { await pause(2000); return ctx.messagesSince(since); }
      // Without a designated target, the engine chooses the target before creating the card: wait for it (25 s at most).
      for ( const stop = Date.now() + 25000; Date.now() < stop; ) {
        await pause(1500);
        const got = await ctx.messagesSince(since);
        if ( got.some(x => x.type === "usage") ) { await pause(1500); return ctx.messagesSince(since); }
      }
      return ctx.messagesSince(since);
    };
    const forced = async (label, after) => {
      if ( !ctx.expect(!!after, `${label}: the window opens again`) ) return;
      const reasons = usages(after)[0]?.flags?.[MODULE_ID]?.overridden ?? [];
      if ( !reasons.length ) ctx.log(`messages: ${after.map(x => `${x.type}:${Object.keys(x.flags?.[MODULE_ID] ?? {}).join("+")}`).join(" | ")}`);
      ctx.expect(reasons.some(r => FIELD_REASON.test(r)), `${label}, forced: the card carries the field's reason (${reasons.join(" | ")})`);
      const text = alerts(after)[0]?.flags?.[MODULE_ID]?.gmAlert?.text ?? "";
      ctx.expect(FIELD_REASON.test(text), `${label}, forced: alert to the GM with the field's reason (${text})`);
      ctx.expect((await statuses(mage)).has("antimagic"), `${label}: the Magicien still carries the status after forcing`);
      const card = usages(after)[0];
      if ( card ) await ctx.settle(card._id ?? card.id, { timeoutMs: 30000 }).catch(() => null);
    };

    // 2. From the Combat UI bar.
    const probe = await ctx.call("call-module-api", { moduleId: "darsh-dnd-ui", fn: "barUse", args: { tokenId: mage.id, ref: "Item.none" } })
      .then(() => null).catch(err => err.message);
    const ui = ctx.expect(!probe, `the Combat UI Bar answers (api.mcp.barUse)${probe ? ` — ${probe}` : ""}`);
    if ( ui ) {
      const bar = () => ctx.call("call-module-api", { moduleId: "darsh-dnd-ui", fn: "barUse", args: { tokenId: mage.id, ref: `Item.${bolt}`, targetIds: [bandit.id] } });
      let after = await attempt(bar, "cancel");
      if ( ctx.expect(!!after, "Bar: Trait de feu in the field opens the « le faire quand même » window") ) {
        ctx.expect(!usages(after).length && !alerts(after).length, `Bar, given up: no card, no alert (${after.length} message(s))`);
      }
      await forced("Barre", await attempt(bar, "go"));
    } else ctx.log("DAS · Combat UI without `api.mcp.barUse`: the Bar is not played");

    // 3. From the sheet.
    const sheet = () => ctx.engine("sheetUse", { tokenId: mage.id, itemId: bolt, targetIds: [bandit.id] });
    let after = await attempt(sheet, "cancel");
    if ( ctx.expect(!!after, "Sheet: Trait de feu in the field opens the « le faire quand même » window") ) {
      ctx.expect(!usages(after).length && !alerts(after).length && (itemCards(after).length === 1),
        `Sheet, given up: the item card alone, as dnd5e does (${itemCards(after).length} item card(s), ${alerts(after).length} alert(s))`);
    }
    await forced("Fiche", await attempt(sheet, "go"));

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
