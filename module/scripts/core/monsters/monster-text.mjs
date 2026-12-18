/**
 * K1 (repasse des créatures, SPEC §322) : ce que le texte anglais d'origine d'une capacité de monstre dit de la FIN de ses états, et que
 * le Monster Manual 2024 n'écrit dans aucune donnée — les Tentacules du Charognard rampant, le Souffle euphorisant, les Spores du Vrock
 * « rejouent la sauvegarde à la fin de chacun de leurs tours » ; le Regard du Basilic et le Souffle de la Gorgone ont un premier échec
 * (Entravé) et un second (Pétrifié) ; le Souffle soporifique et le Regard du Chacal-garou « prennent fin si la cible subit des dégâts ».
 * Les règles de dnd5e ne le jouent pas : sans ce texte, l'état dure la minute entière (54 écarts hauts de la repasse).
 *
 * Lu comme M4 (`core/effects/durations.mjs`) et M1 (`core/monsters/multiattack.mjs`) : le texte anglais, gardé par Babele sous un monde traduit. Rend des
 * déclarations du schéma du contenu (`triggers`, `via: "effect"`), que le contenu livré par identifiant remplace s'il en déclare.
 * Une capacité à plusieurs issues (Rayons oculaires : charme, paralysie, sommeil…) est lue par segment, et chaque règle ne vaut que pour
 * les effets dont l'état est nommé dans son segment (`fromEffect`).
 *
 * Pur : des chaînes et des objets simples.
 */

const CONDITIONS = ["blinded", "charmed", "deafened", "frightened", "grappled", "incapacitated", "invisible", "paralyzed", "petrified",
  "poisoned", "prone", "restrained", "stunned", "unconscious"];

/** Texte lisible : enrichers résolus en « … » sauf les références d'état (« &Reference[Paralyzed] » → « Paralyzed »). */
export function plainText(html) {
  return String(html ?? "")
    .replace(/&(?:amp;)?Reference\[([A-Za-z]+)[^\]]*\](?:\{([^}]*)\})?/g, (_, id, label) => label || id)
    .replace(/@UUID\[[^\]]*\]\{([^}]*)\}/g, "$1")
    .replace(/\[\[[^\]]*\]\](?:\{([^}]*)\})?/g, (_, label) => label || "…")
    .replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/[’]/g, "'")
    .replace(/\s+/g, " ").trim();
}

/**
 * Les segments d'une capacité à plusieurs issues : « 1: Charm Ray. … 2: Paralyzing Ray. … » (Rayons oculaires), « First Roar. … Second
 * Roar. … » (Rugissement du Sphinx de la vaillance), sinon le texte entier. « First Failure: » (deux-points) n'en coupe pas.
 */
