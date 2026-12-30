import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateEntry } from "../module/scripts/core/content/content.mjs";
import { bondBreaker, bondBroken, isControlled, mountProblem, needsCommand, riderSeat, seatSort, MOUNT_FREE_ACTIONS }
  from "../module/scripts/core/summons/mount.mjs";
import { orderStack } from "../module/scripts/core/table/menu-stack.mjs";
import { actionSound } from "../module/scripts/core/table/action-feedback.mjs";

const RIDER = "riderActor000001";

describe("§490 (B08): schema of `mount` and `commands`", () => {
  it("accepts the documented forms", () => {
    expect(validateEntry({ mount: {} })).toEqual([]);
    expect(validateEntry({ mount: { rider: RIDER } })).toEqual([]);
    expect(validateEntry({ mount: { rider: RIDER, controlled: false } })).toEqual([]);
    expect(validateEntry({ commands: { actor: "companion0000001", distance: 60, units: "ft", cost: "bonus" } })).toEqual([]);
    expect(validateEntry({ commands: { identifier: "a-steed", distance: 18, units: "m" } })).toEqual([]);
  });
  it("refuses the rest", () => {
    expect(validateEntry({ mount: { rider: "court", controlled: "oui", saddle: true } })).toEqual([
      "mount.saddle: unknown key", "mount.rider: an actor id (16 characters)", "mount.controlled: true or false"]);
    expect(validateEntry({ mount: true })).toEqual(["mount: { rider?: actor id, controlled?: boolean }"]);
    expect(validateEntry({ commands: { actor: "companion0000001", identifier: "x", distance: 0, units: "", cost: "reaction" } })).toEqual([
      "commands: exactly one of actor (actor id) or identifier (item identifier)", "commands.distance: a positive number",
      "commands.units: \"ft\", \"m\"…", "commands.cost: action, bonus, free"]);
    expect(validateEntry({ commands: { distance: 60, units: "ft" } })).toEqual([
      "commands: exactly one of actor (actor id) or identifier (item identifier)"]);
  });
});

describe("§490: mounting", () => {
  const base = { rule: { rider: RIDER }, riderActorIds: [RIDER], riderSize: "med", mountSize: "lg" };
  it("its rider, in contact: nothing is wrong", () => {
    expect(mountProblem(base)).toBe(null);
  });
  it("the dry refusals first: not a mount, already in the saddle, already mounted", () => {
    expect(mountProblem({ ...base, rule: null })).toBe("notMount");
    expect(mountProblem({ ...base, riding: true })).toBe("riding");
    expect(mountProblem({ ...base, alreadyRidden: true })).toBe("ridden");
  });
  it("a reserved mount refuses another rider, even a smaller one", () => {
    expect(mountProblem({ ...base, riderActorIds: ["someoneElse00001"], riderSize: "sm" })).toBe("notRider");
  });
  it("with no designated rider: an allied creature at least one size smaller", () => {
    const open = { ...base, rule: {}, riderActorIds: [] };
    expect(mountProblem(open)).toBe(null);
    expect(mountProblem({ ...open, mountSize: "med" })).toBe("tooBig");
    expect(mountProblem({ ...open, enemies: true })).toBe("enemy");
  });
  it("neither Prone nor Incapacitated; in contact", () => {
    expect(mountProblem({ ...base, mountStatuses: ["prone"] })).toBe("cannot");
    expect(mountProblem({ ...base, riderStatuses: ["stunned"] })).toBe("cannot");
    expect(mountProblem({ ...base, adjacent: false })).toBe("far");
  });
  it("the rider sits at the centre of its mount", () => {
    expect(riderSeat({ x: 100, y: 200 }, { w: 2, h: 2 }, { w: 1, h: 1 }, { sizeX: 100, sizeY: 100 })).toEqual({ x: 150, y: 250 });
    expect(riderSeat({ x: 100, y: 200 }, { w: 3, h: 3 }, { w: 1, h: 1 }, { sizeX: 100, sizeY: 100 })).toEqual({ x: 200, y: 300 });
  });
});

describe("§490: fall — the bond drops", () => {
  const ok = { statuses: [], hp: 10 };
  it("nothing: in the saddle", () => expect(bondBroken({ rider: ok, mount: ok })).toBe(null));
  it("the mount Prone, dead or at 0 HP", () => {
    expect(bondBroken({ rider: ok, mount: { statuses: ["prone"], hp: 10 } })).toEqual({ who: "mount", status: "prone" });
    expect(bondBroken({ rider: ok, mount: { statuses: [], hp: 0 } })).toEqual({ who: "mount", status: "zeroHp" });
  });
  it("the rider Incapacitated or Unconscious", () => {
    expect(bondBroken({ rider: { statuses: ["unconscious", "prone"], hp: 0 }, mount: ok })).toEqual({ who: "rider", status: "prone" });
    expect(bondBroken({ rider: { statuses: ["incapacitated"], hp: 3 }, mount: ok })).toEqual({ who: "rider", status: "incapacitated" });
  });
  it("Grappled or Frightened do not make it fall", () => {
    expect(bondBreaker(["grappled", "frightened"])).toBe(null);
  });
});

