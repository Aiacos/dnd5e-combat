import { describe, it, expect } from "vitest";
import {
  selectAreaTargets, turnKeyOf, openArea, shouldTrigger, markHit, entersArea, firstEntry, burnedOut, eligibleAreaTargets, zoneChoiceNeeded, pickedAtPose, positionBeforeAreaMove, sliceOf
} from "../module/scripts/core/areas/area.mjs";

const c = (name, disposition, extra = {}) => ({ token: `T.${name}`, actor: `A.${name}`, name, disposition, ...extra });
const mage = c("Magicien", 1);
const guerrier = c("Guerrier", 1);
const zombi = c("Zombi", -1);
const goule = c("Goule", -1);
const all = [mage, guerrier, zombi, goule];
const names = list => list.map(t => t.name);

describe("selectAreaTargets", () => {
  it("un cône partant du lanceur ne le touche pas, mais touche ses alliés", () => {
    const out = selectAreaTargets(all, { origin: mage.token, originDisposition: 1, excludeOrigin: true, affects: "creature" });
    expect(names(out)).toEqual(["Guerrier", "Zombi", "Goule"]);
  });
  it("une boule de feu posée à distance touche aussi le lanceur s'il est dedans", () => {
    const out = selectAreaTargets(all, { origin: mage.token, originDisposition: 1, excludeOrigin: false, affects: "creature" });
    expect(names(out)).toEqual(["Magicien", "Guerrier", "Zombi", "Goule"]);
  });
  it("une zone « ennemis » épargne le camp du lanceur et le lanceur", () => {
    const out = selectAreaTargets(all, { origin: mage.token, originDisposition: 1, excludeOrigin: false, affects: "enemy" });
    expect(names(out)).toEqual(["Zombi", "Goule"]);
  });
  it("une zone « alliés » ne garde que le camp du lanceur", () => {
    const out = selectAreaTargets(all, { origin: zombi.token, originDisposition: -1, excludeOrigin: true, affects: "ally" });
    expect(names(out)).toEqual(["Goule"]);
  });
  it("ignore les créatures hors de combat", () => {
    const out = selectAreaTargets([zombi, c("Squelette", -1, { defeated: true })], { origin: mage.token, originDisposition: 1, excludeOrigin: true });
    expect(names(out)).toEqual(["Zombi"]);
  });
  it("sans camp connu pour le lanceur, ne filtre pas par camp", () => {
    const out = selectAreaTargets(all, { origin: null, originDisposition: null, excludeOrigin: false, affects: "enemy" });
    expect(out).toHaveLength(4);
  });
});

describe("zone qui dure (Rayon de lune 2024 : entrée ou fin de tour, une fois par tour)", () => {
  const key = turnKeyOf(2, 1);
  const moonbeam = openArea(["enter", "turnEnd"], key, ["T.Zombi"]);

  it("ceux qu'elle a touchés à la pose ne le sont pas de nouveau ce tour-ci", () => {
    expect(shouldTrigger(moonbeam, { event: "turnEnd", token: "T.Zombi", turnKey: key })).toBe(false);
  });
  it("une créature qui entre pendant ce tour est touchée", () => {
    expect(shouldTrigger(moonbeam, { event: "enter", token: "T.Goule", turnKey: key })).toBe(true);
  });
  it("au tour de jeu suivant, la mémoire est remise à zéro", () => {
    expect(shouldTrigger(moonbeam, { event: "turnEnd", token: "T.Zombi", turnKey: turnKeyOf(2, 2) })).toBe(true);
  });
  it("ignore les moments que la zone ne connaît pas", () => {
    expect(shouldTrigger(moonbeam, { event: "turnStart", token: "T.Goule", turnKey: key })).toBe(false);
  });
  it("entrer puis finir son tour dans la zone : une seule fois", () => {
    const after = markHit(moonbeam, { token: "T.Goule", turnKey: key });
    expect(shouldTrigger(after, { event: "turnEnd", token: "T.Goule", turnKey: key })).toBe(false);
  });
  it("noter un token à un nouveau tour oublie ceux du tour précédent", () => {
    const next = turnKeyOf(2, 2);
    const after = markHit(moonbeam, { token: "T.Goule", turnKey: next });
    expect(after).toMatchObject({ turnKey: next, hit: ["T.Goule"] });
    expect(moonbeam.hit).toEqual(["T.Zombi"]);
  });
  it("hors combat, une seule clé de tour", () => {
    expect(turnKeyOf(null, null)).toBe("hors-combat");
  });
});

describe("entrer dans une zone", () => {
  it("arriver dedans depuis l'extérieur", () => expect(entersArea(false, [false, true])).toBe(true));
  it("la traverser sans s'y arrêter compte aussi", () => expect(entersArea(false, [true, false])).toBe(true));
  it("s'y déplacer en y étant déjà n'est pas une entrée", () => expect(entersArea(true, [true, true])).toBe(false));
  it("rester dehors", () => expect(entersArea(false, [false, false])).toBe(false));
});

