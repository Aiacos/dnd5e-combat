/**
 * Core#523: click attacks of Monster Manual creatures at their printed reach, then from further away, on a temporary empty scene.
 * `cases`: [label, actor id, item id, printed reach in feet, uuid of the creature (the Monster Manual's by default)]. The creatures
 * come one at a time: a dragon and its art take several seconds.
 */
import { openStage, MM, pause } from "./creature-stage.mjs";

const G = 100;
const HOME = [20, 25];
export const VICTIM = { uuid: MM("mmCommoner000000"), at: [40, 30], disposition: 1 };

const ADD = `const doc0 = await fromUuid(args.uuid);
  if ( !doc0 ) return { missing: true };
  const data = game.actors.fromCompendium(doc0);
  data.name = "DAS stage " + args.name;
  const actor = await Actor.implementation.create(data);
  const doc = await actor.getTokenDocument({ x: ${HOME[0] * G}, y: ${HOME[1] * G}, name: args.name, actorLink: false, disposition: -1 });
  const placed = doc.toObject();
  placed.texture.src ||= "icons/svg/mystery-man.svg";   // dnd5e's own creatures have no token image: the core logs an error for it
  const [token] = await game.scenes.get(args.scene).createEmbeddedDocuments("Token", [placed]);
  return { actor: actor.id, token: token.id };`;

/** One attack of a creature of the stage against its Victim: from its printed reach, then from four squares further. */
export async function checkReach(ctx, stage, name, itemId, feet) {
  const id = stage.built.tokens[name], v = stage.built.tokens.Victim, cells = feet / 5;
  const item = await stage.gm(`const t = canvas.scene.tokens.get(args.t), i = t.actor.items.get(args.i);
    return { w: t.width, name: i?.name ?? null, reach: i?._source.system.range?.reach ?? null, units: i?._source.system.range?.units ?? null };`, { t: id, i: itemId });
  const run = async gap => {
    await stage.clean("Victim", 900);
    await stage.place(name, HOME);
    await stage.place("Victim", [HOME[0] + item.w + gap - 1, HOME[1] + 1]);
    const r = await ctx.engine("reachCheck", { tokenId: id, targetId: v, itemId, engage: true });
    await pause(800);
    const last = await stage.gm(`const t = canvas.scene.tokens.get(args.t), v = canvas.scene.tokens.get(args.v);
      return Math.round((v._source.x - (t._source.x + (t.width * ${G}))) / ${G}) + 1;`, { t: id, v });
    return { counted: r?.reach?.normal, gap: r?.gap, moved: r?.moved, cards: r?.engaged?.messages ?? 0, last };
  };
  const near = await run(cells), far = await run(cells + 4);
  ctx.log(`${name} / ${item.name}: ${JSON.stringify({ data: item.reach, units: item.units, printed: feet, near, far })}`);
  ctx.expect((near.gap === cells) && (near.moved === false), `${name}, ${item.name}: at ${feet} ft it attacks from where it is (moved: ${near.moved}, then ${near.last * 5} ft away)`);
  ctx.expect(near.cards > 0, `${name}, ${item.name}: and the attack is made`);
  ctx.expect(far.last === cells, `${name}, ${item.name}: from further away it stops at ${feet} ft (stopped at ${far.last * 5} ft)`);
}

export async function playReaches(ctx, cases) {
  const stage = await openStage(ctx, { Victim: VICTIM });
  if ( !stage ) return;
  let shown = null;
  for ( const [name, actorId, itemId, feet, uuid=MM(actorId)] of cases ) {
    if ( shown !== name ) {
      if ( shown ) await stage.gm(`await canvas.scene.tokens.get(args.t)?.delete(); return true;`, { t: stage.built.tokens[shown] });
      const t0 = Date.now();
      const made = await stage.gm(ADD, { scene: stage.built.scene, uuid, name }, 30000).catch(err => ({ error: err.message }));
      if ( !ctx.expect(!!made?.token, `${name} is placed in ${Date.now() - t0} ms${made?.error ? ` (${made.error})` : ""}`) ) { shown = null; continue; }
      stage.built.actors[name] = made.actor; stage.built.tokens[name] = made.token; shown = name;
      await pause(1000);
    }
    await checkReach(ctx, stage, name, itemId, feet);
    // Read creature by creature: an error at the end of the scenario would not say whose it is.
    const errors = (await ctx.clientErrors()).map(e => String(e.message ?? e.text ?? e).slice(0, 200));
    ctx.expect(!errors.length, `${name}: no error in the GM's console${errors.length ? ` (${errors.join(" | ")})` : ""}`);
  }
}
