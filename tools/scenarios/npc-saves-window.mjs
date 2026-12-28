/**
 * #363, GM side: the switch « Saving throws, concentration, death » × NPC of the "Automatic roll" table (`autoRollSavesNpc`), for a save
 * asked by a spell. « Arène des refus », no player online: the Clerc des refus casts Sacred Flame on the Mannequin.
 *  1. Switch on (default): no window, one save.
 *  2. Off: dnd5e's window opens on the GM's client before any roll; Advantage clicked: one save, with Advantage.
 *  3. Off, window closed: one save, plain die. 4. Off, left unanswered: closed after the delay, one save, plain die.
 *  5. Off, a scenario tool's use (`autoReact`, then `saveChoice: "best"`): no window.
 *  6. On again: no window.
 * Every save is rolled exactly once and is the one the resolution reads.
 */
import { MODULE_ID, PHB, pause, watch, seen, savesSince, prepare, asPerson, noErrors } from "../lib/gm-save-window.mjs";

export default {
  name: "NPC saves in a window — a spell's save: switch on, Advantage clicked, closed, unanswered, scenario tools (#363)",
  scene: "Arène des refus",

  async run(ctx) {
    const cleric = await ctx.token("Clerc des refus");
    const dummy = await ctx.token("Mannequin des refus");
    const flame = await ctx.ensureItem(cleric, `${PHB}phbsplSacredFlam`);
    const { auto } = await prepare(ctx);
    const hp0 = await ctx.hp(dummy);
    ctx.restore(() => ctx.setHp(dummy, hp0));

    const cast = async (act, usageConfig=asPerson) => {
      await ctx.setHp(dummy, 999);
      await watch(ctx, act);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: cleric.id, itemId: flame, activityType: "save", targetTokenIds: [dummy.id], consume: false, usageConfig });
      const r = await ctx.settle(used.usageMessageId, { timeoutMs: 40000 });
      await pause(1200);
      return { ...(await seen(ctx)), saves: await savesSince(ctx, since), read: r.targets?.find(t => String(t.token ?? "").endsWith(dummy.id))?.save ?? null };
    };
    /** One save card, the one the resolution read, rolled with `mode`. */
    const once = (label, r, mode) => ctx.expect((r.saves.length === 1) && (r.saves[0].mode === mode) && (r.read?.messageId === r.saves[0].id),
      `${label}: one save, ${mode === 1 ? "with Advantage" : "plain die"}, read by the resolution (${JSON.stringify(r.saves)}, read ${r.read?.messageId})`);

    let r = await cast("none");
    ctx.expect(!r.windows.length, `1. switch on: no window (${JSON.stringify(r.windows)})`);
    once("1. switch on", r, 0);

    await auto(false);
    r = await cast("advantage");
    ctx.expect((r.windows.length === 1) && (r.windows[0].who === dummy.name), `2. switch off: one window, the Mannequin's (${JSON.stringify(r.windows)})`);
    once("2. Advantage clicked", r, 1);

    r = await cast("close");
    ctx.expect(r.windows.length === 1, `3. one window (${r.windows.length})`);
    once("3. window closed", r, 0);

    r = await cast("none");
    const open = r.windows[0]?.closed ? (r.windows[0].closed - r.windows[0].opened) / 1000 : null;
    ctx.expect((r.windows.length === 1) && (open >= 5) && (open < 12), `4. unanswered: the window closes by itself after the delay (6 s: ${open} s)`);
    once("4. unanswered", r, 0);

    r = await cast("none", { [MODULE_ID]: { confirmed: true, autoReact: "none" } });
    ctx.expect(!r.windows.length, `5. a use marked \`autoReact\`: no window (${r.windows.length})`);
    once("5. autoReact", r, 0);
    r = await cast("none", { [MODULE_ID]: { confirmed: true, autoReact: null, saveChoice: "best" } });
    ctx.expect(!r.windows.length, `5. a use marked \`saveChoice: "best"\`: no window (${r.windows.length})`);
    once("5. saveChoice", r, 0);

    await auto(true);
    r = await cast("none");
    ctx.expect(!r.windows.length, `6. switch on again: no window (${r.windows.length})`);
    once("6. switch on again", r, 0);
    await noErrors(ctx);
  }
};
