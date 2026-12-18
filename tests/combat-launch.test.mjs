import { describe, it, expect } from "vitest";
import { classify, initiativeGroups, allRolled, reusableCombat, defaultMasked, combatantVisibility } from "../module/scripts/core/turn/combat-launch.mjs";
import { normalizeRequest } from "../module/scripts/core/rolls/group-roll.mjs";

const base = { creature: true, alive: true, sameLevel: true, notCombatant: false, summon: null, seen: false, player: false, online: false };
const e = (id, extra={}) => ({ ...base, id, actorKey: id, ...extra });

describe("§397 : lancer un combat", () => {
  it("range les tokens : joueurs connectés, vus par les joueurs, reste de la carte", () => {
    const { players, seen, rest } = classify([
      e("pj", { player: true, online: true }),
      e("absent", { player: true, online: false }),        // joueur déconnecté : traité comme le reste
      e("familier", { player: true, online: true, summon: "own" }),
      e("serviteur", { player: true, online: true, summon: "none" }),
      e("gobelin", { seen: true }),
      e("cache"),
      e("mort", { alive: false, seen: true }),
      e("coffre", { creature: false }),
      e("piege", { notCombatant: true }),
      e("etage", { sameLevel: false })
    ]);
    expect(players.map(p => p.id)).toEqual(["pj", "familier"]);
    expect(players.every(p => p.checked)).toBe(true);
    expect(seen.map(p => [p.id, p.checked])).toEqual([["gobelin", true]]);
    expect(rest.map(p => [p.id, p.checked])).toEqual([["absent", false], ["cache", false]]);
  });

  it("un PJ à 0 PV reste dans la liste des joueurs, décoché", () => {
    expect(classify([e("pj", { player: true, online: true, alive: false })]).players[0].checked).toBe(false);
  });

  it("un jet par PNJ, ou un par acteur ; les invocations « après » ne lancent pas", () => {
    const npcs = [{ id: "g1", actorKey: "gob" }, { id: "g2", actorKey: "gob" }, { id: "o", actorKey: "orc" }, { id: "s", actorKey: "x", summon: "after" }];
    expect(initiativeGroups(npcs, false)).toEqual([{ roll: "g1", copies: [] }, { roll: "g2", copies: [] }, { roll: "o", copies: [] }]);
    expect(initiativeGroups(npcs, true)).toEqual([{ roll: "g1", copies: ["g2"] }, { roll: "o", copies: [] }]);
  });

  it("le premier round attend toutes les initiatives", () => {
    expect(allRolled([12, 8.5])).toBe(true);
    expect(allRolled([12, null])).toBe(false);
    expect(allRolled([])).toBe(false);
  });

  it("une demande d'initiative : clé fixe, combat retenu, jamais un test de groupe", () => {
    const { request } = normalizeRequest({ type: "initiative", combat: "abc", group: true });
    expect(request).toMatchObject({ type: "initiative", key: "init", combat: "abc", group: false });
    expect(normalizeRequest({ type: "skill", key: "ath" }).request.combat).toBeUndefined();
  });

  it("a creature already in the tracker is listed, checked and locked, whatever the other filters say", () => {
    const { players, seen, rest } = classify([
      e("pj", { player: true, online: true, inCombat: true }),
      e("gobelin", { seen: true, inCombat: true }),
      e("etage", { sameLevel: false, inCombat: true }),
      e("mort", { alive: false, inCombat: true }),
      e("libre")
    ]);
    expect(players.map(p => [p.id, p.checked, p.locked])).toEqual([["pj", true, true]]);
    expect(seen.map(p => [p.id, p.checked, p.locked])).toEqual([["gobelin", true, true]]);
    expect(rest.map(p => [p.id, p.checked, !!p.locked])).toEqual([["etage", true, true], ["mort", true, true], ["libre", false, false]]);
  });

  it("the launch reuses an existing tracker: the viewed one, then the scene's, then the token HUD's with no scene", () => {
    const c = (id, extra={}) => ({ id, started: false, active: false, sceneId: null, ...extra });
    expect(reusableCombat([c("hud", { active: true })], { sceneId: "s" })).toBe("hud");
    expect(reusableCombat([c("hud", { active: true }), c("own", { sceneId: "s" })], { sceneId: "s" })).toBe("own");
    expect(reusableCombat([c("own", { sceneId: "s" }), c("seen", { sceneId: "s" })], { sceneId: "s", viewedId: "seen" })).toBe("seen");
  });

  it("opposite: never a started combat, another scene's, or an inactive one with no scene", () => {
    const c = (id, extra={}) => ({ id, started: false, active: false, sceneId: null, ...extra });
    expect(reusableCombat([c("going", { sceneId: "s", started: true })], { sceneId: "s" })).toBeNull();
    expect(reusableCombat([c("other", { sceneId: "t", active: true })], { sceneId: "s", viewedId: "other" })).toBeNull();
    expect(reusableCombat([c("idle")], { sceneId: "s" })).toBeNull();
    expect(reusableCombat([], { sceneId: "s" })).toBeNull();
  });

  it("masked by default: a hidden token, a GM-side creature Hidden by Stealth, or what the tracker already says", () => {
    expect(defaultMasked({ hiddenToken: true })).toBe(true);
    expect(defaultMasked({ stealthHidden: true })).toBe(true);
    expect(defaultMasked({ inCombat: true, combatantHidden: true, hiddenToken: false })).toBe(true);
    expect(classify([e("ombre", { seen: true, stealthHidden: true })]).seen[0].masked).toBe(true);
  });

  it("opposite: a player's Hidden creature stays shown to its party; the tracker's « shown » wins over a hidden token", () => {
    expect(defaultMasked({ player: true, stealthHidden: true })).toBe(false);
    expect(defaultMasked({ inCombat: true, combatantHidden: false, hiddenToken: true })).toBe(false);
    expect(defaultMasked({})).toBe(false);
  });

  it("entering the tracker: masked or unseen = hidden; shown again by itself unless the GM masked it or its token is hidden", () => {
    expect(combatantVisibility({ masked: false, byDefault: true, unseen: true, tokenHidden: false })).toEqual({ hidden: true, reveal: true });
    expect(combatantVisibility({ masked: true, byDefault: true, unseen: true, tokenHidden: false })).toEqual({ hidden: true, reveal: true });
    expect(combatantVisibility({ masked: true, byDefault: false, unseen: false, tokenHidden: false })).toEqual({ hidden: true, reveal: false });
    expect(combatantVisibility({ masked: true, byDefault: true, unseen: true, tokenHidden: true })).toEqual({ hidden: true, reveal: false });
    expect(combatantVisibility({ masked: false, byDefault: false, unseen: false, tokenHidden: false })).toEqual({ hidden: false, reveal: false });
  });
});
