/**
 * Core#353: a `burst` after a heal whose sibling is itself a heal. Reported with an imported item (a heal, then a sibling heal of type
 * `temphp` on the same creature, `radius: 0`): the temporary hit points were taken from the creature's hit points, as damage.
 * A synthetic feature is lent to the Lanceur (Arène des sorts), the Allié 10 hit points below its maximum, no temporary hit points:
 *  - heal 2 (`healing`), then the sibling 4 (`temphp`): the Allié ends 2 hit points up and has 4 temporary hit points;
 *  - the same with the type D&D Beyond Importer writes, `tempHP` (not a dnd5e key): read as `temphp`, the same result;
 *  - heal 2, then a sibling of 4 `healing`: the Allié ends 6 hit points up;
 *  - contrary case, heal 2, then a sibling of 4 fire damage: the Allié ends 2 hit points down (a damaging sibling still hurts);
 *  - the reported shape: both amounts `@scaling` (2 uses of the scaling), the Allié 10 then 1 hit points below its maximum: it is
 *    healed (capped at its maximum) and gains temporary hit points, it loses none.
 * Restores the item, hit points and temporary hit points.
 */
import { ARENE_SORTS } from "../lib/stages.mjs";

const MODULE_ID = "dnd5e-combat";
const IDENTIFIER = "das-test-burst-heal";
// Name as a constant: the bench and the reference take the first two-space indented "name:" as the scenario's title.
const ITEM_NAME = "DAS test: heal then burst";
const HEAL = "dasTestBurstHeal";
const SIBLING = "dasTestBurstSibl";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The feature: a heal of 2, and a sibling (heal of 4 `temphp` / `healing`, or 4 fire damage) burst on the same creature. */
const SETUP = `
const actor = canvas.scene.tokens.get(args.token).actor;
const old = actor.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id);
if ( old.length ) await actor.deleteEmbeddedDocuments("Item", old);
const part = (bonus, types) => args.scaled
  ? { number: null, denomination: null, bonus: "", types, custom: { enabled: true, formula: "@scaling" }, scaling: { mode: "", number: null } }
  : { number: null, denomination: null, bonus, types, custom: { enabled: false, formula: "" }, scaling: { mode: "", number: null } };
const scaling = args.scaled ? { consumption: { scaling: { allowed: true, max: "5" }, targets: [] } } : {};
const sibling = (args.kind === "fire")
  ? { _id: args.sibling, type: "damage", name: "Burst", activation: { type: "" }, target: { affects: { type: "creature", count: "1" } },
      damage: { parts: [part("4", ["fire"])] } }
  : { _id: args.sibling, type: "heal", name: "Burst", activation: { type: "" }, target: { affects: { type: "creature", count: "1" } },
      healing: part("4", [args.kind]) };
const [item] = await actor.createEmbeddedDocuments("Item", [{ name: args.name, type: "feat", img: "icons/magic/life/heart-cross-green.webp",
  flags: { [args.module]: { burst: { activity: args.sibling, radius: 0, units: "ft", from: [args.heal] } } },
  system: { identifier: args.identifier, type: { value: "class", subtype: "" },
    activities: {
      [args.heal]: { _id: args.heal, type: "heal", name: "Heal", activation: { type: "action" }, range: { units: "touch" },
        target: { affects: { type: "creature", count: "1" } }, healing: part("2", ["healing"]), ...scaling },
      [args.sibling]: sibling
    } } }]);
return item.id;
`;
const HP = `
const actor = canvas.scene.tokens.get(args.token).actor;
if ( args.set ) await actor.update({ "system.attributes.hp.value": args.set.value, "system.attributes.hp.temp": args.set.temp });
const hp = actor.system.attributes.hp;
return { value: hp.value, temp: hp.temp ?? 0, max: hp.max };
`;
const CLEANUP = `
const actor = canvas.scene.tokens.get(args.token)?.actor;
const ids = actor?.items.filter(i => i.system?.identifier === args.identifier).map(i => i.id) ?? [];
if ( ids.length ) await actor.deleteEmbeddedDocuments("Item", ids);
return true;
`;

