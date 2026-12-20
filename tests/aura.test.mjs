import { describe, it, expect } from "vitest";
import { auraRecipients, wantedAuraEffects, planAuraChanges, bearerGetsCopy } from "../module/scripts/core/areas/aura.mjs";
import { AURAS } from "../module/scripts/content/auras.mjs";
import { validateEntry } from "../module/scripts/core/content/content.mjs";

const paladin = over => ({
  token: "T.pal", key: "aura-of-protection", disposition: 1, inactive: false,
  radius: 10, affects: "ally", includeSelf: false, value: 3, ...over
});
const at = (token, distance, disposition = 1) => ({ token, distance, disposition });

describe("qui reçoit l'aura", () => {
  const around = [at("T.pal", 0), at("T.mage", 5), at("T.roublard", 10), at("T.loin", 15), at("T.zombi", 5, -1)];

  it("les alliés à 10 ft ou moins, pas les ennemis, pas ceux qui sont trop loin", () => {
    expect(auraRecipients(paladin(), around)).toEqual(["T.mage", "T.roublard"]);
  });
  it("le porteur seulement si l'aura le prévoit (il a déjà l'effet d'origine)", () => {
    expect(auraRecipients(paladin({ includeSelf: true }), around)).toContain("T.pal");
    expect(auraRecipients(paladin(), around)).not.toContain("T.pal");
  });
  it("une aura éteinte ne touche personne", () => {
    expect(auraRecipients(paladin({ inactive: true }), around)).toEqual([]);
  });
  it("une aura hostile vise l'autre camp", () => {
    expect(auraRecipients(paladin({ affects: "enemy" }), around)).toEqual(["T.zombi"]);
  });
  it("une aura sans camp touche tout le monde à portée", () => {
    expect(auraRecipients(paladin({ affects: "any" }), around)).toEqual(["T.mage", "T.roublard", "T.zombi"]);
  });
});

describe("an aura carried by a summon (#359)", () => {
  // A Hostile summoned cannon of a Friendly summoner: the Guerrier (Friendly) and the Zombi (Hostile) both 5 feet from it.
  const cannon = over => paladin({ token: "T.cannon", disposition: -1, radius: 5, ...over });
  const around = [at("T.cannon", 0, -1), at("T.artificer", 5), at("T.fighter", 5), at("T.zombie", 5, -1)];

  it("judges allies from the summoner's side, not the summoned token's", () => {
    expect(auraRecipients(cannon({ side: { disposition: 1 } }), around)).toEqual(["T.artificer", "T.fighter"]);
  });
  it("judges enemies from the summoner's side too", () => {
    expect(auraRecipients(cannon({ side: { disposition: 1 }, affects: "enemy" }), around)).toEqual(["T.zombie"]);
  });
  it("a carrier that is not a summon keeps its own side", () => {
    expect(auraRecipients(cannon(), around)).toEqual(["T.zombie"]);
  });
  it("the summoner's faction relation wins over dispositions, as for any aura", () => {
    const sided = [at("T.cannon", 0, -1), { ...at("T.ally", 5, -1), faction: "f1" }];
    expect(auraRecipients(cannon({ side: { disposition: 1, faction: "f1" } }), sided)).toEqual(["T.ally"]);
  });
});

describe("plusieurs auras", () => {
  it("deux auras de même nom ne se cumulent pas : la plus forte l'emporte", () => {
    const wanted = wantedAuraEffects([
      { source: paladin({ value: 2 }), recipients: ["T.mage"] },
      { source: paladin({ token: "T.pal2", value: 4 }), recipients: ["T.mage", "T.roublard"] }
    ]);
    expect(wanted).toEqual([
      { target: "T.mage", key: "aura-of-protection", source: "T.pal2", value: 4 },
      { target: "T.roublard", key: "aura-of-protection", source: "T.pal2", value: 4 }
    ]);
  });
  it("deux auras de noms différents coexistent sur la même créature", () => {
    const wanted = wantedAuraEffects([
      { source: paladin(), recipients: ["T.mage"] },
      { source: paladin({ key: "aura-of-courage" }), recipients: ["T.mage"] }
    ]);
    expect(wanted.map(w => w.key)).toEqual(["aura-of-protection", "aura-of-courage"]);
  });
});

