/**
 * Le balayage de l'« Arène des sorts » (2026-10-22, relevé des trous) : chaque item d'une liste — sorts, dons, aptitudes — prêté au
 * Lanceur (`tools/arene-sorts.mjs`), chacune de ses activités utilisée une fois sur la cible que ses données désignent (zone posée
 * sur la Cible, soin sur l'Allié, item personnel sur le Lanceur), et des invariants qui ne dépendent pas des dés :
 *  1. l'utilisation a lieu (dnd5e ne la refuse pas) ;
 *  2. une activité d'attaque ou de sauvegarde reçoit une résolution du moteur, et celle-ci est tranchée (pas bloquée en route) ;
 *  3. PV lus sur chaque cible = dégâts consignés par la résolution (soins compris, en négatif) ;
 *  4. une activité qui pose des effets les pose sur la cible touchée / qui rate (ou sans jet), et sur personne d'autre que les
 *     cibles de la résolution ;
 *  5. un sort de concentration laisse le Lanceur concentré ;
 *  6. un sort de niveau ≥ 1 dépense un emplacement de son niveau, un seul (`consume: true`) ;
 *  7. aucune erreur dans la console du MJ pendant l'utilisation ;
 *  8. (§406, option `upcast`, `MONTEE=2` du balayage des sorts) lancé `upcast` niveaux au-dessus du sien, un sort dont les données
 *     ont des dés qui montent (`scaling` d'une part de dégâts ou du soin) lance le bon nombre de dés (le double accepté sur un
 *     critique), et dépense l'emplacement de ce niveau. Seules ces activités sont jouées.
 * Hors du balayage : activités d'invocation, de métamorphose et de renvoi (`forward`), téléportations et murs posés point par point
 * (ils attendent un clic). Rapport : `prive/balayages/<kind>-<date>.json` et `.md` (noms et constats, aucun texte d'item).
 * Scénarios : `balayage-sorts`, `balayage-aptitudes` (ne se jouent que nommés).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { CONTENT } from "../../module/scripts/content/index.mjs";
import { hiddenAtLevel } from "../../module/scripts/core/engine/level-gate.mjs";
import { ARENE_SORTS } from "./stages.mjs";

const SLOTS = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`spell${i + 1}`, { value: 9, override: 9 }]));
const SKIPPED_TYPES = new Set(["summon", "transform", "forward"]);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * §406 : les dés qu'une activité doit lancer `increase` niveaux au-dessus de son sort, d'après ses données — même calcul que
 * `DamageData#scaledFormula` de dnd5e 6.0.6 (dnd5e.mjs:19627) : mode « whole » (chaque niveau) ou « half » (un niveau sur deux),
 * `scaling.number` dés de plus sur le premier dé, `scaling.formula` ajoutée autant de fois. Rend `[{ count, faces, part }]` pour les
 * seules parts qui montent (vide : l'activité n'a pas de dés qui montent).
 * @param {object} activity  Données d'activité (compendium) : `damage.parts` ou `healing`.
 * @param {number} increase
 */
export function upcastDice(activity, increase) {
  const parts = activity?.damage?.parts?.length ? activity.damage.parts : (activity?.healing ? [activity.healing] : []);
  const out = [];
  parts.forEach((part, i) => {
    const sc = part?.scaling ?? {};
    const steps = (sc.mode === "whole") ? increase : ((sc.mode === "half") ? Math.floor(increase / 2) : 0);
    if ( !steps || !(Number(sc.number) > 0 || sc.formula) ) return;
    const more = (Number(sc.number) || 0) * steps;
    if ( more ) {
      const custom = part.custom?.enabled ? /^(\d+)d(\d+)/.exec(String(part.custom.formula ?? "").trim()) : null;
      if ( custom ) out.push({ count: Number(custom[1]) + more, faces: Number(custom[2]), part: i });
      else if ( !part.custom?.enabled && part.number && part.denomination ) out.push({ count: part.number + more, faces: Number(part.denomination), part: i });
    }
    const extra = sc.formula ? /^(\d+)d(\d+)$/.exec(String(sc.formula).trim()) : null;
    if ( extra ) out.push({ count: Number(extra[1]) * steps, faces: Number(extra[2]), part: i, formula: true });
  });
  return out;
}

