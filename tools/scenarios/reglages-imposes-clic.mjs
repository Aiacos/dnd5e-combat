/**
 * Settings the GM imposes on players: the « Players » tab driven by REAL clicks (SET-36). A click is a hit test at the element's
 * position (`elementFromPoint`) followed by the pointer / mouse / click events on the element that was hit, so a control under a
 * `pointer-events: none` ancestor cannot be reached (what `el.click()` or `checked = true` would hide). `clickToMove`:
 *  1. the switch of a row that is off is the element hit (not a greyed layer), its value control is disabled and the row is readable;
 *  2. a click on the switch turns it on: the value control is enabled and starts at the GM's own value;
 *  3. the value is changed (the select is the element hit), Save writes `imposedSettings`, a player's client sees the value;
 *  4. reopened: the switch is still on with the value; the GM's tag « Imposed on players » is hit by a click and opens the tab;
 *  5. a click on the switch turns it off, Save lifts it, the player's client gets its own value back.
 * Put back: the world's map, the player's stored value and memory.
 */
import { MODULE_ID, pause, READ, PUT, PUT_BACK, helpers } from "../lib/settings-imposed.mjs";

const KEY = "clickToMove";
const ID = `${MODULE_ID}.${KEY}`;

// The GM's page. `args.step`: "on" (switch on, change the value, Save), "kept" (reopen, read, click the tag), "off" (switch off, Save).
const GM = `
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const find = () => [...foundry.applications.instances.values()].find(a => a.options?.classes?.includes("das-settings"));
  const out = { log: [] };
  // A real click: the element hit at the target's centre, and the events a pointer sends to it.
  const hitAt = el => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); };
  const reaches = el => { const hit = hitAt(el); return !!hit && (hit === el || el.contains(hit)); };
  const click = async el => {
    el.scrollIntoView({ block: "nearest", inline: "nearest" });   // what a user does to reach a control that is out of sight
    await wait(100);
    const r = el.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    if ( !hit || !(hit === el || el.contains(hit)) ) return false;
    for ( const t of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] ) {
      const C = t.startsWith("pointer") ? PointerEvent : MouseEvent;
      hit.dispatchEvent(new C(t, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0, view: window }));
    }
    await wait(500);
    return true;
  };
  const row = () => find().element.querySelector('[data-imposed-row="${ID}"]');
  const read = () => { const r = row(); const sw = r.querySelector("slide-toggle"); const ctl = r.querySelector("[data-imposed-value]");
    return { on: !!sw.checked, disabled: !!ctl.disabled, value: ctl.value, switchHit: reaches(sw), valueHit: reaches(ctl),
      opacity: getComputedStyle(r).opacity, ctlPointer: getComputedStyle(r.querySelector(".ctl")).pointerEvents }; };
  const save = async () => { const ok = await click(find().element.querySelector("[data-action=save]")); await wait(1500);
    for ( const a of [...foundry.applications.instances.values()] ) if ( a instanceof foundry.applications.api.DialogV2 ) await a.close(); return ok; };

  await find()?.close();
  await wait(300);
  (await import("/modules/${MODULE_ID}/scripts/ui/settings.mjs")).openSettings();
  await wait(1500);
  const tab = () => find().element.querySelector('.das-settings__tab[data-tab="players"]');
  out.tabClick = await click(tab());
  await wait(500);
  out.own = game.settings.get("${MODULE_ID}", "${KEY}");
  out.before = read();
  if ( args.step === "on" ) {
    out.switchClick = await click(row().querySelector("slide-toggle"));
    out.afterOn = read();
    const select = row().querySelector("select[data-imposed-value]");
    const pick = [...select.options].map(o => o.value).find(v => v !== out.afterOn.value);
    out.pick = pick;
    out.selectReached = reaches(select);
    select.value = pick;   // a native select: the choice is made by value, then the change event a pick sends
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await wait(500);
    out.afterValue = read();
    out.saved = await save();
  }
  if ( args.step === "kept" ) {
    // The GM's tag: on the Core tab holding the row of the setting.
    out.tagTab = null;
    for ( const id of [...find().element.querySelectorAll(".das-settings__tab")].map(x => x.dataset.tab) ) {   // the window redraws on a click: look each tab up again
      if ( id === "players" ) continue;
      const t = find().element.querySelector('.das-settings__tab[data-tab="' + id + '"]');
      const hit = await click(t); await wait(300);
      out.log.push({ tab: id, hit, row: !!find().element.querySelector('.das-settings__row[data-key="${ID}"]') });
      if ( find().element.querySelector('.das-settings__row[data-key="${ID}"] [data-imposed-open]') ) { out.tagTab = id; break; }
    }
    const tag = find().element.querySelector('.das-settings__row[data-key="${ID}"] [data-imposed-open]');
    out.tagClick = tag ? await click(tag) : false;
    await wait(500);
    out.afterTag = find().element.querySelector("[data-imposed-row]") ? read() : null;
  }
  if ( args.step === "off" ) {
    out.switchClick = await click(row().querySelector("slide-toggle"));
    out.afterOff = read();
    out.saved = await save();
  }
  out.map = game.settings.get("${MODULE_ID}", "imposedSettings");
  await find()?.close();
  return out;`;

