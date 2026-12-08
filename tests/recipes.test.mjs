import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { RECIPES, RECIPES_VERSION, FACTS, FIELD_KINDS, FIRST_FIELD_KINDS, PUBLIC_KEYS, ISSUE_CODES, buildEntry, buildCondition, recipesFor }
  from "../module/scripts/core/content/recipes.mjs";
import { validateEntry, mergeEntries, ENTRY_KEYS } from "../module/scripts/core/content/content.mjs";

// Les faits que l'adaptateur fournit : relus dans sa source (il touche à Foundry, on ne l'importe pas ici).
const factsSource = readFileSync(new URL("../module/scripts/adapter/engine/facts.mjs", import.meta.url), "utf8");
const ADAPTER_FACTS = Array.from(factsSource.matchAll(/^\s+"([a-z]+\.[A-Za-z]+)":/gm), m => m[1]);
const facts = Object.fromEntries(ADAPTER_FACTS.map(k => [k, true]));
const lang = l => JSON.parse(readFileSync(new URL(`../module/lang/${l}.json`, import.meta.url), "utf8"));

describe("recettes : le catalogue", () => {
  it("chaque fait proposé existe dans l'adaptateur", () => {
    expect(ADAPTER_FACTS.length).toBeGreaterThan(30);
    expect(Object.keys(FACTS).filter(k => !ADAPTER_FACTS.includes(k))).toEqual([]);
  });

  it("chaque recette ne produit que des clés connues, avec des champs d'un genre connu", () => {
    for ( const [type, r] of Object.entries(RECIPES) ) {
      expect(r.keys.every(k => ENTRY_KEYS.includes(k)), type).toBe(true);
      for ( const f of r.fields ) expect(FIELD_KINDS, `${type}.${f.key}`).toContain(f.kind);
    }
    expect(PUBLIC_KEYS).toContain("triggers");
  });

  it("l'exemple de chaque recette donne une entrée valide", () => {
    for ( const [type, r] of Object.entries(RECIPES) ) {
      const { entry, errors } = buildEntry([{ type, values: r.example }], { identifier: "essai" });
      expect(errors, type).toEqual([]);
      expect(validateEntry(entry, { facts }), type).toEqual([]);
      expect(Object.keys(entry).every(k => r.keys.includes(k)), type).toBe(true);
    }
  });

  for ( const l of ["fr", "en"] ) {
    it(`${l} : chaque recette, champ, valeur et fait a son libellé`, () => {
      const keys = lang(l);
      const wanted = new Set();
      for ( const [type, r] of Object.entries(RECIPES) ) {
        wanted.add(`DND5ECOMBAT.Recette.${type}.Nom`);
        wanted.add(`DND5ECOMBAT.Recette.${type}.Aide`);
        wanted.add(`DND5ECOMBAT.Recette.Categorie.${r.category}`);
        for ( const f of r.fields ) {
          wanted.add(`DND5ECOMBAT.Recette.Champ.${f.key}`);
          for ( const o of f.options ?? [] ) if ( o ) wanted.add(`DND5ECOMBAT.Recette.Valeur.${o}`);
        }
      }
      for ( const k of Object.keys(FACTS) ) wanted.add(`DND5ECOMBAT.Recette.Fait.${k.replace(".", "_")}`);
      for ( const c of ISSUE_CODES ) wanted.add(`DND5ECOMBAT.Recette.Erreur.${c}`);
      expect(Array.from(wanted).filter(k => !(k in keys))).toEqual([]);
    });
  }
});

