/**
 * Cover (P1 b): an interposed creature gives Half Cover (+2 AC), computed by the engine at the
 * verdict, without placing anything on the token. The Fighter is placed on a free cell between the Sorcerer and
 * the Zombie, chosen by the engine's own rule (core/attack/cover.mjs: from the attacker's best corner,
 * at least one line cut by the Fighter), then put back in its place. Guessing "the middle cell" did not
 * hold: at a knight's move, it leaves the attacker a clear corner. The Zombie (AC 8): we read `cover` and the corrected AC
 * in the resolution, against the AC that dnd5e wrote on the attack roll.
 */
import { coverBetween } from "../../module/scripts/core/attack/cover.mjs";

const MODULE_ID = "dnd5e-combat";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * A free cell where the Fighter would give the Zombie Half Cover against the Sorcerer, walls ignored
 * (the engine will count them at the verdict), the closest to the target; null if there is none.
 */
export function coveringCell({ sorc, zombi, guerrier, tokens, size }) {
  const rect = t => ({ x: t.x, y: t.y, width: (t.width ?? 1) * size, height: (t.height ?? 1) * size });
  const sameLevel = t => (t.level ?? null) === (sorc.level ?? null);
  const others = tokens.filter(t => ![sorc.id, zombi.id, guerrier.id].includes(t.id) && !t.hidden && sameLevel(t));
  const occupied = tokens.filter(t => (t.id !== guerrier.id) && sameLevel(t)).map(rect);
  const free = c => !occupied.some(r => (c.x < r.x + r.width) && (c.x + size > r.x) && (c.y < r.y + r.height) && (c.y + size > r.y));
  const x0 = Math.min(sorc.x, zombi.x), x1 = Math.max(sorc.x, zombi.x);
  const y0 = Math.min(sorc.y, zombi.y), y1 = Math.max(sorc.y, zombi.y);
  const candidates = [];
  for ( let x = x0; x <= x1; x += size ) for ( let y = y0; y <= y1; y += size ) {
    const cell = { x, y, width: size, height: size };
    if ( !free(cell) ) continue;
    const cover = coverBetween({ attacker: rect(sorc), target: rect(zombi), bodies: [...others.map(rect), cell], inset: size * 0.1 });
    if ( (cover.degree === "half") && cover.byCreature ) candidates.push({ ...cell, d: Math.hypot(x - zombi.x, y - zombi.y) });
  }
  candidates.sort((a, b) => a.d - b.d);
  return candidates[0] ?? null;
}

export default {
  name: "abri — créature interposée, abri partiel +2",

  async run(ctx) {
    const sorc = await ctx.token("Ensorceleur");
    const zombi = await ctx.token("Zombi");
    const guerrier = await ctx.token("Guerrier");
    const hp0 = await ctx.hp(zombi);
    ctx.restore(() => ctx.setHp(zombi, hp0));
    const home = { x: guerrier.x, y: guerrier.y };
    // `move-token` (connector ≥ 0.27, `displace` movement): an `update-scene-object` of x/y is refused without
    // an error by the core as soon as a wall separates the two cells (seen on 2026-09-23 on Restored Keep).
    const place = async (x, y) => {
      const moved = await ctx.call("move-token", { tokenId: guerrier.id, x, y });
      if ( !moved?.moved ) throw new Error(`Guerrier not moved to ${x},${y}`);
    };
    ctx.restore(() => place(home.x, home.y));

    async function shoot(label) {
      const used = await ctx.use({ tokenId: sorc.id, identifier: "fire-bolt", activityType: "attack", targetTokenIds: [zombi.id] });
      const r = await ctx.settle(used.usageMessageId);
      const attack = (await ctx.messagesSince(used.usageMessageId)).find(m => m.type === "attack");
      const rolledAc = attack?.targets?.[0]?.ac ?? null;
      const t = r.targets[0];
      ctx.log(`${label}: roll AC ${rolledAc}, verdict AC ${t.ac}, cover ${t.cover?.degree ?? "none"}`);
      return { rolledAc, verdictAc: t.ac, cover: t.cover, hit: t.hit, total: r.attack.roll.total, reason: t.reason };
    }

    // Fighter at his place: the Cover, if there is any, comes from elsewhere (other tokens may be on the line —
    // in dnd-6, Sorvina, Huge, often is); we check consistency, not the absence of Cover.
    await place(home.x, home.y);
    const open = await shoot("Guerrier in its place");
    ctx.expect(open.verdictAc === open.rolledAc + (open.cover?.bonus ?? 0), `verdict AC = roll AC + cover (${open.rolledAc} + ${open.cover?.bonus ?? 0})`);

    // Between the Sorcerer and the Zombie, whatever the scene's layout.
    const size = await ctx.gridSize();
    const { tokens } = await ctx.scene();
    const cell = coveringCell({ sorc, zombi, guerrier, tokens, size });
    if ( !cell ) { ctx.log("no free square between the Ensorceleur and the Zombi from which the Guerrier would give cover: not applicable"); return; }
    ctx.log(`Guerrier placed at ${cell.x},${cell.y} (Ensorceleur ${sorc.x},${sorc.y} → Zombi ${zombi.x},${zombi.y})`);
    await place(cell.x, cell.y);
    const covered = await shoot("Guerrier in between");
    ctx.expect(covered.cover?.degree === "half" && covered.cover?.byCreature === true, "Guerrier in between: partial cover from a creature");
    ctx.expect(covered.verdictAc === covered.rolledAc + 2, `AC corrected +2: ${covered.rolledAc} → ${covered.verdictAc}`);
    const shouldHit = (covered.reason === "critical") || (covered.reason !== "fumble" && covered.total >= covered.verdictAc);
    // ATK-198: with "Creatures give cover" unticked, the same creature in between gives nothing; the setting is put back after.
    const creatures = await ctx.engine("setting", { key: "coverCreatures", value: false });
    ctx.restore(() => ctx.engine("setting", { key: "coverCreatures", value: creatures.before }).catch(() => {}));
    await pause(400);
    const bare = await shoot("Guerrier in between, cover from creatures off");
    ctx.expect(bare.cover?.byCreature !== true && !(bare.cover?.sources ?? []).includes("creature"),
      "coverCreatures off: no cover from a creature");
    ctx.expect(bare.verdictAc === bare.rolledAc + (bare.cover?.bonus ?? 0), `coverCreatures off: verdict AC = rolled AC + the remaining cover (${bare.rolledAc} + ${bare.cover?.bonus ?? 0})`);
    await ctx.engine("setting", { key: "coverCreatures", value: true });
    await pause(400);
    const back = await shoot("cover from creatures back on");
    ctx.expect(back.cover?.degree === "half" && back.cover?.byCreature === true, "coverCreatures back on: half cover from the creature again");
    ctx.expect(covered.hit === shouldHit, `verdict judged against the corrected AC (${covered.total} vs ${covered.verdictAc} → ${covered.hit ? "hit" : "miss"})`);
  }
};
