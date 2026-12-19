/**
 * Helpers of the Heroes of Faerun F7 scenarios (`tools/scenarios/faerun-f7-*.mjs`): knowing that the engine has finished with an actor,
 * instead of guessing it with a delay.
 */

/**
 * Resolves once the engine has finished the `effectWhile` synchronisation queued for this actor (the queue key of
 * runtime/characters/effect-while.mjs): the update hook queues the task before the actor's update promise resolves on the GM client,
 * so waiting on the same queue key after an awaited update is waiting for the effect write, a signal and not a delay.
 */
export async function effectWhileSettled(ctx, tokenId) {
  const r = await ctx.call("run-script", { args: { t: tokenId }, waitMs: 20000, code: `
    const actor = canvas.tokens.get(args.t).actor;
    const { enqueue } = await import("/modules/dnd5e-combat/scripts/runtime/queue.mjs");
    await enqueue("effectWhile:" + actor.uuid, async () => true);
    return true;` });
  return r?.result === true;
}
