/**
 * Core#452 — what the scenarios of the reactions that raise the AC share (`shield-every-hit`, its `-player`, `ac-reactions-cover-crit`): the table, the AC of a creature set
 * exactly, one attack with a forced d20, and the reaction window read where it opens.
 */
import { pause, unrig } from "./faerun-f3.mjs";
import { script } from "./faerun-f8.mjs";

export const SHIELD = "Compendium.dnd5e.spells24.Item.phbsplShield0000";
export const MISS = /will miss you|vous ratera/i;
export const LANDS = /will still land|touchera quand même/i;

/** In the page: the open window that offers a reaction named like `pattern` (its buttons, the focused one = what Enter plays), or null. */
export const finder = pattern => `
  const app = [...foundry.applications.instances.values()].find(a => a.rendered && a.element?.querySelector("button[data-action=none]")
    && [...a.element.querySelectorAll("button[data-action^=use]")].some(b => /${pattern}/i.test(b.textContent)));
  const buttons = app ? [...app.element.querySelectorAll("button[data-action^=use], button[data-action=none]")] : [];
  const yes = buttons.find(b => /${pattern}/i.test(b.textContent));
  const seen = app ? { label: yes.textContent.trim(), focused: app.element.ownerDocument.activeElement?.dataset?.action ?? null,
    byDefault: buttons.find(b => b.autofocus)?.dataset.action ?? null, defaultLabel: buttons.find(b => b.autofocus)?.textContent.trim() ?? null,
    labels: buttons.map(b => b.textContent.trim()) } : null;`;
export const FIND = finder("shield|bouclier");

/** The reaction windows asked to everyone, long enough to be read; put back afterwards. */
export async function openTable(ctx) {
  for ( const [key, value] of [["reactionPrompts", "ask"], ["combatWindowSeconds", 15], ["combatWindowUnlimited", false], ["critMargin", 0]] ) {
    const now = (await ctx.engine("setting", { key }))?.now;
    ctx.restore(() => ctx.engine("setting", { key, value: now }).catch(() => {}));
    await ctx.engine("setting", { key, value });
  }
  ctx.restore(() => unrig(ctx));
}

/** A melee or ranged weapon attack of a token: `{ id, name, bonus }`. */
export const attackOf = (ctx, token, itemId=null) => script(ctx, `const items = canvas.tokens.get(args.t).actor.items;
  const i = args.i ? items.get(args.i) : items.find(i => i.system.activities?.some(a => (a.type === "attack") && (a.attack?.type?.value === "melee")));
  const a = i?.system.activities.find(a => a.type === "attack"); return i ? { id: i.id, name: i.name, bonus: Number(a.labels?.toHit?.replace(/\\s/g, "")) || 0 } : null;`,
{ t: token.id, i: itemId });

const AC_EFFECT = "Test: AC set for the scenario";

/** Brings the creature's AC to `ac` by an effect on its AC bonus (an overridden AC would ignore Shield, as in dnd5e). */
export async function setAc(ctx, token, ac) {
  await script(ctx, `const a = canvas.tokens.get(args.t).actor;
    await a.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => e.name === args.name).map(e => e.id));
    const by = args.ac - a.system.attributes.ac.value;
    if ( by ) await a.createEmbeddedDocuments("ActiveEffect", [{ name: args.name, img: "icons/svg/shield.svg", system: { changes: [{ key: "system.attributes.ac.bonus", type: "add", value: by }] } }]);
    return true;`, { t: token.id, ac, name: AC_EFFECT });
}
export const clearAc = (ctx, token) => script(ctx, `const a = canvas.tokens.get(args.t)?.actor;
  await a?.deleteEmbeddedDocuments("ActiveEffect", a.effects.filter(e => e.name === args.name).map(e => e.id)); return true;`, { t: token.id, name: AC_EFFECT }).catch(() => {});

/** Level 1 slots of a caster (`{ value, override }`), read from the source; and written. */
export const slotsOf = (ctx, token) => script(ctx, `const s = canvas.tokens.get(args.t).actor._source.system.spells.spell1; return { value: s.value ?? 0, override: s.override ?? null };`, { t: token.id });
export const setSlots = (ctx, token, { value, override }) => script(ctx, `await canvas.tokens.get(args.t).actor.update({
  "system.spells.spell1.override": args.override, "system.spells.spell1.value": args.value }); return true;`, { t: token.id, value, override });

export async function dropShield(ctx, token) {
  for ( const e of await ctx.effectsFrom(token, "shield") ) {
    await script(ctx, `await canvas.tokens.get(args.t).actor.effects.get(args.e)?.delete(); return true;`, { t: token.id, e: e.id });
  }
}

/** AC, level 1 slots and Hit Points now. */
export const stateOf = (ctx, token) => script(ctx, `const s = canvas.tokens.get(args.t).actor.system;
  return { ac: s.attributes.ac.value, slots: s.spells?.spell1?.value ?? null, hp: s.attributes.hp.value };`, { t: token.id });

/**
 * `attacker` uses the item on `target`, its d20s on `face`; the window that offers Shield, if it opens on the GM's client, is read and
 * answered (`answer`: "yes" or "none"). With `watch: false` the window is left alone (someone else answers).
 * @returns {Promise<{shown: object|null, target: object|null, total: number|null, ac: number, slots: number, hp: number}>}
 */
export async function strike(ctx, { attacker, target, item, face=null, dice=1, answer="none", hp=60, type="attack", watch=true, find=FIND }) {
  if ( hp !== null ) await ctx.setHp(target, hp);
  await unrig(ctx);
  if ( face !== null ) await ctx.engine("rigD20", { face, count: dice });
  let over = false;
  const played = (async () => {
    const used = await ctx.use({ tokenId: attacker.id, itemId: item, activityType: type, consume: false, targetTokenIds: [target.id],
      usageConfig: { "dnd5e-combat": { autoReact: null } } });
    const r = used?.usageMessageId ? await ctx.settle(used.usageMessageId, { timeoutMs: 45000 }).catch(() => null) : null;
    over = !!r;   // a use suspended by a window before it (Magic Missile) returns at once, without a card: keep watching
    return r;
  })();
  let shown = null;
  for ( const stop = Date.now() + 20000; watch && !shown && !over && (Date.now() < stop); await pause(250) ) {
    shown = await script(ctx, `${find}
      if ( app ) { await new Promise(r => setTimeout(r, 400)); seen.focused = app.element.ownerDocument.activeElement?.dataset?.action ?? null;
        ((args.answer === "yes") ? yes : app.element.querySelector("button[data-action=none]")).click(); }
      return seen;`, { answer });
  }
  const r = await played;
  await unrig(ctx);
  await pause(1500);
  return { shown, target: r?.targets?.[0] ?? null, total: r?.attack?.roll?.total ?? null, ...(await stateOf(ctx, target)) };
}

export const said = s => `window ${s.shown ? `« ${s.shown.label} », default ${s.shown.byDefault}, focus ${s.shown.focused}` : "ABSENT"}; total ${s.total}, AC judged ${s.target?.ac}, `
  + `hit ${s.target?.hit}, critical ${s.target?.critical}; now AC ${s.ac}, slots ${s.slots}`;
