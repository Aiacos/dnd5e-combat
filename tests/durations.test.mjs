import { describe, it, expect } from "vitest";
import { expiryFromOwnText, expiryFromText, namesStatus, nativeLength, startsElsewhere } from "../module/scripts/core/effects/durations.mjs";

describe("duration written in the text (M4)", () => {
  it("English: \"its\" = the bearer, \"the <monster>'s\" = the source", () => {
    expect(expiryFromText("<p>The target has the &amp;Reference[Paralyzed apply=false] condition until the end of its next turn.</p>", ["paralyzed"])).toBe("targetEnd");
    expect(expiryFromText("<p>The target can't take Reactions until the start of its next turn.</p>", [], { alone: true })).toBe("targetStart");
    expect(expiryFromText("<p>The target has the &amp;Reference[Poisoned] condition until the start of the [[lookup @name lowercase]]’s next turn.</p>", ["poisoned"])).toBe("sourceStart");
    expect(expiryFromText("<p>…until the end of the attacking creature's next turn.</p>", [], { alone: true })).toBe("sourceEnd");
    expect(expiryFromText("<p>…until the end of the target’s next turn.</p>", [], { alone: true })).toBe("targetEnd");
    expect(expiryFromText("<p>…until the start of your next turn.</p>", [], { alone: true })).toBe("sourceStart");
  });

  it("French (MM-fr, PHB-fr)", () => {
    expect(expiryFromText("<p>La cible subit l'état &amp;Reference[Paralyzed apply=false] jusqu'à la fin de son tour suivant.</p>", ["paralyzed"])).toBe("targetEnd");
    expect(expiryFromText("<p>… jusqu'au début de son propre tour suivant.</p>", [], { alone: true })).toBe("targetStart");
    expect(expiryFromText("<p>… jusqu'au début du tour suivant du [[lookup @name lowercase]]{monstre}.</p>", [], { alone: true })).toBe("sourceStart");
    expect(expiryFromText("<p>… jusqu'à la fin du tour suivant de la créature attaquante.</p>", [], { alone: true })).toBe("sourceEnd");
    expect(expiryFromText("<p>… jusqu'au début du tour suivant de l'utilisateur.</p>", [], { alone: true })).toBe("sourceStart");
    expect(expiryFromText("<p>… jusqu'à la fin de votre tour suivant.</p>", [], { alone: true })).toBe("sourceEnd");
  });

  it("several durations: the sentence that names the effect's condition", () => {
    const text = "<p>Failure: the target has the &amp;Reference[Prone] condition until the start of its next turn. The target also has the &amp;Reference[Poisoned] condition until the end of the [[lookup @name lowercase]]'s next turn.</p>";
    expect(expiryFromText(text, ["prone"])).toBe("targetStart");
    expect(expiryFromText(text, ["poisoned"])).toBe("sourceEnd");
    expect(expiryFromText(text, [])).toBeNull();   // nothing to choose with: we do not guess
  });

  it("a duration written for something other than the effect's condition is not its own (Power Word Stun)", () => {
    const pws = "<p>If the target has 150 Hit Points or fewer, it has the &amp;Reference[Stunned] condition. Otherwise, its Speed is 0 until the start of your next turn.</p>";
    expect(expiryFromText(pws, ["stunned"])).toBeNull();
    // Without a condition, a duration is only taken from the description of the effect itself.
    expect(expiryFromText("<p>… until the start of your next turn.</p>", [])).toBeNull();
  });

  it("the duration follows the condition in the sentence (synthetic text, \"(A) … or (B) …\" form of the MM)", () => {
    const warp = "<p>The creature picks one: (A) the target has the &amp;Reference[Charmed apply=false] condition until the start of the creature's next turn, or (B) the target has the &amp;Reference[Prone apply=false] condition.</p>";
    expect(expiryFromText(warp, ["charmed"])).toBe("sourceStart");
    expect(expiryFromText(warp, ["prone"])).toBeNull();
  });

  it("the description of an effect that names its condition is authoritative (Death Tyrant)", () => {
    expect(namesStatus("<p>The target has the &amp;Reference[Restrained apply=false] condition and repeats the save.</p>", ["restrained"])).toBe(true);
    expect(namesStatus("<p>No condition here.</p>", ["restrained"])).toBe(false);
  });

  it("what is not a duration", () => {
    expect(expiryFromText("<p>The target has the Restrained condition and repeats the save at the end of its next turn.</p>", ["restrained"])).toBeNull();
    expect(expiryFromText("<p>The target has the Prone condition.</p>", ["prone"])).toBeNull();
    expect(expiryFromText("")).toBeNull();
  });
});