export default {
  name: "Burst after a heal: a sibling heal (temphp, healing) heals, a damaging sibling still hurts (#353)",
  scene: ARENE_SORTS.name,

  async run(ctx) {
    const names = ["Lanceur", "Allié"];
    const { tokens } = await ctx.scene();
    if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log(`${names.join(", ")} required (tools/arene-sorts.mjs): not applicable`); return; }
    const [caster, ally] = await Promise.all(names.map(n => ctx.token(n)));
    const script = (code, args) => ctx.call("run-script", { code, args }).then(r => r?.result);
    const hp = set => script(HP, { token: ally.id, set });
    const before = await hp();
    ctx.restore(async () => {
      await script(CLEANUP, { token: caster.id, identifier: IDENTIFIER }).catch(() => {});
      await hp({ value: before.value, temp: before.temp }).catch(() => {});
    });

    const play = async (kind, expected, { scaled=false, below=10 }={}) => {
      const itemId = await script(SETUP, { token: caster.id, identifier: IDENTIFIER, name: ITEM_NAME, module: MODULE_ID, heal: HEAL, sibling: SIBLING, kind, scaled });
      if ( !ctx.expect(!!itemId, `${kind}: the feature is lent`) ) return;
      const start = await hp({ value: Math.max(1, before.max - below), temp: 0 });
      await pause(800);
      const since = await ctx.lastMessageId();
      const used = await ctx.use({ tokenId: caster.id, itemId, activityId: HEAL, targetTokenIds: [ally.id], consume: false,
        ...(scaled ? { usageConfig: { scaling: 2 } } : {}) });
      await pause(1500);
      if ( used.usageMessageId ) await ctx.engine("rollCard", { messageId: used.usageMessageId }).catch(() => null);
      if ( used.usageMessageId ) await ctx.settle(used.usageMessageId, { timeoutMs: 30000 }).catch(() => null);
      let burst = null;
      for ( let n = 0; (n < 30) && !burst; n++ ) { await pause(500); burst = (await ctx.messagesSince(since)).find(m => m.flags?.[MODULE_ID]?.areaTick?.event === "burst"); }
      if ( !ctx.expect(!!burst, `${kind}: the sibling bursts after the heal`) ) return;
      const r = await ctx.settle(burst.id, { timeoutMs: 30000 }).catch(() => null);
      await pause(1500);
      const end = await hp();
      ctx.log(`${kind}: ${start.value} (+${start.temp}) → ${end.value} (+${end.temp}), burst ${r?.step ?? "?"}, heal plan ${!!r?.plan?.heal}`);
      if ( typeof expected === "function" ) { ctx.expect(expected(start, end), `${kind} (${scaled ? "scaled" : "flat"}, ${below} below max): healed, then temporary hit points, nothing lost (got ${end.value - start.value}, ${end.temp})`); }
      else ctx.expect((end.value - start.value === expected.value) && (end.temp === expected.temp),
        `${kind}: hit points ${expected.value >= 0 ? "+" : ""}${expected.value}, temporary ${expected.temp} (got ${end.value - start.value}, ${end.temp})`);
      await script(CLEANUP, { token: caster.id, identifier: IDENTIFIER });
    };

    await play("temphp", { value: 2, temp: 4 });
    // D&D Beyond Importer's spelling (`basicDamagePart({ type: "tempHP" })`): not a dnd5e healing type key, still temporary hit points.
    await play("tempHP", { value: 2, temp: 4 });
    await play("healing", { value: 6, temp: 0 });
    await play("fire", { value: -2, temp: 0 });
    // The reported shape: the amounts follow the dice spent (`@scaling`), the creature 1 hit point below its maximum.
    const scaledHeal = (start, end) => (end.temp > 0) && (end.value >= start.value);
    await play("temphp", scaledHeal, { scaled: true, below: 10 });
    await play("temphp", scaledHeal, { scaled: true, below: 1 });
  }
};
