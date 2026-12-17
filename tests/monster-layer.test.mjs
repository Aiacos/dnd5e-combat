import { describe, expect, it } from "vitest";
import { monsterTextLayer } from "../module/scripts/core/monsters/monster-layer.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { monsterEffectDurations } from "../module/scripts/core/monsters/monster-text.mjs";

// §460 : la couche texte des capacités de PNJ, sortie de l'adaptateur pour que l'ATLAS calcule ce que joue le moteur. Exemples synthétiques.
describe("§460 : monsterTextLayer", () => {
  it("rien sans texte, ni pour un texte qui ne dit rien", () => {
    expect(monsterTextLayer({ html: "" })).toBeNull();
    expect(monsterTextLayer({ html: "<p>The creature hums a tune.</p>" })).toBeNull();
  });
  it("une poussée sur une sauvegarde ratée (K8)", () => {
    const layer = monsterTextLayer({ html: "<p>Strength Saving Throw: DC 15. Failure: 10 damage, and the target is pushed up to 15 feet straight away from the beast.</p>",
      activities: [{ id: "aaaaaaaaaaaaaaaa", type: "save" }] });
    expect(layer.triggers).toEqual([{ on: "failedSave", do: [{ type: "move", mode: "push", distance: 15, units: "ft", upTo: true }] }]);
  });
  it("un drain qui rend les PV au drainer", () => {
    const layer = monsterTextLayer({ html: "<p>The target's Hit Point maximum decreases by an amount equal to the Necrotic damage taken, and the beast regains Hit Points equal to that amount.</p>",
      activities: [{ id: "aaaaaaaaaaaaaaaa", type: "attack" }] });
    expect(layer.drain).toBe(true);
  });
  // Vu en jeu : deux monstres portent la même Disparition (même identifiant, mêmes ids) ; déclarée par identifiant, la fin « après
  // un jet d'attaque » du Feu follet faisait aussi tomber l'Invisible de l'autre, dont le texte ne la prévoit pas. Exemples
  // synthétiques, de même tournure.
  it("un effet qui cesse après un jet d'attaque : lu dans le texte, pas dans l'identifiant", () => {
    const effects = [{ id: "cccccccccccccccc", statuses: ["invisible"] }];
    const activities = [{ id: "dddddddddddddddd", type: "utility", effects: ["cccccccccccccccc"] }];
    const untilAttack = "<p>The beast has the &Reference[Invisible] condition until its Concentration ends on this effect, "
      + "which ends early immediately after the beast makes an attack roll or uses Drain.</p>";
    const atWill = "<p>The beast gives itself the &Reference[Invisible] condition or ends that condition on itself.</p>";
    expect(monsterTextLayer({ html: untilAttack, identifier: "vanish", activities, effects }).breaksOn).toEqual(["attack"]);
    expect(monsterTextLayer({ html: atWill, identifier: "vanish", activities, effects })?.breaksOn).toBeUndefined();
    // Sans effet à faire tomber : rien à déclarer.
    expect(monsterTextLayer({ html: untilAttack, identifier: "vanish", activities: [], effects: [] })?.breaksOn).toBeUndefined();
  });
  it("la brique Avaler écarte les dégâts récurrents lus dans le texte", () => {
    const html = "<p>The target takes [[/damage 10 activity=bbbbbbbbbbbbbbbb]] Acid damage at the start of each of its turns.</p>";
    const acts = [{ id: "bbbbbbbbbbbbbbbb", type: "damage" }];
    expect(monsterTextLayer({ html, activities: acts })?.triggers?.length ?? 0).toBeGreaterThan(0);
    expect(monsterTextLayer({ html, activities: acts, swallow: true })?.triggers).toBeUndefined();
  });
  it("the swallow brick keeps the engulfed creature's repeated save to itself (no second save at the end of the turn)", () => {
    const html = "<p>While engulfed, a creature has the &Reference[Restrained apply=long] condition, and repeats the save at the end of each of its turns.</p>";
    const resaves = layer => (layer?.triggers ?? []).filter(t => (t.on === "endOfTurn") && t.do.some(d => d.type === "resave"));
    expect(resaves(monsterTextLayer({ html })).length).toBe(1);
    expect(resaves(monsterTextLayer({ html, swallow: true })).length).toBe(0);
  });
});

