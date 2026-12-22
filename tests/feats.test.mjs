import { dataFixPlan } from "../module/scripts/core/content/data-fixes.mjs";
import { describe, it, expect } from "vitest";
import { twiceKeepHighest, rerollOnesOnce, swapPartners, savageVerdict } from "../module/scripts/core/characters/feats.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { eligibleReactions } from "../module/scripts/core/engine/reaction.mjs";
import { SHIPPED } from "../module/scripts/content/index.mjs";

describe("§129 : Sauvagerie martiale", () => {
  it("chaque terme de dés lancé deux fois, le meilleur gardé ; le modificateur ne bouge pas", () => {
    expect(twiceKeepHighest("1d12 + @mod")).toBe("{1d12,1d12}kh + @mod");
    expect(twiceKeepHighest("2d6min3 + 3")).toBe("{2d6min3,2d6min3}kh + 3");
  });
  it("§516: declined in the window, it is kept; already spent this turn, nothing", () => {
    expect(savageVerdict({ answer: false, mode: "ask", spent: false })).toBe("declined");
    expect(savageVerdict({ answer: false, mode: "auto", spent: false })).toBe("declined");
    expect(savageVerdict({ answer: true, mode: "ask", spent: true })).toBe("spent");
    expect(savageVerdict({ answer: null, mode: "auto", spent: true })).toBe("spent");
  });
  it("§516: ticked in the window, it applies; a roll without an answer applies in auto mode only (Slagmoth)", () => {
    expect(savageVerdict({ answer: true, mode: "ask", spent: false })).toBe("apply");
    expect(savageVerdict({ answer: null, mode: "auto", spent: false })).toBe("apply");
    expect(savageVerdict({ mode: "auto", spent: false })).toBe("apply");
    // dnd5e's Damage button on the card after an unticked hit: no answer, "ask" mode.
    expect(savageVerdict({ answer: null, mode: "ask", spent: false })).toBe("unasked");
    expect(savageVerdict({ mode: "ask", spent: false })).toBe("unasked");
  });
});

describe("§129 : Guérisseur", () => {
  it("un 1 relancé une fois ; un terme qui relance déjà n'est pas touché", () => {
    expect(rerollOnesOnce("2d8 + @mod")).toBe("2d8r1 + @mod");
    expect(rerollOnesOnce("1d8r1 + @prof")).toBe("1d8r1 + @prof");
  });
});

describe("§129 : Vigilant", () => {
  const me = { id: "a", disposition: 1, initiative: 12 };
  it("les alliés du même camp qui ont leur initiative, ni Neutralisés ni à terre", () => {
    const others = [me, { id: "b", disposition: 1, initiative: 18 }, { id: "c", disposition: -1, initiative: 20 },
      { id: "d", disposition: 1, initiative: null }, { id: "e", disposition: 1, initiative: 5, incapacitated: true }];
    expect(swapPartners(me, others)).toEqual(["b"]);
  });
  it("Neutralisé : pas d'échange", () => {
    expect(swapPartners({ ...me, incapacitated: true }, [{ id: "b", disposition: 1, initiative: 18 }])).toEqual([]);
  });
});

describe("§129 : schéma", () => {
  it("les dons livrés se valident", () => {
    for ( const id of ["tavern-brawler", "savage-attacker", "lucky", "alert", "healer"] ) expect(validateEntry(SHIPPED[id])).toEqual([]);
  });
  it("faveur : poussée et mains nues", () => {
    expect(validateEntry({ hitRider: { push: { distance: 5, units: "ft" }, unarmed: true } })).toEqual([]);
    expect(validateEntry({ hitRider: { push: { distance: 0, units: "ft" } } }).length).toBe(1);
  });
  it("rollBonus.spellAttack : vrai, et seulement pour un jet d'attaque ; Sort chercheur le déclare", () => {
    const seeking = { activity: "vudKvHh2PbAiDXSE", on: ["attack"], reroll: {}, spellAttack: true };
    expect(validateEntry({ rollBonus: seeking })).toEqual([]);
    expect(SHIPPED["seeking-spell"].rollBonus).toEqual(seeking);
    expect(validateEntry({ rollBonus: { ...seeking, on: ["save"] } }).length).toBeGreaterThan(0);
    expect(validateEntry({ rollBonus: { ...seeking, spellAttack: "oui" } }).length).toBeGreaterThan(0);
  });

  it("rollBonus.luck, et les clés vraies", () => {
    expect(validateEntry({ rollBonus: { activity: "DEX2YgxfqdMse2bT", on: ["attack"], luck: true } })).toEqual([]);
    expect(validateEntry({ savageAttacker: "oui" }).length).toBe(1);
  });
});