// Synthetic sentences, in the shape of the books'.
describe("an effect's own text, when its status is not a condition of the rules (#510)", () => {
  const isCondition = id => ["blinded", "frightened", "invisible", "poisoned", "prone"].includes(id);
  const read = (html, statuses) => expiryFromOwnText(html, statuses, isCondition);

  it("a curse or a mark written in plain letters, or not named at all: the single ending of the text", () => {
    expect(read("<p>The creature is cursed until the end of the [[lookup @name lowercase]]'s next turn. It can't use Reactions while the curse lasts.</p>", ["cursed"])).toBe("sourceEnd");
    expect(read("<p>One attack against the creature before the end of your next turn is made with Advantage.</p>", ["marked"])).toBe("sourceEnd");
    expect(read("<p>The hunter strikes the creature with Advantage until the start of the hunter's next turn.</p>", ["marked"])).toBe("sourceStart");
    expect(read("<p>The creature is cursed until the end of its next turn and stays mute.</p>", ["cursed"])).toBe("targetEnd");
  });

  it("French", () => {
    expect(read("<p>La créature est maudite jusqu'à la fin du tour suivant du [[lookup @name lowercase]]{monstre}.</p>", ["cursed"])).toBe("sourceEnd");
    expect(read("<p>Une attaque contre la créature avant la fin de votre tour suivant a l'Avantage.</p>", ["marked"])).toBe("sourceEnd");
    expect(read("<p>La créature est maudite jusqu'à la fin de son tour suivant.</p>", ["cursed"])).toBe("targetEnd");
  });

  it("two different endings, or a save repeated at the end of a turn: nothing", () => {
    expect(read("<p>The creature is cursed until the end of its next turn. Its Speed is 0 until the start of your next turn.</p>", ["cursed"])).toBeNull();
    expect(read("<p>The creature is cursed and repeats the save at the end of its next turn, ending the curse on a success.</p>", ["cursed"])).toBeNull();
    expect(read("<p>The creature is cursed until it finishes a Long Rest.</p>", ["cursed"])).toBeNull();
  });

  it("the ending may be that of a condition the text names: nothing", () => {
    expect(read("<p>The creature is cursed. When it takes damage, it has the &amp;Reference[Frightened apply=false] condition until the end of its next turn.</p>", ["cursed"])).toBeNull();
    // A rule that is no condition does not stop the reading.
    expect(read("<p>The creature is cursed until the end of its next turn and can't use a &amp;Reference[Reaction].</p>", ["cursed"])).toBe("targetEnd");
  });

  it("a condition of the rules in plain letters stays unread: \"you\" may be the victim", () => {
    expect(read("<p>You are &amp;reference[poisoned apply=false] until the start of your next turn.</p>", ["poisoned"])).toBeNull();
    expect(read("<p>You are poisoned until the start of your next turn.</p>", ["poisoned"])).toBeNull();
    expect(read("<p>You are gone until the start of your next turn.</p>", ["ethereal", "invisible"])).toBeNull();
  });

  it("what was read before still is: a condition named by reference, a curse named by reference, no status", () => {
    expect(read("<p>The creature has the &amp;Reference[Poisoned] condition until the end of its next turn.</p>", ["poisoned"])).toBe("targetEnd");
    expect(read("<p>The creature is &amp;Reference[cursed] until the start of its next turn. Its Speed is halved until the end of your next turn.</p>", ["cursed"])).toBe("targetStart");
    expect(read("<p>The creature is &amp;Reference[cursed]. Its Speed is halved until the end of your next turn.</p>", ["cursed"])).toBeNull();
    expect(read("<p>The creature can't use Reactions until the start of its next turn.</p>", [])).toBe("targetStart");
  });
});

describe("the text against the item's own length (#492, §840)", () => {
  it("one turn or one round ending at a turn's edge gives way to the text", () => {
    expect(nativeLength({ value: 1, units: "turns", expiry: "turnStart" })).toBe("turn");
    expect(nativeLength({ value: 1, units: "turns", expiry: "turnEnd" })).toBe("turn");
    expect(nativeLength({ value: 1, units: "rounds", expiry: "turnStart" })).toBe("round");
    expect(nativeLength({ value: 6, units: "seconds", expiry: "turnStart" })).toBe("round");
  });
  it("no length at all: the text gives it", () => {
    expect(nativeLength({ value: null, units: "seconds", expiry: null })).toBe("none");
    expect(nativeLength()).toBe("none");
  });
  it("a longer length, or an expiry of its own, is kept", () => {
    expect(nativeLength({ value: 60, units: "seconds", expiry: "turnStart" })).toBe("longer");
    expect(nativeLength({ value: 2, units: "rounds", expiry: "turnStart" })).toBe("longer");
    expect(nativeLength({ value: 2, units: "turns", expiry: "turnStart" })).toBe("longer");
    expect(nativeLength({ value: 1, units: "rounds", expiry: null })).toBe("longer");   // written by the engine (`effectDurations`)
    expect(nativeLength({ value: null, units: "", expiry: "sourceEnd" })).toBe("longer");
    expect(nativeLength({ value: null, units: "seconds", expiry: "longRest" })).toBe("longer");
  });
  it("a start brought from a compendium or another combat is not this combat's", () => {
    expect(startsElsewhere({ time: 0, combat: null }, "combatAAAAAAAAAA")).toBe(true);
    expect(startsElsewhere(null, "combatAAAAAAAAAA")).toBe(true);
    expect(startsElsewhere({ combat: "combatBBBBBBBBBB" }, "combatAAAAAAAAAA")).toBe(true);
    expect(startsElsewhere({ combat: "combatAAAAAAAAAA" }, "combatAAAAAAAAAA")).toBe(false);
    expect(startsElsewhere({ time: 0, combat: null }, null)).toBe(false);
  });
});
