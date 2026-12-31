/**
 * #417 (step B1): the board's situational cursors can be replaced by a CSS variable per kind, today's cursors otherwise.
 * On the GM client, no token needed (the probe sets the body attribute the pointer would set):
 *  1. api.ui.cursorKinds() lists the seven kinds;
 *  2. no variable set (those a neighbour sets, a cursor set for instance, are cleared for the reading and put back): each kind's
 *     computed cursor on the board is today's image, hotspot and keyword;
 *  3. one variable set on the root (melee): that kind uses it, the others are unchanged;
 *  4. a variable naming an image that does not exist: the keyword still ends the computed list (the browser's fallback);
 *  5. a variable that is not a cursor value: recorded (what the browser computes then).
 * Restored: the body attribute and the root variables as they were (checked for the variables).
 */
const MODULE_ID = "dnd5e-combat";

const PROBE = `
  const api = game.modules.get("${MODULE_ID}").api;
  const board = document.getElementById("board");
  const root = document.documentElement;
  const before = document.body.dataset.dnd5eCombatCursor;
  const out = { board: !!board, list: api.ui.cursorKinds?.() ?? null };
  const fallback = [["move", "move", "2 2", "pointer"], ["stairs", "stairs", "2 2", "pointer"], ["melee", "melee", "2 2", "crosshair"],
    ["ranged", "ranged", "16 16", "crosshair"], ["spell", "spell", "7 7", "crosshair"], ["outOfRange", "out-of-range", "16 16", "not-allowed"],
    ["invalid", "invalid", "16 16", "not-allowed"]];
  const kinds = out.list ?? fallback.map(([kind, slug]) => ({ kind, variable: "--dnd5e-combat-cursor-" + slug }));
  const saved = Object.fromEntries(kinds.map(k => [k.variable, root.style.getPropertyValue(k.variable)]));
  const read = kind => { document.body.dataset.dnd5eCombatCursor = kind; return getComputedStyle(board).cursor; };
  try {
    for ( const v of Object.keys(saved) ) root.style.removeProperty(v);
    out.today = Object.fromEntries(fallback.map(([kind]) => [kind, read(kind)]));
    const melee = kinds.find(k => k.kind === "melee").variable;
    root.style.setProperty(melee, 'url("/modules/${MODULE_ID}/assets/cursors/spell.svg") 5 6');
    out.replaced = Object.fromEntries(fallback.map(([kind]) => [kind, read(kind)]));
    root.style.setProperty(melee, 'url("/modules/${MODULE_ID}/assets/cursors/no-such-file.svg") 1 1');
    out.missing = read("melee");
    root.style.setProperty(melee, "banana");
    out.invalid = read("melee");
  } finally {
    for ( const [v, value] of Object.entries(saved) ) value ? root.style.setProperty(v, value) : root.style.removeProperty(v);
    if ( before ) document.body.dataset.dnd5eCombatCursor = before; else delete document.body.dataset.dnd5eCombatCursor;
  }
  out.restored = Object.entries(saved).every(([v, value]) => root.style.getPropertyValue(v) === value);
  out.atRest = Object.values(saved).filter(Boolean).length;
  out.expected = fallback;
  return out;`;

export default {
  name: "curseurs-remplacables — the board's situational cursors read a CSS variable per kind (#417)",

  async run(ctx) {
    const r = await ctx.call("run-script", { code: PROBE, args: {}, waitMs: 10000 });
    const o = r?.result ?? r?.data ?? r;
    ctx.log(JSON.stringify(o));
    if ( !ctx.expect(!!o && !o.error && o.board, `probe ran on the board (${o?.error ?? ""})`) ) return;
    ctx.expect(Array.isArray(o.list) && o.list.length === 7, `1. api.ui.cursorKinds() lists seven kinds (${o.list?.length ?? "missing"})`);
    const today = (kind, slug, hot, key, value) => value?.includes(`/assets/cursors/${slug}.svg") ${hot}, ${key}`);
    for ( const [kind, slug, hot, key] of o.expected ) {
      ctx.expect(today(kind, slug, hot, key, o.today?.[kind]), `2. no variable: ${kind} is today's cursor (${o.today?.[kind]})`);
    }
    ctx.expect(/\/assets\/cursors\/spell\.svg"\) 5 6, crosshair$/.test(o.replaced?.melee ?? ""), `3. variable set: melee uses it, keyword kept (${o.replaced?.melee})`);
    for ( const [kind, slug, hot, key] of o.expected.filter(([k]) => k !== "melee") ) {
      ctx.expect(o.replaced?.[kind] === o.today?.[kind] && today(kind, slug, hot, key, o.replaced?.[kind]), `3. ${kind} unchanged`);
    }
    ctx.expect(/no-such-file\.svg"\) 1 1, crosshair$/.test(o.missing ?? ""), `4. a missing image: the keyword still ends the list (${o.missing})`);
    ctx.log(`5. a variable that is not a cursor value computes to: ${o.invalid}`);
    ctx.expect(o.restored === true, `the variables found at rest (${o.atRest}) are put back`);
  }
};
