/**
 * The badge at the pointer (chance to hit, "Out of range"…) never lies under the cursor image (§878). On the GM client, no token needed:
 * the probe sets the body attribute the pointer would set and reads both rectangles from the page — the badge's, and the
 * cursor's (computed `cursor` of the board: image size and hotspot).
 *  Images: the Core's own (cursor variables removed), 40 px and 128 px images set through the variables, and those found at
 *  rest (a neighbour's cursor set).
 *  Places: the middle, each edge and the bottom right corner of the window: no overlap, badge inside the window.
 *  Order: the badge is shown before the cursor is set, as the hover does.
 * Restored: the body attribute, the root variables, the client setting `hitChance`.
 */
const MODULE_ID = "dnd5e-combat";

const PROBE = String.raw`
  const api = game.modules.get("dnd5e-combat").api;
  const hc = await import("/modules/dnd5e-combat/scripts/ui/hitchance.mjs");
  const board = document.getElementById("board");
  const root = document.documentElement;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const kinds = api.ui.cursorKinds();
  const saved = Object.fromEntries(kinds.map(k => [k.variable, root.style.getPropertyValue(k.variable)]));
  const before = document.body.dataset.dnd5eCombatCursor;
  const enabled = game.settings.get("dnd5e-combat", "hitChance");

  const sizes = new Map();
  const sizeOf = url => sizes.get(url) ?? sizes.set(url, new Promise(resolve => {
    const image = new Image();
    image.onload = () => resolve([image.naturalWidth, image.naturalHeight]);
    image.onerror = () => resolve(null);
    image.src = url;
  })).get(url);
  const svg = size => 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="' + size
    + '" height="' + size + '"><rect width="100%" height="100%" fill="red"/></svg>') + '")';

  const [w, h] = [window.innerWidth, window.innerHeight];
  const places = { middle: [w / 2, h / 2], right: [w - 3, h / 2], bottom: [w / 2, h - 3], left: [3, h / 2], top: [w / 2, 3],
    corner: [w - 3, h - 3] };
  const texts = ["42 %", "Out of range: a long reason, long enough to wrap on several lines of the badge at the pointer"];
  const out = { window: [w, h], cases: [], images: {} };

  const read = async (images, kind, where, text, { cursorFirst=true }={}) => {
    const [x, y] = places[where].map(Math.round);
    const event = { clientX: x, clientY: y };
    if ( cursorFirst ) document.body.dataset.dnd5eCombatCursor = kind;
    else delete document.body.dataset.dnd5eCombatCursor;
    hc.showBadge(event, text);
    if ( !cursorFirst ) document.body.dataset.dnd5eCombatCursor = kind;
    await wait(60);
    const found = /^url\("([^"]*)"\)(?: (\d+) (\d+))?/.exec(getComputedStyle(board).cursor);
    const size = found ? await sizeOf(found[1]) : null;
    await wait(20);
    const badge = document.querySelector(".dnd5e-combat-hitchance");
    const r = badge.getBoundingClientRect();
    const entry = { images, kind, where, order: cursorFirst ? "cursor first" : "badge first", size,
      hotspot: found ? [Number(found[2] ?? 0), Number(found[3] ?? 0)] : null,
      badge: [Math.round(r.left - x), Math.round(r.top - y), Math.round(r.width), Math.round(r.height)],
      inside: (r.left >= 0) && (r.top >= 0) && (r.right <= w) && (r.bottom <= h), shown: !badge.hidden };
    if ( size ) {
      const cursor = { left: x - entry.hotspot[0], top: y - entry.hotspot[1] };
      cursor.right = cursor.left + size[0];
      cursor.bottom = cursor.top + size[1];
      entry.overlap = Math.round(Math.max(0, Math.min(r.right, cursor.right) - Math.max(r.left, cursor.left))
        * Math.max(0, Math.min(r.bottom, cursor.bottom) - Math.max(r.top, cursor.top)));
    }
    out.cases.push(entry);
    hc.hideHitChance();
  };

  try {
    if ( !enabled ) await game.settings.set("dnd5e-combat", "hitChance", true);
    const sets = {
      "at rest": () => { for ( const [v, value] of Object.entries(saved) ) value ? root.style.setProperty(v, value) : root.style.removeProperty(v); },
      "Core": () => { for ( const v of Object.keys(saved) ) root.style.removeProperty(v); },
      "40 px top left": () => { for ( const v of Object.keys(saved) ) root.style.setProperty(v, svg(40) + " 1 0"); },
      "40 px inner": () => { for ( const v of Object.keys(saved) ) root.style.setProperty(v, svg(40) + " 9 10"); },
      "128 px": () => { for ( const v of Object.keys(saved) ) root.style.setProperty(v, svg(128) + " 0 0"); }
    };
    for ( const [images, apply] of Object.entries(sets) ) {
      apply();
      for ( const kind of kinds.map(k => k.kind) ) {
        document.body.dataset.dnd5eCombatCursor = kind;
        out.images[images + " / " + kind] = getComputedStyle(board).cursor.slice(0, 120);
        await read(images, kind, "middle", texts[0]);
      }
      for ( const where of Object.keys(places) ) {
        for ( const text of texts ) await read(images, "melee", where, text);
      }
      // As the hover does it: the badge first, the cursor after it; each image of this set is read for the first time or not.
      await read(images, "spell", "middle", texts[0], { cursorFirst: false });
    }
  } finally {
    for ( const [v, value] of Object.entries(saved) ) value ? root.style.setProperty(v, value) : root.style.removeProperty(v);
    if ( before ) document.body.dataset.dnd5eCombatCursor = before; else delete document.body.dataset.dnd5eCombatCursor;
    if ( !enabled ) await game.settings.set("dnd5e-combat", "hitChance", false);
    hc.hideHitChance();
  }
  out.restored = Object.entries(saved).every(([v, value]) => root.style.getPropertyValue(v) === value);
  return out;`;