describe("§490: controlled mount and command", () => {
  const at = { rule: { rider: RIDER }, ridden: true, inCombat: true, activation: "action", basicAction: null, commandedRound: null, round: 3 };
  it("controlled by default; independent on request", () => {
    expect(isControlled({})).toBe(true);
    expect(isControlled({ controlled: false })).toBe(false);
    expect(isControlled(null)).toBe(false);
  });
  it("without a command: an attack requires the command, Dash / Disengage / Dodge do not", () => {
    expect(needsCommand(at)).toBe(true);
    for ( const basicAction of MOUNT_FREE_ACTIONS ) expect(needsCommand({ ...at, basicAction })).toBe(false);
  });
  it("commanded this round: free; a command from another round does not count", () => {
    expect(needsCommand({ ...at, commandedRound: 3 })).toBe(false);
    expect(needsCommand({ ...at, commandedRound: 2 })).toBe(true);
  });
  it("outside combat, without a rider, independent, or not an action: nothing", () => {
    expect(needsCommand({ ...at, inCombat: false })).toBe(false);
    expect(needsCommand({ ...at, ridden: false })).toBe(false);
    expect(needsCommand({ ...at, rule: { controlled: false } })).toBe(false);
    expect(needsCommand({ ...at, activation: "bonus" })).toBe(false);
  });
  it("a sound for each gesture, seen and heard by everyone", () => {
    for ( const action of ["mount", "dismount", "command"] ) expect(actionSound(action, "success")).toBeTruthy();
    expect(actionSound("thrown", "failure")).toBeTruthy();
  });
});

import { mountGroup } from "../module/scripts/core/summons/mount.mjs";

describe("mountGroup (#288: a rider and its mount never cover each other)", () => {
  const link = pairs => {
    const mountOf = t => pairs.find(([r]) => r === t)?.[1] ?? null;
    const riderOf = t => pairs.find(([, m]) => m === t)?.[0] ?? null;
    return { mountOf, riderOf };
  };
  it("a lone creature is its own group", () => {
    const { mountOf, riderOf } = link([]);
    expect([...mountGroup("goblin", mountOf, riderOf)]).toEqual(["goblin"]);
  });
  it("the rider's group holds its mount, the mount's holds its rider", () => {
    const { mountOf, riderOf } = link([["halfling", "wolf"]]);
    expect(mountGroup("halfling", mountOf, riderOf)).toEqual(new Set(["halfling", "wolf"]));
    expect(mountGroup("wolf", mountOf, riderOf)).toEqual(new Set(["wolf", "halfling"]));
  });
  it("stacked riders form one group from any level", () => {
    const { mountOf, riderOf } = link([["sprite", "halfling"], ["halfling", "elephant"]]);
    for ( const t of ["sprite", "halfling", "elephant"] ) expect(mountGroup(t, mountOf, riderOf)).toEqual(new Set(["sprite", "halfling", "elephant"]));
  });
  it("a broken loop of links does not hang", () => {
    const mountOf = t => (t === "a" ? "b" : "a");
    const riderOf = () => null;
    expect(mountGroup("a", mountOf, riderOf)).toEqual(new Set(["a", "b"]));
  });
  it("no token, empty group", () => {
    expect(mountGroup(null, () => null, () => null).size).toBe(0);
  });
});

describe("issue #411 — a rider dropped to 0 HP gets one Prone, and the fall is announced", () => {
  // dnd5e downs a creature written to 0 HP in combat on that same write (Unconscious and its Prone rider, fixed ids); a second Prone
  // created at the same instant is refused by the server, and `unseat` stopped before its announcement. The rule, as everywhere a status
  // with a fixed id follows a write of 0 HP (adapter/health/death.mjs `AFTER_ZERO_HP_MS`): wait, then set it only if still missing.
  const source = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "runtime", "summons", "mount.mjs"), "utf8");
  const unseat = source.slice(source.indexOf("async function unseat("), source.indexOf("\n}\n", source.indexOf("async function unseat(")));
  it("unseat waits for the downing of a rider at 0 HP before its own Prone, and only sets a missing one", () => {
    const wait = unseat.indexOf("AFTER_ZERO_HP_MS");
    const prone = unseat.indexOf("toggleStatusEffect(\"prone\"");
    expect(wait).toBeGreaterThan(-1);
    expect(prone).toBeGreaterThan(wait);
    expect(unseat.slice(wait, prone)).toContain("!rider.actor.statuses.has(\"prone\")");
  });
});

