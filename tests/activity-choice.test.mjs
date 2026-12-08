import { describe, it, expect } from "vitest";
import { activityToUse } from "../module/scripts/core/engine/activity-choice.mjs";

const act = (id, timed, slot = false) => ({ id, timed, slot });

describe("choix d'activité répondu (§42.1)", () => {
  it("un item que le moteur ne connaît pas : la question reste", () => {
    expect(activityToUse({ activities: [act("cast", true, true), act("lethargy", false)], level: 3, known: false })).toBe(null);
  });
  it("une seule activité se lance, les autres sont des suites : c'est elle (Armure d'Agathys, Sanctuaire)", () => {
    expect(activityToUse({ activities: [act("cast", true, true), act("frost", false)], level: 1, known: true })).toBe("cast");
    // Même en cours : il n'y a rien d'autre à lancer.
    expect(activityToUse({ activities: [act("cast", true, true), act("frost", false)], level: 1, known: true, running: true })).toBe("cast");
  });
  it("sort à emplacements pas encore lancé : l'incantation, seule à dépenser l'emplacement (Maléfice, Chauffer le métal)", () => {
    const hex = [act("bonus", false), act("place", true, true), act("move", true, false)];
    expect(activityToUse({ activities: hex, level: 1, known: true })).toBe("place");
  });
  it("le même sort en cours : relancer ou jouer la suite est un vrai choix", () => {
    const hex = [act("bonus", false), act("place", true, true), act("move", true, false)];
    expect(activityToUse({ activities: hex, level: 1, known: true, running: true })).toBe(null);
  });
  it("plusieurs incantations possibles : un vrai choix (Malédiction, Mur de feu, Châtiment divin)", () => {
    const curse = [act("a", true, true), act("b", true, true), act("c", true, true)];
    expect(activityToUse({ activities: curse, level: 3, known: true })).toBe(null);
  });
  it("tour de magie à deux activités qui se lancent : on demande (Lumières dansantes, Flammes)", () => {
    expect(activityToUse({ activities: [act("create", true, true), act("move", true, true)], level: 0, known: true })).toBe(null);
  });
  it("Glas : l'activité selon les PV de la cible, même sans autre règle", () => {
    const acts = [act("healthy", true, true), act("wounded", true, true)];
    const byWounds = { healthy: "healthy", wounded: "wounded" };
    expect(activityToUse({ activities: acts, byWounds, wounded: true })).toBe("wounded");
    expect(activityToUse({ activities: acts, byWounds, wounded: false })).toBe("healthy");
    expect(activityToUse({ activities: [act("healthy", true, true)], byWounds, wounded: true })).toBe("healthy");
  });
});

describe("choix d'activité — l'activité que l'item désigne (§45)", () => {
  const toad = [{ id: "damage", timed: true, slot: true }, { id: "corpse", timed: true, slot: true }, { id: "expend", timed: true, slot: true }];
  it("Engloutissement du Crapaud géant : l'action qui avale, pas les dégâts ni la sortie du cadavre", () => {
    expect(activityToUse({ activities: toad, known: true, entry: "expend" })).toBe("expend");
    expect(activityToUse({ activities: toad, known: true })).toBeNull();
  });
  it("une activité désignée qui n'est pas proposée ne décide rien", () => {
    expect(activityToUse({ activities: toad, known: true, entry: "absente" })).toBeNull();
  });
});

describe("choix d'activité — une attaque et ses suites (§46)", () => {
  const a = (id, type, cost) => ({ id, type, cost, timed: cost, slot: true });
  it("Griffe de la Goule : l'attaque, la sauvegarde est enchaînée par le moteur", () => {
    expect(activityToUse({ activities: [a("attack", "attack", true), a("save", "save", false)] })).toBe("attack");
  });
  it("Morsure de la Grenouille géante : l'attaque, pas le test d'évasion (activation spéciale)", () => {
    expect(activityToUse({ activities: [a("attack", "attack", true), { id: "check", type: "check", cost: false, timed: true, slot: true }] })).toBe("attack");
  });
  it("deux activités qui coûtent une action : la question reste", () => {
    expect(activityToUse({ activities: [a("attack", "attack", true), a("bolt", "save", true)] })).toBeNull();
  });
  it("une seule activité coûteuse qui n'est pas une attaque : la règle des items connus décide", () => {
    const list = [a("cast", "save", true), a("after", "damage", false)];
    expect(activityToUse({ activities: list, known: false })).toBeNull();
  });
});

describe("choix d'activité — incantation gratuite (§127)", () => {
  const sleep = [{ id: "free", timed: true, slot: false, free: true }, { id: "slot", timed: true, slot: true }];
  it("Sommeil d'Initié à la magie sans emplacement : l'incantation gratuite", () => {
    expect(activityToUse({ activities: sleep, known: true, level: 1, slotLeft: false })).toBe("free");
  });
  it("§230 : avec un emplacement aussi, l'incantation gratuite d'abord", () => {
    expect(activityToUse({ activities: sleep, known: true, level: 1, slotLeft: true })).toBe("free");
  });
  it("§230 : deux incantations gratuites (Appel de destrier mal configuré) : le joueur choisit", () => {
    const two = [...sleep, { id: "free2", timed: true, slot: false, free: true }];
    expect(activityToUse({ activities: two, known: true, level: 2, slotLeft: true })).toBeNull();
  });
  it("§230 : Appel de destrier — gratuite ordinaire seule valable (la volante demande le niveau 4)", () => {
    const steed = [{ id: "steed", timed: true, slot: true }, { id: "flying", timed: true, slot: true },
      { id: "steedFree", timed: true, slot: false, free: true }, { id: "flyingFree", timed: true, slot: false, free: false }];
    expect(activityToUse({ activities: steed, known: true, level: 2, slotLeft: true })).toBe("steedFree");
  });
  it("le sort déjà en cours : rien n'est choisi pour le joueur", () => {
    expect(activityToUse({ activities: sleep, known: true, level: 1, running: true })).toBeNull();
  });
  it("incantation gratuite dépensée : l'emplacement, comme avant", () => {
    const spent = [{ id: "free", timed: true, slot: false, free: false }, { id: "slot", timed: true, slot: true }];
    expect(activityToUse({ activities: spent, known: true, level: 1, slotLeft: true })).toBe("slot");
  });
});

describe("activity choice — a pool to create first (Arcane Ward)", () => {
  // Player's Handbook 3.0.0: "Expend Spell Slot for Ward" is a Bonus Action, the three others have no activation.
  const ward = [act("create", false), act("damage", false), act("restore", false), act("expend", true)];
  it("not created yet: Create Ward, not the only timed activity", () => {
    expect(activityToUse({ activities: ward, known: true, create: "create" })).toBe("create");
  });
  it("created: back to the only timed activity (Expend Spell Slot for Ward)", () => {
    expect(activityToUse({ activities: ward, known: true, create: null })).toBe("expend");
  });
  it("Player's Handbook 2.2.0 (no activation anywhere): created, the question stays; not created, Create Ward", () => {
    const old = ward.map(a => ({ ...a, timed: false }));
    expect(activityToUse({ activities: old, known: true })).toBe(null);
    expect(activityToUse({ activities: old, known: true, create: "create" })).toBe("create");
  });
  it("a creating activity the window does not offer is ignored", () => {
    expect(activityToUse({ activities: ward, known: true, create: "missing" })).toBe("expend");
  });
});
