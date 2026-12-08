import { describe, it, expect } from "vitest";
import {
  freshBudget, costOf, checkUse, spendUse, dash, disengage, dodge, toggleResource, movementAllowance, basicAction, refundUse,
  turnWentBack
} from "../module/scripts/core/turn/turn.mjs";
import { rangeIssue } from "../module/scripts/core/movement/range.mjs";

const spell = { cost: "action", weaponAttack: false, usesSpellSlot: true };
const cantrip = { cost: "action", weaponAttack: false, usesSpellSlot: false };
const sword = { cost: "action", weaponAttack: true, usesSpellSlot: false };
const bonusSpell = { cost: "bonus", weaponAttack: false, usesSpellSlot: true };
const shield = { cost: "reaction", weaponAttack: false, usesSpellSlot: true };
const mine = { isOwnTurn: true, attacksPerAction: 1 };
const theirs = { isOwnTurn: false, attacksPerAction: 1 };

describe("coût", () => {
  it("ne compte que action, action bonus et réaction", () => {
    expect(["action", "bonus", "reaction", "minute", "legendary", "special", ""].map(costOf))
      .toEqual(["action", "bonus", "reaction", null, null, null, null]);
  });
  it("une activité hors budget ne pose jamais de problème et ne coûte rien", () => {
    const free = { cost: null, weaponAttack: false, usesSpellSlot: false };
    expect(checkUse(freshBudget(), free, theirs)).toEqual([]);
    expect(spendUse(freshBudget(), free, mine)).toEqual(freshBudget());
  });
});

describe("légalité", () => {
  it("tout est permis en début de tour", () => {
    expect(checkUse(freshBudget(), spell, mine)).toEqual([]);
  });
  it("signale une action déjà dépensée", () => {
    expect(checkUse(spendUse(freshBudget(), cantrip, mine), cantrip, mine)).toEqual(["noAction"]);
  });
  it("signale une action hors de son tour, mais pas une réaction", () => {
    expect(checkUse(freshBudget(), sword, theirs)).toEqual(["notYourTurn"]);
    expect(checkUse(freshBudget(), shield, theirs)).toEqual([]);
  });
  it("signale une réaction déjà dépensée", () => {
    expect(checkUse(spendUse(freshBudget(), shield, theirs), shield, theirs)).toEqual(["noReaction"]);
  });
  it("règle 2024 : un seul sort à emplacement par tour", () => {
    const after = spendUse(freshBudget(), bonusSpell, mine);
    expect(checkUse(after, spell, mine)).toEqual(["slotAlreadyCast"]);
    expect(checkUse(after, cantrip, mine)).toEqual([]);
  });
  it("Bouclier au tour d'un autre n'entame pas le sort de son propre tour", () => {
    const after = spendUse(freshBudget(), shield, theirs);
    expect(after.slotCast).toBe(false);
  });
});

describe("action Attaquer et attaques multiples", () => {
  const fighter = { isOwnTurn: true, attacksPerAction: 2 };

  it("la première attaque paie l'action et ouvre les suivantes", () => {
    const after = spendUse(freshBudget(), sword, fighter);
    expect(after).toMatchObject({ action: 0, attacks: { granted: 2, used: 1 } });
    expect(checkUse(after, sword, fighter)).toEqual([]);
  });
  it("la deuxième attaque ne coûte plus rien, la troisième est signalée", () => {
    const after = spendUse(spendUse(freshBudget(), sword, fighter), sword, fighter);
    expect(after.attacks).toEqual({ granted: 2, used: 2 });
    expect(checkUse(after, sword, fighter)).toEqual(["noAction"]);
  });
  it("une attaque supplémentaire ne couvre pas un sort", () => {
    expect(checkUse(spendUse(freshBudget(), sword, fighter), cantrip, fighter)).toEqual(["noAction"]);
  });
  it("sans attaque supplémentaire, une seule attaque", () => {
    expect(checkUse(spendUse(freshBudget(), sword, mine), sword, mine)).toEqual(["noAction"]);
  });
  it("une dépense confirmée au-delà du budget ne descend pas sous zéro", () => {
    const after = spendUse(spendUse(freshBudget(), cantrip, mine), cantrip, mine);
    expect(after.action).toBe(0);
  });
});

