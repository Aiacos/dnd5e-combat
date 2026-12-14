/**
 * The mark of an item on the world's "without DAS" list (ui/vanilla-mark.mjs): every user reads on the item that DAS does nothing
 * for it in this world — on its row of the actor sheet, and under its name on its own sheet. The list is a world setting: the
 * marks come and go on every connected client when the GM changes it, without anything being opened again.
 * "Arène des refus" (`node tools/arene-refus.mjs`), a real player client ("claude player", owner of the Mage des refus, opened by
 * the test bench: `players: true`), the Mage's equipped weapon:
 *  1. not listed: no mark, on the GM's sheets and on the player's;
 *  2. the GM lists the weapon: the player's open sheets take the mark at once (row and item sheet), with the tooltip in plain
 *     words; the GM's too; a sheet rendered again carries one mark, not two;
 *  3. used while listed: the use card wears the mark on its subtitle line, on the GM's client and on the player's (§635);
 *  4. the GM takes it off: the marks are gone from the sheets on both clients; the card made while listed keeps its mark (it says
 *     how that use was played); a one-off "without DAS" use of the item, now off the list, makes a card without the mark.
 * Screenshots (optional, read-only): with `DAS_CAPTURE_DIR` set, the player's two sheets and the use card are captured through the debugging port
 * of the bench's player Chrome (`DAS_CAPTURE_CDP`, else the GM's port + 10, read from the bench's connector port).
 * Put back: the list, the sheets closed, the cards deleted.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const MODULE_ID = "dnd5e-combat";
const MARK = "das-without-das-mark";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A PNG of one window of the bench's player page (Page.captureScreenshot with a clip: reads the page, changes nothing). */
async function capture(ctx, name, rect) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( !dir || !rect ) return;
  try {
    const gm = { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
    const port = process.env.DAS_CAPTURE_CDP ?? (gm ? gm + 10 : null);
    if ( !port ) return ctx.log(`capture ${name}: no debugging port`);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = targets.find(t => (t.type === "page") && /\/game/.test(t.url));
    if ( !page ) return ctx.log(`capture ${name}: no game page on ${port}`);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const data = await new Promise((resolve, reject) => {
      ws.onmessage = event => { const m = JSON.parse(event.data); if ( m.id === 1 ) (m.result ? resolve(m.result.data) : reject(new Error(JSON.stringify(m.error)))); };
      ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png", clip: { ...rect, scale: 1 } } }));
    });
    ws.close();
    const file = join(dir, `sans-das-marque-${name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    ctx.log(`capture: ${file}`);
  } catch ( err ) { ctx.log(`capture ${name}: ${err.message}`); }
}

/** Opens (once) the actor's sheet on its inventory and the item's sheet, and reads the marks of both. The same code on both clients. */
const LOOK = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const item = await fromUuid(args.item);
  const actor = item.actor;
  const open = async doc => {
    if ( !doc.sheet.rendered || args.again ) { await doc.sheet.render({ force: true }); await wait(1200); }
    return doc.sheet;
  };
  const sheet = await open(actor);
  const own = await open(item);
  if ( args.front ) { try { sheet.changeTab("inventory", "primary"); } catch {} own.bringToFront?.(); await wait(400); }
  const rect = el => { const r = el.getBoundingClientRect(); return { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height }; };
  const row = sheet.element.querySelector('[data-item-id="' + item.id + '"]');
  const rowMarks = [...(row?.querySelectorAll(".${MARK}") ?? [])];
  const ownMarks = [...own.element.querySelectorAll(".sheet-header .${MARK}")];
  const shown = el => { const r = el?.getBoundingClientRect(); return !!r && (r.width > 0) && (r.height > 0); };
  return { user: game.user.name, gm: game.user.isGM, lang: game.i18n.lang, owner: item.isOwner, row: !!row,
    rowMarks: rowMarks.length, rowAfterName: rowMarks[0]?.parentElement?.classList.contains("item-name") ?? null,
    rowShown: shown(rowMarks[0]), ownMarks: ownMarks.length, ownAfterName: ownMarks[0]?.previousElementSibling?.classList.contains("document-name") ?? null,
    ownShown: shown(ownMarks[0]), tooltip: (rowMarks[0] ?? ownMarks[0])?.dataset.tooltipText ?? null,
    label: (rowMarks[0] ?? ownMarks[0])?.textContent ?? null, help: game.i18n.localize("DND5ECOMBAT.SansDAS.Marque.Aide"),
    otherMarks: sheet.element.querySelectorAll(".${MARK}").length - rowMarks.length,
    listed: game.modules.get("${MODULE_ID}").api.vanilla.listed(item),
    sheetRect: rect(sheet.element), ownRect: rect(own.element) };`;

/** One use of the item on the GM's client, by dnd5e's own path (no dialog); `oneOff`: as the "Use without DAS" entry does. */
const USE = `
  const item = await fromUuid(args.item);
  const activity = item.system.activities.find(a => a.type === "attack") ?? item.system.activities.contents[0];
  const before = new Set(game.messages.contents.map(m => m.id));
  const das = args.oneOff ? { "${MODULE_ID}": { vanilla: true } } : {};
  await activity.use({ ...das }, { configure: false }, args.oneOff ? { data: { flags: das } } : {});
  await new Promise(r => setTimeout(r, 2500));
  const made = game.messages.contents.filter(m => !before.has(m.id));
  const usage = made.find(m => m.type === "usage") ?? made[0] ?? null;
  const f = usage?.flags?.["${MODULE_ID}"] ?? {};
  return { id: usage?.id ?? null, made: made.map(m => m.id), vanilla: f.vanilla === true, listed: f.vanillaListed === true };`;

/** What a client shows of a chat card: its copies in the page (log, notifications), the marks they carry, where the mark sits. */
const CARD = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const sheets = () => [...foundry.applications.instances.values()].filter(a => a.document && a.element);
  if ( args.front ) {
    // For the picture: the chat tab in front, the open sheets veiled (they may sit over the sidebar).
    try { ui.sidebar.expand?.(); } catch {}
    try { ui.sidebar.changeTab?.("chat", "primary"); } catch {}
    for ( const a of sheets() ) a.element.style.visibility = "hidden";
    await wait(800);
  }
  if ( args.unveil ) for ( const a of sheets() ) a.element.style.visibility = "";
  const copies = [...document.querySelectorAll('.chat-message[data-message-id="' + args.message + '"]')];
  const marks = copies.flatMap(c => [...c.querySelectorAll(".${MARK}")]);
  const seen = c => { const r = c.getBoundingClientRect(); return (r.width > 0) && (r.height > 0); };
  const inLog = copies.find(c => seen(c) && c.closest("#sidebar")) ?? copies.find(seen) ?? copies[0];
  if ( args.front ) { inLog?.scrollIntoView({ block: "center" }); await wait(400); }
  const mark = inLog?.querySelector(".${MARK}");
  const r = inLog?.getBoundingClientRect();
  const m = mark?.getBoundingClientRect();
  const title = inLog?.querySelector(".card-header .title")?.getBoundingClientRect();
  return { user: game.user.name, copies: copies.length, marks: marks.length, known: !!game.messages.get(args.message),
    inSubtitle: mark?.parentElement?.classList.contains("subtitle") ?? null, inHeader: !!mark?.closest(".card-header .name-stacked"),
    tooltip: mark?.dataset.tooltipText ?? null, help: game.i18n.localize("DND5ECOMBAT.SansDAS.Marque.Aide"),
    markHeight: m?.height ?? null, titleHeight: title?.height ?? null,
    rect: (r && r.width && r.height) ? { x: Math.max(0, r.x - 6), y: Math.max(0, r.y - 6), width: r.width + 12, height: r.height + 12 } : null };`;

const CLOSE = `
  const item = await fromUuid(args.item);
  await item?.sheet?.close();
  await item?.actor?.sheet?.close();
  return true;`;

export default {
  name: "items without DAS — the mark every user sees on a listed item: sheet row, item sheet, live on the player's client",
  scene: "Arène des refus",
  players: true,

  async run(ctx) {
    await ctx.closeWindowsAfter();   // dnd5e's attack windows
    await ctx.scene();
    const mage = await ctx.token("Mage des refus");
    const { data: mtok } = await ctx.call("get-scene-object", { type: "Token", objectId: mage.id });
    const items = (await ctx.call("get-actor", { actorId: mtok.actorId })).items ?? [];
    const weapon = items.find(i => (i.type === "weapon") && i.system?.equipped);
    if ( !ctx.expect(!!weapon, `the Mage has an equipped weapon (${weapon?.name})`) ) return;
    const args = { item: `Actor.${mtok.actorId}.Item.${weapon._id}` };
    const asGm = (code, more={}) => ctx.call("run-script", { waitMs: 20000, args: { ...args, ...more }, code }).then(r => r.result ?? {});
    const asPlayer = (code, more={}) => ctx.asPlayer(code, { ...args, ...more });

    const start = await asGm(`
      const api = game.modules.get("${MODULE_ID}").api;
      const item = await fromUuid(args.item);
      return { list: api.vanilla.list(), id: api.content.identifierOf(item).id };`);
    if ( !ctx.expect(!!start.id, `the weapon has a dnd5e identifier (${start.id})`) ) return;
    ctx.restore(() => ctx.engine("setting", { key: "withoutDas", value: start.list }));
    ctx.restore(() => asGm(CLOSE).catch(() => {}));
    ctx.restorePlayer(CLOSE, args);
    await ctx.engine("setting", { key: "withoutDas", value: start.list.filter(id => id !== start.id) });
    await pause(800);

    // 1. Not listed: no mark anywhere.
    const gm0 = await asGm(LOOK);
    const pl0 = await asPlayer(LOOK);
    ctx.log(`player client: ${pl0.user}, language ${pl0.lang}; GM client: ${gm0.user}, language ${gm0.lang}`);
    if ( !ctx.expect(!pl0.gm && pl0.owner && pl0.row && gm0.row, "a player client owning the Mage, the weapon's row on both sheets") ) return;
    ctx.expect((gm0.rowMarks === 0) && (gm0.ownMarks === 0), "not listed: no mark on the GM's sheets");
    ctx.expect((pl0.rowMarks === 0) && (pl0.ownMarks === 0) && !pl0.listed, "not listed: no mark on the player's sheets");

    // 2. Listed by the GM: the sheets already open take the mark, on both clients.
    await asGm(`return game.modules.get("${MODULE_ID}").api.vanilla.add(await fromUuid(args.item), { announce: false });`);
    await pause(1500);
    const pl1 = await asPlayer(LOOK, { front: true });
    const gm1 = await asGm(LOOK);
    ctx.expect(pl1.listed === true, "listed: the player's client knows it (world setting read by every user)");
    ctx.expect((pl1.rowMarks === 1) && (pl1.rowAfterName === true), `listed: the player's open sheet takes one mark on the weapon's row, beside its name (${pl1.rowMarks})`);
    ctx.expect((pl1.ownMarks === 1) && (pl1.ownAfterName === true) && pl1.ownShown, `listed: the player's open item sheet takes one mark under the name (${pl1.ownMarks})`);
    ctx.expect(!!pl1.tooltip && (pl1.tooltip === pl1.help) && !pl1.tooltip.startsWith("DND5ECOMBAT"), `the tooltip says it in plain words ("${pl1.tooltip}", label "${pl1.label}")`);
    ctx.expect(pl1.otherMarks === 0, `no other row of the sheet is marked (${pl1.otherMarks})`);
    ctx.expect((gm1.rowMarks === 1) && (gm1.ownMarks === 1), `listed: the GM's sheets carry the mark too (${gm1.rowMarks}, ${gm1.ownMarks})`);
    if ( process.env.DAS_CAPTURE_DIR ) {
      // The item sheet sits over the actor sheet: hidden for the time of the actor sheet's picture.
      const veil = on => asPlayer(`
        const item = await fromUuid(args.item);
        try { ui.notifications.clear?.(); } catch {}
        item.sheet.element.style.visibility = args.on ? "hidden" : "";
        const row = item.actor.sheet.element.querySelector('[data-item-id="' + item.id + '"]');
        row?.scrollIntoView({ block: "center" });
        await new Promise(r => setTimeout(r, 400));
        const r = row?.getBoundingClientRect();
        return r ? { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: r.width + 16, height: r.height + 16 } : null;`, { on });
      const rowRect = await veil(true);
      await capture(ctx, "fiche-joueur", pl1.sheetRect);
      await capture(ctx, "ligne-joueur", rowRect);
      await veil(false);
      await capture(ctx, "objet-joueur", pl1.ownRect);
    }

    // A sheet rendered again: one mark, not two.
    const pl2 = await asPlayer(LOOK, { again: true });
    ctx.expect((pl2.rowMarks === 1) && (pl2.ownMarks === 1), `rendered again: still one mark on the row and one on the item sheet (${pl2.rowMarks}, ${pl2.ownMarks})`);

    // 3. Used while listed: the use card wears the mark, on both clients.
    const cards = [];
    ctx.restore(() => asGm(`await ChatMessage.deleteDocuments(args.ids.filter(id => game.messages.get(id))); return true;`, { ids: cards }).catch(() => {}));
    const used = await asGm(USE);
    cards.push(...(used.made ?? []));
    if ( ctx.expect(!!used.id && used.vanilla && used.listed, `used while listed: a use card, marked "without DAS" and "from the list" (${JSON.stringify(used)})`) ) {
      await pause(1000);
      const gmCard = await asGm(CARD, { message: used.id });
      const plCard = await asPlayer(CARD, { message: used.id, front: true });
      ctx.expect((gmCard.copies > 0) && (gmCard.marks === gmCard.copies) && gmCard.inHeader, `the GM's card wears one mark in its header (${gmCard.marks} for ${gmCard.copies} cop(ies))`);
      ctx.expect(plCard.known && (plCard.copies > 0) && (plCard.marks === plCard.copies) && plCard.inHeader, `the player's card wears one mark in its header (${plCard.marks} for ${plCard.copies} cop(ies))`);
      ctx.expect(plCard.inSubtitle === true, "the mark sits at the end of the card's subtitle line: no line added");
      ctx.expect(!!plCard.tooltip && (plCard.tooltip === plCard.help), `the card's mark has the same tooltip ("${plCard.tooltip}")`);
      ctx.log(`card: mark ${plCard.markHeight}px high, title ${plCard.titleHeight}px`);
      await capture(ctx, "carte-joueur", plCard.rect);
      await asPlayer(CARD, { message: used.id, unveil: true });
    }

    // 4. Taken off the list: gone from the sheets everywhere.
    await asGm(`return game.modules.get("${MODULE_ID}").api.vanilla.remove(await fromUuid(args.item), { announce: false });`);
    await pause(1500);
    const pl3 = await asPlayer(LOOK);
    const gm3 = await asGm(LOOK);
    ctx.expect((pl3.rowMarks === 0) && (pl3.ownMarks === 0) && !pl3.listed, "taken off: the marks are gone on the player's open sheets");
    ctx.expect((gm3.rowMarks === 0) && (gm3.ownMarks === 0), "taken off: the marks are gone on the GM's sheets");
    if ( used.id ) {
      // The card made while listed is history: it keeps its mark, even drawn again.
      await asGm(`ui.chat.updateMessage?.(game.messages.get(args.message)); await new Promise(r => setTimeout(r, 500)); return true;`, { message: used.id });
      const gmOld = await asGm(CARD, { message: used.id });
      const plOld = await asPlayer(CARD, { message: used.id });
      ctx.expect((gmOld.marks === gmOld.copies) && (gmOld.copies > 0) && (plOld.marks === plOld.copies) && (plOld.copies > 0),
        `taken off: the card made while listed keeps its mark on both clients (GM ${gmOld.marks}/${gmOld.copies}, player ${plOld.marks}/${plOld.copies})`);
    }
    // Off the list, a one-off "without DAS" use: a card without the mark.
    const once = await asGm(USE, { oneOff: true });
    cards.push(...(once.made ?? []));
    if ( ctx.expect(!!once.id && once.vanilla && !once.listed, `off the list, a one-off use without DAS: its card is not "from the list" (${JSON.stringify(once)})`) ) {
      await pause(1000);
      const gmOnce = await asGm(CARD, { message: once.id });
      const plOnce = await asPlayer(CARD, { message: once.id });
      ctx.expect((gmOnce.copies > 0) && (gmOnce.marks === 0), `that card has no mark on the GM's client (${gmOnce.marks})`);
      ctx.expect(plOnce.known && (plOnce.copies > 0) && (plOnce.marks === 0), `that card has no mark on the player's client (${plOnce.marks})`);
    }
  }
};