/**
 * §406 : les dés attendus (`upcastDice`) absents des formules lancées. Un dé attendu est trouvé quand une formule a un terme de même
 * taille et de ce nombre, ou du double (critique). Rend les manques lisibles (« 5d8 attendu »), vide si tout y est.
 * @param {{count: number, faces: number}[]} expected
 * @param {string[]} formulas
 */
export function missingDice(expected, formulas) {
  const terms = formulas.flatMap(f => [...String(f ?? "").matchAll(/(\d+)d(\d+)/g)].map(m => ({ count: Number(m[1]), faces: Number(m[2]) })));
  return expected.filter(e => !terms.some(t => (t.faces === e.faces) && ((t.count === e.count) || (t.count === 2 * e.count))))
    .map(e => `${e.count}d${e.faces} attendu`);
}

/**
 * §601: the classes and subclasses of an actor's items — `levels` per class identifier, and the set of every class and subclass
 * identifier (a class scale is read under either: `@scale.battle-master.superiority.die`).
 */
export function classesOf(items) {
  const levels = new Map();
  const known = new Set();
  for ( const i of items ?? [] ) {
    if ( !["class", "subclass"].includes(i?.type) || !i.system?.identifier ) continue;
    known.add(i.system.identifier);
    if ( i.type === "class" ) levels.set(i.system.identifier, Number(i.system.levels) || 0);
  }
  return { levels, known };
}

/** dnd5e's `Activity#relevantLevel` for a feature: the level in the named class, else the character level (0 for a classless NPC). */
export function relevantLevel(identifier, { levels }) {
  return identifier ? (levels.get(identifier) ?? 0) : [...levels.values()].reduce((a, b) => a + b, 0);
}

/** The classes or subclasses a formula reads (`@scale.<id>.…`, `@classes.<id>.…`) that the actor does not have. */
export function classesMissing(formula, { known }) {
  return [...String(formula ?? "").matchAll(/@(?:scale|classes)\.([a-z0-9-]+)/g)].map(m => m[1]).filter(c => !known.has(c));
}

/**
 * @param {object} ctx  le contexte d'un scénario (tools/scenario.mjs)
 * @param {object} options
 * @param {string} options.kind        nom du rapport (« sorts », « aptitudes »)
 * @param {string[]} options.packs     compendiums lus
 * @param {(data: object) => boolean} options.select   les items balayés
 * @param {(data: object) => string} options.sortKey   l'ordre du balayage
 * @param {object} options.lend        retouches de `system` au prêt (un sort préparé…)
 * @param {boolean} options.consume    dépenser les ressources (emplacements)
 * @param {string} [options.caster]    le token qui lance (« Lanceur » par défaut ; une copie de PJ pour l'audit d'une fiche)
 * @param {() => Promise<{itemId: string, data: object}[]>} [options.items]  les items PROPRES du lanceur, à la place des compendiums :
 *                                     rien n'est prêté ni retiré (audit d'une fiche, `audit-pj`)
 * @param {number} [options.upcast]    §406 : lancer chaque sort ce nombre de niveaux au-dessus du sien, et ne jouer que les activités
 *                                     dont les dés montent (invariant 8)
 */