describe("§484 : sensibilité à la lumière — les tests de caractéristique aussi", () => {
  const SUN = "<p>While in sunlight, the drider has Disadvantage on ability checks and attack rolls.</p>";
  it("au soleil : Désavantage aux jets d'attaque (déclencheur) et aux tests (rollDisadvantage)", () => {
    expect(monsterTextLayer({ html: SUN })).toEqual({
      triggers: [{ on: "preAttackRoll", if: { "source.inSunlight": true }, do: [{ type: "disadvantage" }] }],
      rollDisadvantage: { on: ["check"], if: { "self.inSunlight": true } }
    });
  });
  it("en lumière vive : le fait de lumière vive", () => {
    const html = "<p>While in Bright Light, the beast has Disadvantage on ability checks and attack rolls.</p>";
    const layer = monsterTextLayer({ html });
    expect(layer.rollDisadvantage).toEqual({ on: ["check"], if: { "self.inBrightLight": true } });
  });
  it("une phrase qui ne nomme que les jets d'attaque : pas de Désavantage aux tests", () => {
    const layer = monsterTextLayer({ html: "<p>While in Bright Light, the cloaker has Disadvantage on attack rolls.</p>" });
    expect(layer.triggers).toHaveLength(1);
    expect(layer.rollDisadvantage).toBeUndefined();
  });
  it("l'entrée lue passe le validateur", () => {
    const facts = { "source.inSunlight": () => true, "self.inSunlight": () => true };
    expect(validateEntry(monsterTextLayer({ html: SUN }), { facts })).toEqual([]);
  });
});

describe("Bloodied Frenzy: while Bloodied, Advantage on saving throws too", () => {
  const FRENZY = "<p>While Bloodied, the berserker has Advantage on attack rolls and saving throws.</p>";
  it("attack rolls (trigger) and saving throws (rollAdvantage)", () => {
    expect(monsterTextLayer({ html: FRENZY })).toEqual({
      triggers: [{ on: "preAttackRoll", if: { "source.hasStatus": "bloodied" }, do: [{ type: "advantage" }] }],
      rollAdvantage: { on: ["save"], if: { "self.hasStatus": "bloodied" } }
    });
  });
  it("a sentence naming only attack rolls: no Advantage on saving throws", () => {
    const layer = monsterTextLayer({ html: "<p>While Bloodied, the brute has Advantage on attack rolls.</p>" });
    expect(layer.triggers).toHaveLength(1);
    expect(layer.rollAdvantage).toBeUndefined();
  });
  it("the read entry passes the validator; a wrong shape is refused", () => {
    const facts = { "source.hasStatus": () => true, "self.hasStatus": () => true };
    expect(validateEntry(monsterTextLayer({ html: FRENZY }), { facts })).toEqual([]);
    expect(validateEntry({ rollAdvantage: { on: ["attack"] } }, { facts })).toHaveLength(1);
    expect(validateEntry({ rollAdvantage: { on: ["save"], if: { "self.nope": true } } }, { facts })).toHaveLength(1);
  });
});