describe("selectAreaTargets — ligne d'effet (P2)", () => {
  it("une créature que la zone n'atteint pas (plancher, plafond) est écartée ; inconnu ne l'écarte pas", () => {
    const below = c("Rat", -1, { lineOfEffect: false });
    const unknown = c("Chauve-souris", -1, { lineOfEffect: null });
    const out = selectAreaTargets([mage, zombi, below, unknown], { origin: mage.token, originDisposition: 1, excludeOrigin: false, affects: "creature" });
    expect(names(out)).toEqual(["Magicien", "Zombi", "Chauve-souris"]);
  });
});

describe("selectAreaTargets — vraie sphère (P2)", () => {
  it("une créature dans le cylindre de la région mais hors de la sphère est écartée", () => {
    const corner = c("Harpie", -1, { inVolume: false });
    const inside = c("Rat", -1, { inVolume: true });
    const out = selectAreaTargets([zombi, corner, inside], { origin: mage.token, originDisposition: 1, excludeOrigin: false, affects: "creature" });
    expect(names(out)).toEqual(["Zombi", "Rat"]);
  });
});

describe("objets répandus (§187) : la première case du trajet qui entre dans une zone", () => {
  it("rend la case où l'on entre, pas celles d'avant ni d'après", () => {
    // départ, puis trois cases ; une zone, où l'on entre à la deuxième case
    expect(firstEntry([[false], [false], [true], [true]])).toBe(2);
  });
  it("partir de la zone, ou ne jamais y entrer : -1", () => {
    expect(firstEntry([[true], [true], [false]])).toBe(-1);
    expect(firstEntry([[false], [false]])).toBe(-1);
    expect(firstEntry([])).toBe(-1);
  });
  it("plusieurs zones : la première entrée, quelle que soit la zone ; quitter l'une pour l'autre compte", () => {
    expect(firstEntry([[false, false], [false, false], [false, true], [true, true]])).toBe(2);
    expect(firstEntry([[true, false], [false, true]])).toBe(1);
  });
});

describe("zones inflammables (§188) : la fin du feu", () => {
  const until = { round: 5, turn: 2 };   // embrasée au round 3, tour 2, pour 2 rounds
  it("s'éteint à la fin du même tour, rounds plus tard — pas avant", () => {
    expect(burnedOut(until, { round: 5, turn: 1 })).toBe(false);
    expect(burnedOut(until, { round: 4, turn: 3 })).toBe(false);
    expect(burnedOut(until, { round: 5, turn: 2 })).toBe(true);
  });
  it("un tour sauté (combattant retiré) ou un round passé l'éteint aussi", () => {
    expect(burnedOut(until, { round: 5, turn: 3 })).toBe(true);
    expect(burnedOut(until, { round: 6, turn: 0 })).toBe(true);
  });
  it("sans terme (hors combat) ou sans tour fini : rien", () => {
    expect(burnedOut(null, { round: 9, turn: 0 })).toBe(false);
    expect(burnedOut(until, null)).toBe(false);
  });
});

describe("§401 : zones « créatures de votre choix »", () => {
  const c = (token, disposition, extra={}) => ({ token, actor: `A.${token}`, name: token, disposition, ...extra });
  const opts = { origin: "me", originDisposition: 1, excludeOrigin: false, affects: "enemy", max: null };
  const candidates = [c("me", 1), c("ami", 1), c("orc", -1), c("mort", -1, { defeated: true }), c("neutre", 0)];

  it("propose tous ceux que la zone peut affecter, sans le lanceur ni les morts", () => {
    expect(eligibleAreaTargets(candidates, opts).map(x => x.token)).toEqual(["ami", "orc", "neutre"]);
  });

  it("« mixed » : demande seulement si le choix d'office laisse quelqu'un de côté", () => {
    const eligible = eligibleAreaTargets(candidates, opts);
    const chosen = selectAreaTargets(candidates, opts);
    expect(zoneChoiceNeeded("mixed", eligible, chosen)).toBe(true);
    const enemies = [c("orc", -1), c("gob", -1)];
    expect(zoneChoiceNeeded("mixed", eligibleAreaTargets(enemies, opts), selectAreaTargets(enemies, opts))).toBe(false);
    expect(zoneChoiceNeeded("always", eligibleAreaTargets(enemies, opts), selectAreaTargets(enemies, opts))).toBe(true);
    expect(zoneChoiceNeeded("never", eligible, chosen)).toBe(false);
    expect(zoneChoiceNeeded("always", [], [])).toBe(false);
  });

  it("« mixed » : demande aussi quand le plafond (`zoneMax`) écarte des ennemis", () => {
    const three = [c("a", -1, { distance: 1 }), c("b", -1, { distance: 2 }), c("d", -1, { distance: 3 })];
    const capped = { ...opts, max: 2 };
    expect(zoneChoiceNeeded("mixed", eligibleAreaTargets(three, capped), selectAreaTargets(three, capped))).toBe(true);
  });

  it("une zone qui dure suit le choix de la pose, puis la règle d'office pour les nouveaux venus", () => {
    const state = { picked: ["orc"], spared: ["ami"] };
    expect(pickedAtPose(state, "orc")).toBe(true);
    expect(pickedAtPose(state, "ami")).toBe(false);
    expect(pickedAtPose(state, "nouveau")).toBe(null);
    expect(pickedAtPose({}, "orc")).toBe(null);
  });
});