export async function sweep(ctx, { kind, packs = [], select, sortKey, lend = {}, consume, caster: casterName = "Lanceur", items, upcast = 0 }) {
  const names = Object.keys(ARENE_SORTS.tokens);
  const { tokens } = await ctx.scene();
  if ( !names.every(n => tokens.some(t => t.name === n)) ) { ctx.log("tokens de l'arène manquants : lancer tools/arene-sorts.mjs"); return; }
  const t = Object.fromEntries(await Promise.all(names.map(async n => [n, await ctx.token(n)])));
  // Un autre lanceur (copie de PJ) : le Lanceur de l'arène reste sur la scène (gardé), mais hors du balayage.
  const keep = new Set(Object.values(t).map(x => x.id));
  if ( casterName !== "Lanceur" ) { delete t["Lanceur"]; t[casterName] = await ctx.token(casterName); keep.add(t[casterName].id); }
  const caster = t[casterName];
  const grid = ARENE_SORTS.grid;
  const sceneId = (await ctx.scene()).sceneId;

  // Les items : index des compendiums, filtres du balayage — ou les items propres du lanceur.
  const docs = items ? (await items()).filter(d => select(d.data)) : [];
  for ( const packId of (items ? [] : packs) ) {
    const index = await ctx.call("list-compendium-entries", { packId });
    for ( const e of (Array.isArray(index) ? index : Object.values(index).find(Array.isArray)) ?? [] ) {
      if ( !["spell", "feat"].includes(e.type) ) continue;
      const { data } = await ctx.call("get-compendium-entry", { uuid: e.uuid });
      if ( select(data) ) docs.push({ uuid: e.uuid, data });
    }
  }
  docs.sort((a, b) => sortKey(a.data).localeCompare(sortKey(b.data)));
  const from = process.env.DEPUIS ? docs.findIndex(d => d.data.system.identifier === process.env.DEPUIS) : 0;
  const list = docs.slice(Math.max(0, from));
  ctx.log(`${list.length} item(s) à balayer`);

  const centre = async tok => { const b = await ctx.box(tok); return { x: b.x + b.width / 2, y: b.y + b.height / 2, box: b }; };
  const px = feet => (Number(feet) || 0) / 5 * grid;
  const slotsOf = async () => (await ctx.call("get-actor", { actorId: caster.actorId })).system?.spells ?? {};
  const tokenOf = tr => Object.values(t).find(x => (x.id === tr.tokenId) || (x.name === tr.name));
  /** PV et PV temporaires (acteurs liés de l'arène) : un soin en PV temporaires (Armure d'Agathys, Simulacre de vie) compte aussi. */
  const hpOf = async tok => {
    const hp = (await ctx.call("get-actor", { actorId: tok.actorId })).system?.attributes?.hp ?? {};
    return (Number(hp.value) || 0) + (Number(hp.temp) || 0);
  };

  // §601: the caster's classes and subclasses (identifier → levels). The arena's Lanceur is an NPC with none: an activity reserved to a
  // class level, or a die rolled from a class scale, cannot be played on it — a limit of the sweep, not of the engine.
  const classes = classesOf((await ctx.call("get-actor", { actorId: caster.actorId })).items);
  const levelFor = identifier => relevantLevel(identifier, classes);
  const missingClasses = formula => classesMissing(formula, classes);

  // Les effets déjà là (ceux d'une fiche de PJ : espèce, dons, objets portés) ne sont jamais retirés.
  const baseline = new Set();
  for ( const tok of Object.values(t) ) for ( const e of (await ctx.call("get-actor", { actorId: tok.actorId })).effects ?? [] ) baseline.add(e._id ?? e.id);

  /** Tout ce qu'une utilisation a laissé : effets, zones, tokens invoqués, PV, emplacements, fenêtres. */
  const cleanup = async () => {
    for ( const tok of Object.values(t) ) {
      const actor = await ctx.call("get-actor", { actorId: tok.actorId });
      for ( const e of (actor.effects ?? []).filter(x => !baseline.has(x._id ?? x.id)) ) await ctx.call("remove-embedded-effect", { documentType: "Actor", id: tok.actorId, effectId: e._id ?? e.id }).catch(() => {});
      await ctx.setHp(tok, 999);
    }
    const { objects } = await ctx.call("list-scene-objects", { sceneId, types: ["Token", "Region", "Wall", "AmbientLight", "Tile"] });
    for ( const [type, found] of Object.entries(objects ?? {}) ) {
      for ( const o of found ?? [] ) {
        if ( (type === "Token") && keep.has(o.id) ) continue;
        await ctx.call("delete-scene-object", { sceneId, type, objectId: o.id }).catch(() => {});
      }
    }
    await ctx.call("update-actor", { actorId: caster.actorId, actorData: { system: { spells: { ...SLOTS, pact: { value: 9, override: 9 } } } } });
    for ( const w of await ctx.engine("windows").catch(() => []) ) await ctx.engine("closeWindow", { id: w.id }).catch(() => {});
  };

  /** La cible et la zone d'une activité, d'après ses données. */
  const aim = async (item, activity) => {
    const s = item.system;
    // L'activité a ses propres cible et portée quand elle les surcharge — et toujours sur un don ou une aptitude, qui n'en a pas.
    const target = (activity.target?.override || !s.target) ? activity.target : s.target;
    const range = (activity.range?.override || !s.range) ? activity.range : s.range;
    const template = target?.template?.type ? target.template : null;
    const affects = target?.affects?.type ?? "";
    let who = (activity.type === "heal") || ["ally", "willing"].includes(affects) ? t["Allié"] : t["Cible"];
    if ( ((range?.units === "self") && !template) || (affects === "self") ) who = caster;
    // Une arme de corps à corps (attaque, et la Lutte d'une attaque à mains nues) vise l'ennemi au contact : à 6 m, le moteur lâchait
    // aussitôt une empoignade réussie, hors d'allonge (audit de Kaalisti, 2026-10-29).
    if ( (item.type === "weapon") && ((activity.attack?.type?.value === "melee") || ((activity.type === "save") && (s.type?.value !== "simpleR") && (s.type?.value !== "martialR"))) ) who = t["Ennemi au contact"];
    if ( !template ) return { targets: [who] };
    if ( template.type === "wall" ) return { skip: "mur posé point par point" };
    // Une taille peut être une formule du niveau du sort (Confusion : « @item.level * 5 - 10 ») : évaluée au niveau de base.
    const formula = String(template.size || 5).replace(/@item\.level/g, String(s.level ?? 0));
    const size = px(/^[\d\s+\-*/().]+$/.test(formula) ? Function(`return (${formula})`)() : 5);
    const onSelf = range?.units === "self";
    const at = await centre(onSelf ? caster : t["Cible"]);
    const near = [t["Cible"], t["Cible voisine"]];
    switch ( template.type ) {
      case "cone": case "line": case "rect": {
        // La Cible est à 20 ft : un cône de 15 ft ne l'atteindrait pas. On ne teste pas la géométrie ici, mais ce que l'item fait
        // aux créatures prises : la zone va du Lanceur jusqu'au bout de la Cible voisine.
        const c = await centre(caster);
        const far = await centre(t["Cible voisine"]);
        const start = c.box.x + c.box.width;
        const length = Math.max(size, far.box.x + far.box.width - start);
        const width = Math.max(grid * 1.5, template.type === "line" ? px(template.width || 5) : size);
        return { targets: near, area: { shape: "rectangle", x: start, y: far.y - width / 2, width: length, height: width } };
      }
      case "cube": case "square":
        return { targets: near, area: { shape: "rectangle", x: at.x - size / 2, y: at.y - size / 2, width: size, height: size } };
      default:
        // Une émanation autour du Lanceur : l'ennemi au contact et l'Allié y sont (le Lanceur n'est pas une cible de sa propre zone).
        return { targets: onSelf ? [t["Ennemi au contact"], t["Allié"]] : near, area: { shape: "circle", x: at.x, y: at.y, radius: size } };
    }
  };

  const report = [];
  await cleanup();
  for ( const { uuid, itemId: own, data } of list ) {
    const s = data.system;
    const ident = s.identifier;
    const isSpell = data.type === "spell";
    const row = { name: data.name, identifier: ident, level: isSpell ? s.level : (s.requirements ?? ""),
      engine: Object.keys(CONTENT[ident] ?? {}).filter(k => k !== "source"), runs: [], notes: [] };
    report.push(row);
    if ( CONTENT[ident]?.teleport || CONTENT[ident]?.pointWall ) { row.notes.push(`non joué : ${CONTENT[ident]?.teleport ? "téléportation" : "mur point par point"} (attend un clic)`); continue; }
    // §406 : en montée, seuls les sorts dont une activité a des dés qui montent, et qui existent à ce niveau.
    const cast = isSpell ? (s.level ?? 0) + upcast : null;
    if ( upcast && (!isSpell || !(s.level >= 1) || (cast > 9)
      || !Object.values(s.activities ?? {}).some(a => upcastDice(a, upcast).length)) ) { report.pop(); continue; }
    if ( upcast ) row.level = `${s.level} → ${cast}`;
    let itemId = own;
    if ( !own ) try { itemId = await ctx.ensureItem(caster, uuid, { system: lend }); }
    catch ( err ) { row.notes.push(`prêt impossible : ${err.message}`); continue; }
    for ( const activity of Object.values(s.activities ?? {}) ) {
      const label = `${activity.type}${activity.name ? ` « ${activity.name} »` : ""}`;
      if ( SKIPPED_TYPES.has(activity.type) ) { row.notes.push(`${label} : non joué`); continue; }
      const expected = upcast ? upcastDice(activity, upcast) : [];
      if ( upcast && !expected.length ) continue;
      // Une activité « rider » qu'un enchantement de l'item donne à sa cible (l'attaque de l'arme de pacte) : dnd5e la cache sur
      // l'item source (`isHidden`, `isRider`) et en refuse l'usage ; elle se joue sur l'arme enchantée.
      const rider = Object.values(s.activities ?? {}).some(a => (a.effects ?? []).some(e => (e.riders?.activity ?? []).includes(activity._id)));
      if ( rider ) { row.notes.push(`${label} : rider d'enchantement, joué sur l'objet enchanté`); continue; }
      // Les dégâts d'un châtiment se lancent après le coup d'une arme (§107) : utilisés seuls, ils frapperaient le Lanceur.
      if ( CONTENT[ident]?.smite && (activity.type === "damage") ) { row.notes.push(`${label} : non joué (après un coup d'arme)`); continue; }
      const run = { activity: label, issues: [] };
      row.runs.push(run);
      const bad = msg => run.issues.push(msg);
      try {
        const plan = await aim(data, activity);
        if ( plan.skip ) { run.skipped = plan.skip; continue; }
        // §601: a level gate (dnd5e 6.1 `visibility.level`, read against `relevantLevel`): dnd5e hides the activity and refuses its use
        // below that level — Disappearing Step at Warlock 6, Staggering Blow at Barbarian 13 (Player's Handbook 3.0.0).
        const gate = activity.visibility?.level;
        if ( !isSpell && hiddenAtLevel(gate, levelFor(activity.visibility?.identifier)) ) {
          run.skipped = `réservée au niveau ${gate.min ?? 0}${(gate.max != null) ? `–${gate.max}` : ""} (${activity.visibility?.identifier || "personnage"}), absent du ${casterName}`;
          continue;
        }
        // §601: a die the engine rolls from the activity's own roll formula after the use (`rolledAc`: Evasive Footwork, Bait and Switch
        // roll the Battle Master's superiority die) — without that class scale nothing is rolled, so nothing is placed, and no error shows.
        const rolledFrom = (CONTENT[ident]?.rolledAc?.activity === activity._id) ? missingClasses(activity.roll?.formula) : [];
        if ( !isSpell && rolledFrom.length ) { run.skipped = `dé lancé d'une échelle de classe (${rolledFrom.join(", ")}) absente du ${casterName}`; continue; }
        if ( activity.type === "heal" ) await ctx.setHp(t["Allié"], 500);
        const hp0 = new Map();
        for ( const tok of Object.values(t) ) hp0.set(tok.id, await hpOf(tok));
        const slots0 = await slotsOf();
        await ctx.clientErrors();
        // Une question du moteur ou de dnd5e chez le MJ (cible consentante ?, caractéristique du Maléfice, rituel ou emplacement…) :
        // première option, notée dans le rapport. Elle peut tenir l'utilisation en suspens : on la cherche pendant et juste après.
        const known = new Set(((await ctx.call("list-dialogs", {}).catch(() => null))?.windows ?? []).map(w => w.id));
        let done = false;
        let ritualAsked = false;
        const using = ctx.use({ tokenId: caster.id, itemId, activityId: activity._id, targetTokenIds: plan.targets.map(x => x.id),
          consume, ...(plan.area ? { area: plan.area } : {}), ...(upcast ? { usageConfig: { scaling: upcast, spell: { slot: `spell${cast}` } } } : {}) })
          .catch(err => ({ used: false, reason: err.message })).finally(() => { done = true; });
        for ( let after = 0; after < 4; ) {
          const r = await ctx.call("list-dialogs", { dialogsOnly: true, excludeIds: [...known], waitMs: 1500, details: true }).catch(() => null);
          for ( const d of r?.windows ?? [] ) {
            known.add(d.id);
            // Rituel ou emplacement : l'emplacement, pour que l'invariant de la dépense se vérifie.
            const buttons = (d.buttons ?? []).filter(x => !/cancel|annuler|close|fermer/i.test(`${x.action ?? ""} ${x.label ?? ""}`));
            const b = buttons.find(x => /slot|emplacement/i.test(x.label ?? "")) ?? buttons[0] ?? d.buttons?.[0];
            if ( !b ) continue;
            await ctx.call("answer-dialog", { id: d.id, button: b.action ?? b.label }).catch(() => {});
            if ( /slot|emplacement/i.test(b.label ?? "") ) ritualAsked = true;
            row.notes.push(`${label} : fenêtre « ${String(d.title ?? "").slice(0, 60)} » → ${b.label ?? b.action}`);
          }
          if ( done ) after++;
        }
        const used = await using;
        // §139 : la question « rituel ou emplacement » annule l'utilisation et la relance avec la réponse, hors de `use-activity`.
        if ( !used?.used && ritualAsked ) { run.skipped = "relancé par le moteur après la question rituel / emplacement (§139)"; continue; }
        if ( !used?.used ) { bad(`pas d'utilisation : ${used?.reason ?? "?"}`); continue; }

        // 2. La résolution.
        let r = null;
        if ( used.usageMessageId ) {
          for ( let i = 0; (i < 8) && !r; i++ ) { r = await ctx.resolution(used.usageMessageId); if ( !r ) await pause(500); }
          if ( r ) {
            // `use-activity` coupe l'enchaînement des jets (`subsequentActions: false`, §233) : les dégâts ou le soin d'une activité
            // sans jet d'attaque se lancent comme le bouton de la carte.
            if ( /^awaiting(Rolls|Damage|Healing)$/.test(r.step ?? "") ) await ctx.engine("rollCard", { messageId: used.usageMessageId }).catch(() => {});
            // 60 s : avec le journal de discussion du MJ masqué, Dice So Nice ne révèle pas ses jets et chaque attente des dés 3D va à son maximum
            // (8 s) — une arme à deux jets (attaque, dégâts) et un châtiment dépassaient 25 s (audit de Kaalisti, 2026-10-29).
            try { r = await ctx.settle(used.usageMessageId, { timeoutMs: 60000 }); }
            catch ( err ) { bad(`résolution bloquée : ${err.message.replace(/^résolution \S+ /, "")}`); }
          }
        }
        // §401 : une zone qui n'agit pas à sa pose (`quietPose` : Tempête de neige, Nuage nauséabond) n'ouvre pas de résolution — ceux
        // qui sont dedans sauvegardent au début de leur tour.
        const quiet = CONTENT[ident]?.quietPose === true;
        if ( ["attack", "save"].includes(activity.type) && !r && !quiet ) bad("aucune résolution du moteur");
        await pause(1500);
        // Un sort à projectiles (Décharge occulte à 2 rayons, Rayon ardent) enchaîne ses projectiles après la première résolution : on
        // attend que les PV de la Cible ne bougent plus, sinon un rayon tardif tombait dans l'item suivant (audit de Kaalisti, 2026-10-29).
        if ( CONTENT[ident]?.projectiles ) {
          let last = await hpOf(t["Cible"]);
          for ( let quiet = 0, i = 0; (quiet < 3) && (i < 30); i++ ) {
            await pause(2000);
            const now = await hpOf(t["Cible"]);
            quiet = (now === last) ? quiet + 1 : 0;
            last = now;
          }
        }
        run.step = r?.step;

        // 3. Les PV.
        for ( const tr of r?.targets ?? [] ) {
          const tok = tokenOf(tr);
          if ( !tok || ((tr.damage?.applied ?? tr.healing?.applied ?? null) === null) ) continue;
          const delta = hp0.get(tok.id) - await hpOf(tok);
          const applied = Number(tr.damage?.applied ?? 0) - Number(tr.healing?.applied ?? 0);
          if ( delta !== applied ) bad(`${tok.name} : PV ${hp0.get(tok.id)} → ${hp0.get(tok.id) - delta}, consigné ${applied}`);
        }

        // 4. Les effets.
        const declared = (activity.effects ?? []).map(e => e._id);
        // Un enchantement se pose sur un item (l'arme), pas sur une créature : le Lanceur n'en porte pas.
        if ( declared.length && !CONTENT[ident]?.zoneEffects && (activity.type !== "enchant") && !quiet ) {
          const affected = r?.targets?.length
            ? r.targets.filter(tr => (tr.hit !== false) && (tr.save?.success !== true) && !tr.unaffected).map(tokenOf).filter(Boolean)
            : plan.targets;
          for ( const tok of affected ) {
            const on = await ctx.effectsFrom(tok, ident);
            if ( on.filter(e => !(e.statuses ?? []).includes("concentrating")).length ) continue;
            // Ce que la cible porte quand même (un état posé par le moteur sous une autre origine) : pour trier le constat.
            const worn = ((await ctx.call("get-actor", { actorId: tok.actorId })).effects ?? []).filter(e => !baseline.has(e._id ?? e.id))
              .map(e => `${e.name}${e.origin ? ` ← ${String(e.origin).split(".").slice(-2).join(".")}` : ""}`);
            const tr = r?.targets?.find(x => tokenOf(x) === tok);
            bad(`${tok.name} : aucun effet de l'item (${declared.length} déclaré(s) ; sauvegarde ${tr?.save?.total ?? "?"}${tr?.save ? (tr.save.success ? " réussie" : " ratée") : ""} ; porte : ${worn.join(", ") || "rien"})`);
          }
          const touched = new Set((r?.targets ?? []).map(tr => tr.name).concat(plan.targets.map(x => x.name), [caster.name]));
          // §401 : une aura (Aura de vie, Aura sacrée, Passage sans trace) pose son effet sur les alliés dans son rayon : pas un défaut.
          if ( !CONTENT[ident]?.aura ) for ( const tok of Object.values(t) ) {
            if ( !touched.has(tok.name) && (await ctx.effectsFrom(tok, ident)).length ) bad(`${tok.name} : effet de l'item posé hors des cibles`);
          }
        }

        // 5. La concentration.
        // Seule l'activité qui lance le sort (elle prend l'emplacement) commence la concentration : pas « Déplacer les lumières ».
        if ( isSpell && (s.properties ?? []).includes("concentration") && (activity.consumption?.spellSlot !== false) ) {
          const on = await ctx.effectsFrom(caster, ident);
          // §401 : toutes les cibles ont réussi leur sauvegarde ou ne pouvaient pas être affectées — la concentration tombe d'elle-même
          // (réglage `endUnaffected`) : pas un défaut.
          const nobody = !!r?.targets?.length && r.targets.every(tr => tr.unaffected || (tr.save?.success === true) || (tr.hit === false));
          if ( !on.some(e => (e.statuses ?? []).includes("concentrating")) && !nobody ) bad("Lanceur non concentré");
        }

        // 6. L'emplacement.
        if ( isSpell && consume && (s.level >= 1) ) {
          const slots1 = await slotsOf();
          const spent = Object.keys(SLOTS).map(k => [k, (slots0[k]?.value ?? 0) - (slots1[k]?.value ?? 0)]).filter(([, n]) => n);
          const consumes = activity.consumption?.spellSlot !== false;
          if ( consumes && !((spent.length === 1) && (spent[0][0] === `spell${upcast ? cast : s.level}`) && (spent[0][1] === 1)) ) bad(`emplacement : ${spent.map(([k, n]) => `${k} −${n}`).join(", ") || "aucun dépensé"}`);
          if ( !consumes && spent.length ) bad(`emplacement dépensé par une activité qui n'en prend pas (${spent.map(([k]) => k).join(", ")})`);
        }

        // 8. §406 : les dés du niveau de lancement, lus sur le jet de dégâts ou de soin de la résolution.
        if ( upcast ) {
          const id = r?.damageRoll?.messageId ?? null;
          const m = id ? ((await ctx.call("list-chat-messages", { limit: 80 })).messages ?? []).find(x => x.id === id) : null;
          const formulas = (m?.rolls ?? []).map(raw => ((typeof raw === "string") ? JSON.parse(raw) : raw)?.formula).filter(Boolean);
          run.dice = formulas;
          if ( !id ) run.skipped = `pas de jet de dégâts dans la résolution (${r?.step ?? "pas de résolution"}${r?.targets?.[0]?.hit === false ? ", raté" : ""})`;
          else for ( const miss of missingDice(expected, formulas) ) bad(`niveau ${cast} : ${formulas.join(" + ") || "?"} — ${miss}`);
        }

        // 7. La console (les erreurs connues hors moteur sont filtrées par le lanceur, `ctx.clientErrors`).
        const errors = await ctx.clientErrors();
        if ( process.env.PILE ) for ( const e of errors ) console.log(JSON.stringify(e).slice(0, 3000));
        // Une aptitude prêtée hors de sa classe : ses formules citent une échelle ou un niveau que le Lanceur n'a pas.
        if ( !isSpell && errors.length && /@(scale|classes)\./.test(JSON.stringify(activity)) ) {
          run.issues.length = 0;
          run.skipped = "formules de classe (échelle, niveau) absentes du Lanceur";
          continue;
        }
        for ( const e of errors ) bad(`erreur : ${[e.message ?? e.text ?? e, e.stack ?? ""].join(" ").replace(/\s+/g, " ").slice(0, process.env.PILE ? 1500 : 200)}`);
      }
      catch ( err ) { bad(`interrompu : ${err.message.slice(0, 200)}`); }
      finally { await cleanup(); }
    }
    if ( !own ) await ctx.call("remove-embedded-item", { documentType: "Actor", id: caster.actorId, itemId }).catch(() => {});
    const issues = row.runs.flatMap(x => x.issues.map(i => `${x.activity} — ${i}`));
    ctx.log(`${issues.length ? "✗" : "✓"} ${data.name} (${row.level})${issues.length ? ` : ${issues.join(" ; ")}` : ""}${row.notes.length ? ` [${row.notes.join(" ; ")}]` : ""}`);
    for ( const i of issues ) ctx.expect(false, `${data.name} : ${i}`);
  }

  const date = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
  mkdirSync("prive/balayages", { recursive: true });
  writeFileSync(`prive/balayages/${kind}-${date}.json`, JSON.stringify(report, null, 1));
  const spells = kind === "sorts";
  const md = [`| ${spells ? "Sort" : "Item"} | ${spells ? "Niv." : "Niv. / prérequis"} | Moteur | Constats |`, "|---|---|---|---|"].concat(report.map(r => {
    const issues = r.runs.flatMap(x => x.issues.map(i => `${x.activity} : ${i}`).concat(x.skipped ? [`${x.activity} : non joué (${x.skipped})`] : [])).concat(r.notes);
    return `| ${r.name} | ${r.level} | ${r.engine.join(", ")} | ${issues.join(" ; ").replace(/\|/g, "/") || "✓"} |`;
  }));
  writeFileSync(`prive/balayages/${kind}-${date}.md`, md.join("\n") + "\n");
  ctx.log(`rapport : prive/balayages/${kind}-${date}.md`);
}
