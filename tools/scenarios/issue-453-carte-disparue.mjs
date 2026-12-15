/**
 * Issue #453: the attack's chat card (the resolution carrier) is deleted while its damage is being applied (a chat-pruning module);
 * the engine then reads `carrier.id` (damage echo) or `carrier.speaker` (« is damaged » window, the reported error) on a missing message.
 * Two variants: only the usage card goes (echo throws on `id`), usage and damage cards both go (the window throws on `speaker`).
 * Arena: the Sorcerer shoots Fire Bolt at the Zombie until one hit (4 tries); at the first HP change of the Zombie, a hook removes
 * the usage card from the chat collection, as a pruner does. Expected: no console error (the step stops cleanly, the engine logs
 * that the card is gone) and the damage stays applied. Hook and HP restored afterwards.
 */
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "carte d'attaque disparue avant les fenêtres de dégâts (#453)",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const script = async (code, args={}) => (await ctx.call("run-script", { code, args, waitMs: 15000 }))?.result;
    ctx.restore(() => script(`if ( window.__dasPruneHook ) Hooks.off("updateActor", window.__dasPruneHook); window.__dasPruneHook = null; return true;`).catch(() => {}));

    for ( const types of [["usage"], ["usage", "damage"]] ) await prune(ctx, script, sorc, zombi, hp0, types);
    await script(`if ( window.__dasPruneHook ) Hooks.off("updateActor", window.__dasPruneHook); window.__dasPruneHook = null; return true;`);
  }
};

async function prune(ctx, script, sorc, zombi, hp0, types) {
  const label = types.join("+");
  {
    let hit = false;
    for ( let shot = 1; shot <= 4 && !hit; shot++ ) {
      await ctx.setHp(zombi, hp0);
      const before = await ctx.hp(zombi);
      // Armed before each shot: the first HP change of the Zombie removes every usage/attack card produced since (a pruner's work).
      await script(`if ( window.__dasPruneHook ) Hooks.off("updateActor", window.__dasPruneHook);
        const since = Date.now(); window.__dasPruned = [];
        window.__dasPruneHook = Hooks.on("updateActor", (actor, change) => {
          if ( (actor.id !== args.actorId) || !foundry.utils.hasProperty(change, "system.attributes.hp.value") || window.__dasPruned.length ) return;
          for ( const m of game.messages.contents.filter(m => (m.timestamp >= since) && args.types.includes(m.type)) ) { window.__dasPruned.push(m.id); game.messages.delete(m.id); }
        }); return true;`, { types, actorId: zombi.actorId ?? (await ctx.call("get-scene-object", { type: "Token", objectId: zombi.id })).data.actorId });
      const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
      ctx.expect(used.used && used.attackRolled, `[${label}] tir ${shot} : activité utilisée`);
      await pause(4000);
      const after = await ctx.hp(zombi);
      const pruned = await script(`return window.__dasPruned ?? [];`);
      if ( after < before ) {
        hit = true;
        ctx.expect(pruned.length > 0, `[${label}] tir ${shot} : les cartes ont disparu pendant l'application des dégâts (${pruned.length})`);
        ctx.expect(before - after > 0, `[${label}] tir ${shot} : dégâts appliqués (${before} → ${after})`);
        const log = (await ctx.engineLog()).join("\n");
        ctx.expect(/card \S+ is gone/.test(log), "le moteur journalise que la carte a disparu et quelles fenêtres sautent");
      }
    }
    ctx.expect(hit, `[${label}] au moins un tir a touché en quatre essais`);
  }
}