export default {
  name: "pastille-curseur — the badge at the pointer never lies under the cursor image",

  async run(ctx) {
    const r = await ctx.call("run-script", { code: PROBE, args: {}, waitMs: 30000 });
    const o = r?.result ?? r?.data ?? r;
    if ( !ctx.expect(!!o && !o.error && Array.isArray(o.cases), `probe ran in ${MODULE_ID} (${o?.error ?? ""})`) ) return;
    ctx.log(`window ${o.window.join(" × ")}, ${o.cases.length} cases`);
    for ( const [key, value] of Object.entries(o.images).filter(([k]) => k.startsWith("at rest")) ) ctx.log(`${key}: ${value}`);
    const sets = [...new Set(o.cases.map(c => c.images))];
    for ( const images of sets ) {
      const cases = o.cases.filter(c => c.images === images);
      const say = list => list.map(c => `${c.kind}@${c.where} (${c.order}) image ${c.size?.join("×")} @${c.hotspot} badge ${c.badge}`).slice(0, 4).join("; ");
      const unread = cases.filter(c => !c.shown || !c.size);
      ctx.expect(!unread.length, `${images}: badge shown and cursor image read in every case (${say(unread)})`);
      const under = cases.filter(c => c.overlap > 0);
      ctx.expect(!under.length, `${images}: no overlap in ${cases.length} cases (${under.length} under the cursor: ${say(under)})`);
      const outside = cases.filter(c => !c.inside);
      ctx.expect(!outside.length, `${images}: badge inside the window (${say(outside)})`);
      const middle = cases.filter(c => (c.where === "middle") && (c.kind === "melee"));
      ctx.log(`${images}: melee ${middle[0]?.size?.join("×")} @${middle[0]?.hotspot} → badge at ${middle[0]?.badge.slice(0, 2)} from the pointer`);
    }
    ctx.expect(o.restored === true, "the cursor variables found at rest are put back");
  }
};