describe("Foncer, corrections, déplacement", () => {
  it("Foncer coûte l'action et double le déplacement", () => {
    const after = dash(freshBudget());
    expect(after).toMatchObject({ action: 0, dashed: true });
    expect(movementAllowance(after, 9)).toBe(18);
    expect(movementAllowance(freshBudget(), 9)).toBe(9);
  });
  it("Se désengager coûte l'action, une seule fois", () => {
    const after = disengage(freshBudget());
    expect(after).toMatchObject({ action: 0, disengaged: true });
    expect(disengage(after)).toBe(after);
  });
  it("Esquiver coûte l'action, une seule fois", () => {
    const after = dodge(freshBudget());
    expect(after).toMatchObject({ action: 0, dodging: true });
    expect(dodge(after)).toBe(after);
  });
  it("Foncer sans action disponible ne change rien", () => {
    const spent = spendUse(freshBudget(), cantrip, mine);
    expect(dash(spent)).toBe(spent);
  });
  it("une pastille se corrige à la main dans les deux sens", () => {
    const off = toggleResource(freshBudget(), "bonus");
    expect(off.bonus).toBe(0);
    expect(toggleResource(off, "bonus").bonus).toBe(1);
  });
  it("ne modifie jamais le budget d'origine", () => {
    const budget = freshBudget();
    spendUse(budget, sword, { isOwnTurn: true, attacksPerAction: 2 });
    dash(budget);
    expect(budget).toEqual(freshBudget());
  });
});

describe("portée", () => {
  const factors = { ft: 1, m: 10 / 3 };
  const m = value => ({ value, units: "m" });

  it("un arc en pieds dans un monde métrique : portée normale, longue, hors de portée", () => {
    const bow = { value: 80, long: 320, units: "ft" };   // 24 m / 96 m
    expect(rangeIssue(m(24), bow, factors)).toBeNull();
    expect(rangeIssue(m(25.5), bow, factors)).toBe("longRange");
    expect(rangeIssue(m(97.5), bow, factors)).toBe("outOfRange");
  });
  it("une allonge de 1,5 m atteint la case voisine, pas la suivante", () => {
    const reach = { value: 1.5, units: "m" };
    expect(rangeIssue(m(1.5), reach, factors)).toBeNull();
    expect(rangeIssue(m(3), reach, factors)).toBe("outOfRange");
  });
  it("ne dit rien d'une portée sans valeur (soi, contact, spéciale)", () => {
    expect(rangeIssue(m(30), { value: null, units: "self" }, factors)).toBeNull();
    expect(rangeIssue(m(30), { value: 10, units: "spec" }, factors)).toBeNull();
  });
});

describe("coût gratuit (§16.27)", () => {
  it("un rayon enchaîné ou un rebond ne demande rien, même hors tour ou après un sort à emplacement", () => {
    const budget = { ...freshBudget(), action: 0, slotCast: true };
    expect(checkUse(budget, { cost: "free", usesSpellSlot: true, weaponAttack: false }, { isOwnTurn: false })).toEqual([]);
  });
});

import { standUpCost } from "../module/scripts/core/turn/turn.mjs";

describe("§17.2 : se relever", () => {
  it("coûte la moitié de la vitesse, s'il en reste assez", () => {
    expect(standUpCost({ speed: 30, remaining: 30 })).toEqual({ cost: 15, issue: null });
    expect(standUpCost({ speed: 30, remaining: 15 })).toEqual({ cost: 15, issue: null });
    expect(standUpCost({ speed: 30, remaining: 10 })).toEqual({ cost: 15, issue: "noMovement" });
    expect(standUpCost({ speed: 0, remaining: Infinity }).issue).toBe("noSpeed");
    expect(standUpCost({ speed: 30, remaining: Infinity }).issue).toBe(null);
  });
});

