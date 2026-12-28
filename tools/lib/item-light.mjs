/**
 * Helpers of the « an item's own light effect wins » scenarios (tools/scenarios/item-light-effect*.mjs): the Guerrier of the « Arène de
 * test », hands emptied, and light sources lent from the Player's Handbook, untouched or carrying a light effect tuned by the GM.
 */
import { script } from "./faerun-f8.mjs";

export const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const EQ = "Compendium.dnd-players-handbook.equipment.Item.";
export const TORCH = `${EQ}phbagTorch000000`;
export const LAMP = `${EQ}Ekz3r0UKJ261oBJj`;
export const LIGHT = "Compendium.dnd-players-handbook.spells.Item.phbsplLight00000";

export const HOODED = `${EQ}phbagLanternHood`;
export const PRODUCE_FLAME = "Compendium.dnd-players-handbook.spells.Item.phbsplProduceFla";

/** The GM's own light: SMALLER than DAS's torch, lamp and Light, so that a mix of the two cannot pass for it. */
export const OWN = Object.freeze({ bright: 10, dim: 15, color: "#3366ff", type: "pulse", speed: 7 });
export const ownChanges = (own=OWN) => [["bright", own.bright], ["dim", own.dim], ["color", own.color], ["animation.type", own.type],
  ["animation.speed", own.speed]].filter(([, v]) => v !== undefined).map(([k, v]) => ({ key: `token.light.${k}`, type: "override", value: String(v) }));

/** The light a token sheds, as prepared (body of a script or of a player's page; `args.t`). */
export const READ = `const l = canvas.tokens.get(args.t).document.light;
  return { bright: l.bright, dim: l.dim, color: l.color ? String(l.color) : null, type: l.animation.type ?? null, speed: l.animation.speed };`;
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const isOwn = (l, own=OWN) => (l.bright === own.bright) && (l.dim === own.dim) && (l.color === own.color) && (l.type === own.type) && (l.speed === own.speed);
export const show = l => l ? `${l.bright}/${l.dim} ${l.color ?? "no colour"} ${l.type ?? "still"} ${l.speed}` : "nothing";

/**
 * Always on an item lent by its uuid (`byUuid`), removed at the end: the Guerrier has a Torch of his own, which must stay untouched.
 * Gives an item of the token a light effect, as a GM saves it on the item sheet; `linked`: offered by its utility activity too. */
export const customise = (ctx, token, itemId, { changes=ownChanges(), transfer=false, linked=false }={}) => script(ctx, `
  const item = canvas.tokens.get(args.t).actor.items.get(args.i);
  const [e] = await item.createEmbeddedDocuments("ActiveEffect", [{ name: "GM light", type: "base", transfer: args.transfer, system: { changes: args.changes } }]);
  if ( args.linked ) {
    const a = item.system.activities.find(a => a.type === "utility");
    await item.update({ ["system.activities." + a.id + ".effects"]: [{ _id: e.id }] });
  }
  return e.id;`, { t: token.id, i: itemId, changes, transfer, linked });

/** Disables or enables again an effect of an item of the token, as a GM does on the item sheet. */
export const setDisabled = (ctx, token, itemId, effectId, disabled) => script(ctx, `
  const e = canvas.tokens.get(args.t).actor.items.get(args.i).effects.get(args.e);
  await e.update({ disabled: args.disabled });
  return e._source.disabled;`, { t: token.id, i: itemId, e: effectId, disabled });

/** The Guerrier with free hands, every light he carries put out at the end; or null when the scene does not have him. */
export async function lightBearer(ctx) {
  const { tokens } = await ctx.scene();
  const books = await script(ctx, `return !!game.packs.get("dnd-players-handbook.equipment");`);
  if ( !books || !tokens.some(t => t.name === "Guerrier") ) { ctx.log("Guerrier and the Player's Handbook required: not applicable"); return null; }
  const token = await ctx.token("Guerrier");
  const before = await script(ctx, `const a = canvas.tokens.get(args.t).actor;
    const held = a.items.filter(i => i.system.equipped && ((i.type === "weapon") || (i.system.type?.value === "shield"))).map(i => i.id);
    await a.updateEmbeddedDocuments("Item", held.map(_id => ({ _id, "system.equipped": false })));
    return { held, effects: a.effects.map(e => e.id), actorId: a.id };`, { t: token.id });
  ctx.restore(() => script(ctx, `const a = canvas.tokens.get(args.t).actor;
    const extra = a.effects.filter(e => !args.effects.includes(e.id)).map(e => e.id);
    if ( extra.length ) await a.deleteEmbeddedDocuments("ActiveEffect", extra);
    await a.updateEmbeddedDocuments("Item", args.held.filter(id => a.items.get(id)).map(_id => ({ _id, "system.equipped": true })));
    return true;`, { t: token.id, ...before }));
  const light = () => script(ctx, READ, { t: token.id });
  return { token, actorId: before.actorId, light, base: await light() };
}