// Exemples synthétiques, réduits aux tournures lues (aucun texte de livre).
describe("§334 : la durée en tours d'un effet sans état, dite de la cible", () => {
  const data = { activities: [{ type: "save", effects: ["aaaaaaaaaaaaaaaa"] }],
    effects: [{ id: "aaaaaaaaaaaaaaaa", statuses: [] }] };
  it("« the target's Speed is halved until the end of its next turn » : la fin du tour du porteur", () => {
    const html = "<p>Failure: 10 Fire damage, and the target's Speed is halved until the end of its next turn.</p>";
    expect(monsterEffectDurations(html, data)).toEqual({ effectEnds: { aaaaaaaaaaaaaaaa: "bearerTurnEnd" } });
  });
  it("la phrase qui parle de la créature (« can't take this action again ») ne change pas la durée lue", () => {
    const html = "<p>Failure: 10 Fire damage, and the target's Speed is halved until the end of its next turn. "
      + "Failure or Success: The beast can't take this action again until the start of its next turn.</p>";
    expect(monsterEffectDurations(html, data)).toEqual({ effectEnds: { aaaaaaaaaaaaaaaa: "bearerTurnEnd" } });
    const alone = "<p>Failure or Success: The beast can't take this action again until the start of its next turn.</p>";
    expect(monsterEffectDurations(alone, data)).toEqual({});
  });
  it("« This effect lasts until the end of its next turn », dans une phrase à part", () => {
    const html = "<p>Failure: The target's Speed is halved. This effect lasts until the end of its next turn.</p>";
    expect(monsterEffectDurations(html, data)).toEqual({ effectEnds: { aaaaaaaaaaaaaaaa: "bearerTurnEnd" } });
  });
  it("« the target's next turn » est le tour du porteur ; « the beast's next turn », celui de la créature", () => {
    const own = "<p>Failure: The target's Speed is 0 until the end of the target's next turn.</p>";
    expect(monsterEffectDurations(own, data)).toEqual({ effectEnds: { aaaaaaaaaaaaaaaa: "bearerTurnEnd" } });
    const user = "<p>Hit: 5 damage, and the target can't climb until the start of the beast's next turn.</p>";
    expect(monsterEffectDurations(user, data)).toEqual({ effectEnds: { aaaaaaaaaaaaaaaa: "casterTurnStart" } });
  });
  it("deux effets sans état : on ne devine pas lequel", () => {
    const two = { activities: [{ type: "save", effects: ["aaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbb"] }],
      effects: [{ id: "aaaaaaaaaaaaaaaa", statuses: [] }, { id: "bbbbbbbbbbbbbbbb", statuses: [] }] };
    const html = "<p>Failure: The target's Speed is halved until the end of its next turn.</p>";
    expect(monsterEffectDurations(html, two)).toEqual({});
  });
  it("deux phrases, deux durées différentes : rien n'est lu pour l'effet sans état", () => {
    const html = "<p>The beast has Advantage on attack rolls against the target until the start of the beast's next turn. "
      + "The target has Disadvantage on attack rolls until the end of its next turn.</p>";
    expect(monsterEffectDurations(html, data)).toEqual({});
  });
  it("un état nommé garde sa lecture (l'effet qui porte l'état)", () => {
    const named = { activities: [{ type: "save", effects: ["cccccccccccccccc"] }],
      effects: [{ id: "cccccccccccccccc", statuses: ["prone"] }] };
    const html = "<p>Failure: The target has the Prone condition until the end of the target's next turn.</p>";
    expect(monsterEffectDurations(html, named)).toEqual({ effectEnds: { cccccccccccccccc: "bearerTurnEnd" } });
  });
});


// #347: "If the target has the Poisoned condition, it has the Paralyzed condition…" (Rotting Claw of the Undead Spirit). The first clause is
// the sentence's condition, not its effect: no Poisoned is applied, and the item's own effect only lands on an already Poisoned target.
// Synthetic examples of the same shape.
describe("#347: a condition the target must already have", () => {
  const facts = { "target.hasStatus": () => true };
  const html = "<p><em>Melee Attack Roll:</em> +5, reach 5 ft. <em>Hit:</em> 7 Slashing damage. If the target has the "
    + "&amp;Reference[poisoned apply=false] condition, it has the &amp;Reference[paralyzed apply=false] condition until the end of its next turn.</p>";
  it("the item's own effect is gated on the condition, and the condition itself is never applied", () => {
    const layer = monsterTextLayer({ html, activities: [{ id: "aaaaaaaaaaaaaaaa", type: "attack", effects: ["cccccccccccccccc"] }],
      effects: [{ id: "cccccccccccccccc", statuses: ["paralyzed"] }] });
    expect(layer.effectsIf).toEqual({ "target.hasStatus": "poisoned" });
    expect((layer.triggers ?? []).filter(t => t.do?.some(d => d.type === "status"))).toEqual([]);
    expect(layer.effectEnds?.["status:poisoned"]).toBeUndefined();
    expect(validateEntry(layer, { facts })).toEqual([]);
  });
  it("with no effect in the data, the missing status is applied under the same condition", () => {
    const layer = monsterTextLayer({ html, activities: [{ id: "aaaaaaaaaaaaaaaa", type: "attack" }] });
    expect(layer.triggers).toEqual([{ on: "hit", if: { "target.hasStatus": "poisoned" }, do: [{ type: "status", status: "paralyzed" }] }]);
    expect(layer.effectEnds).toEqual({ "status:paralyzed": "bearerTurnEnd" });
    expect(layer.effectsIf).toBeUndefined();
    expect(validateEntry(layer, { facts })).toEqual([]);
  });
});