describe("§19.6 : plusieurs réactions par round, une par tour", () => {
  it("trois réactions, mais pas deux dans le même tour de jeu", () => {
    let b = freshBudget({ reactions: 3 });
    const r = { cost: "reaction", weaponAttack: false, usesSpellSlot: false };
    expect(checkUse(b, r, { isOwnTurn: false, turnKey: "c.1.0" })).toEqual([]);
    b = spendUse(b, r, { isOwnTurn: false, attacksPerAction: 1, turnKey: "c.1.0" });
    expect(b.reaction).toBe(2);
    expect(checkUse(b, r, { isOwnTurn: false, turnKey: "c.1.0" })).toEqual(["noReaction"]);
    expect(checkUse(b, r, { isOwnTurn: false, turnKey: "c.1.1" })).toEqual([]);
  });
  it("une seule réaction : la règle ordinaire", () => {
    let b = freshBudget();
    const r = { cost: "reaction", weaponAttack: false, usesSpellSlot: false };
    b = spendUse(b, r, { isOwnTurn: false, attacksPerAction: 1, turnKey: "c.1.0" });
    expect(checkUse(b, r, { isOwnTurn: false, turnKey: "c.1.1" })).toEqual(["noReaction"]);
  });
});

describe("§157 : action limitée de Hâte", () => {
  const hasted = () => ({ ...freshBudget(), limited: 1 });
  const extra = { isOwnTurn: true, attacksPerAction: 2 };
  it("l'action prise, une seule attaque d'arme de plus — même avec Attaque supplémentaire", () => {
    let b = spendUse(hasted(), sword, extra);
    b = spendUse(b, sword, extra);
    expect(b.action).toBe(0);
    expect(checkUse(b, sword, mine)).toEqual([]);
    b = spendUse(b, sword, extra);
    expect(b.limited).toBe(0);
    expect(b.attacks).toEqual({ granted: 1, used: 1 });
    expect(checkUse(b, sword, mine)).toEqual(["noAction"]);
  });
  it("ni sort ni autre action", () => {
    const b = { ...spendUse(hasted(), cantrip, mine) };
    expect(checkUse(b, cantrip, mine)).toEqual(["noAction"]);
  });
  it("Foncer, Se désengager, Se cacher — pas Esquiver", () => {
    const b = { ...hasted(), action: 0 };
    expect(checkUse(b, { ...cantrip, basic: "dash" }, mine)).toEqual([]);
    expect(checkUse(b, { ...cantrip, basic: "hide" }, mine)).toEqual([]);
    expect(checkUse(b, { ...cantrip, basic: "dodge" }, mine)).toEqual(["noAction"]);
    expect(basicAction(b, "dash")).toMatchObject({ limited: 0, dashed: true, action: 0 });
    expect(basicAction(b, "dodge")).toMatchObject({ limited: 1, dodging: true });
  });
  it("B10 : Utiliser un objet non magique", () => {
    const b = { ...hasted(), action: 0 };
    const kit = { ...cantrip, utilize: true };
    expect(checkUse(b, kit, mine)).toEqual([]);
    expect(spendUse(b, kit, mine)).toMatchObject({ limited: 0, action: 0 });
    expect(checkUse({ ...b, limited: 0 }, kit, mine)).toEqual(["noAction"]);
  });
  it("l'action d'abord, la limitée ensuite ; rendue avec une annulation", () => {
    const before = hasted();
    const after = spendUse(before, cantrip, mine);
    expect(after).toMatchObject({ action: 0, limited: 1 });
    const used = spendUse(after, sword, mine);
    expect(refundUse(used, after, used)).toMatchObject({ limited: 1 });
  });
});