describe("plan de mise à jour", () => {
  const wanted = [{ target: "T.mage", key: "aura-of-protection", source: "T.pal", value: 3 }];

  it("crée ce qui manque", () => {
    expect(planAuraChanges([], wanted)).toEqual({ create: wanted, update: [], remove: [] });
  });
  it("ne touche à rien quand tout est en place", () => {
    const existing = [{ id: "e1", ...wanted[0] }];
    expect(planAuraChanges(existing, wanted)).toEqual({ create: [], update: [], remove: [] });
  });
  it("retire la copie de celui qui est sorti de l'aura", () => {
    const existing = [{ id: "e1", target: "T.roublard", key: "aura-of-protection", source: "T.pal", value: 3 }];
    expect(planAuraChanges(existing, wanted).remove).toEqual(existing);
  });
  it("met à jour quand le bonus du porteur change, ou quand un autre porteur prend le relais", () => {
    const existing = [{ id: "e1", ...wanted[0], value: 2 }];
    expect(planAuraChanges(existing, wanted).update).toEqual([{ ...wanted[0], id: "e1" }]);
    const other = [{ id: "e1", ...wanted[0], source: "T.pal2" }];
    expect(planAuraChanges(other, wanted).update).toEqual([{ ...wanted[0], id: "e1" }]);
  });
  it("retire un doublon", () => {
    const existing = [{ id: "e1", ...wanted[0] }, { id: "e2", ...wanted[0] }];
    expect(planAuraChanges(existing, wanted).remove.map(e => e.id)).toEqual(["e2"]);
  });
});

describe("auraRecipients — ligne d'effet (P2)", () => {
  it("un allié à portée mais sans ligne d'effet (plancher entre les deux) ne reçoit pas l'aura ; inconnu la reçoit", () => {
    const source = { token: "T.pal", key: "protection", disposition: 1, inactive: false, radius: 10, affects: "ally", includeSelf: false, value: 3 };
    const out = auraRecipients(source, [
      { token: "T.a", disposition: 1, distance: 5, lineOfEffect: true },
      { token: "T.b", disposition: 1, distance: 5, lineOfEffect: false },
      { token: "T.c", disposition: 1, distance: 5, lineOfEffect: null },
      { token: "T.d", disposition: 1, distance: 5 }
    ]);
    expect(out).toEqual(["T.a", "T.c", "T.d"]);
  });
});

describe("auras à bonus du Monster Manual (§18.12)", () => {
  it("types : seulement les morts-vivants alliés, le porteur exclu", async () => {
    const source = { token: "DK", disposition: -1, inactive: false, radius: 60, affects: "ally", includeSelf: false, value: 12, types: ["undead"] };
    expect(auraRecipients(source, [
      { token: "DK", disposition: -1, distance: 0, type: "undead" },
      { token: "Squelette", disposition: -1, distance: 30, type: "undead" },
      { token: "Cultiste", disposition: -1, distance: 10, type: "humanoid" },
      { token: "Zombi PJ", disposition: 1, distance: 10, type: "undead" }
    ])).toEqual(["Squelette"]);
  });

  it("le contenu livré déclare des changements valides, sans état", async () => {
    const { CONTENT } = await import("../module/scripts/content/index.mjs");
    const { validateEntry } = await import("../module/scripts/core/content/content.mjs");
    for ( const id of ["aura-of-authority", "marshal-undead", "aura-of-bravery"] ) {
      expect(validateEntry(CONTENT[id], { at: `${id}.` })).toEqual([]);
    }
    expect(CONTENT["aura-of-authority"].aura.changes).toHaveLength(12);
    expect(CONTENT["aura-of-authority"].aura.changes[0]).toEqual({ key: "system.abilities.str.attack.roll.mode", value: "1", type: "add" });
    expect(validateEntry({ aura: { changes: [{ key: "x", value: 1, type: "add" }] } })).toHaveLength(1);   // valeur en chaîne
    expect(validateEntry({ aura: { types: ["mort-vivant"] } })).toHaveLength(1);
  });
});

describe("Arme d'alerte (SRD 5.2) : l'Avantage à l'Initiative va aussi aux alliés à 9 m", () => {
  const aura = AURAS["weapon-of-warning-enchanted"];
  it("aura de 9 m sur les alliés, sans le porteur (l'enchantement le lui donne déjà)", () => {
    expect(aura).toMatchObject({ includeSelf: false, affects: "ally", radius: 30, units: "ft" });
    expect(aura.changes).toEqual([{ key: "system.attributes.init.roll.mode", value: "1", type: "add" }]);
  });
  it("l'entrée est valide", () => {
    expect(validateEntry({ aura })).toEqual([]);
  });
});