// §551: an Emanation that follows its caster up or down (Spirit Guardians, a flying Cleric).
describe("sliceOf — the elevation slice noted in an area's state", () => {
  it("finite bounds kept", () => expect(sliceOf({ bottom: -15, top: 20 })).toEqual({ bottom: -15, top: 20 }));
  it("a column without a slice is null", () => expect(sliceOf({ bottom: null, top: null })).toBe(null));
  it("one open bound stays null", () => expect(sliceOf({ bottom: 0, top: null })).toEqual({ bottom: 0, top: null }));
  it("nothing given", () => expect(sliceOf(undefined)).toBe(null));
});

describe("positionBeforeAreaMove — the token as seen from the area before it moved", () => {
  const zombie = { x: 100, y: 200, elevation: 0 };
  // A disc of radius 30 centred on `c`, and a slice: the area as the core would test it.
  const inside = (p, c, slice=null) => (Math.hypot(p.x - c.x, p.y - c.y) <= 30)
    && (!slice || ((p.elevation + 5 > slice.bottom) && (p.elevation < slice.top)));
  it("a horizontal move shifts the token by the area's own move (§300)", () => {
    expect(positionBeforeAreaMove(zombie, { at: { x: 0, y: 0 }, now: { x: 50, y: 0 } })).toEqual({ x: 150, y: 200, elevation: 0 });
  });
  it("the caster steps towards a creature at the edge: it was outside, it enters", () => {
    const p = { x: 25, y: 0, elevation: 0 };
    const move = { at: { x: -10, y: 0 }, now: { x: 0, y: 0 } };
    expect(inside(p, move.now)).toBe(true);
    expect(inside(positionBeforeAreaMove(p, move), move.now)).toBe(false);   // = inside(p, move.at)
  });
  it("a creature trailing behind, inside before and after: already inside", () => {
    const p = { x: -15, y: 0, elevation: 0 };
    const move = { at: { x: -10, y: 0 }, now: { x: 0, y: 0 } };
    expect(inside(p, move.at) && inside(p, move.now)).toBe(true);
    expect(inside(positionBeforeAreaMove(p, move), move.now)).toBe(true);
  });
  it("the caster comes down 30 ft onto the Zombie: it was out of the slice, it enters", () => {
    const move = { at: { x: 0, y: 0 }, now: { x: 0, y: 0 }, sliceBefore: { bottom: 15, top: 50 }, sliceNow: { bottom: -15, top: 20 } };
    const p = { x: 10, y: 0, elevation: 0 };
    const before = positionBeforeAreaMove(p, move);
    expect(before.elevation).toBe(-30);
    expect(inside(before, move.now, move.sliceNow)).toBe(false);
    expect(inside(p, move.now, move.sliceNow)).toBe(true);
  });
  it("the caster rises 10 ft above the Zombie: it was inside, no new entry", () => {
    const move = { at: { x: 0, y: 0 }, now: { x: 0, y: 0 }, sliceBefore: { bottom: -15, top: 20 }, sliceNow: { bottom: -5, top: 30 } };
    const before = positionBeforeAreaMove({ x: 10, y: 0, elevation: 0 }, move);
    expect(before.elevation).toBe(10);
    expect(inside(before, move.now, move.sliceNow)).toBe(true);
  });
  it("only the top is finite: the shift reads the top", () => {
    expect(positionBeforeAreaMove(zombie, { sliceBefore: { bottom: null, top: 20 }, sliceNow: { bottom: null, top: 50 } }).elevation).toBe(30);
  });
  it("no slice noted (a column, or an area from before §551): horizontal shift only", () => {
    expect(positionBeforeAreaMove(zombie, { at: { x: 0, y: 0 }, now: { x: 0, y: 0 }, sliceBefore: null, sliceNow: { bottom: -15, top: 20 } })).toEqual(zombie);
  });
  it("nothing known about the move (an area from before §300): null", () => expect(positionBeforeAreaMove(zombie, {})).toBe(null));
  it("vertical only, no centre noted: still known", () => {
    expect(positionBeforeAreaMove(zombie, { sliceBefore: { bottom: 0, top: 10 }, sliceNow: { bottom: 5, top: 15 } })).toEqual({ x: 100, y: 200, elevation: 5 });
  });
});
