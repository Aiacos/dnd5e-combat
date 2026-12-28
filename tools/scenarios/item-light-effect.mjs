/**
 * An item's own light effect wins over DAS's light (Discord report, 2026-12-26), GM side, « Arène de test », the Guerrier.
 *  a. The control: a Torch and a Lamp of the Player's Handbook, untouched, shed DAS's light (20/40 and 15/45 ft, torch animation).
 *  b. The Torch with a light effect saved by the GM (10/15, blue, pulse): lit, the token sheds the GM's light; same with an effect that
 *     applies by itself while carried; with an effect that sets a colour and an animation only, DAS supplies the radii.
 *  b'. A Lamp whose utility activity also offers the GM's effect: lit by its activity, one single effect; used again, everything is out.
 *  c. The Light cantrip held by the caster and placed on the ground: untouched (20/40), then with the GM's effect; a colour picked.
 *  f. A Hooded Lantern with the GM's effect: hood lowered, dim 5 ft in the GM's colour; raised, the GM's light again. Produce Flame with the
 *     GM's effect: the flame held sheds the GM's light.
 *  g. The GM's effect disabled gives DAS's light back, enabled again the GM's: the Torch (also with an effect applied while carried), the Lamp
 *     whose activity offers the effect (nothing left once out), the Hooded Lantern hood lowered, Light held and on the ground, Produce Flame.
 *  d. After every step, the light put out, the token sheds exactly what it did before.
 *  e. Two sources on one token: the brightest radii count whatever the order; one put out, the other stays.
 */
import { script, MODULE_ID } from "../lib/faerun-f8.mjs";
import { TORCH, LAMP, LIGHT, HOODED, PRODUCE_FLAME, OWN, ownChanges, customise, setDisabled, isOwn, lightBearer, pause, same, show } from "../lib/item-light.mjs";