describe("§129 : une fenêtre `free` ne demande pas la Réaction", () => {
  const declared = [{ name: "Bouclier", on: ["isAttacked"] }, { name: "Chanceux", on: ["isAttacked"], free: true }];
  it("Réaction prise : seule la fenêtre libre reste", () => {
    expect(eligibleReactions(declared, "isAttacked", { reactionAvailable: false }).map(r => r.name)).toEqual(["Chanceux"]);
  });
  it("Neutralisé : rien", () => {
    expect(eligibleReactions(declared, "isAttacked", { reactionAvailable: true, incapacitated: true })).toEqual([]);
  });
});

describe("§129 : fusion", () => {
  it("les clés des dons survivent à la fusion du contenu livré", () => {
    expect(SHIPPED["savage-attacker"].savageAttacker).toBe(true);
    expect(SHIPPED["alert"].initiativeSwap).toBe(true);
    expect(SHIPPED["healer"].healingRerolls).toBe(true);
    expect(SHIPPED["lucky"].rollBonus.luck).toBe(true);
    expect(SHIPPED["tavern-brawler"].hitRider.push).toEqual({ distance: 5, units: "ft" });
  });
});

import { effectHolds, sameChanges } from "../module/scripts/core/characters/feats.mjs";

describe("§130 : effets de don conditionnels", () => {
  const facts = (o={}) => ({ armor: null, weapons: [], inCombat: false, abilities: { dex: 14 }, ...o });
  it("Défense : seulement en armure", () => {
    const rule = SHIPPED["defense"].effectWhile.W0ObItz7sS8ZJ09Y.if;
    expect(effectHolds(rule, facts())).toBe(false);
    expect(effectHolds(rule, facts({ armor: "medium" }))).toBe(true);
  });
  it("Duel : une arme de corps à corps à une main, aucune autre", () => {
    const rule = SHIPPED["dueling"].effectWhile.VEodDUQvYPHhl0Ya.if;
    expect(effectHolds(rule, facts({ weapons: [{ melee: true, twoHanded: false }] }))).toBe(true);
    expect(effectHolds(rule, facts({ weapons: [{ melee: true, twoHanded: true }] }))).toBe(false);
    expect(effectHolds(rule, facts({ weapons: [{ melee: true, twoHanded: false }, { melee: true, twoHanded: false }] }))).toBe(false);
    expect(effectHolds(rule, facts({ weapons: [{ melee: false, twoHanded: false }] }))).toBe(false);
  });
  it("Maître des armures intermédiaires : armure intermédiaire et Dextérité 16", () => {
    const r = SHIPPED["medium-armor-master"].effectWhile.r6D3Ach1DcRanNcj;
    expect(effectHolds(r.if, facts({ armor: "medium", abilities: { dex: 16 } }))).toBe(true);
    expect(effectHolds(r.if, facts({ armor: "medium", abilities: { dex: 15 } }))).toBe(false);
    expect(sameChanges([{ key: "system.attributes.bonus", type: "add", value: 1 }], r.changes)).toBe(false);
    expect(sameChanges([{ key: "system.attributes.ac.bonus", type: "add", value: 1 }], r.changes)).toBe(true);
  });
  it("Rôdeur furtif : en combat", () => {
    expect(effectHolds(SHIPPED["skulker"].effectWhile["6moNnOl0izLMgVNl"].if, facts({ inCombat: true }))).toBe(true);
  });
  it("schéma", () => {
    for ( const id of ["defense", "dueling", "heavy-armor-master", "medium-armor-master", "skulker"] ) expect(validateEntry(SHIPPED[id])).toEqual([]);
    expect(validateEntry({ effectWhile: { W0ObItz7sS8ZJ09Y: { if: { armor: ["plate"] } } } }).length).toBe(1);
  });
});

import { rangedFeatsFor, coverLeft } from "../module/scripts/core/characters/feats.mjs";

