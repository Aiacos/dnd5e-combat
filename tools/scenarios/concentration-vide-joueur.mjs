/**
 * §627, player side: when the last effect sustained by a PLAYER character's concentration is removed, the question "end the
 * concentration?" opens on that player's client (query `dnd5e-combat.emptyConcentration`), not on the GM's. From a real player client
 * (« claude player », opened by the test bench: `players: true`), owner of the « Magicien » of the « Arène de test »:
 *  1. Blur on himself, the effect removed by the GM: the window opens at the player's, none at the GM's; the player clicks
 *     "keep it" — the concentration stays.
 *  2. Same again, the player clicks "end it" — the concentration ends.
 * Off the bench (no player client), not applicable.
 */
const pause = ms => new Promise(r => setTimeout(r, ms));
const BLUR = "Compendium.dnd-players-handbook.spells.Item.phbsplBlur000000";
const TITLE = "nothing to sustain|sans objet";

export default {
  name: "concentration with nothing left to sustain — the question opens on the player's client (§627)",
  players: true,

  async run(ctx) {
    const { tokens, sceneId } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Magicien") ) { ctx.log("Magicien missing: not applicable"); return; }
    const mage = await ctx.token("Magicien");
    const owner = await ctx.asPlayer(`return { owner: !!game.actors.get(args.actorId)?.isOwner, user: game.user.name };`, { actorId: mage.actorId });
    if ( !owner?.owner ) { ctx.log("the player does not own the Magicien: not applicable"); return; }

    const { data } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const target = data.actorLink ? { documentType: "Actor", id: data.actorId } : { uuid: `Scene.${sceneId}.Token.${mage.id}.Actor.${data.actorId}` };
    const before = new Set((await ctx.effects(mage)).map(e => e._id ?? e.id));
    const conc = async () => (await ctx.effects(mage)).filter(e => (e.statuses ?? []).includes("concentrating"));
    const blurred = async () => (await ctx.effectsFrom(mage, "blur")).filter(e => !(e.statuses ?? []).includes("concentrating"));
    const gmQuestion = async ms => {
      for ( const stop = Date.now() + ms; Date.now() < stop; ) {
        const r = await ctx.call("list-dialogs", { dialogsOnly: true, waitMs: 1000 }).catch(() => null);
        const d = (r?.windows ?? []).find(w => new RegExp(TITLE, "i").test(w.title ?? ""));
        if ( d ) return d;
      }
      return null;
    };
    const clean = async () => {
      for ( const e of await conc() ) if ( !before.has(e._id ?? e.id) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
      await pause(1200);
      for ( const e of (await ctx.effects(mage)).filter(e => !before.has(e._id ?? e.id)) ) await ctx.call("remove-embedded-effect", { ...target, effectId: e._id ?? e.id }).catch(() => {});
    };
    ctx.restore(async () => {
      await ctx.asPlayer(`if ( window.__dasEmptyHook ) Hooks.off("renderDialogV2", window.__dasEmptyHook); return true;`, {}).catch(() => {});
      await clean();
    });
    const blurId = await ctx.ensureItem(mage, BLUR, { system: { method: "atwill" } });

    for ( const [n, button, held] of [[1, "keep", true], [2, "end", false]] ) {
      // The player's client notes the question when it renders, and clicks the wanted button.
      await ctx.asPlayer(`
        if ( window.__dasEmptyHook ) Hooks.off("renderDialogV2", window.__dasEmptyHook);
        window.__dasEmpty = [];
        window.__dasEmptyHook = Hooks.on("renderDialogV2", app => {
          const title = String(app.options?.window?.title ?? app.title ?? "");
          if ( !new RegExp(args.title, "i").test(title) ) return;
          const buttons = Array.from(app.element?.querySelectorAll?.("button[data-action]") ?? []).map(b => b.dataset.action);
          window.__dasEmpty.push({ title, buttons, text: app.element?.querySelector?.(".dialog-content, .window-content")?.textContent?.trim() ?? "" });
          setTimeout(() => app.element?.querySelector?.('button[data-action="' + args.button + '"]')?.click(), 600);
        });
        return true;`, { title: TITLE, button });
      const u = await ctx.use({ tokenId: mage.id, itemId: blurId, targetTokenIds: [mage.id], consume: false });
      if ( u.usageMessageId ) await ctx.settle(u.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      await pause(2500);
      if ( !ctx.expect((await blurred()).length > 0 && (await conc()).length > 0, `${n}. setup: Wizard blurred and concentrating`) ) return;
      for ( const e of await blurred() ) await ctx.call("remove-embedded-effect", { ...target, effectId: e.id });
      const atGm = await gmQuestion(3500);
      const seen = await ctx.asPlayer(`
        for ( let i = 0; (i < 40) && !window.__dasEmpty?.length; i++ ) await new Promise(r => setTimeout(r, 100));
        return window.__dasEmpty ?? [];`, {});
      ctx.expect(seen.length === 1, `${n}. the question opens on ${owner.user}'s client (${JSON.stringify(seen).slice(0, 300)})`);
      ctx.expect(!atGm, `${n}. no question on the GM's client`);
      ctx.expect(["end", "keep"].every(b => seen[0]?.buttons?.includes(b)), `${n}. it offers "end it" and "keep it" (${(seen[0]?.buttons ?? []).join(", ")})`);
      await pause(2500);
      const left = (await conc()).length;
      ctx.expect(held ? left > 0 : !left, `${n}. the player clicks "${button}": concentration ${held ? "kept" : "ended"} (${left})`);
      await clean();
      await pause(800);
    }

    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM's console${errors.length ? ` — ${errors.map(x => x.message ?? x.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