describe("recettes : problèmes traduisibles", () => {
  it("chaque code de problème écrit dans recipes.mjs est déclaré dans ISSUE_CODES (donc a son libellé)", () => {
    const src = readFileSync(new URL("../module/scripts/core/content/recipes.mjs", import.meta.url), "utf8");
    const used = Array.from(src.matchAll(/issue\([^,]+,\s*"(\w+)"/g), m => m[1]);
    expect(used.length).toBeGreaterThan(8);
    expect(used.filter(c => !ISSUE_CODES.includes(c))).toEqual([]);
  });
});

describe("recettes : construire une entrée", () => {
  it("Maléfice : dégâts bonus sur la cible marquée", () => {
    const { entry } = buildEntry([{ type: "bonusDamage", values: RECIPES.bonusDamage.example }]);
    expect(entry).toEqual({ triggers: [{
      on: "preDamageRoll",
      if: { all: [{ "activity.isAttack": true }, { "target.hasEffectFrom": "hex" }] },
      do: [{ type: "damage", formula: "1d6", damageType: "necrotic" }]
    }] });
  });

  it("« cet objet seulement » s'appuie sur l'identifiant de la création", () => {
    const { entry } = buildEntry([{ type: "bonusDamage", values: { formula: "1d4", damageType: "fire" } }], { identifier: "lame-ardente" });
    expect(entry.triggers[0].if).toEqual({ "activity.identifier": "lame-ardente" });
    const sans = buildEntry([{ type: "bonusDamage", values: { formula: "1d4", damageType: "fire" } }]);
    expect(sans.errors[0]).toMatch(/identifier/);
    expect(sans.issues[0]).toMatchObject({ recipe: 0, type: "bonusDamage", at: "scope", code: "needsIdentifier" });
  });

  it("plusieurs recettes s'ajoutent ; une recette unique ne vient qu'une fois", () => {
    const { entry, errors } = buildEntry([
      { type: "outcomeStatus", values: { on: "failedSave", status: "prone" } },
      { type: "forcedMove", values: { on: "failedSave", distance: 10 } },
      { type: "teleport", values: { distance: 30 } },
      { type: "teleport", values: { distance: 60 } }
    ]);
    expect(entry.triggers).toHaveLength(2);
    expect(entry.teleport).toEqual({ distance: 30, units: "ft" });
    expect(errors).toEqual(["recipes[3].type: \"teleport\" only once per item"]);
    expect(validateEntry(entry, { facts })).toEqual([]);
  });

  it("un champ requis manquant est dit, la recette est écartée", () => {
    const { entry, errors, issues } = buildEntry([{ type: "outcomeStatus", values: { on: "hit" } }]);
    expect(errors).toEqual(["recipes[0].status: required"]);
    expect(issues).toEqual([{ recipe: 0, type: "outcomeStatus", at: "status", code: "required", data: { field: "status" }, message: "recipes[0].status: required" }]);
    expect(entry).toEqual({});
  });

  it("un champ requis seulement « quand » n'est pas exigé hors de son cas", () => {
    expect(buildEntry([{ type: "attackModifier", values: { mode: "disadvantage", carrier: "effect" } }]).errors).toEqual([]);
  });

  it("une entrée reprise d'un autre objet est gardée, les recettes s'y ajoutent", () => {
    const base = { triggers: [{ on: "isHit", do: [{ type: "use" }] }], aura: { radius: 5, units: "ft" } };
    const { entry } = buildEntry([{ type: "reaction", values: { on: "isDamaged" } }], { base });
    expect(entry.triggers).toHaveLength(2);
    expect(entry.aura).toEqual(base.aura);
    expect(base.triggers).toHaveLength(1);   // la base n'est pas modifiée
  });

  it("les limites d'usage se fusionnent par activité", () => {
    const { entry } = buildEntry([
      { type: "usageLimit", values: { activity: "aaaaaaaaaaaaaaaa" } },
      { type: "usageLimit", values: { activity: "bbbbbbbbbbbbbbbb", oncePerTurn: false, cost: "bonus" } }
    ]);
    expect(entry.usageLimits).toEqual({ aaaaaaaaaaaaaaaa: { oncePerTurn: true }, bbbbbbbbbbbbbbbb: { cost: "bonus" } });
  });

  it("une recette inconnue est refusée", () => {
    expect(buildEntry([{ type: "fireball" }]).issues[0]).toMatchObject({ code: "unknownRecipe", data: { type: "fireball" } });
  });
});

describe("recettes : conditions", () => {
  it("aucune clause : pas de condition ; une : telle quelle ; plusieurs : toutes", () => {
    expect(buildCondition([])).toBe(null);
    expect(buildCondition([{ fact: "target.hasStatus", arg: "prone" }])).toEqual({ "target.hasStatus": "prone" });
    expect(buildCondition([{ fact: "activity.isMelee" }, { fact: "target.wounded", not: true }]))
      .toEqual({ all: [{ "activity.isMelee": true }, { not: { "target.wounded": true } }] });
  });

  it("les arguments sont mis en forme et vérifiés", () => {
    expect(buildCondition([{ fact: "target.within", arg: { distance: "10", units: "ft" } }])).toEqual({ "target.within": { distance: 10, units: "ft" } });
    expect(buildCondition([{ fact: "damage.hasType", arg: "fire" }])).toEqual({ "damage.hasType": ["fire"] });
    const errors = [];
    buildCondition([{ fact: "target.sizeAtMost", arg: "giant" }, { fact: "moon.phase" }], { errors });
    expect(errors).toHaveLength(2);
  });
});

// Lot 6 (2026-11-30): sixteen more recipes, fifteen more facts.
const LOT6 = ["hpCost", "ignoreCover", "turnDamage", "effectEnds", "breaksOn", "effectRestrictions", "saveAdvantage", "saveByCreatureType",
  "targetTypes", "halfOnMiss", "lifesteal", "ignoresResistance", "cures", "noOpportunity", "basicAction", "gmAlert"];

describe("recipes: lot 6", () => {
  it("each new recipe builds a valid entry on top of a base entry, and merges as a layer over shipped content", () => {
    const base = { triggers: [{ on: "isHit", do: [{ type: "use" }] }], aura: { radius: 5, units: "ft" }, usageLimits: { cccccccccccccccc: { oncePerTurn: true } } };
    for ( const type of LOT6 ) {
      const recipe = RECIPES[type];
      expect(recipe, type).toBeTruthy();
      const { entry, errors } = buildEntry([{ type, values: recipe.example }], { identifier: "essai", base });
      expect(errors, type).toEqual([]);
      expect(validateEntry(entry, { facts }), type).toEqual([]);
      expect(entry.aura, type).toEqual(base.aura);
      expect(entry.triggers.length, type).toBeGreaterThanOrEqual(1);
      // As a registered layer over a shipped entry: the merged entry is still valid, and the shipped keys it does not name stay.
      const alone = buildEntry([{ type, values: recipe.example }], { identifier: "essai" }).entry;
      const merged = mergeEntries([{ teleport: { distance: 30, units: "ft" }, effectEnds: { bbbbbbbbbbbbbbbb: "bearerTurnEnd" } }, alone]);
      expect(validateEntry(merged, { facts }), type).toEqual([]);
      expect(merged.teleport, type).toEqual({ distance: 30, units: "ft" });
    }
  });

  it("the entries built are the ones the engine reads", () => {
    const build = (type, values) => buildEntry([{ type, values }], { identifier: "essai" }).entry;
    expect(build("hpCost", { formula: " 1d4 ", damageType: "necrotic", irreducible: true, activity: "aaaaaaaaaaaaaaaa" }))
      .toEqual({ hpCost: { formula: "1d4", damageType: "necrotic", irreducible: true, activities: ["aaaaaaaaaaaaaaaa"] } });
    expect(build("hpCost", { formula: "2" })).toEqual({ hpCost: { formula: "2" } });
    expect(build("ignoreCover", {})).toEqual({ attackIgnoresCover: true });
    expect(build("ignoreCover", { roll: "attackRoll", cover: "halfOnly" })).toEqual({ attackIgnoresCover: "half" });
    expect(build("ignoreCover", { roll: "savingThrow", cover: "halfOnly" })).toEqual({ saveIgnoresCover: true });
    expect(build("turnDamage", { on: "endOfTurn", formula: "2d4", damageType: "acid" }))
      .toEqual({ triggers: [{ on: ["endOfTurn"], via: "effect", do: [{ type: "damage", to: "bearer", formula: "2d4", damageType: "acid" }] }] });
    expect(build("breaksOn", { breaks: ["breakDamage"] })).toEqual({ breaksOn: ["damage"] });
    expect(build("effectRestrictions", { restrictions: ["noReactions", "noTeleport", "nope"] })).toEqual({ noReactions: true, noTeleport: true });
    expect(build("saveAdvantage", { statuses: ["charmed"], magic: true })).toEqual({ saveAdvantage: ["charmed", "magic"] });
    expect(build("saveByCreatureType", { creatureTypes: ["plant"], saveMode: "autoFail" })).toEqual({ saveAutoFail: { types: ["plant"] } });
    expect(build("saveByCreatureType", { creatureTypes: ["construct"], saveMode: "autoSuccess" })).toEqual({ saveAutoSuccess: { types: ["construct"] } });
    expect(build("lifesteal", {})).toEqual({ lifesteal: { fraction: 1 } });
    expect(build("ignoresResistance", { damageTypes: ["fire", "cold"], activity: "aaaaaaaaaaaaaaaa" }))
      .toEqual({ ignoresResistance: { types: ["fire", "cold"], from: ["aaaaaaaaaaaaaaaa"] } });
    expect(build("cures", { statuses: ["poisoned"] })).toEqual({ cures: ["poisoned"] });
    expect(build("noOpportunity", { situation: "always" })).toEqual({ noOpportunity: "always" });
  });

  it("recipes that add to the same map or list are merged; two that set the same plain key conflict", () => {
    const { entry, issues } = buildEntry([
      { type: "effectEnds", values: { effect: "aaaaaaaaaaaaaaaa", endsAt: "casterTurnEnd" } },
      { type: "effectEnds", values: { effect: "bbbbbbbbbbbbbbbb", endsAt: "bearerTurnStart" } },
      { type: "basicAction", values: { activity: "cccccccccccccccc", basic: "dash" } },
      { type: "basicAction", values: { activity: "dddddddddddddddd", basic: "dodge" } },
      { type: "gmAlert", values: { text: "First." } },
      { type: "gmAlert", values: { text: "Second.", activity: "cccccccccccccccc" } },
      { type: "saveByCreatureType", values: { creatureTypes: ["undead"] } },
      { type: "saveByCreatureType", values: { creatureTypes: ["fiend"], saveMode: "autoFail" } },
      { type: "saveByCreatureType", values: { creatureTypes: ["plant"] } }
    ]);
    expect(entry.effectEnds).toEqual({ aaaaaaaaaaaaaaaa: "casterTurnEnd", bbbbbbbbbbbbbbbb: "bearerTurnStart" });
    expect(entry.basicActions).toEqual({ cccccccccccccccc: "dash", dddddddddddddddd: "dodge" });
    expect(entry.gmAlert).toEqual([{ text: "First." }, { text: "Second.", activities: ["cccccccccccccccc"] }]);
    expect(entry.saveDisadvantageFor).toEqual(["undead"]);
    expect(entry.saveAutoFail).toEqual({ types: ["fiend"] });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ recipe: 8, type: "saveByCreatureType", code: "conflict", data: { key: "saveDisadvantageFor" } });
    expect(validateEntry(entry, { facts })).toEqual([]);
  });

  it("a recipe overrides the plain key of a base entry without a conflict", () => {
    const { entry, issues } = buildEntry([{ type: "halfOnMiss" }, { type: "noOpportunity", values: { situation: "always" } }], { base: { noOpportunity: "flying" } });
    expect(issues).toEqual([]);
    expect(entry).toEqual({ noOpportunity: "always", halfOnMiss: true });
  });

  it("values a recipe cannot build from are told, not built", () => {
    expect(buildEntry([{ type: "saveAdvantage", values: {} }])).toMatchObject({ entry: {}, issues: [{ at: "statuses", code: "atLeastOne" }] });
    for ( const percent of [0, 150, "x"] ) {
      expect(buildEntry([{ type: "lifesteal", values: { percent } }]), String(percent)).toMatchObject({ entry: {}, issues: [{ at: "percent", code: "expectPercent" }] });
    }
    expect(buildEntry([{ type: "targetTypes", values: { creatureTypes: [] } }]).issues[0]).toMatchObject({ at: "creatureTypes", code: "required" });
    expect(buildEntry([{ type: "gmAlert", values: {} }]).issues[0]).toMatchObject({ at: "text", code: "required" });
  });

  it("the new facts are built like the others", () => {
    expect(buildCondition([{ fact: "target.allied", not: true }, { fact: "combat.firstRound" }, { fact: "target.immuneTo", arg: "charmed" },
      { fact: "source.hasFeature", arg: "moon-mark" }, { fact: "spell.castLevelAtLeast", arg: "3" }]))
      .toEqual({ all: [{ not: { "target.allied": true } }, { "combat.firstRound": true }, { "target.immuneTo": "charmed" },
        { "source.hasFeature": "moon-mark" }, { "spell.castLevelAtLeast": 3 }] });
    const { entry, errors } = buildEntry([{ type: "bonusDamage", values: { formula: "1d6", damageType: "radiant", scope: "all",
      condition: [{ fact: "target.inDarkness" }, { fact: "target.hasNotActed" }, { fact: "source.inBrightLight", not: true }] } }]);
    expect(errors).toEqual([]);
    expect(validateEntry(entry, { facts })).toEqual([]);
  });
});