describe("§131 : dons de tir", () => {
  const ss = SHIPPED["sharpshooter"].rangedFeat, ce = SHIPPED["crossbow-expert"].rangedFeat, sp = SHIPPED["spell-sniper"].rangedFeat;
  const bow = { weapon: true, ranged: true, crossbow: false, spell: false };
  const handXbow = { weapon: true, ranged: true, crossbow: true, spell: false };
  const sword = { weapon: true, ranged: false, crossbow: false, spell: false };
  const bolt = { weapon: false, ranged: true, crossbow: false, spell: true };
  it("Tireur d'élite : arme à distance seulement", () => {
    expect(rangedFeatsFor([ss], bow)).toMatchObject({ cover: true, closeCombat: true, longRange: true });
    expect(rangedFeatsFor([ss], sword)).toMatchObject({ cover: false, closeCombat: false, longRange: false });
    expect(rangedFeatsFor([ss], bolt).cover).toBe(false);
  });
  it("Expert des arbalètes : arbalète seulement", () => {
    expect(rangedFeatsFor([ce], handXbow)).toMatchObject({ closeCombat: true, offhandModifier: true, longRange: false });
    expect(rangedFeatsFor([ce], bow).closeCombat).toBe(false);
  });
  it("Sniper de sorts : jets d'attaque de sort", () => {
    expect(rangedFeatsFor([sp], bolt)).toMatchObject({ cover: true, closeCombat: true, spellRange: { value: 60, units: "ft" } });
    expect(rangedFeatsFor([sp], bow).cover).toBe(false);
  });
  it("l'abri total reste", () => {
    expect(coverLeft({ degree: "half", bonus: 2 }, true)).toBeNull();
    expect(coverLeft({ degree: "threeQuarters", bonus: 5 }, true)).toBeNull();
    expect(coverLeft({ degree: "total", bonus: null }, true)).toEqual({ degree: "total", bonus: null });
    expect(coverLeft({ degree: "half", bonus: 2 }, false)).toEqual({ degree: "half", bonus: 2 });
  });
  it("schéma", () => {
    for ( const id of ["sharpshooter", "crossbow-expert", "spell-sniper"] ) expect(validateEntry(SHIPPED[id])).toEqual([]);
    expect(validateEntry({ rangedFeat: { kind: "bow" } }).length).toBe(1);
  });
});

import { oneMoreKeepBest } from "../module/scripts/core/characters/feats.mjs";

describe("§132 : coups", () => {
  it("Perforeur : un dé de plus, les meilleurs gardés ; une réserve ou un « kh » laissés", () => {
    expect(oneMoreKeepBest("1d8 + @mod")).toBe("2d8kh1 + @mod");
    expect(oneMoreKeepBest("2d6min3")).toBe("3d6min3kh2");
    expect(oneMoreKeepBest("{1d8,1d8}kh + 3")).toBe("{1d8,1d8}kh + 3");
  });
  it("schéma", () => {
    for ( const id of ["crusher", "piercer", "slasher", "charger", "shield-master", "unarmed-fighting"] ) expect(validateEntry(SHIPPED[id])).toEqual([]);
    expect(validateEntry(SHIPPED["grappler"], { facts: { "target.grappledBySource": true } })).toEqual([]);
    expect(validateEntry({ critMark: { damageType: "slashing", side: "up" } }).length).toBe(1);
    expect(validateEntry({ hitRider: { sizeAbove: -1 } }).length).toBe(1);
  });
});

describe("§133 : réactions de don", () => {
  it("schéma", () => {
    const facts = { "activity.isMelee": true, "target.wieldsProperty": true, "target.nearSelf": true, "target.isSelf": true, "self.hasShield": true,
      "self.seesSource": true, "target.hasEffect": true, "source.nearSelf": true };
    for ( const id of ["defensive-duelist", "protection", "mage-slayer", "sentinel", "shield-master"] ) expect(validateEntry(SHIPPED[id], { facts })).toEqual([]);
    expect(SHIPPED["mage-slayer"].rollBonus).toMatchObject({ succeed: true, abilities: ["int", "wis", "cha"] });
    expect(SHIPPED["sentinel"].haltOnReaction.effect).toBe("B0d2x2p98X9D3vRh");
    expect(SHIPPED["shield-master"].interposeShield).toBe(true);
    expect(validateEntry({ haltOnReaction: { effect: "court" } }).length).toBe(1);
  });
});

import { standUpCost } from "../module/scripts/core/turn/turn.mjs";

describe("§134 : le reste", () => {
  it("Athlète : se relever pour 1,50 m (au plus la moitié de la Vitesse)", () => {
    expect(standUpCost({ speed: 30, remaining: 30, fixed: 5 }).cost).toBe(5);
    expect(standUpCost({ speed: 30, remaining: 30 }).cost).toBe(15);
    expect(standUpCost({ speed: 6, remaining: 30, fixed: 5 }).cost).toBe(3);
  });
  it("schéma", () => {
    for ( const id of ["elemental-adept", "poisoner", "speedy", "athlete", "observant"] ) expect(validateEntry(SHIPPED[id])).toEqual([]);
    expect(SHIPPED["poisoner"].ignoresResistance.types).toEqual(["poison"]);
    expect(validateEntry({ quickStand: { value: 0, units: "ft" } }).length).toBe(1);
  });
});