// #349: "First Failure: Restrained, repeats the save at the end of its next turn… Second Failure: Petrified instead of the Restrained
// condition." When the data puts both conditions' effects on the one save activity (Gorgon's Petrifying Breath), dnd5e applied both at
// the first failure. The second stage's effect is left out (the tally applies it), and "instead of" replaces the first condition.
// Synthetic examples of the same shapes.
describe("#349: a second failure's condition is not applied at the first failure", () => {
  const html = "<p>Constitution Saving Throw: DC 13, each creature in a 30-foot Cone. First Failure: The target has the "
    + "&amp;Reference[Restrained apply=false] condition and repeats the save at the end of its next turn if it is still Restrained, ending "
    + "the effect on itself on a success. Second Failure: The target has the &amp;Reference[Petrified apply=false] condition instead of "
    + "the Restrained condition.</p>";
  const effects = [{ id: "rrrrrrrrrrrrrrrr", statuses: ["restrained"] }, { id: "pppppppppppppppp", statuses: ["petrified"] }];
  it("one save activity with both effects: the Petrified effect is dropped, the tally replaces Restrained", () => {
    const layer = monsterTextLayer({ html, effects, activities: [{ id: "aaaaaaaaaaaaaaaa", type: "save", effects: ["rrrrrrrrrrrrrrrr", "pppppppppppppppp"] }] });
    expect(layer.dropsEffects).toEqual(["pppppppppppppppp"]);
    expect(layer.triggers).toEqual([{ on: "endOfTurn", via: "effect", do: [{ type: "resave",
      tally: { successes: 1, failures: 1, status: "petrified", replaces: "restrained" } }] }]);
    expect(validateEntry(layer)).toEqual([]);
  });
  it("the second stage on its own activity (Basilisk, Medusa, Cockatrice shape): nothing dropped", () => {
    const layer = monsterTextLayer({ html, effects, activities: [{ id: "aaaaaaaaaaaaaaaa", type: "save", effects: ["rrrrrrrrrrrrrrrr"] },
      { id: "bbbbbbbbbbbbbbbb", type: "save", effects: ["pppppppppppppppp"] }] });
    expect(layer.dropsEffects).toBeUndefined();
    expect(layer.triggers[0].do[0].tally).toEqual({ successes: 1, failures: 1, status: "petrified", replaces: "restrained" });
  });
  it("without \"instead of\" the first condition stays (Paralyzing Breath shape)", () => {
    const breath = "<p>Constitution Saving Throw: DC 18, each creature in a 15-foot Cone. First Failure: The target has the "
      + "&amp;Reference[Incapacitated apply=false] condition until the end of its next turn, when it repeats the save. Second Failure: The "
      + "target has the &amp;Reference[Paralyzed apply=false] condition, and it repeats the save at the end of each of its turns, ending the "
      + "effect on itself on a success. After 1 minute, it succeeds automatically.</p>";
    const layer = monsterTextLayer({ html: breath, effects: [{ id: "iiiiiiiiiiiiiiii", statuses: ["incapacitated"] }, { id: "qqqqqqqqqqqqqqqq", statuses: ["paralyzed"] }],
      activities: [{ id: "aaaaaaaaaaaaaaaa", type: "save", effects: ["iiiiiiiiiiiiiiii", "qqqqqqqqqqqqqqqq"] }] });
    expect(layer.dropsEffects).toEqual(["qqqqqqqqqqqqqqqq"]);
    // The second stage is an effect of its own: placed by the counted save, and it repeats the save itself (no tally).
    expect(layer.triggers).toEqual([
      { on: "endOfTurn", via: "effect", fromEffect: "iiiiiiiiiiiiiiii", do: [{ type: "resave", tally: { successes: 1, failures: 1, status: "paralyzed", effect: "qqqqqqqqqqqqqqqq" } }] },
      { on: "endOfTurn", via: "effect", fromEffect: "qqqqqqqqqqqqqqqq", do: [{ type: "resave" }] }
    ]);
    // The first stage is not given a length in turns: its counted save ends it.
    expect(layer.effectEnds).toBeUndefined();
    expect(layer.actionEnds).toBeUndefined();
    expect(validateEntry(layer)).toEqual([]);
  });
});

