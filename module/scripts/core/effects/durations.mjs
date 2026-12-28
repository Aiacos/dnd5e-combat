/**
 * M4 (SPEC §18.7) : la durée d'un état écrite dans le texte — « until the end of its next turn », « jusqu'au début du tour
 * suivant du monstre » — traduite en expiration native de dnd5e 6 (`duration.expiry`, active-effect.mjs:112 et 881-908) :
 *  - `targetStart` / `targetEnd` : au début / à la fin du prochain tour de la créature qui porte l'effet ;
 *  - `sourceStart` / `sourceEnd` : au début / à la fin du prochain tour de celle qui l'a posé.
 * Le système saute le tour où l'effet a été posé : « la fin de son prochain tour » tient comme écrit.
 *
 * Qui est « son » ? En anglais « its » et « the target's » : le porteur (sur soi-même, porteur et source se confondent) ;
 * « the <monstre>'s », « the attacking creature's », « the user's », « your » : la source. En français (MM-fr, PHB-fr),
 * « son tour suivant », « son propre tour » et « de la cible » : le porteur ; « du tour suivant du / de la / de l' <X> »
 * et « votre » : la source.
 *
 * Pur : des chaînes.
 */

const PATTERNS = [
  // Anglais. §79 : « before the end of your next turn » (Rayon traçant, Frappe occulte) borne l'effet comme « until ».
  { re: /(?:until|before) the (start|end) of (?:its|their|the target's) (?:own )?next turn/gi, who: "target" },
  { re: /(?:until|before) the (start|end) of (?:your|the (?!target's)[^.;,]{1,60}?'s) next turn/gi, who: "source" },
  // Français.
  { re: /(?:jusqu'(?:au (début)|à la (fin))|avant (?:le (début)|la (fin))) de son (?:propre )?tour suivant/gi, who: "target" },
  { re: /(?:jusqu'(?:au (début)|à la (fin))|avant (?:le (début)|la (fin))) du (?:prochain )?tour (?:suivant )?de la cible/gi, who: "target" },
  { re: /(?:jusqu'(?:au (début)|à la (fin))|avant (?:le (début)|la (fin))) de votre (?:prochain )?tour(?: suivant)?/gi, who: "source" },
  { re: /(?:jusqu'(?:au (début)|à la (fin))|avant (?:le (début)|la (fin))) du (?:prochain )?tour suivant (?:du|de la|de l'|des)(?! cible)/gi, who: "source" }
];

const EDGE = { start: "Start", end: "End", "début": "Start", fin: "End" };

/** Texte à plat : enrichers et balises retirés, apostrophes droites. */
export function plainText(html) {
  return String(html ?? "")
    .replace(/&amp;/g, "&").replace(/&nbsp;/g, " ")
    .replace(/\[\[lookup[^\]]*\]\](?:\{([^}]*)\})?/g, (_, label) => label ?? "it")
    .replace(/&Reference\[(\w+)[^\]]*\]/g, "«$1»")
    .replace(/\[\[[^\]]*\]\](?:\{[^}]*\})?/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, " ").trim();
}

/**
 * Le texte nomme-t-il l'un de ces états ? La description propre d'un effet qui nomme son état fait foi, même sans durée :
 * on ne va pas chercher dans l'item la durée d'un autre effet du même état (Tyran de la mort : deux rayons posent Entravé).
 */
export function namesStatus(html, statuses=[]) {
  const wanted = new Set(statuses.map(s => String(s).toLowerCase()));
  return [...plainText(html).matchAll(/«(\w+)»/g)].some(m => wanted.has(m[1].toLowerCase()));
}

/** Toutes les durées d'une phrase, dans l'ordre. */
function expiriesIn(sentence) {
  const found = [];
  for ( const { re, who } of PATTERNS ) {
    for ( const m of sentence.matchAll(re) ) {
      const edge = EDGE[(m.slice(1).find(Boolean) ?? "").toLowerCase()];
      if ( edge ) found.push({ at: m.index, expiry: `${who}${edge}` });
    }
  }
  return found.sort((a, b) => a.at - b.at).map(f => f.expiry);
}

/**
 * L'expiration à poser d'après un texte, ou null s'il n'en dit rien de sûr.
 *  - Effet qui porte des états : seule compte la phrase qui en nomme un (`&Reference[Paralyzed]`). Une durée écrite
 *    ailleurs appartient à autre chose (Mot de pouvoir étourdissant : « Speed 0 until the start of your next turn » n'est
 *    pas la durée d'Étourdi ; Technique de la paume : la Renverse n'expire pas avec la Déroute).
 *  - Effet sans état : seulement si `alone` (le texte est la description de l'effet lui-même) et qu'il n'y a qu'une durée.
 *  - `fallback` (§79) : le texte de l'item d'un effet posé en « 1 tour » générique, durée déjà fausse — si aucune phrase ne
 *    nomme l'état de l'effet (ou qu'il n'en porte pas), la durée du texte quand il n'en écrit qu'une (Attaque menaçante :
 *    « Frightened » sans lien ; Chausse-trappes, Taillade, Présence zélée : effets sans état). Des durées différentes : rien.
 * @param {string} html
 * @param {string[]} [statuses]  états de l'effet (« paralyzed »…)
 * @param {{alone?: boolean, fallback?: boolean}} [options]
 * @returns {"targetStart"|"targetEnd"|"sourceStart"|"sourceEnd"|null}
 */
export function expiryFromText(html, statuses=[], { alone=false, fallback=false }={}) {
  const text = plainText(html);
  if ( !text ) return null;
  const sentences = text.split(/(?<=[.;:])\s+/);
  const unique = () => {
    const all = [...new Set(sentences.flatMap(expiriesIn))];
    return (all.length === 1) ? all[0] : null;
  };
  const wanted = new Set(statuses.map(s => String(s).toLowerCase()));
  if ( wanted.size ) {
    let named = false;
    for ( const sentence of sentences ) {
      // La durée qui SUIT la mention de l'état (Psion githzerai : « (A) Charmed until the start… or (B) Prone » — la
      // Renverse n'a pas la durée du Charme).
      const mention = [...sentence.matchAll(/«(\w+)»/g)].find(m => wanted.has(m[1].toLowerCase()));
      if ( mention ) named = true;
      const found = mention ? expiriesIn(sentence.slice(mention.index)) : [];
      if ( found.length ) return found[0];
    }
    return (fallback && !named) ? unique() : null;
  }
  return (alone || fallback) ? unique() : null;
}

/**
 * #492 (§839): what an effect's stored length is worth against an ending written in a text.
 *  - "none": no length, no expiry: the text gives it;
 *  - "turn": the core's "1 turn", which does not say whose turn (§77): the text wins, even by its fallback reading (§79);
 *  - "round": one round ("1 round", or up to 6 seconds) that ends at a turn's edge — the data's stand-in for "until … next turn": the
 *    text wins when it ties an ending to the effect;
 *  - "longer": anything else (a minute, an expiry of its own): kept.
 * @param {{value?: number|null, units?: string, expiry?: string|null}} [duration]  the stored (unprepared) duration
 * @returns {"none"|"turn"|"round"|"longer"}
 */
export function nativeLength({ value=null, units="", expiry=null }={}) {
  const n = Number(value) || 0;
  if ( ["turnStart", "turnEnd"].includes(expiry) ) {
    if ( (units === "turns") && (n <= 1) ) return "turn";
    if ( ((units === "rounds") && (n > 0) && (n <= 1)) || ((units === "seconds") && (n > 0) && (n <= 6)) ) return "round";
  }
  return (expiry || (n > 0)) ? "longer" : "none";
}

/**
 * #492 (§839): does a stored start belong to another moment than now? In a started combat, a start with no combat or another combat's.
 * Out of combat a turn edge means nothing: never.
 * @param {{combat?: string|null}|null} start
 * @param {string|null} combatId  the started combat, if any
 */
export function startsElsewhere(start, combatId) {
  return !!combatId && ((start?.combat ?? null) !== combatId);
}

/**
 * §403 : la durée et la concentration d'un sort selon l'emplacement (Malédiction : « niveau 4, Concentration jusqu'à 10 minutes ;
 * niveau 5+, sans Concentration, 8 heures (5–6) ou 24 heures (7–8) ; niveau 9, jusqu'à dissipation »). `rule` : paliers
 * `{ from, seconds?, concentration? }` ; le dernier dont `from` ≤ `level` s'applique. Rend null sous le premier palier, sinon
 * `{ seconds: number|null, concentration: boolean }` — `seconds` null : jusqu'à dissipation ; `concentration` vrai par défaut.
 * @param {Array<{from: number, seconds?: number, concentration?: boolean}>} rule
 * @param {number} level
 */
export function durationAtLevel(rule, level) {
  const tier = [...(rule ?? [])].sort((a, b) => a.from - b.from).filter(t => t.from <= level).pop();
  if ( !tier ) return null;
  return { seconds: Number.isFinite(tier.seconds) ? tier.seconds : null, concentration: tier.concentration !== false };
}
