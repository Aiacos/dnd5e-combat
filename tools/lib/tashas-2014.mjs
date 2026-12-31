/**
 * The 2014 features of Tasha's Cauldron of Everything that share a name with a 2024 one (issues #472, #518), for the scenarios. The premium
 * module (`dnd-tashas-cauldron`) is not installed everywhere: without it a stand-in is created, with invented texts, the compendium source of
 * the real item (what the Core reads) and the activity ids the issues give. A stand-in proves the Core's rule, not the module's data.
 */
import { lend } from "./arcana.mjs";

export const TCE = id => `Compendium.dnd-tashas-cauldron.tcoe-character-options.Item.${id}`;

const special = { type: "special", value: null, override: false };
const toSelf = { range: { units: "self" }, target: { affects: { type: "self", count: "1", choice: false } } };
const oneUse = { targets: [{ type: "itemUses", value: "1", target: "", scaling: {} }], spellSlot: true, scaling: { allowed: false } };
const SONG = "standInSong00000", SONG_EFFECT = "standInSongEff00";

const STAND_INS = {
  tcoeblaBladesong: {
    name: "Bladesong", type: "feat",
    system: { activities: { [SONG]: { _id: SONG, type: "utility", activation: { type: "bonus", value: 1 }, ...toSelf,
      duration: { value: "1", units: "minute", override: true }, effects: [{ _id: SONG_EFFECT }] } } },
    effects: [{ _id: SONG_EFFECT, name: "Bladesong", img: "icons/svg/aura.svg", transfer: false, disabled: false }]
  },
  tcoeblaDefenseSo: { name: "Song of Defense", type: "feat", system: {} },
  tcoeblaVictorySo: { name: "Song of Victory", type: "feat", system: {} },
  tcoemerHarmHand0: {
    name: "Hand of Harm", type: "feat",
    system: { activities: { "8kT7HYNwBUKvLnjZ": { _id: "8kT7HYNwBUKvLnjZ", type: "damage", activation: special, ...toSelf,
      damage: { parts: [{ custom: { enabled: true, formula: "@scale.monk.die + @abilities.wis.mod" }, types: ["necrotic"] }] } } } }
  },
  tcoegloGloriousD: {
    name: "Glorious Defense", type: "feat",
    system: { uses: { max: "max(1, @abilities.cha.mod)", spent: 0, recovery: [{ period: "lr", type: "recoverAll" }] },
      activities: { "3WTJIePN0OEsedx0": { _id: "3WTJIePN0OEsedx0", type: "utility", activation: { type: "reaction", value: null, override: false },
        ...toSelf, consumption: oneUse } } }
  }
};

/** Is the premium module there? */
export async function tashasPresent(ctx) {
  return !!(await ctx.call("run-script", { code: `return !!game.packs.get("dnd-tashas-cauldron.tcoe-character-options");` }))?.result;
}

/** Creates an item on the token's actor for the run (removed at the end). @returns {Promise<string>} Its id. */
export async function lendData(ctx, token, data) {
  const r = await ctx.call("run-script", { code: `const [item] = await canvas.tokens.get(args.t).actor.createEmbeddedDocuments("Item", [args.data]);
    return { id: item.id, source: item._stats?.compendiumSource ?? null };`, args: { t: token.id, data }, waitMs: 20000 });
  const id = r?.result?.id;
  if ( !id ) throw new Error(`${data.name}: not created`);
  ctx.restore(() => ctx.call("run-script", { code: `await canvas.tokens.get(args.t)?.actor?.items.get(args.i)?.delete(); return true;`, args: { t: token.id, i: id } }).catch(() => {}));
  return id;
}

/** The module's item when it is installed, its stand-in otherwise. @returns {Promise<string>} The id of the item on the sheet. */
export async function lendTashas(ctx, token, id) {
  if ( await tashasPresent(ctx) ) return (await lend(ctx, token, TCE(id))).itemId;
  return lendData(ctx, token, { ...STAND_INS[id], _stats: { compendiumSource: TCE(id) } });
}

/** The stand-in without its compendium source: an item copied by hand. */
export const lendCopy = (ctx, token, id) => lendData(ctx, token, STAND_INS[id]);