describe("§135 : faveurs épiques", () => {
  it("Esprit nocturne : les résistances en lumière faible ou dans les ténèbres", () => {
    const rule = SHIPPED["boon-of-the-night-spirit"].effectWhile.f6JofmGpxquX9bqb.if;
    const f = light => ({ armor: null, weapons: [], inCombat: false, abilities: {}, light });
    expect(effectHolds(rule, f("dim"))).toBe(true);
    expect(effectHolds(rule, f("dark"))).toBe(true);
    expect(effectHolds(rule, f("bright"))).toBe(false);
  });
  it("schéma", () => {
    const facts = { "damage.resisted": true };
    for ( const id of ["boon-of-combat-prowess", "boon-of-energy-resistance", "boon-of-fate", "boon-of-fortitude", "boon-of-irresistible-offense",
      "boon-of-recovery", "boon-of-speed", "boon-of-spell-recall", "boon-of-the-night-spirit"] ) expect(validateEntry(SHIPPED[id], { facts })).toEqual([]);
    expect(validateEntry({ lastStandHeal: { activity: "x" } }).length).toBe(1);
    expect(validateEntry({ effectWhile: { f6JofmGpxquX9bqb: { if: { light: ["night"] } } } }).length).toBe(1);
  });
});

import { polearmFits, poleStrikeTypes } from "../module/scripts/core/characters/feats.mjs";
import { entersAt, reachStrikers } from "../module/scripts/core/engine/reaction.mjs";

describe("§136 : Maître d'hast, Attaque réactive", () => {
  it("bâton, lance, ou arme Lourde à Allonge", () => {
    expect(polearmFits({ baseItem: "quarterstaff", properties: ["ver"] })).toBe(true);
    expect(polearmFits({ baseItem: "spear", properties: [] })).toBe(true);
    expect(polearmFits({ baseItem: "glaive", properties: new Set(["hvy", "rch", "two"]) })).toBe(true);
    expect(polearmFits({ baseItem: "whip", properties: ["fin", "rch"] })).toBe(false);
    expect(polearmFits({ baseItem: "greatsword", properties: ["hvy", "two"] })).toBe(false);
  });
  it("entrer dans l'allonge : de plus loin à à portée ; déjà à portée, ce n'est pas entrer", () => {
    expect(entersAt([20, 15, 10, 5], 10)).toBe(2);
    expect(entersAt([10, 5], 10)).toBe(-1);
    expect(entersAt([20, 15], 10)).toBe(-1);
  });
  it("hostile, Réaction libre, pas Neutralisée ; Se désengager ne l'évite pas, la téléportation si", () => {
    const o = { token: "A", disposition: -1, enters: 2, reactionAvailable: true };
    expect(reachStrikers({ disposition: 1, teleported: false }, [o])).toEqual(["A"]);
    expect(reachStrikers({ disposition: 1, teleported: true }, [o])).toEqual([]);
    expect(reachStrikers({ disposition: -1, teleported: false }, [o])).toEqual([]);
    expect(reachStrikers({ disposition: 1, teleported: false }, [{ ...o, reactionAvailable: false }])).toEqual([]);
    expect(reachStrikers({ disposition: 1, teleported: false }, [{ ...o, enters: -1 }])).toEqual([]);
    expect(reachStrikers({ disposition: 1, teleported: false }, [{ ...o, hasLineOfEffect: false }])).toEqual([]);
  });
  it("la déclaration est valide", () => {
    expect(validateEntry(SHIPPED["polearm-master"])).toEqual([]);
    expect(SHIPPED["polearm-master"].reactiveStrike).toBe(true);
  });
});

