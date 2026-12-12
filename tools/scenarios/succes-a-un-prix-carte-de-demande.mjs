/**
 * Success at a cost (§376, issue #32) on a saving throw rolled from the engine's request card (adapter/rolls/saves.mjs: a player who did not
 * roll in the window gets a dnd5e request card flagged `requestFor` = the usage message). That roll carries only
 * `flags.dnd5e.requestResult`; the resolution counts it (runtime/engine/engine-messages.mjs, `carrierOfSave`). The GM must not be offered
 * "success at a cost" on it: the card button is held back by `saveInResolution`, which follows the same `requestFor` link.
 * The card goes to player characters (an NPC's save is rolled by the GM, and the help is offered on a character's roll only): the
 * Héros, a player character, saves. Played in the "Arène du succès à un prix" (`node tools/arene-prix.mjs`). The save is rolled the way
 * dnd5e's request button rolls it
 * (`handleSavingThrowRequest`: `rollSavingThrow` with `requestResult` in the message data), without its dialog, d20 rigged so the
 * save misses by 1.
 *  - request card linked to a usage that has a resolution: no button on the save, `saveInResolution` true (`nativeCandidate` alone
 *    would let it through: the guard is the one in ui/success-at-cost.mjs);
 *  - control, request card linked to nothing: the button shows (the check can see it).
 */
const MODULE_ID = "dnd5e-combat";
const SACRED_FLAME = "Compendium.dnd-players-handbook.spells.Item.phbsplSacredFlam";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "succès à un prix — sauvegarde lancée depuis la carte de demande du moteur",
  scene: "Arène du succès à un prix",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    const need = ["Héros du prix", "Lanceur du prix"];
    if ( need.some(n => !tokens.some(t => t.name === n)) ) { ctx.log(`${need.join(", ")} requis (node tools/arene-prix.mjs) : non applicable`); return; }
    const hero = await ctx.token("Héros du prix");
    const caster = await ctx.token("Lanceur du prix");
    const hp0 = await ctx.hp(hero);
    ctx.restore(() => ctx.setHp(hero, hp0));
    const script = async (code, args) => (await ctx.call("run-script", { code, args, waitMs: 20000 }))?.result;
    const setting = async (key, value) => { const r = await ctx.engine("setting", { key, value }); ctx.restore(() => ctx.engine("setting", { key, value: r.before })); return r; };
    const created = [];
    ctx.restore(() => script(`for ( const id of args.ids ) await game.messages.get(id)?.delete(); return true;`, { ids: created }).catch(() => {}));
    ctx.restore(() => script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {}).catch(() => {}));
    await setting("successAtCost", true);

    // A usage with a resolution: the caster's Sacred Flame on the hero, its save rolled by the GM (no player connected).
    const flame = await ctx.ensureItem(caster, SACRED_FLAME);
    const used = await ctx.use({ tokenId: caster.id, itemId: flame, targetTokenIds: [hero.id] });
    const resolution = await ctx.settle(used.usageMessageId, { timeoutMs: 60000 }).catch(() => null);
    if ( !ctx.expect(!!resolution, "la Flamme sacrée a sa résolution") ) return;

    /** A request card like the engine's (linked to `requestFor`), then the hero's save rolled from it, missing by 1. */
    const rollFromCard = async requestFor => {
      await script(`CONFIG.Dice.randomUniform = foundry.dice.MersenneTwister.random; return true;`, {});
      await ctx.engine("rigD20", { face: 10, count: 1 });
      const r = await script(`
        const actor = canvas.tokens.get(args.token)?.actor;
        const bonus = actor.system.abilities.dex.save.value;
        const dc = 10 + bonus + 1;
        const card = await ChatMessage.implementation.create({
          type: "request", content: "<p>scenario request card</p>",
          system: { handler: "save", data: { ability: "dex", target: dc }, targets: [{ actor: actor.uuid, user: game.user.id }] },
          flags: args.requestFor ? { [args.module]: { requestFor: args.requestFor } } : {}
        });
        const data = { flags: { dnd5e: { requestResult: { actorUuid: actor.uuid, requestId: card.id } } } };
        const [roll] = (await actor.rollSavingThrow({ ability: "dex", target: dc }, { configure: false }, { data })) ?? [];
        const message = roll?.parent ?? null;
        return { card: card.id, message: message?.id ?? null, total: roll?.total ?? null, dc };
      `, { token: hero.id, requestFor, module: MODULE_ID });
      if ( r?.card ) created.push(r.card);
      if ( r?.message ) created.push(r.message);
      await pause(2500);
      const seen = await script(`
        const message = game.messages.get(args.message);
        const { saveInResolution } = await import("/modules/${MODULE_ID}/scripts/runtime/engine/engine-messages.mjs");
        const { nativeCandidate } = await import("/modules/${MODULE_ID}/scripts/runtime/rolls/success-at-cost.mjs");
        ui.chat.scrollBottom?.();
        await new Promise(r => setTimeout(r, 500));
        const buttons = document.querySelectorAll('[data-message-id="' + args.message + '"] .das-at-cost-button').length;
        return { inResolution: saveInResolution(message), candidate: !!nativeCandidate(message), buttons,
          requestId: message?.getFlag("dnd5e", "requestResult")?.requestId ?? null };
      `, { message: r?.message });
      return { ...r, ...seen };
    };

    const linked = await rollFromCard(used.usageMessageId);
    ctx.log(`carte liée : ${JSON.stringify(linked)}`);
    if ( ctx.expect(linked?.total === linked?.dc - 1, `la sauvegarde rate de 1 (${linked?.total} contre DD ${linked?.dc})`) ) {
      ctx.expect(linked.requestId === linked.card, "le jet porte requestResult vers la carte de demande");
      ctx.expect(linked.inResolution === true, "saveInResolution suit requestFor jusqu'à la résolution");
      ctx.expect(linked.buttons === 0, `aucun bouton « réussite à un prix » sur ce jet (${linked.buttons})`);
    }

    const free = await rollFromCard(null);
    ctx.log(`carte libre : ${JSON.stringify(free)}`);
    if ( ctx.expect(free?.total === free?.dc - 1, `contrôle : la sauvegarde rate de 1 (${free?.total} contre DD ${free?.dc})`) ) {
      ctx.expect(free.inResolution === false && free.candidate === true, "contrôle : jet candidat, hors résolution");
      // The card is drawn twice on the GM's screen (chat log and its notification): one button each.
      ctx.expect(free.buttons >= 1, `contrôle : le bouton est bien dessiné sur un jet libre (${free.buttons})`);
    }
  }
};
