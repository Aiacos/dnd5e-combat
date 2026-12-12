/**
 * §568 (user's request, 2026-11-29): the « GM queue » panel stays open when it empties and fades until hovered. On the GM client, no
 * player needed:
 *  - opened by hand on an empty queue, it says so and fades (class `das-queue-empty`, opacity ≈ 0.3 once the delay has passed);
 *  - one of the GM's own untimed windows (`promptWait`) adds a line: the panel is back to full opacity;
 *  - answered, the line goes: the panel does NOT close, it fades again;
 *  - the fade is lifted by hover / focus (the stylesheet rule is checked: a script cannot hover);
 *  - the GM still closes it by hand.
 * Restored: the panel as it was (closed if it was).
 */
const MODULE_ID = "dnd5e-combat";
const PANEL = "das-player-waits";

const PROBE = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const api = game.modules.get("${MODULE_ID}").api;
  const dialogs = await import("/modules/${MODULE_ID}/scripts/adapter/table/dialogs.mjs");
  const panel = () => foundry.applications.instances.get("${PANEL}");
  const read = () => {
    const el = panel()?.element;
    return el ? { open: true, faded: el.classList.contains("das-queue-empty"), opacity: Number(getComputedStyle(el).opacity),
      classes: [...el.classList], text: el.querySelector(".window-content")?.textContent.trim().slice(0, 80) ?? "", count: api.queue.list().count }
      : { open: false, count: api.queue.list().count };
  };
  const out = { wasOpen: !!panel() };
  await panel()?.close();
  await wait(300);

  // 1. Opened by hand, empty: faded after the delay (1.5 s + 0.6 s).
  api.queue.open();
  await wait(400);
  out.justOpened = read();
  await wait(2600);
  out.empty = read();

  // 2. A line of the GM's own: full opacity again.
  const title = "GM queue probe";
  // A GM window enters the queue when it marks what it waits for (\`awaiting\`), as every engine question does.
  const actor = game.actors.find(a => a.type === "npc") ?? game.actors.contents[0] ?? null;
  const answer = dialogs.promptWait({ window: { title }, content: "<p>probe</p>", buttons: [{ action: "yes", label: "Yes", default: true }] },
    { awaiting: { actor, kind: "choice" } });
  await wait(1200);
  out.withLine = read();

  // 3. Answered: the line goes, the panel stays and fades again.
  const app = [...foundry.applications.instances.values()].find(a => a.options?.window?.title === title);
  app?.element.querySelector('button[data-action="yes"]')?.click();
  out.answer = await answer;
  await wait(600);
  out.afterAnswer = read();
  await wait(2600);
  out.fadedAgain = read();

  // 4. The fade is lifted by hover and focus.
  const css = await fetch("/modules/${MODULE_ID}/styles/dnd5e-combat.css").then(r => r.text()).catch(() => "");
  out.rule = css.split(String.fromCharCode(10)).find(t => t.includes(".das-queue-empty:not(")) ?? null;

  // 5. Closed by hand.
  await panel()?.close();
  await wait(400);
  out.closed = read();
  if ( out.wasOpen ) api.queue.open();
  return out;`;

export default {
  name: "file-mj-vide — the GM queue stays open when empty, faded until hovered",

  async run(ctx) {
    const r = await ctx.call("run-script", { code: PROBE, args: {}, waitMs: 20000 });
    const o = r?.result ?? r?.data ?? r;
    ctx.log(JSON.stringify(o));
    if ( !ctx.expect(!!o && !o.error, `probe ran (${o?.error ?? ""})`) ) return;
    ctx.expect(o.justOpened?.open && (o.justOpened.count === 0), "opened by hand on an empty queue");
    ctx.expect(o.justOpened?.opacity > 0.9, `just opened: still fully visible, the fade waits (${o.justOpened?.opacity})`);
    ctx.expect(o.empty?.faded && (o.empty.opacity < 0.5), `empty: faded (${o.empty?.opacity})`);
    ctx.expect(o.empty?.classes?.includes("dnd5e2"), `the panel wears the dnd5e look (${o.empty?.classes?.join(" ")})`);
    ctx.expect(o.withLine?.open && (o.withLine.count > 0) && !o.withLine.faded, `a line arrives: not faded (count ${o.withLine?.count})`);
    ctx.expect(o.withLine?.opacity > 0.9, `full opacity with a line (${o.withLine?.opacity})`);
    ctx.expect(o.answer === "yes", "the GM's window answered");
    ctx.expect(o.afterAnswer?.open, "the queue emptied: the panel did not close");
    ctx.expect(o.fadedAgain?.open && o.fadedAgain.faded && (o.fadedAgain.opacity < 0.5), `and it fades again (${o.fadedAgain?.opacity})`);
    ctx.expect(/:hover/.test(o.rule ?? "") && /:focus-within/.test(o.rule ?? ""), `hover or focus lifts the fade (${o.rule})`);
    ctx.expect(!o.closed?.open, "the GM still closes it by hand");
  }
};