// Two stages with an effect each, the second ending on damage or an action from a neighbour (Brass Dragon shape, synthetic wording).
describe("two-stage breath: the second stage is an effect of its own", () => {
  const html = "<p>Constitution Saving Throw: DC 14, each creature in a 20-foot Cone. Failure: The target has the &amp;Reference[Incapacitated apply=false] "
    + "condition until the end of its next turn, at which point it repeats the save. Second Failure: The target has the &amp;Reference[Unconscious apply=false] "
    + "condition for 5 minutes. This effect ends for the target if it takes damage or a creature within 5 feet of it takes an action to wake it.</p>";
  const effects = [{ id: "iiiiiiiiiiiiiiii", statuses: ["incapacitated"] }, { id: "uuuuuuuuuuuuuuuu", statuses: ["unconscious"] }];
  const activities = [{ id: "aaaaaaaaaaaaaaaa", type: "save", effects: ["iiiiiiiiiiiiiiii"] }, { id: "bbbbbbbbbbbbbbbb", type: "save", effects: ["uuuuuuuuuuuuuuuu"] }];
  it("tally places the second effect; damage ends the second stage only; a neighbour may wake it", () => {
    const layer = monsterTextLayer({ html, effects, activities });
    expect(layer.triggers).toEqual([
      { on: "endOfTurn", via: "effect", fromEffect: "iiiiiiiiiiiiiiii", do: [{ type: "resave", tally: { successes: 1, failures: 1, status: "unconscious", effect: "uuuuuuuuuuuuuuuu" } }] },
      { on: "isDamaged", via: "effect", fromEffect: "uuuuuuuuuuuuuuuu", do: [{ type: "remove" }] }
    ]);
    expect(layer.actionEnds).toEqual({ uuuuuuuuuuuuuuuu: { by: "other", verb: "wake" } });
    expect(layer.effectEnds).toBeUndefined();
    expect(layer.dropsEffects).toBeUndefined();
    expect(validateEntry(layer)).toEqual([]);
  });
  it("without an effect for the second condition in the item: the condition is added to the first effect, as before", () => {
    const layer = monsterTextLayer({ html, effects: [effects[0]], activities: [activities[0]] });
    expect(layer.triggers[0].do[0].tally).toEqual({ successes: 1, failures: 1, status: "unconscious" });
    expect(layer.triggers[0].fromEffect).toBeUndefined();
    expect(layer.actionEnds).toBeUndefined();
  });
  it("\"instead of\" keeps the in-place reading even when the item has an effect for the second condition", () => {
    const text = html.replace("Unconscious apply=false] condition for 5 minutes", "Unconscious apply=false] condition instead of the Incapacitated condition");
    const layer = monsterTextLayer({ html: text, effects, activities });
    expect(layer.triggers[0].do[0].tally).toEqual({ successes: 1, failures: 1, status: "unconscious", replaces: "incapacitated" });
    expect(layer.actionEnds).toBeUndefined();
  });
  it("the tally's effect id is validated", () => {
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave", tally: { successes: 1, failures: 1, status: "unconscious", effect: "short" } }] }] })).not.toEqual([]);
    expect(validateEntry({ triggers: [{ on: "endOfTurn", via: "effect", do: [{ type: "resave", tally: { successes: 1, failures: 1, effect: "uuuuuuuuuuuuuuuu" } }] }] })).not.toEqual([]);
  });
});
