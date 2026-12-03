/**
 * Quelle activité utiliser quand dnd5e demande « laquelle ? » (SPEC §42.1). Un item à plusieurs activités ouvre le choix
 * d'activité de dnd5e à chaque utilisation ; souvent ce choix n'en est pas un — une seule activité se lance, les autres sont
 * des suites que le moteur joue lui-même (les dégâts de froid de l'Armure d'Agathys, la sauvegarde du Sanctuaire), ou la
 * réponse est un fait (Glas : la cible est-elle blessée ?). Ici, la décision, sans Foundry ; null = laisser la question.
 *
 * On ne répond à la place du joueur que pour un item que le moteur connaît (`known`) : pour un sort qu'il ne joue pas, la
 * fenêtre reste le moyen d'atteindre ses suites à la main.
 */

/**
 * @param {object} query
 * @param {{id: string, timed: boolean, slot: boolean}[]} query.activities  Les activités que la fenêtre propose. `timed` : elle
 *   a un temps d'incantation (action, action Bonus, réaction, minute…) — une suite déclenchée par le moteur n'en a pas ;
 *   `slot` : elle dépense l'emplacement de sort ; `free` : elle lance le sort sans emplacement sur des utilisations qui restent
 *   (l'« Incantation gratuite » d'Initié à la magie, d'un don ou d'une espèce).
 * @param {number} [query.level]      Niveau du sort (0 : tour de magie, ou pas un sort).
 * @param {boolean} [query.known]     Le moteur a une règle pour cet item.
 * @param {boolean} [query.running]   Le sort est déjà en cours pour ce lanceur (concentration, effet posé).
 * @param {{healthy: string, wounded: string}|null} [query.byWounds]  Glas : l'activité selon les PV de la cible.
 * @param {boolean} [query.wounded]   Les cibles désignées sont toutes blessées.
 * @param {string|null} [query.create]  The activity that creates the item's pool, when that pool is not created yet (Arcane
 *   Ward: "Create Ward" before its first use since the last long rest); null once created or without a pool.
 * @param {boolean} [query.slotLeft]  Le lanceur a encore un emplacement du niveau du sort ou plus (§230 : ne décide plus de
 *   l'incantation gratuite, gardé pour les appelants).
 * @returns {string|null}  L'identifiant de l'activité à utiliser, ou null : la question reste posée.
 */
export function activityToUse({ activities=[], level=0, known=false, running=false, byWounds=null, wounded=false, entry=null,
  slotLeft=true, create=null }={}) {
  const has = id => activities.some(a => a.id === id);
  // §45 : l'item désigne lui-même l'activité qu'on lance (Avaler / Engloutir : celle qui avale ; les dégâts à chaque tour et
  // la sortie du cadavre sont joués par le moteur).
  if ( entry && has(entry) ) return entry;
  // A pool that must be created first (Arcane Ward, `absorb.activeAfter`): while it does not exist, its creation is the only
  // sensible use. Player's Handbook 3.0.0 gave "Expend Spell Slot for Ward" a Bonus Action, which made it the only timed
  // activity: a plain click refilled a ward that was never created (Discord, 2026-12-03).
  if ( create && has(create) ) return create;
  // §46 : une attaque, seule activité de l'item à coûter une action (action, action Bonus, réaction…), dont les autres ne
  // sont que des suites — la sauvegarde que le coup impose (Griffe de la Goule : le moteur l'enchaîne, §18.4), un test
  // d'évasion, des dégâts à part. Vaut pour tout item, connu du moteur ou non : les suites restent dans la liste des
  // activités de la fiche.
  const costly = activities.filter(a => a.cost);
  if ( (costly.length === 1) && (costly[0].type === "attack") ) return costly[0].id;
  if ( byWounds ) {
    const wanted = wounded ? byWounds.wounded : byWounds.healthy;
    return has(wanted) ? wanted : (has(byWounds.healthy) ? byWounds.healthy : null);
  }
  if ( !known ) return null;
  const timed = activities.filter(a => a.timed);
  // §127 : une incantation gratuite qui reste (Initié à la magie…) — le Sommeil d'un Moine de niveau 1 partait sur l'emplacement qu'il
  // n'a pas. §230 (retour de table, Fidèle destrier : « consomme toujours un sort même la première fois ») : l'incantation gratuite
  // d'abord, emplacements restants ou non ; plusieurs incantations gratuites, le joueur choisit. L'emplacement reste atteignable par
  // la liste des activités de la fiche (et Maj + clic de dnd5e, qui prend la première activité).
  const free = activities.filter(a => a.free);   // « forward » de dnd5e : sans temps d'incantation propre
  if ( free.length && !running && (level > 0) ) return (free.length === 1) ? free[0].id : null;
  // Une seule activité se lance : les autres sont des suites.
  if ( timed.length === 1 ) return timed[0].id;
  // Un sort à emplacements pas encore lancé : l'incantation est la seule à dépenser l'emplacement, les autres (déplacer la
  // marque, réchauffer le métal, les dégâts de l'action Bonus) n'ont de sens qu'une fois le sort en cours — là, on demande.
  if ( running || !(level > 0) ) return null;
  const casts = timed.filter(a => a.slot);
  return (casts.length === 1) ? casts[0].id : null;
}