describe("bearerGetsCopy — an activity effect is never transferred to the bearer (Aura of Warding)", () => {
  it("an ally aura whose effect an activity names covers its bearer, when the declaration says nothing of includeSelf", () => {
    expect(bearerGetsCopy({ affects: "ally" }, true)).toBe(true);
    expect(bearerGetsCopy({}, true)).toBe(true);
  });
  it("#352: an explicit includeSelf: false wins over the activity-effect rule (allies only, never the bearer)", () => {
    expect(bearerGetsCopy({ includeSelf: false, affects: "ally" }, true)).toBe(false);
    expect(bearerGetsCopy({ includeSelf: false }, true)).toBe(false);
  });
  it("#352: allies inside an allies-only activity-effect aura are covered, the bearer and the enemies are not", () => {
    const source = paladin({ key: "allies-only", includeSelf: bearerGetsCopy({ includeSelf: false, affects: "ally" }, true) });
    expect(auraRecipients(source, [at("T.pal", 0), at("T.ally", 5), at("T.far", 15), at("T.foe", 5, -1)])).toEqual(["T.ally"]);
  });
  it("a transferred effect keeps the bearer out of its own copies (Aura of Protection)", () => {
    expect(bearerGetsCopy({ includeSelf: false, affects: "ally" }, false)).toBe(false);
  });
  it("includeSelf stays true whatever the effect", () => {
    expect(bearerGetsCopy({ includeSelf: true, affects: "ally" }, false)).toBe(true);
  });
  it("an aura for the summoner or for enemies does not reach its bearer", () => {
    expect(bearerGetsCopy({ includeSelf: false, affects: "summoner" }, true)).toBe(false);
    expect(bearerGetsCopy({ includeSelf: false, affects: "enemy" }, true)).toBe(false);
  });
  it("the Paladin then receives the Aura of Warding with his allies", () => {
    const source = paladin({ key: "aura-of-warding", includeSelf: bearerGetsCopy({ affects: "ally" }, true) });
    expect(auraRecipients(source, [at("T.pal", 0), at("T.mage", 5), at("T.loin", 15)])).toEqual(["T.pal", "T.mage"]);
  });
});

describe("Aura of Warding: declared resistances, whatever copy of the item carries them (§653)", () => {
  /** What the shipped rule reads on an item, through its layers and its role fallbacks (adapter/content/content.mjs). */
  let CONTENT, SHIPPED_ROLES;
  it("the rule declares the three resistances as changes, for the paladin and his allies, and cites no effect id", async () => {
    ({ CONTENT, SHIPPED_ROLES } = await import("../module/scripts/content/index.mjs"));
    const aura = CONTENT["aura-of-warding"].aura;
    expect(aura).toMatchObject({ includeSelf: true, affects: "ally", radiusFormula: "@scale.paladin.aura", radius: 10, units: "ft" });
    expect(aura.changes).toEqual(["necrotic", "psychic", "radiant"].map(value => ({ key: "system.traits.dr.value", value, type: "add" })));
    expect(aura.effect).toBeUndefined();
    expect(SHIPPED_ROLES["aura-of-warding"]).toBeUndefined();
    expect(validateEntry(CONTENT["aura-of-warding"])).toEqual([]);
  });
  it("an importer's copy (no effect on the item) reaches the paladin and his allies in range, not those beyond", () => {
    const source = paladin({ key: "aura-of-warding", includeSelf: bearerGetsCopy(CONTENT["aura-of-warding"].aura, false) });
    expect(auraRecipients(source, [at("T.pal", 0), at("T.ally", 5), at("T.far", 30), at("T.foe", 5, -1)])).toEqual(["T.pal", "T.ally"]);
  });
});

describe("pair aura (Faerun F8, Order's Resilience)", () => {
  const source = { token: "A", disposition: 1, inactive: false, radius: 5, affects: "ally", includeSelf: true, pair: true };
  const near = (token, extra={}) => ({ token, disposition: 1, distance: 5, lineOfEffect: null, ...extra });
  it("gives the bearer and an active ally the copy", () => {
    expect(auraRecipients(source, [near("A", { distance: 0 }), near("B")]).sort()).toEqual(["A", "B"]);
  });
  it("gives nothing to an Incapacitated ally, and the bearer none either when alone", () => {
    expect(auraRecipients(source, [near("A", { distance: 0 }), near("B", { inactive: true })])).toEqual([]);
  });
  it("gives nothing when the bearer is Incapacitated", () => {
    expect(auraRecipients({ ...source, inactive: true }, [near("A", { distance: 0 }), near("B")])).toEqual([]);
  });
});