export default {
  name: "an item's own light effect wins over DAS's light: torch, lamp, Light cantrip",

  async run(ctx) {
    const s = await lightBearer(ctx);
    if ( !s ) return;
    const { token, actorId, light, base } = s;
    ctx.log(`before any light: ${show(base)}`);
    const toggle = async (itemId, on) => { await ctx.engine("toggleLight", { actorId, itemId, on, force: true }); await pause(700); return light(); };
    const out = async (itemId, what) => { const l = await toggle(itemId, false); ctx.expect(same(l, base), `d. ${what} put out: back to the light of before (${show(l)})`); };
    const dropEffects = itemId => script(ctx, `const i = canvas.tokens.get(args.t).actor.items.get(args.i);
      await i.deleteEmbeddedDocuments("ActiveEffect", i.effects.map(e => e.id)); return true;`, { t: token.id, i: itemId });
    const lit = () => script(ctx, `return canvas.tokens.get(args.t).actor.effects.filter(e => (e.system.changes ?? []).some(c => c.key.startsWith("token.light."))).length;`, { t: token.id });

    // a. Untouched.
    const torch = await ctx.ensureItem(token, TORCH, { byUuid: true });
    const lamp = await ctx.ensureItem(token, LAMP, { byUuid: true });
    let l = await toggle(torch, true);
    ctx.expect((l.bright === 20) && (l.dim === 40) && (l.type === "torch"), `a. untouched Torch: DAS's light (${show(l)})`);
    await out(torch, "the untouched Torch");
    l = await toggle(lamp, true);
    ctx.expect((l.bright === 15) && (l.dim === 45) && (l.type === "torch"), `a. untouched Lamp: DAS's light (${show(l)})`);
    await out(lamp, "the untouched Lamp");

    // b. The GM's own effect.
    let mine = await customise(ctx, token, torch);
    l = await toggle(torch, true);
    ctx.expect(isOwn(l), `b. Torch with the GM's light effect: the GM's light, not DAS's (${show(l)}, expected ${show(OWN)})`);
    const left = (await ctx.engine("lightState", { actorId, itemId: torch }))?.left;
    ctx.expect((left > 3500) && (left <= 3600), `b. it still burns for one hour (${left} s)`);
    await out(torch, "the customised Torch");
    const isTorch = l => (l.bright === 20) && (l.dim === 40) && (l.type === "torch") && (l.color !== OWN.color);
    await setDisabled(ctx, token, torch, mine, true);
    l = await toggle(torch, true);
    ctx.expect(isTorch(l), `g. the GM's effect disabled: DAS's light is back (${show(l)})`);
    await out(torch, "the Torch with a disabled effect");
    await setDisabled(ctx, token, torch, mine, false);
    l = await toggle(torch, true);
    ctx.expect(isOwn(l), `g. the GM's effect enabled again: the GM's light (${show(l)})`);
    await out(torch, "the Torch with its effect enabled again");
    await dropEffects(torch);
    mine = await customise(ctx, token, torch, { transfer: true });
    l = await toggle(torch, true);
    ctx.expect(isOwn(l), `b. the GM's effect applies while carried: the GM's light (${show(l)})`);
    await toggle(torch, false);
    await setDisabled(ctx, token, torch, mine, true);
    l = await toggle(torch, true);
    ctx.expect(isTorch(l), `g. an effect applied while carried, disabled: DAS's light (${show(l)})`);
    await out(torch, "the Torch with a disabled carried effect");
    await dropEffects(torch);
    await customise(ctx, token, torch, { changes: ownChanges({ color: OWN.color, type: OWN.type }) });
    l = await toggle(torch, true);
    ctx.expect((l.bright === 20) && (l.dim === 40) && (l.color === OWN.color) && (l.type === OWN.type),
      `b. an effect with a colour and an animation only: DAS supplies the radii (${show(l)})`);
    await out(torch, "the coloured Torch");
    await dropEffects(torch);

    // b'. Linked to the activity.
    mine = await customise(ctx, token, lamp, { linked: true });
    const use = async () => { await ctx.use({ tokenId: token.id, itemId: lamp, activityType: "utility", targetTokenIds: [] }); await pause(2500); return light(); };
    l = await use();
    ctx.expect(isOwn(l) && ((await lit()) === 1), `b'. Lamp lit by an activity that offers the GM's effect: the GM's light, from one effect (${show(l)}, ${await lit()} effect(s))`);
    l = await use();
    ctx.expect(same(l, base) && ((await lit()) === 0), `b'. used again: out, nothing left (${show(l)}, ${await lit()} effect(s))`);
    // dnd5e shows an effect offered by an activity as enabled whatever its saved data says: the saved data counts.
    await setDisabled(ctx, token, lamp, mine, true);
    l = await use();
    ctx.expect((l.bright === 15) && (l.dim === 45) && (l.type === "torch") && ((await lit()) === 1),
      `g. the effect offered by the Lamp's activity disabled: DAS's light, from one effect (${show(l)}, ${await lit()} effect(s))`);
    l = await use();
    ctx.expect(same(l, base) && ((await lit()) === 0), `g. used again: out, nothing left (${show(l)}, ${await lit()} effect(s))`);
    await setDisabled(ctx, token, lamp, mine, false);
    l = await use();
    ctx.expect(isOwn(l) && ((await lit()) === 1), `g. enabled again: the GM's light, from one effect (${show(l)}, ${await lit()} effect(s))`);
    await use();

    // Whatever a failed step left does not falsify the next ones.
    const stray = await script(ctx, `const a = canvas.tokens.get(args.t).actor;
      const ids = a.effects.filter(e => (e.system.changes ?? []).some(c => c.key.startsWith("token.light."))).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: token.id });
    if ( stray ) ctx.log(`${stray} light effect(s) left on the token, removed`);

    // c. The Light cantrip.
    const spell = await ctx.ensureItem(token, LIGHT, { byUuid: true });
    const known = (await ctx.scene()).tokens.map(t => t.id);
    ctx.restore(() => script(ctx, `const ids = canvas.scene.tokens.filter(t => !args.known.includes(t.id)).map(t => t.id);
      if ( ids.length ) await canvas.scene.deleteEmbeddedDocuments("Token", ids); return ids.length;`, { known }));
    const cast = async (where, color=null) => {
      // On the ground: the place dnd5e asks for with a click is given instead (dnd5e uses a clone of the activity: its class is changed).
      const r = await script(ctx, `const at = canvas.tokens.get(args.t).document;
        const activity = at.actor.items.get(args.i).system.activities.find(a => a.type === "summon");
        const before = new Set(canvas.scene.tokens.map(t => t.id));
        const proto = activity.constructor.prototype, kept = Object.getOwnPropertyDescriptor(proto, "getPlacement");
        proto.getPlacement = async () => [{ x: at.x, y: at.y + (2 * canvas.grid.size), elevation: 0, rotation: 0 }];
        try {
          await activity.use({ consume: false, create: { summons: args.where === "ground" },
            summons: { profile: activity.profiles[0]?._id, creatureSize: "tiny", "${MODULE_ID}": { lightColor: args.color } },
            "${MODULE_ID}": { confirmed: true, autoReact: "none", lightChoice: args.where, lightColor: args.color } }, { configure: false });
          for ( let i = 0; (i < 20) && (args.where === "ground") && canvas.scene.tokens.every(t => before.has(t.id)); i++ ) await new Promise(r => setTimeout(r, 250));
        } finally { if ( kept ) Object.defineProperty(proto, "getPlacement", kept); else delete proto.getPlacement; }
        return canvas.scene.tokens.find(t => !before.has(t.id))?.id ?? null;`, { t: token.id, i: spell, where, color });
      await pause(2000);
      return (where === "self") ? light() : r ? script(ctx, `const l = canvas.scene.tokens.get(args.id)?.light; return l ? { bright: l.bright, dim: l.dim,
        color: l.color ? String(l.color) : null, type: l.animation.type ?? null, speed: l.animation.speed } : null;`, { id: r }) : null;
    };
    const end = async () => { await script(ctx, `const a = canvas.tokens.get(args.t).actor;
      const ids = a.effects.filter(e => e.getFlag("${MODULE_ID}", "lightOf")).map(e => e.id); if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: token.id });
    await pause(500);
    const now = await light();
    ctx.expect(same(now, base), `d. Light ended: back to the light of before (${show(now)})`); };
    l = await cast("self");
    ctx.expect((l.bright === 20) && (l.dim === 40), `c. untouched Light, held: 20/40 (${show(l)})`);
    await end();
    l = await cast("ground");
    ctx.expect((l?.bright === 20) && (l?.dim === 40), `c. untouched Light, on the ground: 20/40 (${show(l)})`);
    mine = await customise(ctx, token, spell);
    l = await cast("self");
    ctx.expect(isOwn(l), `c. Light with the GM's effect, held: the GM's light (${show(l)})`);
    await end();
    l = await cast("ground");
    ctx.expect(!!l && isOwn(l), `c. Light with the GM's effect, on the ground: the object sheds the GM's light (${show(l)})`);
    l = await cast("self", "#00ff00");
    ctx.expect(isOwn(l, { ...OWN, color: "#00ff00" }), `c. a colour picked at the cast: that colour, the rest from the GM's effect (${show(l)})`);
    await end();
    await setDisabled(ctx, token, spell, mine, true);
    l = await cast("self");
    ctx.expect((l.bright === 20) && (l.dim === 40) && (l.color !== OWN.color), `g. Light with the GM's effect disabled, held: DAS's light (${show(l)})`);
    await end();
    l = await cast("ground");
    ctx.expect((l?.bright === 20) && (l?.dim === 40) && (l?.color !== OWN.color), `g. Light with the GM's effect disabled, on the ground: DAS's light (${show(l)})`);

    // e. Two sources.
    await dropEffects(lamp);
    await customise(ctx, token, torch);
    await toggle(torch, true);
    l = await toggle(lamp, true);
    ctx.expect((l.bright === 15) && (l.dim === 45), `e. customised Torch (10/15) then untouched Lamp (15/45): the brightest radii count (${show(l)})`);
    l = await toggle(lamp, false);
    ctx.expect(isOwn(l), `e. the Lamp put out: the GM's torch stays (${show(l)})`);
    await toggle(lamp, true);
    l = await toggle(torch, false);
    ctx.expect((l.bright === 15) && (l.dim === 45) && (l.type === "torch"), `e. the Torch put out: DAS's lamp stays (${show(l)})`);
    await out(lamp, "the last source");
    // f. The hood, and a light the engine places as its own mark.
    const lantern = await ctx.ensureItem(token, HOODED, { byUuid: true });
    mine = await customise(ctx, token, lantern);
    l = await toggle(lantern, true);
    ctx.expect(isOwn(l), `f. Hooded Lantern with the GM's effect: the GM's light (${show(l)})`);
    await ctx.engine("hood", { actorId, itemId: lantern, down: true });
    await pause(700);
    l = await light();
    ctx.expect((l.bright === 0) && (l.dim === 5) && (l.color === OWN.color), `f. hood lowered: dim 5 ft, the GM's colour (${show(l)})`);
    await ctx.engine("hood", { actorId, itemId: lantern, down: false });
    await pause(700);
    l = await light();
    ctx.expect(isOwn(l), `f. hood raised: the GM's light again (${show(l)})`);
    await out(lantern, "the Hooded Lantern");
    await setDisabled(ctx, token, lantern, mine, true);
    l = await toggle(lantern, true);
    ctx.expect((l.dim > OWN.dim) && (l.color !== OWN.color) && (l.type === "torch"), `g. Hooded Lantern with the GM's effect disabled: DAS's light (${show(l)})`);
    await ctx.engine("hood", { actorId, itemId: lantern, down: true });
    await pause(700);
    l = await light();
    ctx.expect((l.bright === 0) && (l.dim === 5) && (l.color !== OWN.color), `g. its hood lowered: dim 5 ft, not the GM's colour (${show(l)})`);
    await out(lantern, "the Hooded Lantern with a disabled effect");
    const flame = await ctx.ensureItem(token, PRODUCE_FLAME, { byUuid: true });
    mine = await customise(ctx, token, flame);
    const hold = async () => { await ctx.use({ tokenId: token.id, itemId: flame, activityId: "MModRd17Oi6hhztj", targetTokenIds: [] }); await pause(2500); return light(); };
    l = await hold();
    ctx.expect(isOwn(l), `f. Produce Flame with the GM's effect: the GM's light (${show(l)})`);
    await script(ctx, `const a = canvas.tokens.get(args.t).actor;
      const ids = a.effects.filter(e => (e.system.changes ?? []).some(c => c.key.startsWith("token.light."))).map(e => e.id);
      if ( ids.length ) await a.deleteEmbeddedDocuments("ActiveEffect", ids); return ids.length;`, { t: token.id });
    await pause(500);
    await setDisabled(ctx, token, flame, mine, true);
    l = await hold();
    ctx.expect((l.dim > OWN.dim) && (l.color !== OWN.color), `g. Produce Flame with the GM's effect disabled: DAS's light (${show(l)})`);
    const errors = await ctx.clientErrors();
    ctx.expect(!errors.length, `no error in the GM console${errors.length ? ` — ${errors.map(e => e.message ?? e.text).join(" | ").slice(0, 300)}` : ""}`);
  }
};
