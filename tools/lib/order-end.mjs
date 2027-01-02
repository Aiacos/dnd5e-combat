/**
 * Shared by the scenarios of an order (Command) whose source item is gone: the order is placed, its item leaves the sheet or not, and the
 * effect is read at each turn change. In combat, the caster at 20 and the target at 10.
 */
const MODULE_ID = "dnd5e-combat";
export const PHB = "Compendium.dnd-players-handbook.spells.Item.";
export const COMMAND = `${PHB}phbsplCommand000`;
export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The tools of one scenario for this caster and this target. */
export function orderTools(ctx, caster, target) {
  const page = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 25000 }))?.result;
  const inCombat = async () => { const s = await ctx.combat(); return s.combat ?? s.combats?.[0] ?? s; };
  const current = async () => { const c = await inCombat(); return c.combatants?.find(x => x.id === c.currentCombatantId)?.tokenId ?? null; };
  const tools = {
    page, current,
    /** The order the target bears, read on the page: `{ id, name, order, found }` (`found`: its source item still resolves), or null. */
    order: () => page(`const e = canvas.scene.tokens.get(args.t).actor.effects.find(x => x.flags?.["${MODULE_ID}"]?.order);
      return e ? { id: e.id, name: e.name, order: e.flags["${MODULE_ID}"].order.order, seconds: e._source.duration?.value ?? null,
        found: !!fromUuidSync(e.system.origin?.item ?? e.origin ?? "", { strict: false }) } : null;`, { t: target.id }),
    async waitOrder(ms=12000) {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) { const o = await tools.order(); if ( o ) return o; }
      return null;
    },
    async waitGone(ms=8000) {
      for ( const stop = Date.now() + ms; Date.now() < stop; await pause(400) ) if ( !(await tools.order()) ) return true;
      return false;
    },
    /** A copy of its own of the compendium item on the caster's sheet, cast at will (`ctx.ensureItem` gives back the id of one already deleted). */
    async lend(uuid) {
      const itemId = await page(`const data = game.items.fromCompendium(await fromUuid(args.u), { clearFolder: true });
        foundry.utils.setProperty(data, "system.method", "atwill");
        const [made] = await canvas.scene.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [data]); return made.id;`, { t: caster.id, u: uuid });
      ctx.restore(() => tools.deleteItem(itemId).catch(() => {}));
      return itemId;
    },
    deleteItem: itemId => page(`const i = canvas.scene.tokens.get(args.t).actor.items.get(args.i); if ( i ) await i.delete(); return !canvas.scene.tokens.get(args.t).actor.items.has(args.i);`, { t: caster.id, i: itemId }),
    clear: () => page(`const a = canvas.scene.tokens.get(args.t).actor;
      const ids = a.effects.filter(e => e.flags?.["${MODULE_ID}"]?.order || e.statuses.has("prone")).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return true;`, { t: target.id }),
    async start() {
      await ctx.startCombat([caster, target]);
      const c = await inCombat();
      for ( const [t, value] of [[caster, 20], [target, 10]] ) {
        await ctx.call("set-initiative", { combatId: ctx.ownCombat, combatantId: c.combatants.find(x => x.tokenId === t.id).id, value });
      }
      await tools.turnOf(caster);
    },
    async turnOf(token) {
      for ( let i = 0; (i < 4) && ((await current()) !== token.id); i++ ) { await ctx.nextTurn(); await pause(1200); }
      return (await current()) === token.id;
    },
    /**
     * From the caster's turn, the order placed: it is still there on the target's turn (once obeyed), and gone once that turn has ended.
     * @returns {Promise<boolean>}
     */
    async endsWithTurn(label) {
      const placed = await tools.order();
      if ( !ctx.expect(!!placed, `${label}: the order is on the target before its turn (${placed?.name ?? "none"})`) ) return false;
      if ( !ctx.expect(await tools.turnOf(target), `${label}: the target's turn`) ) return false;
      await pause(3500);   // the order is obeyed (a walk may follow)
      const during = await tools.order();
      ctx.expect(during?.id === placed.id, `${label}: still there during its turn`);
      await tools.turnOf(caster);
      const gone = await tools.waitGone();
      return ctx.expect(gone, `${label}: gone at the end of the target's turn`);
    }
  };
  return tools;
}