describe("§236 : Pas véloce", () => {
  const rage = { cost: "bonus", weaponAttack: false, usesSpellSlot: false, fleetStep: "opens" };
  const step = { cost: "bonus", weaponAttack: false, usesSpellSlot: false, fleetStep: "free" };
  it("une action Bonus ouvre Pas du vent, gratuit une fois", () => {
    const after = spendUse(freshBudget(), rage, mine);
    expect(after.bonus).toBe(0);
    expect(after.fleetStep).toBe(true);
    expect(checkUse(after, step, mine)).toEqual([]);
    const stepped = spendUse(after, step, mine);
    expect(stepped.fleetStep).toBe(false);
    expect(stepped.bonus).toBe(0);
    expect(checkUse(stepped, step, mine)).toEqual(["noBonus"]);
  });
  it("Pas du vent lui-même n'ouvre rien ; sans la règle, rien ne change", () => {
    expect(spendUse(freshBudget(), step, mine).fleetStep).toBeFalsy();
    expect(spendUse(freshBudget(), { ...rage, fleetStep: null }, mine).fleetStep).toBeFalsy();
  });
  it("une utilisation annulée rend le Pas du vent offert, ou le referme", () => {
    const before = spendUse(freshBudget(), rage, mine);
    const after = spendUse(before, step, mine);
    expect(refundUse(after, before, after).fleetStep).toBe(true);
    expect(refundUse(before, freshBudget(), before).fleetStep).toBe(false);
  });
});

import { tooClose } from "../module/scripts/core/movement/range.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

describe("O8h (§351) : portée minimale des armes de siège", () => {
  const factors = { ft: 1, m: 1 / 0.3 };
  it("à 18 m ou moins : trop près ; au-delà : non", () => {
    expect(tooClose({ value: 60, units: "ft" }, { value: 60, units: "ft" }, factors)).toBe(true);
    expect(tooClose({ value: 30, units: "ft" }, { value: 60, units: "ft" }, factors)).toBe(true);
    expect(tooClose({ value: 65, units: "ft" }, { value: 60, units: "ft" }, factors)).toBe(false);
  });
  it("sans portée minimale ou unité inconnue : jamais trop près", () => {
    expect(tooClose({ value: 5, units: "ft" }, null, factors)).toBe(false);
    expect(tooClose({ value: 5, units: "ft" }, { value: 60, units: "league" }, factors)).toBe(false);
  });
  it("validation : minRange", () => {
    expect(validateEntry({ minRange: { value: 60, units: "ft" } })).toEqual([]);
    expect(validateEntry({ minRange: { value: 0, units: "ft" } }).length).toBe(1);
    expect(validateEntry({ minRange: { value: 60 } }).length).toBe(1);
  });
});

describe("§402 : chaque Foncer ajoute la Vitesse", () => {
  it("Repli expéditif (Foncer en action Bonus) puis Foncer avec l'action : trois fois la Vitesse", async () => {
    const { basicAction, movementAllowance, freshBudget, addDash } = await import("../module/scripts/core/turn/turn.mjs");
    const bonusDash = addDash(freshBudget());
    expect(movementAllowance(bonusDash, 30)).toBe(60);
    const both = basicAction(bonusDash, "dash");
    expect(both).toMatchObject({ action: 0, dashed: true, dashes: 2 });
    expect(movementAllowance(both, 30)).toBe(90);
  });
  it("un budget d'avant le compte (drapeau seul) vaut un Foncer", async () => {
    const { movementAllowance, freshBudget } = await import("../module/scripts/core/turn/turn.mjs");
    expect(movementAllowance({ ...freshBudget(), dashed: true }, 30)).toBe(60);
  });
});

describe("sens du passage de tour", () => {
  const at = (round, turn) => ({ round, turn, combatantId: "x" });
  it("tour suivant, round suivant : le combat avance", () => {
    expect(turnWentBack(at(1, 0), at(1, 1))).toBe(false);
    expect(turnWentBack(at(1, 2), at(2, 0))).toBe(false);
  });
  it("tour précédent, round précédent : le combat recule", () => {
    expect(turnWentBack(at(1, 2), at(1, 1))).toBe(true);
    expect(turnWentBack(at(2, 0), at(1, 2))).toBe(true);
  });
  it("lancement du combat, même tour, données absentes : rien n'a reculé", () => {
    expect(turnWentBack({ round: null, turn: null }, at(1, 0))).toBe(false);
    expect(turnWentBack({ round: 0, turn: null }, at(1, 0))).toBe(false);
    expect(turnWentBack(at(1, 1), at(1, 1))).toBe(false);
    expect(turnWentBack(null, at(1, 0))).toBe(false);
    expect(turnWentBack(at(1, 0), null)).toBe(false);
  });
});