describe("a rider is drawn above its mount, so that a click at the centre of the pair reaches the rider", () => {
  // Foundry draws, and hovers, on top the token with the greater elevation, then the greater `sort`
  // (client/canvas/layers/base/placeables-layer.mjs `#sortObjectsByElevationAndSort`). A rider sits at its mount's elevation.
  const drawn = tokens => [...tokens].sort((a, b) => (a.elevation - b.elevation) || (a.sort - b.sort)).map(t => t.id);
  const source = readFileSync(join(import.meta.dirname, "..", "module", "scripts", "runtime", "summons", "mount.mjs"), "utf8");
  const body = name => source.slice(source.indexOf(`async function ${name}(`), source.indexOf("\n}\n", source.indexOf(`async function ${name}(`)));

  it("at the same draw order, the rider goes one above its mount", () => {
    expect(seatSort(0, 0)).toBe(1);
    expect(seatSort(5, 2)).toBe(6);
    expect(seatSort(-3, -3)).toBe(-2);
    expect(seatSort(undefined, undefined)).toBe(1);
  });
  it("opposite: a rider already above its mount keeps its own draw order", () => {
    expect(seatSort(0, 3)).toBe(null);
    expect(seatSort(-2, 0)).toBe(null);
  });
  it("with that order the rider is the last one drawn of the pair, whichever was created first", () => {
    const mount = { id: "mount", elevation: 0, sort: 4 };
    for ( const before of [0, 4, 9] ) {
      const rider = { id: "rider", elevation: 0, sort: seatSort(mount.sort, before) ?? before };
      expect(drawn([rider, mount]).at(-1)).toBe("rider");
      expect(drawn([mount, rider]).at(-1)).toBe("rider");
    }
  });
  it("the menu's pile lists the rider before its mount (MNU-101)", () => {
    const pile = [{ id: "mount", elevation: 0, sort: 0 }, { id: "rider", elevation: 0, sort: seatSort(0, 0) }];
    expect(orderStack(pile).map(e => e.id)).toEqual(["rider", "mount"]);
  });
  it("the seat sets the order before it checks the place: a pair already seated is put right too", () => {
    const seat = body("seat");
    expect(seat.indexOf("drawAbove(rider, mount)")).toBeGreaterThan(-1);
    expect(seat.indexOf("drawAbove(rider, mount)")).toBeLessThan(seat.indexOf("return;"));
  });
  it("leaving the saddle, by choice, by a fall or because the mount is removed, gives the rider its own order back", () => {
    expect(body("unseat")).toContain("ownSortBack(rider)");
    expect(body("onDeleteToken")).toContain("ownSortBack(other)");
    const back = body("ownSortBack");
    expect(back).toContain("SEAT_SORT");
    expect(back).toContain("ForcedDeletion");
  });
  it("these writes stay out of the undo history: Ctrl+Z after a draw order changed by hand undoes the hand's change, not ours", () => {
    // Foundry records an update of the viewed scene unless it carries `isUndo` (client/documents/scene.mjs:1567); an undo carries
    // no option of ours, so the re-raise it triggers must not become the next thing to undo.
    expect(source).toMatch(/const QUIET = \{ \[MODULE_ID\]: \{ mountSync: true \}, isUndo: true \};/);
    expect(body("drawAbove")).toContain("QUIET");
    const back = body("ownSortBack");
    expect(back).toContain("QUIET");
    expect(back).not.toContain("unsetFlag");
    expect(back).not.toContain("setFlag");
  });
  it("an order kept by a token that rides nothing is forgotten, never given back: when it mounts, and when the world loads", () => {
    const query = body("handleMountQuery");
    expect(query.indexOf("ownSortBack(rider, { restore: false })")).toBeGreaterThan(-1);
    expect(query.indexOf("ownSortBack(rider, { restore: false })")).toBeLessThan(query.indexOf("MOUNTED_ON"));
    expect(body("seatedRiders")).toContain("ownSortBack(rider, { restore: false })");
  });
  it("a pair mounted before this rule is put right when the world loads, and a draw order changed by hand is corrected", () => {
    expect(source).toMatch(/route\("ready", seatedRiders, \{ \.\.\.executor/);
    expect(source).toMatch(/route\("updateToken", onSort, \{ \.\.\.executor/);
  });
});