function segments(text) {
  const parts = text.split(/(?=\b\d{1,2}\s*:\s*[A-Z][A-Za-z' ]{2,40}\.)|(?=\b(?:First|Second|Third|Fourth|Fifth) [A-Z][a-z]+\.\s)/);
  return parts.length > 1 ? parts : [text];
}

/** Les états nommés dans un passage (« has the Paralyzed condition »). */
export function conditionsIn(text) {
  return CONDITIONS.filter(c => new RegExp(`\\b${c}\\b`, "i").test(text));
}

/**
 * Les règles de fin lues dans un segment.
 * @returns {{resave: {on: string, tally?: object}|null, endsOnDamage: boolean, resaveOnDamage: boolean}}
 */
export function readEndings(text) {
  let resave = null;
  // Premier échec puis second : « First Failure: … repeats the save at the end of its next turn … Second Failure: … has the Petrified
  // condition », ou « … until the end of its next turn, at which point / when it repeats the save. Second Failure: … ».
  const second = text.match(/\bSecond Failure\s*:\s*([^]*)$/i);
  if ( second && /\b(?:repeats? the save at the end of its next turn|end of its next turn,? (?:at which point|when) it repeats the save)\b/i.test(text.slice(0, second.index)) ) {
    const [stage, after] = second[1].split(/\binstead of\b/i);
    const status = conditionsIn(stage)[0] ?? null;
    // #349 (§658): "… has the Petrified condition instead of the Restrained condition" — the second condition replaces the first.
    const replaces = (status && (after !== undefined)) ? (conditionsIn(after.split(".")[0]).find(c => c !== status) ?? null) : null;
    resave = { on: "endOfTurn", tally: { successes: 1, failures: 1, ...(status ? { status } : {}), ...(replaces ? { replaces } : {}) } };
  } else {
    // « repeats the save at the end of each of its turns », ou « At the end of each of its turns, the target repeats the … save »
    // (Griffe bannissante de l'Arcanaloth, Création de tourbillon du Djinn, Frayeur du Quasit).
    const m = text.match(/\brepeats? the (?:[A-Za-z…]+ )?sav(?:e|ing throw) at the (end|start) of each of its turns\b/i)
      ?? text.match(/\bAt the (end|start) of each of its turns, the target repeats the (?:[A-Za-z…]+ )?sav(?:e|ing throw)\b/i);
    if ( m ) resave = { on: m[1].toLowerCase() === "end" ? "endOfTurn" : "startOfTurn" };
  }
  // « … for 1 minute or until it takes damage », « This effect ends for the target if it takes damage », « The condition ends if the
  // target takes damage », « succeeds automatically … if it takes damage » (Bourdonnement du Chasme). Pas « whenever it takes damage »
  // (sauvegarde rejouée), ni « an X condition, which ends early if … » (Dard du Pseudodragon : seul l'Inconscient tombe, pas l'effet),
  // ni les dégâts subis ailleurs (« takes damage while … »).
  const endsOnDamage = /\b(?:until (?:it|the target) takes damage|(?:the (?:effect|condition) )?ends?(?: for the target)? if (?:it|the target) takes damage|(?:succeeds|ends) automatically[^.]*\bif it takes damage)\b/i.test(text)
    && !/\bwhich ends early if the target takes damage\b/i.test(text);
  const resaveOnDamage = /\brepeats? the (?:[A-Za-z]+ )?save (?:whenever|each time) it takes damage\b/i.test(text);
  return { resave, endsOnDamage, resaveOnDamage };
}

/** L'activité d'un segment numéroté (« 9: Disintegration Ray. » → l'activité nommée « 9: … »), ou null. */
function activityOfSegment(part, activities) {
  const n = part.match(/^\s*(\d{1,2})\s*:/)?.[1];
  if ( !n ) return null;
  return activities.find(a => new RegExp(`^\\s*${n}\\s*:`).test(a.name ?? ""))?.id ?? null;
}

const DEATH = /\b(?:dies|die|kills? (?:it|the target)|is killed|disintegrates?|turns? to dust|dissolves? into ash)\b/i;
// Ce qui, AVANT les 0 PV, montre que la phrase parle d'autre chose que de la cible tuée (le porteur, un objet, une stabilisation).
const NOT_THE_TARGET = /\b(?:only if|instead|becomes Stable|tome|gem|rope|bag|canister|limb|body|possession|curse)\b/i;

/**
 * K2 (SPEC §323) : la mort que le texte promet, lue dans une capacité de monstre.
 *  - « If this damage reduces the target to 0 Hit Points, it dies / the X kills it / it disintegrates into dust », « A Humanoid reduced
 *    to 0 Hit Points by this damage dies », « A creature dies and turns to dust if reduced to 0 Hit Points by this attack » →
 *    `killsAtZero` (avec `types: ["humanoid"]`, `sizeAtMost` quand le texte les dit, `activities` pour un segment numéroté) ;
 *  - « If the target has N Hit Points or fewer, it dies / it drops to 0 Hit Points. Otherwise … damage » → `hpTiers` : à N PV ou moins,
 *    pas de dégâts, mort (`statuses: ["dead"]`) ou PV à 0 (`zero: true` — la règle des 0 PV du moteur décide ensuite) ; au-dessus, les
 *    dégâts sans l'effet « Mort » que la donnée pose d'office (Toucher de la mort d'Ankhtepot).
 * Pas les phrases qui parlent du porteur (« dies only if… », le tome, la gemme), ni « becomes Stable », ni « rises as », ni « instead ».
 * @param {string} html
 * @param {{activities?: Array<{id: string, name: string}>, effects?: Array<{id: string, statuses: string[]}>}} [data]
 * @returns {{killsAtZero?: object|true, hpTiers?: object[]}}
 */
export function monsterDeaths(html, { activities=[], effects=[] }={}) {
  const text = plainText(html);
  const out = {};
  if ( !text ) return out;
  const parts = segments(text);
  const kills = [];
  for ( const part of parts ) {
    const activity = (parts.length > 1) ? activityOfSegment(part, activities) : null;
    if ( (parts.length > 1) && !activity ) continue;
    for ( const sentence of part.split(/(?<=\.)\s+/) ) {
      const zero = sentence.search(/\b0 Hit Points\b/i);
      if ( (zero < 0) || !DEATH.test(sentence) || /\bbecomes Stable\b/i.test(sentence) ) continue;
      const before = sentence.slice(0, zero);
      if ( NOT_THE_TARGET.test(before) || !/\b(?:target|creature|Humanoid)\b/i.test(before) ) continue;
      const rule = {};
      if ( /\bHumanoid\b/.test(sentence) ) rule.types = ["humanoid"];
      const size = sentence.match(/\b(Tiny|Small|Medium|Large|Huge) or smaller\b/i)?.[1];
      if ( size ) rule.sizeAtMost = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge" }[size.toLowerCase()];
      if ( activity ) rule.activities = [activity];
      kills.push(rule);
    }
    const tier = part.match(/\bIf the (?:target|creature|[a-z]+|…) has (\d+) Hit Points or fewer, it (dies|drops to 0 Hit Points)\b/i);
    if ( tier ) {
      const atMost = Number(tier[1]);
      const low = { atMost, damage: false, ...(/^dies$/i.test(tier[2]) ? { statuses: ["dead"] } : { zero: true }), ...(activity ? { activities: [activity] } : {}) };
      const deadEffects = effects.filter(e => (e.statuses ?? []).includes("dead")).map(e => e.id);
      const high = deadEffects.length ? { effects: effects.filter(e => !deadEffects.includes(e.id)).map(e => e.id) } : {};
      if ( activity ) high.activities = [activity];
      out.hpTiers = [...(out.hpTiers ?? []), low, high];
    }
  }
  if ( kills.length ) {
    const merged = {};
    if ( kills.every(k => k.types) ) merged.types = kills[0].types;
    if ( kills.every(k => k.sizeAtMost) ) merged.sizeAtMost = kills[0].sizeAtMost;
    if ( kills.every(k => k.activities) ) merged.activities = [...new Set(kills.flatMap(k => k.activities))];
    out.killsAtZero = Object.keys(merged).length ? merged : true;
  }
  return out;
}

/**
 * K3 (SPEC §324) : un seul des effets de la capacité, quand le texte le dit — dnd5e pose sinon tous ceux de l'activité.
 *  - « a condition determined by rolling 1d4: on a 1, Charmed; on a 2, Frightened… » → `{ effects: "one", roll: true, order }` (les
 *    effets dans l'ordre où le texte nomme leurs états) ;
 *  - « the Charmed or Frightened condition (the X's choice) » → `{ effects: "one" }` ;
 *  - « X chooses a damage type » (un effet par type dans la donnée : Malédiction de l'Œil omniscient) → `{ effects: "one" }`.
 * Pas une capacité à plusieurs segments (Rayons oculaires : le dé choisit l'activité, pas l'effet).
 * @param {string} html
 * @param {Array<{id: string, statuses: string[]}>} effects
 * @returns {{effects: "one", roll?: true, order?: string[]}|null}
 */
export function monsterChoice(html, effects=[]) {
  const text = plainText(html);
  if ( !text || (effects.length < 2) || (segments(text).length > 1) ) return null;
  const rolled = text.match(/\b(?:determined by rolling|roll(?:ing)? (?:a )?)1?d(\d+)\b([^]*)$/i);
  if ( rolled ) {
    const rest = rolled[2].slice(0, 400);
    const order = [];
    for ( const m of rest.matchAll(/\bon an? \d+\s*,\s*(?:the target has the )?([A-Za-z]+)/gi) ) {
      const e = effects.find(x => (x.statuses ?? []).includes(m[1].toLowerCase()) && !order.includes(x.id));
      if ( e ) order.push(e.id);
    }
    if ( order.length >= 2 ) return { effects: "one", roll: true, order };
  }
  if ( /\bthe [A-Za-z]+ or [A-Za-z]+ condition \([^)]*\bchoice\)/i.test(text) ) return { effects: "one" };
  // « suffers one of the following effects of the X's choice » (Cimeterre de l'Amiral pirate), « shape-shifts to resemble a rat (…),
  // a raven (…), or a spider (…) » (Changement d'aspect du Diablotin, du Quasit : une forme à la fois).
  if ( /\bone of the following effects(?: of the [^.:]*'s choice| \([^)]*\bchoice\))/i.test(text) ) return { effects: "one" };
  // « the target has the X's choice of (A) the Charmed condition … or (B) the Prone condition » (Distorsion psychique du Githzerai,
  // Galvaniser les alliés d'Ez d'Avenir).
  if ( /\bchoice of \(A\)[^]*\bor \(B\)/i.test(text) ) return { effects: "one" };
  if ( /\bshape-shifts? to resemble an? [A-Za-z -]+ \([^)]*\), an? [A-Za-z -]+ \([^)]*\),? or an? [A-Za-z -]+/i.test(text) ) return { effects: "one" };
  if ( /\bchooses a damage type\b/i.test(text) ) return { effects: "one" };
  return null;
}

/**
 * K6 (SPEC §327) : ce que le texte d'une capacité de monstre dit des Réactions.
 *  - une parade : une activité de Réaction dont la réponse « adds N to its AC against that attack » (Contre-attaque du Commandant,
 *    Riposte du Capitaine pirate, Posture défensive, Tourbillon de sable) → la déclaration de la Parade du MM (`isHit`, `use`, `penalty`
 *    de N, ou du bonus de maîtrise quand le texte renvoie à une valeur calculée) ; « melee attack » dans le déclencheur : contre le corps à
 *    corps seulement ;
 *  - « can't take Reactions » → `noReactions` (le porteur d'un effet de l'item) ; « either an action or a Bonus Action », « an action or
 *    a Bonus Action, not both » → `actionOrBonus`.
 * @param {string} html
 * @param {{reaction?: boolean}} [data]  l'item a-t-il une activité de Réaction
 * @returns {{triggers?: object[], noReactions?: true, actionOrBonus?: true}}
 */
export function monsterReactions(html, { reaction=false, acEffect=null }={}) {
  const text = plainText(html);
  const out = {};
  if ( !text ) return out;
  if ( reaction ) {
    // K12 (§333) : aussi « against melee attack rolls (including the triggering attack) until the start of its next turn » (Posture
    // défensive) — l'effet « +N CA » de l'item dure alors jusqu'au début de son tour.
    const ac = text.match(/\badds? (\d+|…) to its AC against (?:that|the|the triggering) attack/i)
      ?? text.match(/\badds? (\d+|…) to its AC against (?:melee )?attack rolls \(including the triggering attack\)/i);
    if ( ac ) {
      const melee = /\bTrigger\s*:[^]*?\bmelee attack\b/i.test(text.split(/\bResponse\s*:/i)[0] ?? "");
      // La donnée porte l'effet « +N CA » (Contre-attaque, Riposte, Tourbillon de sable) : comme Bouclier — proposée si N peut faire
      // rater le coup, l'effet posé, le coup rejugé. Sans effet (Parade) : le bonus retiré au jet.
      if ( Number.isFinite(acEffect) ) out.triggers = [{ on: "isHit", if: { "hit.stoppableBy": acEffect, ...(melee ? { "activity.isMelee": true } : {}) }, do: [{ type: "use" }] }];
      else out.triggers = [{ on: "isHit", ...(melee ? { if: { "activity.isMelee": true } } : {}),
        do: [{ type: "use" }, { type: "penalty", formula: /^\d+$/.test(ac[1]) ? ac[1] : "@prof" }] }];
    }
  }
  // Une capacité à rayons numérotés : la restriction d'un rayon vaudrait pour tous ses effets — laissée.
  if ( segments(text).length > 1 ) return out;
  if ( /\bcan(?:'|no)t take (?:any )?Reactions\b/i.test(text) ) out.noReactions = true;
  if ( /\b(?:either )?an action or a Bonus Action(?:,? (?:but )?not both)?\b[^.]*\b(?:on|during) its turn\b|\bcan take (?:only )?(?:either )?an action or a Bonus Action\b/i.test(text) ) out.actionOrBonus = true;
  return out;
}

/**
 * K7 (SPEC §328) : ce que la capacité inflige à son porteur tour après tour, et les soins qu'elle bloque.
 *  - « the target takes [[/damage … activity=<id>]] damage at the start (end) of each of its turns », « loses […] Hit Points at the start of
 *    each of its turns » → `{ on: startOfTurn|endOfTurn, via: "effect", do: [{ type: "damage", to: "bearer", activity }] }`, pour les
 *    effets dont la phrase nomme l'état (« While Poisoned », « Until the grapple ends » → Agrippé), sinon pour tous ; pas une créature
 *    avalée ou engloutie (la brique Avaler s'en charge, §18.17), ni des dégâts que le porteur inflige autour de lui (« deals … to any
 *    creature ») ;
 *  - « can't regain Hit Points » (le texte parle de la cible) → `blocksHealing`.
 * Lit le HTML brut : l'enricher `[[/damage … activity=…]]` nomme l'activité de dégâts de la capacité.
 * @param {string} html
 * @param {Array<{id: string, statuses: string[]}>} [effects]
 * @returns {{triggers?: object[], blocksHealing?: true}}
 */
export function monsterRecurring(html, effects=[], activities=[]) {
  const raw = String(html ?? "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;/g, "'")
    .replace(/\s+/g, " ");
  const out = {};
  const triggers = [];
  // §334 : un enricher sans activité (« [[/damage average]] », ou « 3 ([[/r 1d6]]) Piercing damage ») — l'unique activité de dégâts.
  const damageActivities = activities.filter(a => a.type === "damage");
  for ( const sentence of raw.split(/(?<=\.)\s+(?=[A-Z])/) ) {
    // §334 : « at the start of each of the water elemental's turns » — le tour de la créature qui a posé l'effet (`originTurnStart`).
    const turn = sentence.match(/\bat the (start|end) of each of (its|the [^.]*?['’]s|his|her) turns\b/i);
    const moment = turn?.[1];
    const ofOrigin = !!turn && /^the /i.test(turn[2]);
    if ( ofOrigin && (moment.toLowerCase() !== "start") ) continue;
    const activity = sentence.match(/\[\[\/damage[^\]]*\bactivity=([A-Za-z0-9]{16})/)?.[1]
      ?? (((/\[\[\/damage\b/.test(sentence) || /\bdamage\b/i.test(sentence)) && (damageActivities.length === 1)) ? damageActivities[0].id : null);
    if ( !moment || !activity ) continue;
    if ( /\b(?:swallowed|engulfed)\b/i.test(sentence) || /\bdeals?\b[^.]*\bto (?:any|each) creature\b/i.test(sentence) ) continue;
    if ( !/\b(?:takes|loses)\b/i.test(sentence) ) continue;
    const named = conditionsIn(plainText(sentence).replace(/\bgrapple\b/i, "grappled"));
    const ids = effects.filter(e => (e.statuses ?? []).some(s => named.includes(s))).map(e => e.id);
    const on = ofOrigin ? "originTurnStart" : (moment.toLowerCase() === "start" ? "startOfTurn" : "endOfTurn");
    const step = { type: "damage", to: "bearer", activity };
    if ( ids.length && (ids.length < effects.length) ) for ( const id of ids ) triggers.push({ on, via: "effect", fromEffect: id, do: [step] });
    else triggers.push({ on, via: "effect", do: [step] });
  }
  // Plusieurs dégâts récurrents pour tous les effets à la fois (deux sérums de la Seringue) : lequel va avec quel effet n'est pas dit.
  const ambiguous = triggers.filter(t => !t.fromEffect).length > 1;
  const text = plainText(html);
  // Rayons numérotés : la règle d'un rayon vaudrait pour tous ses effets — laissée.
  const several = segments(text).length > 1;
  if ( triggers.length && !ambiguous && !several ) out.triggers = triggers;
  if ( !several && /\bthe target can(?:'|’|no)t regain Hit Points\b|\bUntil (?:this poison|the curse) ends, the target can(?:'|’|no)t regain Hit Points\b/i.test(text) ) out.blocksHealing = true;
  // « Whenever the golem is subjected to Fire damage, it (takes no damage and instead) regains … Hit Points equal to the Fire damage dealt ».
  const absorbs = [...text.matchAll(/\bWhenever (?:the )?[^.]*? is subjected to ([A-Za-z]+) damage, (?:it takes no damage and instead )?(?:it )?regains a number of Hit Points equal to the \1 damage dealt/gi)]
    .map(m => m[1].toLowerCase());
  if ( absorbs.length ) out.absorbsDamage = [...new Set(absorbs)];
  return out;
}

/**
 * K8 (SPEC §329) : poussées et tractions d'une capacité de monstre — « the target is pushed up to 10 feet straight away from the X »,
 * « pulled up to 15 feet straight toward the X » → `{ on: failedSave|hit, do: [{ type: "move", mode, distance, units: "ft" }] }` ; « If the
 * target is a Huge or smaller creature » / « Large or smaller » → `if: { "target.sizeAtMost" }`. Sur une sauvegarde : après « Failure » ;
 * sinon sur une attaque : au toucher. Pas une distance renvoyée à une valeur calculée (« pushed up to … »), ni « into the X's space ».
 * §466 : aussi « the target is pushed 5 feet straight away » (sans « up to ») ; après « Success: » → sur une sauvegarde RÉUSSIE (`savedSave` :
 * Saut mortel de la Bulette) ; « the X can pull the target up to 10 feet » → l'auteur choisit la distance (`upTo` : Tentacule du Calmar
 * géant) ; « pulled up to 20 feet straight toward the Sphere's center » sur une zone → vers le centre de la zone (`toward: "area"` :
 * Implosion). §715 (MOV-166) : « is pushed up to 30 feet » et « pushes the target up to 15 feet » (sans « can ») sont aussi `upTo`.
 * Toujours pas : « pushed or pulled » (au choix), « into the X's space ».
 * @param {string} html
 * @param {{save?: boolean, attack?: boolean, area?: boolean}} [kinds]  les activités de l'item (`area` : l'une a un gabarit)
 * @returns {object[]} déclarations `triggers`
 */
export function monsterPushes(html, { save=false, attack=false, area=false }={}) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return [];
  const out = [];
  for ( const sentence of text.split(/(?<=\.)\s+/) ) {
    // §334 : aussi « the hook horror pulls (pushes, moves) the target up to 15 feet straight toward (away from) itself ».
    // §466 : « the squid can pull the target up to 10 feet straight toward itself » — `can`, « up to » : l'auteur choisit.
    const active = sentence.match(/\b(can )?(pulls?|push(?:es)?|moves?) the target (up to )?(\d+) feet(?: straight)? (toward|away from) (?:itself|it|him|her)\b/i);
    // §620: also "pulled up to 10 feet in a straight line toward you".
    const passive = sentence.match(/\b(pushed|pulled) (up to )?(\d+) feet(?: straight| in a straight line)? (?:away from|toward)\b/i);
    const m = passive ? [passive[0], passive[1], passive[3]] : (active ? [active[0], (/^push/i.test(active[2]) || /^away/i.test(active[5])) ? "pushed" : "pulled", active[4]] : null);
    // §715 (#358 step 3b, MOV-166): "up to" is a choice of the creature, with or without "can" and in the passive ("is pushed up to").
    const upTo = passive ? !!passive[2] : !!active?.[3];
    // Ni « pushed or pulled » / « toward or away » (au choix). §466 : vers le centre d'une zone (Implosion) — seulement une traction, sur une
    // capacité à gabarit.
    if ( !m || /\bor (?:pushed|pulled)\b|\btoward or away\b/i.test(sentence) ) continue;
    const toArea = /\bcenter\b/i.test(sentence);
    if ( toArea && !(area && /^pulled$/i.test(m[1]) && /\btoward the [^.]*?\bcenter\b/i.test(sentence)) ) continue;
    const before = text.slice(0, text.indexOf(sentence));
    const failure = /\bFailure\s*:/i.test(sentence) || (/\bFailure\s*:[^]*$/i.test(before) && !/\bSuccess\s*:[^]*$/i.test(before.split(/\bFailure\s*:/i).at(-1)));
    // §466 : « Success: Half damage, and the target is pushed 5 feet » — la poussée de la réussite (pas « Failure or Success »).
    const success = /(?:^|[^r]\s)Success\s*:/i.test(sentence) && !/\bFailure or Success\s*:/i.test(sentence);
    const on = (save && success) ? "savedSave" : (save && failure) ? "failedSave" : (attack ? "hit" : null);
    if ( !on ) continue;
    const size = sentence.match(/\bIf the target is (?:an? )?(Tiny|Small|Medium|Large|Huge|Gargantuan) or smaller\b/i)?.[1]
      ?? before.split(/(?<=\.)\s+/).at(-1)?.match(/\bIf the target is (?:an? )?(Tiny|Small|Medium|Large|Huge) or smaller\b/i)?.[1];
    const sizeAtMost = size ? { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg" }[size.toLowerCase()] : null;
    out.push({ on, ...(sizeAtMost ? { if: { "target.sizeAtMost": sizeAtMost } } : {}),
      do: [{ type: "move", mode: /^pushed$/i.test(m[1]) ? "push" : "pull", distance: Number(m[2]), units: "ft", ...(upTo ? { upTo: true } : {}),
        ...(toArea ? { toward: "area" } : {}) }] });
  }
  return out;
}

/**
 * K9 (SPEC §330) : la porte de type d'une capacité de monstre — « (Constructs and Undead succeed automatically) », « the target succeeds
 * automatically if it is a Construct or an Undead » → `targets.unaffectedIf` (un des types). Pas « a creature that isn't a Construct », qui
 * sert souvent à une autre clause (PV temporaires de la Morsure du Souverain lézard). Pas une capacité à rayons numérotés.
 * @param {string} html
 * @returns {{unaffectedIf: object}|null}
 */
export function monsterTypeGate(html) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  // K9 (§334) : aussi « Constructs and Undead automatically succeed on this save », « each creature … that isn't an Undead », « and
  // isn't a Construct or an Undead » (Cri funeste, Perturbation de la vie, Visage horrifiant, Marionnettiste du sang).
  const m = text.match(/\(([A-Za-z ,]+?) succeed automatically\)/i) ?? text.match(/\bsucceeds automatically if it is an? ([A-Za-z ,]+?(?: or an? [A-Za-z]+)?)\)?(?:[.;,]|$)/i)
    ?? text.match(/\b((?:Constructs|Undead|Oozes|Plants|Elementals)(?:,? (?:and|or) (?:Constructs|Undead|Oozes|Plants|Elementals))*) automatically succeed on this save/i)
    ?? text.match(/\b(?:that|and) isn['’]t an? ((?:Construct|Undead|Ooze|Plant|Elemental)(?: or an? (?:Construct|Undead|Ooze|Plant|Elemental))*)\b/i);
  if ( !m ) return null;
  // Une porte de sauvegarde se dit avant la première issue (« Failure: ») : ailleurs, la clause vaut pour autre chose (PV temporaires
  // de la Morsure du Souverain lézard : « a creature that isn't a Construct or an Undead »).
  const failure = text.search(/\bFailure\s*:/i);
  if ( !/\bSaving Throw\b/i.test(text) || ((failure >= 0) && (m.index > failure)) ) return null;
  const TYPES = ["aberration", "beast", "celestial", "construct", "dragon", "elemental", "fey", "fiend", "giant", "humanoid", "monstrosity", "ooze", "plant", "undead"];
  const types = TYPES.filter(t => new RegExp(`\\b${t}s?\\b`, "i").test(m[1]));
  if ( !types.length ) return null;
  return { unaffectedIf: (types.length === 1) ? { "target.creatureType": types[0] } : { any: types.map(t => ({ "target.creatureType": t })) } };
}

/**
 * K10 (SPEC §331) : l'Avantage conditionnel d'une capacité de monstre, déclaré comme la Tactique de meute (`preAttackRoll`, `advantage`) :
 *  - « Advantage on attack rolls against any creature that doesn't have all its Hit Points » (Frénésie sanguinaire) → `target.wounded` ;
 *  - « While Bloodied, the X has Advantage on attack rolls » (Fureur du péril) → `source.hasStatus: bloodied` ;
 *  - « Advantage on … against a creature Grappled by it / it is grappling » → `target.grappledBySource` ;
 *  - « Advantage on attack rolls against a creature that has the Frightened condition » → `target.hasStatus`.
 * « this attack » (la Morsure de l'Ankheg contre celle qu'il agrippe) : seulement pour les attaques de l'item (`activity.identifier`).
 * @param {string} html
 * @param {string|null} [identifier]  identifiant de l'item, pour « this attack »
 * @returns {object[]} déclarations `triggers`
 */
export function monsterAdvantage(html, identifier=null) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return [];
  const out = [];
  for ( const sentence of text.split(/(?<=\.)\s+/) ) {
    if ( !/\bhas Advantage on (?:attack rolls|this attack|the attack|its attack)/i.test(sentence) && !/\bAdvantage on attack rolls\b/i.test(sentence) ) continue;
    let condition = null;
    if ( /\bdoesn(?:'|’)t have all (?:its|of its) Hit Points\b/i.test(sentence) ) condition = { "target.wounded": true };
    else if ( /\bWhile (?:it is )?Bloodied\b/i.test(sentence) ) condition = { "source.hasStatus": "bloodied" };
    else if ( /\b(?:Grappled by it|it is grappling|it has Grappled)\b/i.test(sentence) ) condition = { "target.grappledBySource": true };
    else {
      const status = sentence.match(/\bagainst (?:(?:a|any) (?:creature|target)|targets|creatures) (?:that (?:has|have)|with) the ([A-Za-z]+) condition\b/i)?.[1];
      if ( status && conditionsIn(status).length ) condition = { "target.hasStatus": status.toLowerCase() };
    }
    if ( !condition ) continue;
    const own = /\b(?:this|the) attack\b/i.test(sentence) && identifier;
    out.push({ on: "preAttackRoll", if: own ? { all: [condition, { "activity.identifier": identifier }] } : condition, do: [{ type: "advantage" }] });
  }
  return out;
}

/**
 * K11 (SPEC §332) : la donnée donne la moitié des dégâts sur une réussite (`onSave: half`) là où le texte ne donne rien — une clause
 * « Success: » sans dégâts (« The target is immune… », « can't take this action again… »), ou aucune clause « Success: » (Arc tueur du
 * Solar) → `saveDamage: { <activité>: "none" }` ; à l'inverse « Success: Half damage » sur une donnée `none` → `"half"`. « Success: [[/damage]] damage » (la moitié calculée par l'enricher) n'en est pas.
 * @param {string} html
 * @param {Array<{id: string, type: string, onSave?: string}>} activities
 * @returns {object|null}  `saveDamage`
 */
export function monsterSaveDamage(html, activities=[]) {
  const saves = activities.filter(a => (a.type === "save") && ["half", "none", "full"].includes(a.onSave));
  if ( !saves.length ) return null;
  const raw = String(html ?? "").replace(/<[^>]+>/g, " ");
  if ( !/\bFailure\s*:/i.test(raw) || (segments(plainText(html)).length > 1) ) return null;
  const success = raw.match(/\bSuccess\s*:\s*([^]*?)(?=\b(?:Failure|First Failure|Second Failure|Failure or Success)\s*:|$)/i)?.[1] ?? null;
  // « Success: Half damage » quand la donnée ne donne rien (Enveloppement du Cube gélatineux).
  if ( (success !== null) && /^\s*half (?:the |as much )?damage/i.test(success) ) {
    const nones = saves.filter(a => a.onSave === "none");
    return nones.length ? Object.fromEntries(nones.map(a => [a.id, "half"])) : null;
  }
  if ( (success !== null) && (/\bdamage\b|\bhalf\b/i.test(success)) ) return null;
  const halves = saves.filter(a => ["half", "full"].includes(a.onSave));
  return halves.length ? Object.fromEntries(halves.map(a => [a.id, "none"])) : null;
}

/**
 * Two stages with an effect each: "First Failure: the target has the X condition until the end of its next turn, when it repeats the
 * save. Second Failure: the target has the Y condition, …" where the second failure does NOT say "instead of" another condition, and
 * the item itself carries an effect whose condition is Y (the Silver and Brass Dragon breaths). The second stage is then a new effect
 * with its own length, its own repeated save and its own early ends, and the first stage ends when it is placed. Without "instead of"
 * the text does not say Y takes X's place inside one effect (Gorgon, Basilisk: that reading stays the `replaces` tally), and without a
 * Y effect in the item there is nothing to place (the condition is then added to the first effect, as before).
 * @param {string} html
 * @param {{effects?: Array<{id: string, statuses?: string[]}>}} [data]
 * @returns {{first: string[], second: string, status: string, before: string, after: string}|null}
 *   `first`: ids of the first stage's effects (those whose condition the first failure's sentence names); `second`: the id of the
 *   second stage's effect; `before` / `after`: the text of each stage (`after` starts at "Second Failure:").
 */
export function monsterStages(html, { effects=[] }={}) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  const tally = readEndings(text).resave?.tally;
  if ( !tally?.status || tally.replaces ) return null;
  const at = text.search(/\bSecond Failure\s*:/i);
  const seconds = effects.filter(e => (e.statuses ?? []).includes(tally.status));
  if ( (at < 0) || (seconds.length !== 1) ) return null;
  const before = text.slice(0, at);
  const named = conditionsIn(before);
  const first = effects.filter(e => (e !== seconds[0]) && (e.statuses ?? []).some(s => named.includes(s))).map(e => e.id);
  return first.length ? { first, second: seconds[0].id, status: tally.status, before, after: text.slice(at) } : null;
}

/**
 * The end rules of a two-stage text read apart (`monsterStages`): the counted save on each first-stage effect, which places the second
 * stage's effect at the second failure (`tally.effect`); what ends the first stage early; and the second stage's own repeated save and
 * early ends, on its own effect.
 * @param {{first: string[], second: string, status: string, before: string, after: string}} stages
 * @returns {object[]} `triggers` declarations
 */
function stagedEndings({ first, second, status, before, after }) {
  const out = [];
  const early = readEndings(before);
  for ( const id of first ) {
    out.push({ on: "endOfTurn", via: "effect", fromEffect: id, do: [{ type: "resave", tally: { successes: 1, failures: 1, status, effect: second } }] });
    if ( early.resaveOnDamage ) out.push({ on: "isDamaged", via: "effect", fromEffect: id, do: [{ type: "resave" }] });
    else if ( early.endsOnDamage ) out.push({ on: "isDamaged", via: "effect", fromEffect: id, do: [{ type: "remove" }] });
  }
  const late = readEndings(after);
  if ( late.resave ) out.push({ on: late.resave.on, via: "effect", fromEffect: second, do: [{ type: "resave" }] });
  if ( late.resaveOnDamage ) out.push({ on: "isDamaged", via: "effect", fromEffect: second, do: [{ type: "resave" }] });
  else if ( late.endsOnDamage ) out.push({ on: "isDamaged", via: "effect", fromEffect: second, do: [{ type: "remove" }] });
  return out;
}

/**
 * "… or a creature within 5 feet of it takes an action to wake it", said of the second stage of a two-stage text: that creature may end
 * the effect with an action (`actionEnds`, the key the Sleep spell uses).
 * @param {{second: string, after: string}|null} stages   `monsterStages`
 * @returns {object|null} `{ <effect id>: { by: "other", verb: "wake" } }`
 */
export function monsterStageWake(stages) {
  if ( !stages ) return null;
  return /\b(?:someone|another creature|a creature)(?: else)?(?: within \d+ feet of it)? (?:takes|uses) an action to wake\b/i.test(stages.after)
    ? { [stages.second]: { by: "other", verb: "wake" } } : null;
}

/**
 * Les déclarations de fin d'une capacité de monstre, d'après son texte anglais.
 * @param {string} html                                         description anglaise d'origine
 * @param {Array<{id: string, statuses: string[]}>} effects     effets de l'item (pour rattacher une règle à son issue)
 * @returns {object[]}  déclarations `triggers` (schéma du contenu), vide s'il n'y a rien à lire
 */
export function monsterEndings(html, effects=[]) {
  const text = plainText(html);
  if ( !text ) return [];
  const stages = monsterStages(html, { effects });
  if ( stages ) return stagedEndings(stages);
  const parts = segments(text);
  const out = [];
  for ( const part of parts ) {
    const { resave, endsOnDamage, resaveOnDamage } = readEndings(part);
    if ( !resave && !endsOnDamage && !resaveOnDamage ) continue;
    // Une seule issue (ou des effets sans état) : la règle vaut pour tout effet de l'item ; sinon pour les effets dont l'état est nommé ici.
    let from = [null];
    if ( parts.length > 1 ) {
      const named = conditionsIn(part);
      const ids = effects.filter(e => (e.statuses ?? []).some(s => named.includes(s))).map(e => e.id);
      if ( !ids.length ) continue;
      from = ids;
    }
    for ( const id of from ) {
      const at = id ? { fromEffect: id } : {};
      if ( resave ) out.push({ on: resave.on, via: "effect", ...at, do: [{ type: "resave", ...(resave.tally ? { tally: resave.tally } : {}) }] });
      if ( resaveOnDamage ) out.push({ on: "isDamaged", via: "effect", ...at, do: [{ type: "resave" }] });
      else if ( endsOnDamage ) out.push({ on: "isDamaged", via: "effect", ...at, do: [{ type: "remove" }] });
    }
  }
  return out;
}

/**
 * #349 (§658): "First Failure: … Second Failure: the target has the X condition" — the second stage is applied by the tally of the repeated
 * save. When the data lists the second stage's effect on the same save activity as the first stage's (Gorgon's Petrifying Breath: Restrained
 * and Petrified on one activity), dnd5e applies both at the first failure: that effect is left out (`dropsEffects`). An effect another
 * activity also applies (a "Second Save" activity the GM may use by hand) is kept.
 * @param {string} html
 * @param {{activities?: Array<{id: string, type: string, effects?: string[]}>, effects?: Array<{id: string, statuses?: string[]}>}} [data]
 * @returns {string[]|null}  effect ids to drop
 */
export function monsterSecondStageDrops(html, { activities=[], effects=[] }={}) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  const status = readEndings(text).resave?.tally?.status;
  if ( !status ) return null;
  const has = id => (effects.find(e => e.id === id)?.statuses ?? []).includes(status);
  const drops = new Set();
  for ( const a of activities.filter(a => a.type === "save") ) {
    const ids = a.effects ?? [];
    const second = ids.filter(has);
    if ( !second.length || (second.length === ids.length) ) continue;
    for ( const id of second ) {
      if ( !activities.some(o => (o !== a) && (o.effects ?? []).includes(id)) ) drops.add(id);
    }
  }
  return drops.size ? [...drops] : null;
}

/** Taille écrite en anglais → clé de taille dnd5e. */
const SIZE_KEYS = { tiny: "tiny", small: "sm", medium: "med", large: "lg", huge: "huge", gargantuan: "grg" };

/**
 * K12 (SPEC §333) : l'état que le texte pose et que la donnée oublie — « If the target is a Large or smaller creature, it has the
 * Prone condition » sur une attaque sans effet (Décharge aquatique, Coup de l'Élémentaire de l'eau), « Failure: The target has the
 * Restrained condition » sur une sauvegarde dont l'activité ne cite pas l'effet (Filet collant). Au toucher pour une attaque, sur
 * la sauvegarde ratée pour une sauvegarde ; limite de taille gardée. Rien quand une activité du même genre pose déjà cet état,
 * ni pour une phrase conditionnelle (« While », « If this damage reduces », « until it takes damage »).
 * @param {string} html
 * @param {{activities?: Array<{type: string, effects?: string[]}>, effects?: Array<{id: string, statuses?: string[]}>}} [data]
 * @returns {object[]} déclarations `triggers`
 */
export function monsterMissingStatus(html, { activities=[], effects=[] }={}) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) || /\bone of the following\b/i.test(text) ) return [];
  const statusesOf = kind => new Set(activities.filter(a => a.type === kind).flatMap(a => a.effects ?? [])
    .flatMap(id => effects.find(e => e.id === id)?.statuses ?? []));
  const save = activities.some(a => a.type === "save");
  const attack = activities.some(a => a.type === "attack");
  const out = [];
  const sentences = text.split(/(?<=\.)\s+/);
  for ( const [i, whole] of sentences.entries() ) {
    // #347 (§650): "If the target has the Poisoned condition, it has the Paralyzed condition" — the first clause is the sentence's
    // condition, not an effect: it is cut off, and what follows is applied only to a target that already has that condition.
    const prior = statusCondition(whole);
    const sentence = prior ? whole.slice(prior.end) : whole;
    // §334 : aussi « it starts burning » (Contact du magmin) — l'état En feu de dnd5e.
    const m = sentence.match(/\b(?:it|the target) has the (Prone|Restrained|Blinded|Deafened|Frightened|Poisoned|Stunned|Incapacitated|Paralyzed) condition\b/i)
      ?? sentence.match(/\b(?:it|the target) starts (burning)\b/i);
    if ( !m || /\b(?:While|until it takes damage|If this damage|reduces the target to 0)\b/i.test(sentence) ) continue;
    // Un état posé par le moteur n'a pas de durée : la seule durée lue est un tour (`effectEnds` « status:<état> », §334) —
    // « until the start of the wyvern's next turn » (le lanceur), « until the end of its next turn » (la cible).
    const turn = sentence.match(/\buntil the (start|end) of (?:the \S+?['’]s|its) next turn\b/i);
    const ends = turn ? `${/\bof its next turn/i.test(turn[0]) ? "bearer" : "caster"}Turn${(turn[1].toLowerCase() === "start") ? "Start" : "End"}` : null;
    if ( !ends && /\buntil (?:the (?:start|end)|the grapple ends)\b|\bfor (?:\d+|one|an?|…) (?:round|minute|hour|…)|\bon an? \d/i.test(sentence) ) continue;
    const status = m[1].toLowerCase();
    const before = sentences.slice(0, i).join(" ");
    const failure = /\bFailure\s*:/i.test(sentence) || (/\bFailure\s*:/i.test(before) && !/\bSuccess\s*:[^]*$/i.test(before.split(/\bFailure\s*:/i).at(-1)));
    const on = (save && failure) ? "failedSave" : ((attack && !save) ? "hit" : null);
    if ( !on || statusesOf(on === "hit" ? "attack" : "save").has(status) ) continue;
    const size = sentence.match(/\bIf the target is an? (Tiny|Small|Medium|Large|Huge|Gargantuan) or smaller\b/i)?.[1];
    const gates = [size ? { "target.sizeAtMost": SIZE_KEYS[size.toLowerCase()] } : null, prior ? { "target.hasStatus": prior.status } : null]
      .filter(Boolean);
    const gate = (gates.length > 1) ? { all: gates } : gates[0];
    out.push({ on, ...(gate ? { if: gate } : {}), do: [{ type: "status", status }], ...(ends ? { ends } : {}) });
  }
  return out;
}

/**
 * #347 (§650): the opening "If the target has the X condition," of a sentence — a condition the target must ALREADY have for the rest
 * of the sentence to apply (Rotting Claw of the Undead Spirit: "If the target has the Poisoned condition, it has the Paralyzed
 * condition until the end of its next turn"). Not a status to apply.
 * @param {string} sentence   plain text
 * @returns {{status: string, end: number}|null}  the condition and where the rest of the sentence starts
 */
function statusCondition(sentence) {
  const m = sentence.match(/\bIf the (?:target|creature) has the (\w+) condition,\s*/i);
  const status = m?.[1].toLowerCase();
  return (m && CONDITIONS.includes(status)) ? { status, end: m.index + m[0].length } : null;
}

/**
 * #347 (§650): "If the target has the Poisoned condition, it has the Paralyzed condition…" on an attack with ONE activity whose data
 * carries the effect → `effectsIf`: the attack's effects only land on a target that already has that condition. Only when that
 * sentence is the only one naming a condition after the condition clause, and the item's effects carry the status it gives.
 * @param {string} html
 * @param {{activities?: Array<{type: string, effects?: string[]}>, effects?: Array<{id: string, statuses?: string[]}>}} [data]
 * @returns {object|null}  condition `effectsIf`
 */
export function monsterStatusGate(html, { activities=[], effects=[] }={}) {
  const attacks = activities.filter(a => a.type === "attack");
  if ( attacks.length !== 1 ) return null;
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  const given = new Set((attacks[0].effects ?? []).flatMap(id => effects.find(e => e.id === id)?.statuses ?? []));
  for ( const sentence of text.split(/(?<=\.)\s+/) ) {
    const prior = statusCondition(sentence);
    if ( !prior ) continue;
    const gives = conditionsIn(sentence.slice(prior.end));
    if ( gives.length && gives.every(s => given.has(s)) ) return { "target.hasStatus": prior.status };
  }
  return null;
}

/**
 * K12 (SPEC §333) : « the target can't make Opportunity Attacks until … » (Fouet d'os, Coup effroyable) → `noOpportunityAttacks`,
 * porté par l'effet de l'item ; seulement si l'item a un effet.
 */
export function monsterNoOpportunity(html, effects=[]) {
  if ( !effects.length ) return false;
  return /\bcan[’']t (?:make|take) Opportunity ?(?:Attacks?)?/i.test(plainText(html));
}

/**
 * K12 (SPEC §333) : « takes the Dash, the Disengage, or Hide action » (Ruse), « takes the Dash and Disengage actions » (Hâte du
 * Golem d'argile) → `basicActions` de l'activité utilitaire : « or » au choix, « and » toutes.
 * @param {string} html
 * @param {Array<{id: string, type: string}>} activities
 */
export function monsterBasicActions(html, activities=[]) {
  const utility = activities.find(a => a.type === "utility");
  if ( !utility ) return null;
  const m = plainText(html).match(/\btakes the ((?:(?:the |, |,? (?:and|or) )*(?:Dash|Disengage|Hide|Dodge))+) actions?\b/i);
  if ( !m ) return null;
  const actions = [...m[1].matchAll(/\b(Dash|Disengage|Hide|Dodge)\b/gi)].map(x => x[1].toLowerCase());
  if ( !actions.length ) return null;
  const rule = (actions.length === 1) ? actions[0] : (/\bor\b/i.test(m[1]) ? { choose: actions } : actions);
  return { [utility.id]: rule };
}

/**
 * K12 (SPEC §333) : « each creature in a 30-foot Emanation … that can see the doppelganger » (Visage troublant, Visage horrifiant,
 * Chair qui se défait) → `targets.unaffectedIf: { "target.seesSource": false }` : une créature qui ne voit pas la source n'est pas
 * affectée. Seulement pour une capacité à sauvegarde.
 */
export function monsterSightGate(html, activities=[]) {
  if ( !activities.some(a => a.type === "save") ) return null;
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  return /\b(?:each|any)\b[^.:]{0,120}\bthat can see (?:the \S|it\b|him\b|her\b)/i.test(text) ? { "target.seesSource": false } : null;
}

/**
 * K1 (SPEC §334) : « Success: The target is immune to this cloaker's Moan for the next 24 hours » (Gémissement, Regard soporifique,
 * Visage horrifiant, Regard glaçant…) → sur une sauvegarde réussie, une marque `immune:<identifiant>` de cette durée ; la porte
 * `target.hasMark` écarte ensuite la créature marquée (ni sauvegarde, ni effet). Pas pour une attaque (Morsure des lycanthropes : la
 * porte écarterait aussi les dégâts du coup ; l'immunité à la malédiction y reste au MJ).
 * @param {string} html
 * @param {string} identifier
 * @param {Array<{type: string}>} [activities]
 * @returns {{trigger: object, gate: object}|null}
 */
export function monsterImmunity(html, identifier, activities=[]) {
  if ( !identifier || activities.some(a => a.type === "attack") ) return null;
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  const m = text.match(/\bSuccess\s*:\s*The target is immune to [^.]*? for (?:the next )?(\d+|an?|one) (minute|hour)s?\b/i);
  if ( !m ) return null;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
  const seconds = n * ((m[2].toLowerCase() === "hour") ? 3600 : 60);
  const mark = `immune:${identifier}`;
  return { trigger: { on: "savedSave", do: [{ type: "mark", mark, label: "Marque.Immunite", seconds }] }, gate: { "target.hasMark": mark } };
}

/**
 * §334 : la durée que le texte donne à l'effet d'une capacité, quand elle se compte en tours (la donnée met souvent « 1 tour », qui tombe
 * au début du tour du combattant suivant) :
 *  - « the target has the Restrained condition until the end of its next turn » → `effectEnds` de l'effet qui porte cet état :
 *    `bearerTurnEnd` (« its ») ou `casterTurnEnd` (« the spy master's ») ; de même « start » ;
 *  - « the target can't take Reactions until … » sur un effet sans état → `noReactions` de cet effet, et sa durée ;
 *  - une durée en tours dite de la cible sans nommer d'état (« the target's Speed is halved until the end of its next turn »,
 *    « This effect lasts until the end of its next turn ») → `effectEnds` de l'unique effet sans état que l'activité cite. La
 *    phrase qui parle de la créature elle-même (« The dragon can't take this action again until the start of its next turn »)
 *    n'en dit rien ; deux phrases qui donnent deux durées différentes non plus ;
 *  - « the creature can't regain Hit Points » sur un effet sans état → `blocksHealing` de cet effet.
 * Un texte à plusieurs segments (rayons numérotés) est laissé.
 * @param {string} html
 * @param {{activities?: Array<{type: string, effects?: string[]}>, effects?: Array<{id: string, statuses?: string[]}>}} [data]
 * @returns {{effectEnds?: object, noReactions?: string[], blocksHealing?: string[]}}
 */
export function monsterEffectDurations(html, { activities=[], effects=[] }={}) {
  const text = plainText(html);
  const out = {};
  if ( !text || (segments(text).length > 1) ) return out;
  const cited = new Set(activities.flatMap(a => a.effects ?? []));
  // "until the end of its next turn, when it repeats the save" (two stages, `monsterStages`): the counted save ends the first stage
  // (a success ends it, a failure replaces it), not a length counted in turns — the turn's end would delete it before the save settles.
  const ownedBySave = new Set(monsterStages(html, { effects })?.first ?? []);
  const own = effects.filter(e => cited.has(e.id) && !ownedBySave.has(e.id));
  const bare = own.filter(e => !(e.statuses ?? []).length);
  // « its next turn » et « the target's next turn » : le tour du porteur ; « the kuo-toa's next turn » : celui de la créature.
  const whose = m => (/^(?:its|the target['’]s)$/i.test(m[2]) ? "bearer" : "caster");
  const endOf = m => `${whose(m)}Turn${(m[1].toLowerCase() === "start") ? "Start" : "End"}`;
  const loose = new Set();
  for ( const sentence of text.split(/(?<=\.)\s+/) ) {
    const turn = sentence.match(/\buntil the (start|end) of (its|the [^.]*?['’]s|his|her) next turn\b/i);
    if ( !turn || /^(?:his|her)$/i.test(turn[2]) ) continue;
    const status = sentence.match(/\bhas the (Prone|Restrained|Blinded|Deafened|Frightened|Poisoned|Stunned|Incapacitated|Paralyzed|Charmed|Grappled) condition\b/i)?.[1]?.toLowerCase();
    if ( status ) {
      for ( const e of own.filter(e => (e.statuses ?? []).includes(status)) ) (out.effectEnds ??= {})[e.id] = endOf(turn);
      continue;
    }
    if ( /\bcan[’']t take (?:a Bonus Action or )?Reactions?\b|\bcan[’']t take a Bonus or Reaction\b/i.test(sentence) && (bare.length === 1) ) {
      out.noReactions = [bare[0].id];
      (out.effectEnds ??= {})[bare[0].id] = endOf(turn);
      continue;
    }
    // Une durée dite de la cible, sans état nommé : celle de l'unique effet sans état (jugée plus bas, toutes phrases lues).
    const aboutTarget = /\bthe target\b|\bThis effect lasts\b/i.test(sentence)
      && !/\bcan[’']t take this action again\b/i.test(sentence);
    if ( aboutTarget ) loose.add(endOf(turn));
  }
  // Deux phrases qui donnent deux durées différentes (deux effets, dont un seul sans état) : on ne devine pas laquelle est la
  // sienne.
  const [only] = bare;
  if ( (bare.length === 1) && (loose.size === 1) && !out.effectEnds?.[only.id] ) (out.effectEnds ??= {})[only.id] = [...loose][0];
  if ( (bare.length === 1) && /\b(?:the creature|the target) can[’']t regain Hit Points\b/i.test(text) ) out.blocksHealing = [bare[0].id];
  return out;
}

const DAMAGE_TYPES = ["acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"];

/**
 * §334 : la fenêtre d'une Réaction de monstre, d'après son déclencheur (« Trigger: … », ou la condition d'activation de l'activité de
 * Réaction) — la Réaction est proposée (`use`) au moment correspondant du moteur :
 *  - « misses the kuo-toa with a melee attack roll » → `isMissed` (corps à corps) ;
 *  - « hits it with an attack roll », « An attack roll hits the … », « is hit by an attack roll » → `isHit` ;
 *  - « makes an attack roll against it » → `isAttacked` ;
 *  - « takes Piercing or Slashing damage », « is subjected to Cold damage », « deals damage to it » → `isDamaged` (types gardés) ;
 *    « is hit by a ranged attack roll and takes … damage from it » : seulement pour une attaque à distance ;
 *  - « within 30 feet … casts a spell » → `castsSpell`.
 * Le sujet doit être la créature elle-même (pas « A Bloodied creature … takes damage »). Rien pour les autres déclencheurs.
 * @param {string} html
 * @param {string[]} [conditions]  conditions d'activation des activités de Réaction
 * @param {boolean} [outward]      l'activité de Réaction vise une autre créature (`use` sur la source du déclencheur)
 * @param {string|null} [activity] l'id de l'activité de Réaction
 * @returns {object[]} déclarations `triggers`
 */
export function monsterReactionWindow(html, conditions=[], outward=false, activity=null) {
  // Une Réaction qui vise une autre créature (sauvegarde, attaque, dégâts : Bouclier collant) part sur celle qui l'a déclenchée ; l'activité
  // de Réaction est nommée (l'item en a parfois d'autres : les tests pour se libérer du Bouclier collant).
  const use = [{ type: "use", ...(activity ? { activity } : {}), ...(outward ? { target: "source" } : {}) }];
  const text = plainText(html);
  const declared = text.match(/\bTrigger\s*:\s*([^]*?)(?=\bResponse\b|$)/i)?.[1] ?? "";
  const sources = [declared, ...conditions.map(c => plainText(c))].map(s => s.trim()).filter(s => s && !/^[….\s]*$/.test(s));
  for ( const t of sources ) {
    if ( /\bmiss(?:es|ed)\b[^.]*\bmelee attack roll\b/i.test(t) ) return [{ on: "isMissed", if: { "activity.isMelee": true }, do: use }];
    if ( /\ban attack roll hits (?:it|him|her|the \S+|[A-Z]\w+)\b|\bhits (?:it|him|her|the \S+) with an attack roll\b|\bis hit by an? (?:melee )?attack roll\b/i.test(t) ) {
      return [{ on: "isHit", ...(/\bmelee attack roll\b/i.test(t) ? { if: { "activity.isMelee": true } } : {}), do: use }];
    }
    if ( /\bmakes an attack roll against (?:it|him|her|them)\b/i.test(t) ) return [{ on: "isAttacked", do: use }];
    // Le sujet est la créature (« The shoggoth … », « Laurie … »), ou sous-entendu dans la condition (« takes Acid … damage »).
    if ( /^(?:the|it|takes|is|[A-Z][a-z]+)\b/i.test(t) && !/^(?:A|An|Another|Each)\b/.test(t) ) {
      const dmg = t.match(/\b(?:takes|is subjected to) ((?:[A-Za-z]+, )*[A-Za-z]+(?:,? or [A-Za-z]+)?) damage\b/i);
      if ( dmg ) {
        const types = DAMAGE_TYPES.filter(k => new RegExp(`\\b${k}\\b`, "i").test(dmg[1]));
        // « hit by a ranged attack roll » (Parade de projectiles du Géant des pierres) : un coup au corps à corps n'ouvre rien.
        const ranged = /\bhit by a ranged attack roll\b/i.test(t) ? { "activity.isAttack": true, "activity.isMelee": false } : {};
        const when = { ...(types.length ? { "damage.hasType": types } : {}), ...ranged };
        return [{ on: "isDamaged", ...(Object.keys(when).length ? { if: when } : {}), do: use }];
      }
      if ( /\btakes damage\b/i.test(t) ) return [{ on: "isDamaged", do: use }];
    }
    if ( /\bdeals damage to (?:it|him|her)\b/i.test(t) ) return [{ on: "isDamaged", do: use }];
    if ( /\bcasts a spell\b/i.test(t) ) return [{ on: "castsSpell", do: use }];
  }
  return [];
}

/**
 * §334: the Advantage an attack's activation condition gives ("with Advantage if the target doesn't have all its Hit Points",
 * "… if the target is Grappled by the bugbear", "with Advantage during the first round of each combat") — the stat block's
 * text only says it through `[[lookup @activation.condition]]`. For the item's own attacks only.
 * @param {string[]} conditions   activation conditions of the attack activities
 * @param {string|null} identifier
 * @returns {object[]} `triggers` declarations
 */
export function monsterActivationAdvantage(conditions=[], identifier=null) {
  if ( !identifier ) return [];
  for ( const raw of conditions ) {
    const c = plainText(raw ?? "");
    if ( !/\bwith Advantage (?:if|during)\b/i.test(c) ) continue;
    let condition = null;
    if ( /\bduring the first round of (?:each|the|a) combat\b/i.test(c) ) condition = { "combat.firstRound": true };
    else if ( /\bdoesn['’]t have all (?:of )?its Hit Points?\b/i.test(c) ) condition = { "target.wounded": true };
    else if ( /\bis Grappled by (?:the \S+|it|him|her)\b/i.test(c) ) condition = { "target.grappledBySource": true };
    if ( condition ) return [{ on: "preAttackRoll", if: { all: [condition, { "activity.identifier": identifier }] }, do: [{ type: "advantage" }] }];
  }
  return [];
}

/**
 * §334 : « Attack rolls against the displacer beast have Disadvantage » (Déplacement, Forme floue, Forme incompréhensible) — une
 * déclaration `preAttackRoll` portée par l'item de la CIBLE (`defends: true`) : Désavantage, sauf si elle est Neutralisée quand le texte
 * le dit (« suppressed while … Incapacitated », « unless … has the Incapacitated condition »).
 * @param {string} html
 * @returns {object[]} déclarations `triggers`
 */
export function monsterDefense(html) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return [];
  if ( !/\bAttack rolls against (?:the \S+|it|him|her) (?:have|are made with) Disadvantage\b/i.test(text) ) return [];
  const incapacitated = /\bIncapacitated\b/i.test(text);
  return [{ on: "preAttackRoll", defends: true, ...(incapacitated ? { if: { not: { "target.hasStatus": "incapacitated" } } } : {}), do: [{ type: "disadvantage" }] }];
}

/**
 * §334 : « If the target is a Huge or smaller creature and the elephant moved 20+ feet straight toward it immediately before the hit,
 * the target has the Prone condition » sur une attaque à UNE activité (sans variante de charge, M5) → `effectsIf` : les effets de
 * l'attaque ne passent qu'après une charge de cette longueur (fait `source.chargedFeet`).
 * @param {string} html
 * @param {Array<{type: string}>} [activities]
 * @returns {object|null}  condition `effectsIf`
 */
export function monsterChargeGate(html, activities=[]) {
  if ( activities.filter(a => a.type === "attack").length !== 1 ) return null;
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  const m = text.match(/\bmoved (\d+)\+? feet (?:straight )?toward (?:it|the target|them) immediately before the hit\b/i);
  return m ? { "source.chargedFeet": Number(m[1]) } : null;
}

/**
 * §334 : « While in sunlight, the drider has Disadvantage on ability checks and attack rolls », « While in Bright Light, the cloaker has
 * Disadvantage on attack rolls » → Désavantage aux jets d'attaque de la créature au soleil (`source.inSunlight` : la lumière globale de
 * la scène, pas une torche) ou en lumière vive (`source.inBrightLight`). Les tests de caractéristique : `monsterLightChecks`.
 * @param {string} html
 * @returns {object[]} déclarations `triggers`
 */
export function monsterLightSensitivity(html) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return [];
  const m = text.match(/\bWhile (?:it is )?in (sunlight|Bright Light)\b[^.]*\bDisadvantage on (?:[^.]*\b)?attack rolls\b/i);
  if ( !m ) return [];
  const fact = /^sunlight$/i.test(m[1]) ? "source.inSunlight" : "source.inBrightLight";
  return [{ on: "preAttackRoll", if: { [fact]: true }, do: [{ type: "disadvantage" }] }];
}

/**
 * §334, §484 : l'autre moitié de la même phrase — « Disadvantage on ability checks and attack rolls » → Désavantage aux tests de
 * caractéristique de la créature (`rollDisadvantage`, « check » : tests, compétences et initiative) tant qu'elle est au soleil
 * (`self.inSunlight`) ou en lumière vive (`self.inBrightLight`). Une phrase qui ne nomme que les jets d'attaque n'en dit rien.
 * @param {string} html
 * @returns {{on: string[], if: object}|null}
 */
export function monsterLightChecks(html) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  const m = text.match(/\bWhile (?:it is )?in (sunlight|Bright Light)\b[^.]*\bDisadvantage on (?:[^.]*\b)?ability checks\b/i);
  if ( !m ) return null;
  return { on: ["check"], if: { [/^sunlight$/i.test(m[1]) ? "self.inSunlight" : "self.inBrightLight"]: true } };
}

/**
 * The other half of "While Bloodied, the X has Advantage on attack rolls and saving throws" (the Berserker's Bloodied Frenzy,
 * SRD 5.2): Advantage on the creature's saving throws while it is Bloodied (`rollAdvantage`, "save"). The attack rolls:
 * `monsterAdvantage`.
 * @param {string} html
 * @returns {{on: string[], if: object}|null}
 */
export function monsterBloodiedSaves(html) {
  const text = plainText(html);
  if ( !text || (segments(text).length > 1) ) return null;
  if ( !/\bWhile (?:it is )?Bloodied\b[^.]*\bAdvantage on (?:[^.]*\b)?saving throws\b/i.test(text) ) return null;
  return { on: ["save"], if: { "self.hasStatus": "bloodied" } };
}

/**
 * Les effets qu'une capacité pose sur son porteur et qui cessent dès qu'il attaque : « ends early immediately after the X makes
 * an attack roll » (Disparition du Feu follet, SRD 5.2) → `breaksOn: ["attack"]`. Lu dans le texte, pas déclaré par identifiant :
 * un autre monstre porte le même item — même identifiant, mêmes ids d'activité et d'effet — sans cette fin dans son texte.
 * L'autre fin que le texte du Feu follet nomme (l'emploi d'une autre capacité) reste au MJ.
 * @param {string} html
 * @returns {string[]|null}
 */
export function monsterBreaksOn(html) {
  const text = plainText(html);
  if ( !text ) return null;
  return /\bends? early immediately after\b[^.]*\bmakes an attack roll\b/i.test(text) ? ["attack"] : null;
}

/** Les unités de longueur d'une portée d'activité (dnd5e `CONFIG.DND5E.movementUnits`) : une portée lisible comme distance. */
const LENGTH_UNITS = new Set(["ft", "m", "mi", "km"]);

/** Les `[[lookup @range.…]]`, `@target.affects.special|type` et `@target.template.size|units` d'un texte, remplacés par la valeur de l'activité (comme dnd5e les affiche). */
function resolveLookups(html, activity) {
  const template = (typeof activity.template === "object") ? activity.template : {};
  const read = { "range.value": activity.range?.value, "range.units": activity.range?.units, "range.special": activity.range?.special,
    "target.affects.special": activity.target?.special, "target.affects.type": activity.target?.type,
    "target.template.size": template?.size, "target.template.units": template?.units };
  return String(html ?? "").replace(/\[\[lookup @(range\.(?:value|units|special)|target\.affects\.(?:special|type)|target\.template\.(?:size|units))\b[^\]]*\]\]/g,
    (whole, path) => ((read[path] ?? "") !== "" ? String(read[path]) : whole));
}

/**
 * §461 : la téléportation de soi qu'une capacité de monstre décrit — « the X (magically) teleports (up to 30 feet) to an unoccupied space it
 * can see (within 60 feet) », « can teleport… », la distance en clair ou renvoyée à la portée de l'activité (`[[lookup @range.value]]` :
 * Téléportation des démons et yugoloths, Rôde arcanique des sphinx) → `teleport` du contenu : `{ activity }` quand la portée de l'activité
 * est une longueur (elle fait la distance, runtime/movement/teleport.mjs), sinon `{ activity, distance, units }` d'après le texte (portée « soi »).
 * « Along with one willing creature of its choice within 5 feet of it » → `passengers`, d'après la cible de l'activité.
 *
 * Seulement ce qui est sûr : la capacité n'a qu'une activité, « utility », sans gabarit — la téléportation est tout ce qu'elle fait (une
 * attaque citée est un autre objet) —, et sa destination est libre. §462 : ou une activité (utilitaire, dégâts, sauvegarde) dont le gabarit
 * frappe l'espace QUITTÉ — « each creature within 10 feet of the space it left » (Téléportation mortelle de la Liche, Pas glaçant), la
 * taille du gabarit égale à celle du texte → `area: "left"` (runtime : zone posée d'office autour du lanceur avant le saut, sans lui) ;
 * §463 : ou l'espace d'ARRIVÉE (« in a 10-foot Emanation originating from it at its destination space », « within 5 feet of its
 * destination space ») → `area: "arrival"` (zone posée après le saut). Ne sont PAS lus : une attaque (l'ordre n'est pas celui de
 * l'utilisation), « taking
 * creatures it is grappling with it » (qui subit la zone, des agrippés emportés ?), une destination contrainte (« within 5 feet of a
 * creature », « of a second tree »), « of your choice » (monture et cavalier), « itself or a willing demon » (une autre créature), le sort
 * Téléportation.
 * @param {string} html
 * @param {Array<{id: string, type?: string, range?: {value?: *, units?: string, special?: string},
 *   template?: boolean|{type?: string, size?: *, units?: string, count?: *},
 *   target?: {type?: string, count?: *, special?: string}}>} [activities]
 * @returns {{activity: string, distance?: number, units?: string, passengers?: object, area?: "left"|"arrival", after?: "attack"}|null}
 */
export function monsterSelfTeleport(html, activities=[]) {
  // §464 : « Immediately after the attack hits or misses, the spirit can teleport up to 30 feet… », « Hit or Miss: The X can teleport up
  // to 60 feet… » — une seule activité d'attaque (d'autres, de dégâts seuls, peuvent l'accompagner : un supplément sur un critique) ; la
  // distance est celle du texte (la portée de l'attaque est son allonge).
  const attacks = activities.filter(a => a.type === "attack");
  if ( (attacks.length === 1) && activities.every(a => ["attack", "damage"].includes(a.type)) ) {
    const after = monsterTeleportAfterAttack(html);
    return after ? { activity: attacks[0].id, distance: after, units: "ft", after: "attack" } : null;
  }
  if ( activities.length !== 1 ) return null;
  const [activity] = activities;
  const text = plainText(resolveLookups(html, activity));
  if ( !text || (segments(text).length > 1) ) return null;
  // §465 : une destination contrainte — une seule activité utilitaire sans gabarit.
  if ( (activity.type === "utility") && !activity.template ) {
    const constrained = constrainedTeleport(text, activity);
    if ( constrained ) return constrained;
  }
  let area = null;
  if ( activity.template ) {
    // §462 : la zone frappe l'espace quitté ; §463 : ou l'espace d'arrivée — une seule des deux, de la taille du gabarit, sans agrippés
    // emportés.
    const size = Number(activity.template?.size);
    const left = text.match(/\beach (?:creature|…)\s+within (\d+) (?:feet|ft)\.? of the space (?:it|he|she|they) (?:left|leaves)\b/i);
    const arrival = text.match(/\beach (?:creature|…) in an? (\d+)-foot Emanation originating from [^.]*? at (?:its|his|her|their) destination space\b/i)
      ?? text.match(/\beach (?:creature|…)(?: of its choice)?(?: that it can see)?\s+within (\d+) (?:feet|ft)\.? of (?:its|his|her|their|the [^.]*?['’]s) destination space\b/i);
    const said = (left && !arrival) ? left : (arrival && !left) ? arrival : null;
    if ( !said || !(size > 0) || (Number(said[1]) !== size) ) return null;
    if ( !["utility", "damage", "save"].includes(activity.type) || /\btaking (?:the )?creatures? (?:it|he|she) is grappling\b/i.test(text) ) return null;
    area = left ? "left" : "arrival";
  } else if ( activity.type !== "utility" ) return null;
  const m = text.match(/\b(?:magically )?teleports?(, along with [^,.]*? of its choice within [^,.]*? of it,)? (?:up to (\d+) (?:feet|ft)\.? )?to an unoccupied space (?:it|he|she|they) can see(?: within (\d+) (?:feet|ft))?(?: of (?:itself|himself|herself))?(?=[ ,.]|$)/i);
  if ( !m ) return null;
  const range = activity.range ?? {};
  const value = Number(range.value);
  const said = m[2] ?? m[3] ?? null;
  const rule = { activity: activity.id };
  if ( !(LENGTH_UNITS.has(range.units) && Number.isFinite(value) && (value > 0)) ) {
    if ( !said ) return null;
    Object.assign(rule, { distance: Number(said), units: "ft" });
  }
  if ( m[1] ) {
    const within = Number(String(activity.target?.special ?? "").match(/\bwithin (\d+) (?:feet|ft)\b/i)?.[1]
      ?? m[1].match(/\bwithin (\d+) (?:feet|ft)\b/i)?.[1]);
    if ( !(within > 0) ) return null;
    rule.passengers = { count: Math.max(1, Number(activity.target?.count) || 1), within, units: "ft" };
  }
  if ( area ) rule.area = area;
  return rule;
}

/**
 * §465 : une téléportation de soi dont la destination est contrainte —
 *  - « teleports to an unoccupied space within 5 feet of a creature it can see » (Rêve éveillé) : près d'une créature, sans autre limite ;
 *  - « uses Teleport, but its destination space must be within 10 feet of the triggering creature » (Poursuite) : près de la créature qui
 *    l'a déclenchée (la cible désignée, sinon toute créature vue), à la portée de l'activité ;
 *  - « teleports to an unoccupied space within 5 feet of a second tree that is within 60 feet of the previous tree » (Marche des arbres) :
 *    au plus 60 + 2 × 5 ft ; les plantes ne sont pas des objets de la scène — le MJ en juge (`near: "plant"`, rappelé à la visée).
 * @returns {object|null}  La règle `teleport`, ou null.
 */
function constrainedTeleport(text, activity) {
  const range = activity.range ?? {};
  const value = Number(range.value);
  const fromActivity = ["ft", "m", "mi", "km"].includes(range.units) && Number.isFinite(value) && (value > 0);
  const tree = text.match(/\bteleports to an unoccupied space within (\d+) (?:feet|ft)\.? of a second [^.]*? that is within (\d+) (?:feet|ft)\.? of the (?:previous|first) (?:tree|plant)\b/i);
  if ( tree ) {
    const within = Number(tree[1]);
    return { activity: activity.id, distance: Number(tree[2]) + (2 * within), units: "ft", destination: { near: "plant", within, units: "ft" } };
  }
  const pursuit = text.match(/\buses Teleport, but its destination space must be within (\d+) (?:feet|ft)\.? of the triggering creature\b/i);
  if ( pursuit && fromActivity ) return { activity: activity.id, destination: { near: "creature", within: Number(pursuit[1]), units: "ft", trigger: true } };
  const near = text.match(/\bteleports to an unoccupied space within (\d+) (?:feet|ft)\.? of a creature (?:it|he|she|they) can see\b/i);
  if ( near ) return { activity: activity.id, destination: { near: "creature", within: Number(near[1]), units: "ft" } };
  return null;
}

/**
 * §464 : la distance (pieds) d'une téléportation que le texte offre une fois l'attaque jugée, touchée ou ratée, ou null.
 * @param {string} html
 * @returns {number|null}
 */
function monsterTeleportAfterAttack(html) {
  const text = plainText(html);
  const m = text.match(/\b(?:Immediately after the attack hits or misses,|Hit or Miss\s*:)\s*(?:the [^.]*?|…) can teleport up to (\d+) (?:feet|ft)\.? to an unoccupied space (?:it|he|she|they) can see\b/i);
  return m ? Number(m[1]) : null;
}

/**
 * §463 : « each creature OF ITS CHOICE … within 5 feet of its destination space » (Tourbillon de sable du Seigneur momie) — la zone d'une
 * téléportation que la créature répartit : `zoneAffects: "enemy"` (le choix est proposé, les ennemis cochés d'avance, §401).
 * @param {string} html
 * @returns {boolean}
 */
export function monsterTeleportChoice(html) {
  return /\beach creature of its choice\b[^.]*\bdestination space\b/i.test(plainText(html).replace(/\bft\./g, "ft"));
}