describe("rangedFeat.cover « half » : seul l'abri partiel est ignoré (Baguette du mage de guerre)", () => {
  const wand = { kind: "spell", cover: "half" };
  const bolt = { weapon: false, ranged: true, crossbow: false, spell: true };
  it("jet d'attaque de sort : « half » ; attaque d'arme : rien", () => {
    expect(rangedFeatsFor([wand], bolt).cover).toBe("half");
    expect(rangedFeatsFor([wand], { weapon: true, ranged: true, crossbow: false, spell: false }).cover).toBe(false);
  });
  it("un don qui ignore aussi l'abri aux trois quarts l'emporte, dans les deux ordres", () => {
    const sniper = { kind: "spell", cover: true };
    expect(rangedFeatsFor([wand, sniper], bolt).cover).toBe(true);
    expect(rangedFeatsFor([sniper, wand], bolt).cover).toBe(true);
  });
  it("l'abri partiel tombe, l'abri aux trois quarts et l'abri total restent", () => {
    expect(coverLeft({ degree: "half", bonus: 2 }, "half")).toBeNull();
    expect(coverLeft({ degree: "threeQuarters", bonus: 5 }, "half")).toEqual({ degree: "threeQuarters", bonus: 5 });
    expect(coverLeft({ degree: "total", bonus: null }, "half")).toEqual({ degree: "total", bonus: null });
    expect(coverLeft({ degree: "threeQuarters", bonus: 5 }, true)).toBeNull();
  });
});

describe("effectWhile.notArmor et les vitesses qui dépendent de l'armure (SRD 5.2)", () => {
  const worn = armor => ({ armor, shield: false, weapons: [], inCombat: false, abilities: {} });
  it("notArmor : tient sans armure et sous une autre armure, pas sous celle-là", () => {
    const rule = { notArmor: ["heavy"] };
    expect(effectHolds(rule, worn(null))).toBe(true);
    expect(effectHolds(rule, worn("light"))).toBe(true);
    expect(effectHolds(rule, worn("medium"))).toBe(true);
    expect(effectHolds(rule, worn("heavy"))).toBe(false);
    // Un bouclier ne compte pas pour une armure lourde.
    expect(effectHolds(rule, { ...worn(null), shield: true })).toBe(true);
  });
  it("Déplacement rapide et Vagabondage : pas d'armure lourde ; Déplacement sans armure : ni armure ni bouclier", () => {
    expect(SHIPPED["fast-movement"].effectWhile).toEqual({ Ln2upWfCALSwthX1: { if: { notArmor: ["heavy"] } } });
    expect(SHIPPED["roving"].effectWhile).toEqual({ J9RWCSmYGnP0fkn1: { if: { notArmor: ["heavy"] } } });
    const monk = SHIPPED["unarmored-movement"].effectWhile.OEYjH4cLYd0VPaKm.if;
    expect(effectHolds(monk, worn(null))).toBe(true);
    expect(effectHolds(monk, worn("light"))).toBe(false);
    expect(effectHolds(monk, { ...worn(null), shield: true })).toBe(false);
    for ( const id of ["fast-movement", "roving", "unarmored-movement"] ) expect(validateEntry(SHIPPED[id]), id).toEqual([]);
    expect(validateEntry({ effectWhile: { Ln2upWfCALSwthX1: { if: { notArmor: ["plates"] } } } }).length).toBeGreaterThan(0);
  });
  it("Vagabondage : l'escalade et la nage quittent l'effet conditionnel pour un effet qui reste", () => {
    const data = [{ key: "system.attributes.movement.bonus", value: 10, type: "add", phase: "initial" },
      { key: "system.attributes.movement.speeds.climb", value: "@attributes.movement.speed", type: "upgrade", phase: "initial" },
      { key: "system.attributes.movement.speeds.swim", value: "@attributes.movement.speed", type: "upgrade", phase: "initial" }];
    const item = { effects: [{ _id: "J9RWCSmYGnP0fkn1", transfer: true, system: { changes: data } }], system: {} };
    const plan = dataFixPlan(item, SHIPPED["roving"].dataFixes);
    expect(plan.create.map(e => e._id)).toEqual(["dasRovingSpeeds0"]);
    expect(plan.create[0].system.changes.map(c => c.key)).toEqual(["system.attributes.movement.speeds.climb",
      "system.attributes.movement.speeds.swim"]);
    expect(plan.effects[0]["system.changes"].map(c => c.key)).toEqual(["system.attributes.movement.bonus"]);
  });
});

describe("Pole Strike: the damage types to choose from", () => {
  it("offers what an enchantment added beside the feat's own type, never the weapon's native one", () => {
    expect(poleStrikeTypes(["bludgeoning"], ["bludgeoning", "force"], ["bludgeoning"])).toEqual(["bludgeoning", "force"]);
    expect(poleStrikeTypes(["bludgeoning"], new Set(["slashing", "necrotic", "radiant"]), new Set(["slashing"]))).toEqual(["bludgeoning", "necrotic", "radiant"]);
  });
  it("offers nothing on a plain weapon", () => {
    expect(poleStrikeTypes(["bludgeoning"], ["slashing"], ["slashing"])).toEqual([]);
    expect(poleStrikeTypes(undefined, undefined, undefined)).toEqual([]);
  });
});