/**
 * A creation stores `{ type, values }` and the catalogue version it was made with (`recipesVersion`). Adding recipes must leave
 * every stored creation as it was: the version does not move, the fifteen first recipes keep their fields, and the entries they
 * build are the ones frozen here on 2026-11-30.
 */
describe("recipes: creations stored before lot 6 stay valid", () => {
  const V1_FIELDS = {
    bonusDamage: ["formula", "damageType", "scope", "oncePerTurn", "condition"],
    attackModifier: ["mode", "carrier", "scope", "condition"],
    outcomeStatus: ["on", "status", "condition"],
    forcedMove: ["on", "mode", "distance", "units", "condition"],
    repeatSave: ["moments"],
    endsOnDamage: [],
    lastingZone: ["moments", "activity"],
    reaction: ["on", "activity", "target", "condition"],
    retaliation: ["formula", "damageType", "carrier", "meleeOnly", "condition"],
    aura: ["radius", "units", "affects", "includeSelf", "effect", "whileActive"],
    hitThenSave: ["save"],
    teleport: ["distance", "units", "activity"],
    summon: ["initiative", "endsAtZero"],
    usageLimit: ["activity", "oncePerTurn", "cost"],
    effectsExpire: ["rest"]
  };
  const STORED = [
    { type: "bonusDamage", values: { formula: "1d6", damageType: "cold", scope: "own", oncePerTurn: true, condition: [{ fact: "target.bloodied" }] } },
    { type: "outcomeStatus", values: { on: "failedSave", status: "prone", condition: [{ fact: "target.sizeAtMost", arg: "lg" }] } },
    { type: "forcedMove", values: { on: "failedSave", mode: "push", distance: 10, units: "ft" } },
    { type: "repeatSave", values: { moments: ["endOfTurn"] } },
    { type: "usageLimit", values: { activity: "aaaaaaaaaaaaaaaa", oncePerTurn: true, cost: "bonus" } },
    { type: "aura", values: { radius: 10, units: "ft", affects: "ally", includeSelf: true } },
    { type: "effectsExpire", values: { rest: "shortRest" } }
  ];
  const FROZEN = {
    triggers: [
      { on: "preDamageRoll", if: { all: [{ "activity.identifier": "glacial-wave" }, { "target.bloodied": true }] }, oncePerTurn: true,
        do: [{ type: "damage", formula: "1d6", damageType: "cold" }] },
      { on: "failedSave", if: { "target.sizeAtMost": "lg" }, do: [{ type: "status", status: "prone" }] },
      { on: "failedSave", do: [{ type: "move", mode: "push", distance: 10, units: "ft" }] },
      { on: ["endOfTurn"], via: "effect", do: [{ type: "resave" }] }
    ],
    usageLimits: { aaaaaaaaaaaaaaaa: { oncePerTurn: true, cost: "bonus" } },
    aura: { radius: 10, units: "ft", affects: "ally", includeSelf: true },
    effectsExpire: "shortRest"
  };

  it("the catalogue version has not moved, and the first recipes keep their fields", () => {
    expect(RECIPES_VERSION).toBe(1);
    for ( const [type, fields] of Object.entries(V1_FIELDS) ) expect(RECIPES[type]?.fields.map(f => f.key), type).toEqual(fields);
  });

  it("a stored creation builds the same entry as before", () => {
    const { entry, issues } = buildEntry(STORED, { identifier: "glacial-wave" });
    expect(issues).toEqual([]);
    expect(entry).toEqual(FROZEN);
    expect(validateEntry(entry, { facts })).toEqual([]);
  });

  it("no fact was taken away from conditions", () => {
    const V1_FACTS = ["activity.isAttack", "activity.isMelee", "activity.isSpell", "activity.isWeapon", "activity.type", "activity.dealsType",
      "source.hasStatus", "source.hasEffect", "source.creatureType", "source.seesTarget", "source.allyNearTarget", "source.onOwnTurn",
      "source.classLevelAtLeast", "target.hasStatus", "target.hasEffect", "target.hasEffectFrom", "target.creatureType", "target.sizeAtMost",
      "target.within", "target.seesSource", "target.wounded", "target.bloodied", "target.hasTempHp", "target.hpAtMost", "damage.hasType"];
    expect(V1_FACTS.filter(k => !(k in FACTS))).toEqual([]);
  });
});

