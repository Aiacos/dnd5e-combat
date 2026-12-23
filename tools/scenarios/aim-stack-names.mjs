/**
 * Aiming at a token in a pile, what a player may learn (MNU-140, MNU-155, MNU-156). On the GM's client and on a real player's (« claude
 * player », the Wizard in hand), with real pointer and key events.
 *  1. a creature whose name the player may not read, under one it may: chosen with Tab, the player's banner says « Creature »,
 *     never its name; the GM's banner gives the name;
 *  2. while the player has chosen it and its aim is still open, the GM's screen shows nothing: no frame, no line, no target of
 *     the player's;
 *  3. a hidden creature over a visible one: for the player the visible one is alone — Tab is not taken, no line, no frame, no
 *     rank; for the GM both are in the pile;
 *  4. a hidden creature in a pile of three: the player's pile holds two, and going round it never frames nor names the third.
 * Restored: the placed tokens, the targets, the pause.
 */
import { STEPS, stage } from "../lib/aim-stack-page.mjs";

const QUIET = String.raw`
const them = game.users.filter(u => !u.isGM && u.active);
return { ...snap(), players: them.length, theirTargets: them.flatMap(u => [...u.targets].map(t => t.document.name)) };`;

export default {
  name: "aim — a pile and what a player learns: « Creature » for an unreadable name, nothing on the GM's screen, nothing about a hidden token",
  players: true,

  async run(ctx) {
    const s = await stage(ctx, { tokens: [
      { name: "Known", i: 0, j: 0, sort: 2 }, { name: "Veiled", i: 0, j: 0, sort: 1, displayName: 0 },
      { name: "Seen", i: 2, j: 0, sort: 1 }, { name: "Unseen", i: 2, j: 0, sort: 2, hidden: true },
      { name: "First", i: 1, j: 1, sort: 3 }, { name: "Ghost", i: 1, j: 1, sort: 2, hidden: true }, { name: "Third", i: 1, j: 1, sort: 1 }] });
    if ( !s ) return;
    if ( !ctx.expect(!!s.items.attack, `the Wizard has a ranged attack (${s.items.attack?.name ?? "none"})`) ) return;
    const [names, hidden, three] = [s.cell(0, 0), s.cell(2, 0), s.cell(1, 1)];
    const pick = [["aim", "attack"], ["snap", "over"], ["tab", "tab"], ["snap", "chosen"]];

    // --- 1. An unreadable name --------------------------------------------------------------------------------------------
    const gm = await s.gm(STEPS, { point: names, steps: [...pick, ["close"]] });
    ctx.expect((gm.chosen.chosen === "Veiled") && /Veiled \(2\/2\)/.test(gm.chosen.line ?? ""), `GM: the banner gives the name of the chosen creature (« ${gm.chosen.line} »)`);
    const pl = await s.player(STEPS, { point: names, steps: pick });
    ctx.expect(pl.opened && (pl.over.pile.join() === "Known,Veiled") && /Known \(1\/2\)/.test(pl.over.line ?? ""), `player: the pile holds both, the readable one named (${pl.over.pile.join(", ")}; « ${pl.over.line} »)`);
    ctx.expect(pl.tab.prevented && (pl.chosen.chosen === "Veiled") && (pl.chosen.frame === "Veiled"), `player: Tab chooses and frames the creature whose name it may not read (${pl.chosen.chosen})`);
    ctx.expect(/\(2\/2\)/.test(pl.chosen.line ?? "") && !/Veiled/.test(pl.chosen.line ?? "") && /Cr[ée]ature/.test(pl.chosen.line ?? ""), `player: its banner says « Creature », never the name (« ${pl.chosen.line} »)`);

    // --- 2. Nothing on the GM's screen while the player chooses -------------------------------------------------------------
    const quiet = await s.gm(QUIET);
    ctx.expect(quiet.players >= 1, `a player is connected (${quiet.players})`);
    ctx.expect((quiet.frame === null) && (quiet.line === null) && (quiet.chosen === null), `GM: while the player has chosen, no frame, no line, no choice on the GM's screen (${JSON.stringify({ frame: quiet.frame, line: quiet.line })})`);
    ctx.expect(quiet.theirTargets.length === 0, `GM: the player's choice is not a target, nobody is told (${quiet.theirTargets.join(", ") || "none"})`);
    const still = await s.player(STEPS, { point: names, steps: [["nudge"], ["snap", "now"], ["close"], ["snap", "closed"]] });
    ctx.expect(still.now.chosen === "Veiled", `player: meanwhile its choice has held (${still.now.chosen})`);
    ctx.expect((still.closed.chosen === null) && (still.closed.frame === null), "player: the aim cancelled, the choice and the frame go");

    // --- 3. A hidden creature over a visible one ----------------------------------------------------------------------------
    const alone = await s.player(STEPS, { point: hidden, steps: [...pick, ["close"]] });
    ctx.expect((alone.over.pile.join() === "Seen") && (alone.over.line === null), `player: under a hidden creature, the visible one is alone: no line, no rank (${alone.over.pile.join(", ")}; « ${alone.over.line} »)`);
    ctx.expect(alone.tab.reached && (alone.chosen.chosen === null) && (alone.chosen.frame === null), `player: Tab is not taken there, it reaches Foundry: no choice, no frame (${JSON.stringify(alone.tab)})`);
    const both = await s.gm(STEPS, { point: hidden, steps: [...pick, ["close"]] });
    ctx.expect((both.over.pile.join() === "Unseen,Seen") && both.tab.prevented && (both.chosen.chosen === "Seen"), `GM: both are in the pile, Tab goes to the one below (${both.over.pile.join(", ")}; ${both.chosen.chosen})`);

    // --- 4. A hidden creature in a pile of three ----------------------------------------------------------------------------
    const round = await s.player(STEPS, { point: three, steps: [["aim", "attack"], ["snap", "s0"], ["tab", "k1"], ["snap", "s1"], ["tab", "k2"], ["snap", "s2"], ["tab", "k3"], ["snap", "s3"], ["close"]] });
    const seen = [round.s0, round.s1, round.s2, round.s3];
    ctx.expect(round.s0.pile.join() === "First,Third", `player: its pile holds the two it sees (${round.s0.pile.join(", ")})`);
    ctx.expect([round.s1.chosen, round.s2.chosen, round.s3.chosen].join() === "Third,First,Third", `player: Tab goes round those two (${[round.s1.chosen, round.s2.chosen, round.s3.chosen].join(", ")})`);
    ctx.expect(seen.every(x => !/Ghost/.test(`${x.line} ${x.frame} ${x.banner} ${x.badge}`)) && seen.slice(1).every(x => /\/2\)/.test(x.line ?? "")),
      `player: the hidden one is never framed, named nor counted (${seen.map(x => x.line).join(" · ")})`);
    const all = await s.gm(STEPS, { point: three, steps: [["aim", "attack"], ["snap", "over"], ["close"]] });
    ctx.expect(all.over.pile.join() === "First,Ghost,Third", `GM: its pile holds the three (${all.over.pile.join(", ")})`);
    await s.back();
  }
};