export default {
  name: "settings imposed on players — the GM's « Players » tab by real clicks (SET-36)",
  players: true,

  async run(ctx) {
    const { gm, player, impose } = helpers(ctx);
    const start = await player(READ, { key: KEY });
    if ( !ctx.expect(!!start && !start.isGM, `the player's client reads the setting (${JSON.stringify(start)})`) ) return;
    ctx.restore(() => gm(`await game.settings.set("${MODULE_ID}", "imposedSettings", {}); return true;`));
    ctx.restorePlayer(PUT_BACK, { state: { [KEY]: { stored: start.stored, value: start.value } } });
    await impose({});
    await player(PUT_BACK, { state: {} });
    await player(PUT, { key: KEY, value: "off" });

    // 1-3. The switch, then the value, then Save.
    const a = await gm(GM, { step: "on" });
    ctx.log(`on: ${JSON.stringify(a)}`);
    ctx.expect(a?.tabClick && a.before?.switchHit, `1. the tab opens by a click and the off row's switch is the element hit (${JSON.stringify(a?.before)})`);
    ctx.expect(a?.before && !a.before.on && a.before.disabled && (a.before.ctlPointer !== "none" || a.before.switchHit) && (Number(a.before.opacity) >= 0.9),
      `1. the off row stays readable (opacity ${a?.before?.opacity}) and only its value control is disabled`);
    ctx.expect(a?.switchClick && a.afterOn?.on && !a.afterOn.disabled && a.afterOn.value === a.own,
      `2. the click turned the switch on: value control enabled, starting at the GM's own value « ${a?.own} » (${JSON.stringify(a?.afterOn)})`);
    ctx.expect(a?.selectReached && a.afterValue?.value === a.pick, `3. the value control is reached and holds « ${a?.pick} » (${JSON.stringify(a?.afterValue)})`);
    ctx.expect(a?.saved && a.map?.[ID] === a.pick, `3. Save wrote the world map: ${JSON.stringify(a?.map)}`);
    await pause(2500);
    let p = await player(READ, { key: KEY });
    ctx.expect(p.value === a?.pick, `3. the player's client sees the imposed value « ${a?.pick} » (${JSON.stringify(p.value)})`);

    // 4. Reopen: the state is kept; the tag opens the tab.
    const k = await gm(GM, { step: "kept" });
    ctx.log(`kept: ${JSON.stringify(k)}`);
    ctx.expect(k?.before?.on && k.before.value === a?.pick && !k.before.disabled, `4. reopened: switch on, value kept (${JSON.stringify(k?.before)})`);
    ctx.expect(!!k?.tagTab && k.tagClick && !!k.afterTag, `4. the tag « Imposed on players » (tab ${k?.tagTab}) is reached by a click and opens the « Players » tab`);

    // 5. Switch off, Save: lifted.
    const o = await gm(GM, { step: "off" });
    ctx.log(`off: ${JSON.stringify(o)}`);
    ctx.expect(o?.switchClick && o.afterOff && !o.afterOff.on && o.afterOff.disabled, `5. the click turned the switch off (${JSON.stringify(o?.afterOff)})`);
    ctx.expect(o?.saved && !Object.hasOwn(o.map ?? {}, ID), `5. Save lifted it: ${JSON.stringify(o?.map)}`);
    await pause(2500);
    p = await player(READ, { key: KEY });
    ctx.expect(p.value === "off", `5. the player's client has its own value back (${JSON.stringify(p.value)})`);
  }
};