describe("recipes: what an older workshop reads (`list`) and the whole catalogue (`all`)", () => {
  // The first published catalogue (DAS · Core 0.297.1 and before): its eleven field kinds, its fifteen recipes.
  const FIRST_KINDS = ["formula", "number", "boolean", "choice", "multi", "damageType", "status", "units", "activity", "effect", "condition"];
  const FIRST_RECIPES = ["bonusDamage", "attackModifier", "outcomeStatus", "forcedMove", "repeatSave", "endsOnDamage", "lastingZone", "reaction",
    "retaliation", "aura", "hitThenSave", "teleport", "summon", "usageLimit", "effectsExpire"];

  it("the first field kinds never change: an older tool was written against exactly these", () => {
    expect([...FIRST_FIELD_KINDS]).toEqual(FIRST_KINDS);
    expect(FIRST_KINDS.every(k => FIELD_KINDS.includes(k))).toBe(true);
  });

  it("`list` holds every recipe drawable with the first kinds, and only those", () => {
    const list = recipesFor(FIRST_FIELD_KINDS);
    for ( const [type, recipe] of Object.entries(RECIPES) ) {
      const drawable = recipe.fields.every(f => FIRST_KINDS.includes(f.kind));
      expect(type in list, type).toBe(drawable);
    }
    expect(FIRST_RECIPES.filter(type => !(type in list))).toEqual([]);
    // The recipes a plain text box would break are left out of it.
    for ( const type of ["saveAdvantage", "saveByCreatureType", "targetTypes", "ignoresResistance", "cures", "gmAlert"] ) {
      if ( type in RECIPES ) expect(type in list, type).toBe(false);
    }
    expect(Object.isFrozen(list)).toBe(true);
  });

  it("every kind: the whole catalogue; no kind: only the recipes without a field; the recipes themselves are the same objects", () => {
    expect(Object.keys(recipesFor(FIELD_KINDS))).toEqual(Object.keys(RECIPES));
    const bare = Object.keys(RECIPES).filter(type => !RECIPES[type].fields.length);
    expect(Object.keys(recipesFor([]))).toEqual(bare);
    expect(Object.keys(recipesFor(undefined))).toEqual(bare);
    expect(recipesFor(FIRST_FIELD_KINDS).bonusDamage).toBe(RECIPES.bonusDamage);
  });

  it("the api publishes both: `list` for older tools, `all` and `listFor` for the others (runtime/content/content.mjs)", () => {
    const src = readFileSync(new URL("../module/scripts/runtime/content/content.mjs", import.meta.url), "utf8");
    expect(src).toMatch(/all: RECIPES,/);
    expect(src).toMatch(/list: recipesFor\(FIRST_FIELD_KINDS\),/);
    expect(src).toMatch(/listFor: recipesFor,/);
  });
});
