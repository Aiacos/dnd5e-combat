/**
 * §439: the engine's release notes, from the most recent to the oldest — what the update message shows the GM the
 * first time a world is opened after an update (ui/release-notes.mjs, rules in core/support/release-notes.mjs).
 *
 * ONE ENTRY PER PUBLISHED VERSION, added at the top when the version of `module/module.json` changes
 * (tests/release-notes.test.mjs fails otherwise):
 *  - `version`    : that of `module.json`.
 *  Since 0.303.0 the template of prive/NOTES-DE-VERSION.md (fixed sections, always in this order, empty ones left out; texts in
 *  module/lang/ en, fr, pt-BR; never a word about bench passes, scenarios or tests):
 *  - `features`   : new features, `{ id, refs?, image? }` — `Nouveautes.Fonction.<id>.Titre` / `.Texte` (2–3 sentences: what it
 *                   does, where to find it / which setting); `image` a screenshot under `docs/releases/<version>/`, read from the
 *                   tag.
 *  - `fixes`      : one line each, `"id"` or `{ id, refs }` (`refs`: `["#369"]`) — `Nouveautes.Point.<id>`.
 *  - `changes`    : same shape, for what is neither a feature nor a fix (API, hooks, content rules).
 *  - `names`      : since 0.310.0, how many spells and features were added or fixed, `{ added, fixed }` → counts per kind (`spells`,
 *                   `features`, `items`, `creatures`). The names are in `docs/releases/<version>/names.json`: GitHub lists them, the game
 *                   shows the counts and a link.
 *  - `credits`    : whose maps the screenshots show, `{ name, url }`.
 *  - `highlights` : notes before 0.303.0 only — one list of `Nouveautes.Point.<id>`.
 *  - `tested`     : what this version was played with on the test bench (the versions of the summary of the last full pass) —
 *                   `foundry`, `system` (dnd5e), `books` (premium modules, by id), `modules` (the rest of the DAS suite, by id:
 *                   the oldest version this version of the engine was tested with). These ids are display
 *                   data: the engine asks nothing of these modules.
 *  - `risks`      : the compatibility risks written by hand, `{ id, when? }` — texts `Nouveautes.Risque.<id>.Titre` / `.Texte`.
 *  - `checks`     : the recommended checks of the world Diagnostic, `{ id, when? }` (id from runtime/diagnostic/checks.mjs).
 *  `when`: `{ module, min?, below? }` (this module is active, from `min`, before `below`) and / or `{ system: "6.1.0" }`.
 */

const PHB = "dnd-players-handbook";

export const RELEASES = Object.freeze([
  {
    // `tested`: no single full bench pass on this code, two passes that cover the suite. Pre-release pass of 2026-12-31 on 669cb41a, three benches (resume-2026-12-31-20-01-nuit.md):
    // 619 scenarios of the suite's 1001 played, 606 held at first try, 6 at the second, 5 failed, 2 not applicable; the other 382 were not
    // played on it. Of the 5, four were the scenarios' own faults (1c31e49b, ba88d397) and one a real bug, fixed in 8cccfa4b: 21 mouse
    // scenarios, hp-cost-given-up (-player) included, held on its first commit 353fb709; 24 area scenarios, zone-niveau-visee included, on
    // its second, ad790ee4. Nothing was played on the merge itself.
    // The other 382 were played in the night of 2026-12-31 on 8cccfa4b, bench 1 (resume-2027-01-01-03-58-nuit.md): 374 held at first try, 1 at the
    // second, 3 failed, 4 not applicable. Of the 3, two were the scenarios' own faults (1d67c5d2) and one a defect of DAS · Animations, never
    // released, fixed there (b941395). So the whole suite was played on this code, in two passes, without the arcana-* scenarios.
    // The neighbours ran at the code this wave releases (Combat UI 589c8b6, Loot & Trade cb8025b, Animations f2263fd), whose module.json
    // still said 0.46.0, 0.29.1 and 0.21.0: lower these three if one is not released with it. The two private modules were not active: not
    // listed. Arcana Unleashed was not active either: its names were not played in that pass.
    // No screenshot for rechercheMots. fey-step.webp is animated.
    version: "0.311.0",
    features: [
      { id: "tableauJets", refs: ["#455"], image: "docs/releases/0.311.0/automatic-roll-table.webp" },
      { id: "volGazeuxLune", image: "docs/releases/0.311.0/gaseous-form-moonlight.webp" },
      { id: "fouleesTeleports", image: "docs/releases/0.311.0/fey-step.webp" },
      { id: "legendairesDemande", refs: ["#506"], image: "docs/releases/0.311.0/legendary-ask.webp" },
      { id: "chanceuxAvant", refs: ["#468", "#505"], image: "docs/releases/0.311.0/lucky-before-roll.webp" },
      { id: "rechercheMots", refs: ["#525"] }
    ],
    fixes: [
      { id: "renonceGratuit", refs: ["#532"] }, "legendaireRendue", "degatsMemeInstant", { id: "reactionFinTour", refs: ["#531"] },
      { id: "reactionPropreSort", refs: ["#533"] }, { id: "mortParTour", refs: ["#514", "#517"] }, { id: "zonesAuChoix", refs: ["#476"] },
      { id: "allongeMonstres", refs: ["#523"] }, "teleportGrandes", "reglesFichesFr", { id: "finMarques", refs: ["#510"] }, "finSansObjet",
      { id: "attenteInspiration", refs: ["#512", "#515"] }, "chaineCorde", { id: "sauvegardeRepetee", refs: ["#513"] },
      { id: "sauvegardesMode", refs: ["#526", "#528", "#534"] }, { id: "pastilleReference", refs: ["#537"] },
      { id: "chantLamePolyvalente", refs: ["#519", "#521"] }, { id: "homonymes2014", refs: ["#472", "#508", "#518"] },
      "clicApresPlacement", { id: "chatSuit", refs: ["#524"] }, "lancementGratuit", "reparationsSures"
    ],
    changes: ["reglagesJetsRetires", "fenetreFermee", "placementAvant", "secondeMortMj", "clesTasha"],
    names: {
      added: { spells: 1, features: 5, creatures: 15 },
      fixed: { spells: 12, features: 4, items: 2, creatures: 55 }
    },
    credits: [{ name: "Forgotten Adventures", url: "https://www.forgotten-adventures.net" }],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.47.0", "darsh-loot": "0.29.2", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.22.0", "darsh-homebrew": "0.7.0"
      }
    },
    risks: [
      { id: "animationsEnsemble", when: { module: "darsh-animations", below: "0.22.0" } }, { id: "quiLance" }, { id: "ordreUtilisation" },
      { id: "volSuivi" }, { id: "clicEncorePerdu" }, { id: "pvAutreNavigateur" }, { id: "tasha2014Partiel" }, { id: "anciennesReparations" }
    ],
    checks: [
      { id: "past-repairs" }, { id: "data-fixes", when: { module: "dnd-monster-manual" } }, { id: "phb3-items", when: { module: PHB } }
    ]
  },
  {
    // `tested`: the last full bench pass, of 2026-12-29 on 65cd3862, split over
    // benches 1 and 2 (resume-2026-12-29-00-17-deux-bancs.md), without the arcana-* scenarios: 914 played, 902 held at first try, 10 at the
    // second, 2 failed twice. Those two, diagnostic-window and pousser-jusqu-a, come from other modules (journal §860); fixed in the
    // scenarios only, both held on 94428060 the same morning.
    // NOT in that pass, merged after 65cd3862 and played with their own scenarios only: #478 (Ravenloft), #480 (Monster Manual), the
    // corrections of the second lots (d95fb874), the area of Dispel Magic (0e938e73), Heroic Inspiration before the verdict (b8e801c3).
    // Pre-release pass of 2026-12-29 on f2cc976c, with all of these merged (bench summary of 12:27, three benches): 141 played, 134 held at first
    // try, 6 at the second, 1 failed twice: chausse-trapes, down to luck (the Zombi needs 17 on its die), whose dice are now forced.
    // The neighbours ran at the code this wave releases (Combat UI 96c897f, Loot & Trade 00c7428, Animations 0b9f0ec), whose module.json
    // still said 0.45.0, 0.29.0 and 0.20.0. No API of this Core is required by them: lower these three if one is not released with it.
    // No screenshot for sauvegardesPnj and contenuPremium. dispel-magic-area.webp is animated: the GIF of 2026-12-29 converted.
    version: "0.310.0",
    features: [
      { id: "dissipationZone", refs: ["#511"], image: "docs/releases/0.310.0/dispel-magic-area.webp" },
      { id: "sauvegardesPnj", refs: ["#363", "#504"] },
      { id: "contenuPremium", refs: ["#478", "#480", "#483", "#484", "#485", "#486"] }
    ],
    fixes: [
      { id: "vueBords", refs: ["#493"] }, { id: "premierSort", refs: ["#507"] }, { id: "inspirationVerdict", refs: ["#512"] },
      "reactionAttente", { id: "reactionAllonge", refs: ["#475"] }, { id: "finEffetTexte", refs: ["#492"] },
      { id: "agrippementMembres", refs: ["#471"] }, "rayonsLegendaires", "magieEnvoutante", "aideAnnulee", "ciblesMain",
      { id: "mortSoigne", refs: ["#363"] }, "lumiereObjet", "clicDeplacement"
    ],
    changes: ["approcheInterrompue", "apiContenu"],
    names: {
      added: { spells: 3, features: 26, items: 14, creatures: 162 },
      fixed: { spells: 5, features: 9, items: 6, creatures: 25 }
    },
    credits: [{ name: "Forgotten Adventures", url: "https://www.forgotten-adventures.net" }],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.46.0", "darsh-loot": "0.29.1", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.21.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "lumiereObjet" }, { id: "clicDeselection" }, { id: "reactionAttenteLongue" }, { id: "immunites24h" }],
    checks: [
      { id: "data-fixes", when: { module: PHB } }, { id: "data-fixes", when: { module: "dnd-dungeon-masters-guide" } },
      { id: "data-fixes", when: { module: "dnd-ravenloft-horrors-within" } }
    ]
  },
  {
    // `tested`: full bench pass of 2026-12-28 on 6c00425b, split over benches 1 and 2 (resume-2026-12-28-01-41-deux-bancs.md), without
    // the 49 arcana-* scenarios (played on demand only): 884 played, 866 held at first try, 16 at the second, 2 failed twice. Those two,
    // faerun-f8-c-bloodied and heroique-beaucoup-de-des, are put down to weaknesses of the scenarios, not of the module; both held when
    // replayed the same morning on the same commit (resume-2026-12-28-07-33-banc2.md), then failed again (resume-2026-12-28-08-00.md; a
    // copy of the second one): they come and go. In the first of these replays, issue-488-inspiring-smite-player,
    // held at the second try in the full pass, failed twice on its own set-up (the lent class had no Channel Divinity yet).
    // Loot & Trade ran at bf2a67d, whose module.json still said 0.28.0: that code ships as 0.29.0, with this Core; its own scenarios:
    // 96 played, 96 held (resume-2026-12-28-00-36.md and its -banc2 twin). Unit tests: Core 6046, Loot & Trade 1792.
    // The code between 6c00425b and this version is this note alone.
    version: "0.309.0",
    features: [
      { id: "pileDynamique", image: "docs/releases/0.309.0/dynamic-stack.webp" }
    ],
    fixes: [
      { id: "empoisonneAttaque", refs: ["#491"] }, { id: "espritsGardiens", refs: ["#476"] }, { id: "bouclierChaqueCoup", refs: ["#452"] },
      "reactionsCa", { id: "lamePsychiqueBonus", refs: ["#464"] }, { id: "voilePsychique", refs: ["#487"] },
      { id: "chatimentExaltant", refs: ["#488"] }, "initiativeEtats", "legendaireNeutralise", "filetTombant"
    ],
    changes: ["fouilleDes", "objetsHorsCombat", "objetsAttaquables", "menuObjets", "creerSurSceneRetire", "apiObjets"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.45.0", "darsh-loot": "0.29.0", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.20.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "butinAncien", when: { module: "darsh-loot", below: "0.29.0" } }, { id: "pileRemplaceTab" }, { id: "apiCreationRetiree" }],
    checks: []
  },
  {
    // `tested`: NO full bench pass since 0.307.0 (a full pass runs only when the user asks). Each piece was played on the bench with its
    // own scenarios from 2026-12-21 to 2026-12-23. Widest pass: 2026-12-23 15:10, bench 2, Core 344d5f47 — 99 played, 97 held at first
    // try, 2 at the second (resume-2026-12-23-14-10-banc2.md); versions below read from it. It loaded the main branches of Combat UI
    // (aadc6f9) and Animations (93ada3c), 5 and 6 commits after their tags 0.45.0 and 0.20.0, and Loot & Trade before its 0.28.0 bump.
    // Loot & Trade 0.28.0 is released with this Core and needs it. Screenshot missing: viseePile.
    // The flanking +2 takes over JRII972's PR #302 (co-author of e7bf1be7).
    version: "0.308.0",
    features: [
      { id: "menuPortraits", image: "docs/releases/0.308.0/menu-portraits.webp" },
      { id: "viseePile" },
      { id: "menuMjSansToken", refs: ["#470"], image: "docs/releases/0.308.0/gm-place-menu.webp" },
      { id: "reglagesImposes", image: "docs/releases/0.308.0/players-tab.webp" }
    ],
    fixes: [
      { id: "metamorphose", refs: ["#463"] }, "cibleConsentante", { id: "contresortChatiment", refs: ["#461"] },
      { id: "riposteArme", refs: ["#466"] }, { id: "reactionsGratuites", refs: ["#465", "#467"] }, { id: "shillelagh", refs: ["#474"] },
      "chansonDeLameInt", { id: "harmonisationElementaire", refs: ["#172"] }, { id: "viseeNiveaux", refs: ["#473"] }, "peurSource",
      "etatsVol", "lanceurAutreScene", "mainDuMage", "opportuniteBoucle", "chasseCroise", "clicCadavre", "cavalierDessus", "nomsCaches"
    ],
    changes: [
      "optionPorteDePres", "optionEspacePartage", "optionCaseAllieeHorsCombat", { id: "optionTenailleBonus", refs: ["#279", "#302"] },
      { id: "optionCritiqueMaxDes", refs: ["#278"] }, "optionAbriCreatures", "optionCraneDesMorts", "menuReglages", "sansDasInvocations",
      "apiMenus"
    ],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.45.0", "darsh-loot": "0.28.0", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.20.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "porteDePres" }, { id: "espacePartage" }, { id: "porteClicDroitMj" }, { id: "caseAllieeAutorisee" }, { id: "verrousTiers" }],
    checks: []
  },
  {
    // `tested`: full bench pass of 2026-12-20/21 on 87916f1c, split over benches 1 and 2 (resume-2026-12-20-22-34-deux-bancs.md):
    // 846 played, 829 held at first try, 16 at the second, 1 failed twice. That one, faerun-f8-b2-fairy-trickster, was a fragile
    // scenario: its d20 rig expired after the default 20 s on a loaded machine. Fixed in the scenario only by 35dd1f5d (no module
    // code), then replayed alone and held (resume-2026-12-21-04-03.md); not replayed under two-bench load. 54 of the 846 had nothing
    // to check on that world (the arcana-* scenarios, whose module is not installed there). The code between 87916f1c and this
    // version is that scenario fix alone. Journal §770–§774.
    // Animations ran at 0ac5859 (module.json still said 0.19.0; it holds af3c731): that code ships as 0.20.0, with this Core.
    // Three automatic "you can" readings confirmed by the user on 2026-12-21: Superior Recuperation (Boon of Bountiful Health),
    // Exploit Opening (Zhentarim Ruffian), Bladesong's Intelligence for weapon attacks and concentration.
    // #460 can be closed with this version (with #446 and #298); #431 waits for the reporter's confirmation.
    version: "0.307.0",
    features: [
      { id: "herosFaerun", refs: ["#429"], image: "docs/releases/0.307.0/heroes-of-faerun.webp" },
      { id: "menuActeurs", refs: ["#460", "#446", "#298"], image: "docs/releases/0.307.0/actor-menu.webp" },
      { id: "lanceurSuivi", image: "docs/releases/0.307.0/combat-launch.webp" }
    ],
    fixes: [
      "modelesEffetsPerdus", "soufflesDeuxTemps", "abriGrandeCible", "evasionMagique", "lancerHorsAllonge",
      "concentrationInflexible", "relanceD20", "sortsDeClasse"
    ],
    changes: [
      "enSangZeroPv", "armeLanceeReactions", "echecSortReaction", "reglagesMenuDeplaces", { id: "traductionChinoise", refs: ["#391"] }
    ],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.45.0", "darsh-loot": "0.27.2", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.20.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [
      { id: "enSangPlusSouvent" },
      { id: "armeLanceeParade" },
      { id: "abriGrandesCreatures" },
      { id: "animationsBlfx363", when: { module: "darsh-animations", below: "0.20.0" } }
    ],
    checks: [{ id: "lost-templates" }, { id: "data-fixes", when: { module: "dnd-heroes-faerun" } }]
  },
  {
    // `tested`: full bench pass, 2026-12-16 16:36, split over benches 1 and 2, on 44fa614e (this version) with Loot & Trade dff8848:
    // 723 played, 713 held at first try, 10 at the second, none failed twice (resume-2026-12-16-15-36-deux-bancs.md).
    // Before it, a targeted pass — 2026-12-16 15:08, split over benches 1 and 2, on ca0cfc6b + these notes (uncommitted then) with Loot & Trade 7611e91
    // (0.27.2) and Combat UI 4b0965b: the smoke list, every scenario of this version's items (#455 tables and padlocks, #400, #411,
    // #398, #389, #372, #395, #413, the diagnostic no-loss and guard scenarios, the diagnostic window) and the release-notes window
    // (theme-theatre): 50 played, 50 held at first try (resume-2026-12-16-14-08-deux-bancs.md). The engine code of every merge was
    // also played on its own branch (journal §722, §725–§729). Versions are the ones that pass loaded.
    // #455 stays open (step 1 only: two rows of the table built); #456's follow-up (§726, §729) is in `fixes` and `changes`.
    // Loot & Trade 0.27.2 is released with this Core: an older one duplicates a thrown Psychic Blade (risk below).
    version: "0.306.0",
    features: [{ id: "jetAutomatique", refs: ["#455"], image: "docs/releases/0.306.0/automatic-roll.webp" }],
    fixes: [
      { id: "diagnosticSansPerte", refs: ["#456"] }, { id: "lamesPsychiques", refs: ["#372"] }, { id: "esquivePerdue", refs: ["#395"] },
      { id: "annulerEchecsMort", refs: ["#389"] }, { id: "correctionCritique", refs: ["#398"] },
      { id: "cavalierZeroPv", refs: ["#411"] }, { id: "longuePorteeUneFois", refs: ["#400"] }
    ],
    changes: [{ id: "diagnosticRemplacerSurDemande", refs: ["#456"] }],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.45.0", "darsh-loot": "0.27.2", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.19.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "butinLamesDoublees", when: { module: "darsh-loot", below: "0.27.2" } }],
    checks: []
  },
  {
    // `tested`: targeted bench pass, not a full one — bench 1 on 2026-12-16, the fix (issue #456) on the 0.305.0 tag: every
    // `diagnostic*` scenario on this commit (see the hotfix report). The fix itself was also played on its own branch with the smoke
    // pass. Versions are the ones that bench loaded (Foundry 14.371, dnd5e 6.1.2, the same books and neighbours as 0.305.0).
    // Hotfix cut from v0.305.0 alone: main's unreleased automatic-roll table (#455) is not in it.
    version: "0.305.1",
    fixes: [{ id: "diagnosticGardeNiveaux", refs: ["#456"] }, { id: "diagnosticChoixManuel", refs: ["#456"] }],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.45.0", "darsh-loot": "0.27.1", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.19.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "retourNiveau1" }]
  },
  {
    // `tested`: last full two-bench pass of 2026-12-15 (started 20:11) on 1acec4c9 + Combat UI 4b0965b, Loot & Trade cc7dbc7 (706 played,
    // 692 first try, 12 on the second; 2 failed twice: ravenloft-options and reaction-at-zero-hp, both scenario defects). The fixes merged
    // after it, up to ee839db1, were played on the bench in a targeted pass (21 of 21), not in a full pass. Versions are the ones of the
    // full pass (its Versions section).
    // Neighbours: Combat UI 0.45.0 and the others as released with 0.304.0, Loot & Trade 0.27.1. The four adventure modules of the data fix
    // (#355) are not in `books`: the pass did not play them.
    // #358: steps 3a and 3b (the "up to" distance) and the Sneak Attack default (DAM-143); the other steps stay open.
    version: "0.305.0",
    features: [{ id: "jusquaChoixDistance", refs: ["#358"], image: "docs/releases/0.305.0/up-to-distance.webp" }],
    fixes: [
      { id: "retourTourPrecedent", refs: ["#396"] }, { id: "reactionZoneSansGabarit", refs: ["#443"] },
      { id: "degatsAttaquesAventures", refs: ["#355"] }, { id: "invocationInvisibleConsole", refs: ["#414"] },
      { id: "visionMoinsCouteuse", refs: ["#454"] },
      { id: "carteDisparueAttaque", refs: ["#453"] }, { id: "tailleMilieuPhrase", refs: ["#441"] },
      { id: "attaqueHorsOptions", refs: ["#439"] }, { id: "tournuresRemplacement", refs: ["#436"] },
      { id: "invocationRetireeUneFois", refs: ["#435"] }, "engloutiUneSauvegarde"
    ],
    changes: [{ id: "attaqueSournoiseDemande", refs: ["#358"] }],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.45.0", "darsh-loot": "0.27.1", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.19.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "pnjJusquaSansFenetre" }],
    checks: [
      { id: "data-fixes", when: { module: "dnd-tomb-annihilation" } },
      { id: "data-fixes", when: { module: "dnd-phandelver-below" } },
      { id: "data-fixes", when: { module: "dnd-adventures-faerun" } },
      { id: "data-fixes", when: { module: "dnd-ravenloft-horrors-within" } }
    ]
  },
  {
    // `tested`: targeted bench pass of 2026-12-14 on 303658e8 + Combat UI d6bf76f (130 scenarios held; one known intermittent console
    // error in summons-spec-ends, under investigation). No full pass on this commit: the versions are those of the bench that day.
    // Neighbour versions: Combat UI 0.45.0 is released with this Core; the others are unchanged since 0.303.0.
    // #358, #380's follow-ups and the audit stay open: only steps 1 and 2 of #358 are in this version.
    version: "0.304.0",
    features: [
      { id: "zonesVolumes", refs: ["#380", "#416"], image: "docs/releases/0.304.0/areas-volumes.webp" },
      { id: "reglagesVueSimple", refs: ["#386"], image: "docs/releases/0.304.0/settings-simple-view.webp" },
      { id: "niveauCinematique", refs: ["#423", "#424"], image: "docs/releases/0.304.0/cinematic-level.webp" },
      { id: "actionsBasePnj", refs: ["#420"], image: "docs/releases/0.304.0/npc-basic-actions.webp" },
      { id: "glisserVide", refs: ["#421", "#422"], image: "docs/releases/0.304.0/void-drag.webp" },
      { id: "degatsBonusChoix", refs: ["#358"], image: "docs/releases/0.304.0/bonus-damage-choice.webp" }
    ],
    fixes: [
      { id: "doubleClic", refs: ["#418"] }, { id: "glisserInconscient", refs: ["#433"] }, { id: "revelationCeleste", refs: ["#409"] },
      { id: "actionLegendaire", refs: ["#406"] }, { id: "imposture", refs: ["#410"] }, { id: "annulerCorrection", refs: ["#397"] },
      { id: "zoneDegatsLancement", refs: ["#358"] }, { id: "reglagesMj", refs: ["#425"] }, "jetDemandeFenetre", "mortUneFois"
    ],
    changes: [
      { id: "curseursRemplacables", refs: ["#417"] }, { id: "apiReglages", refs: ["#386", "#420", "#423", "#425"] },
      { id: "contenuMarques", refs: ["#358", "#409"] }
    ],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.45.0", "darsh-loot": "0.27.0", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.19.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "zonesHauteur" }],
    checks: []
  },
  {
    // `tested`: full two-bench pass of 2026-12-10 on 4f424510 + Combat UI e877c65 + Loot & Trade 56cbc68 (575 scenarios, 564 first
    // try, 10 on the second; armes-a-deux-mains-des-de-l-arme failed twice from a scenario defect, fixed in f9c31fad and replayed).
    // Heroes of Faerûn active; Arcana Unleashed not active in the copied world. Neighbour versions are the ones released with this
    // Core, played from the same commits. rollBonus.formula (#366) is API only: no Core rule uses it yet (listed under changes).
    // First note written with the template of prive/NOTES-DE-VERSION.md.
    version: "0.303.0",
    features: [{ id: "uneSeuleFouille", refs: ["#327"], image: "docs/releases/0.303.0/une-seule-fouille.webp" }],
    fixes: [
      { id: "formeSauvage", refs: ["#370"] }, { id: "manoeuvresCa", refs: ["#369"] }, { id: "auraInvocation", refs: ["#359"] },
      "degatsFlottantsTypes", { id: "dynamite", refs: ["#368"] }, { id: "diagnosticCorde", refs: ["#362"] },
      { id: "diagnosticEnchantements", refs: ["#361"] }, { id: "monstresTypes", refs: ["#355", "#367"] },
      { id: "sortsImportes", refs: ["#333", "#364", "#365"] }
    ],
    changes: [
      { id: "apiMorts", refs: ["#340"] }, { id: "hooksFouille", refs: ["#327"] }, { id: "contenuRegles", refs: ["#354", "#364", "#365", "#366"] },
      { id: "statutsEffets", refs: ["#341"] }
    ],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.44.0", "darsh-loot": "0.27.0", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.19.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: [
      { id: "phb3-items", when: { module: PHB, min: "3.0.0" } },
      { id: "data-fixes", when: { module: "dnd-dungeon-masters-guide" } },
      { id: "data-fixes", when: { module: "dnd-monster-manual" } }
    ]
  },
  {
    // `tested`: full two-bench pass of 2026-12-09 on bfd3bb01 + these notes (559 scenarios, 545 first try, 14 on the second, none failed
    // twice). Heroes of Faerûn active; Arcana Unleashed not active in the copied world (last played with 0.300.1). Neighbour versions are
    // the ones released with this Core, played from the same commits.
    version: "0.302.0",
    highlights: ["mainLibreArme", "arretDuTemps", "chantelame", "languesRapport", "correctifs1209"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0", "dnd-heroes-faerun": "2.1.1"
      },
      modules: {
        "darsh-dnd-ui": "0.43.0", "darsh-loot": "0.26.0", "dnd5e-lumiere": "0.17.0", "darsh-animations": "0.19.0",
        "darsh-homebrew": "0.7.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    // `tested`: full two-bench pass of 2026-12-06 on a9028674 + Combat UI c0cf561 (540 scenarios, 527 first try, 12 on the second;
    // repasse-o8a failed twice from a scenario defect, fixed in ac6cf224 and replayed). Arcana Unleashed was not active in the copied
    // world: its 51 scenarios were not applicable (last played with 0.300.1).
    version: "0.301.0",
    highlights: ["lameDeFeuMains", "objetsTasha", "jetsDemandes", "cacheInvisible", "sortsZones", "portesTuiles", "correctifs1201"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-heroes-borderlands": "1.1.0"
      },
      modules: {
        "darsh-dnd-ui": "0.41.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.5.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    // `tested`: as 0.300.0 (full two-bench pass of 2026-12-05) — the two changes replayed in double bench on c2dab0f6 (arcana-c4-rune,
    // arcana-c1-vestige, repasse-c12c: 3/3 held first try).
    version: "0.300.1",
    highlights: ["runePrismatique", "compagnonEsquive"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-arcana-unleashed": "1.0.2"
      },
      modules: {
        "darsh-dnd-ui": "0.41.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.5.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    // `tested`: full two-bench pass of 2026-12-05 on 1c533abf (522 scenarios, Arcana Unleashed active; two failed twice, both fixed in
    // 3a0685d0 and replayed). No risk and no recommended check: Arcana's rules only play when its module is active.
    version: "0.300.0",
    highlights: ["arcana", "sansDasListe", "ligneAttaque", "sortsAVolonte"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: {
        [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0",
        "dnd-arcana-unleashed": "1.0.2"
      },
      modules: {
        "darsh-dnd-ui": "0.41.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.5.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    // `tested`: full two-bench pass of 2026-12-04 on d0ae0276 (470 scenarios, none failed twice). No risk and no recommended check:
    // a cover condition already won over the calculation (through the sheet's AC), every new behaviour is opt-in or asks first.
    version: "0.299.0",
    highlights: [
      "abriEtats", "abriATerre", "etatsRapides", "applicateurEffets", "concentrationVide", "reglagesFichier", "lecteurSuite"
    ],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.41.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.4.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    version: "0.298.0",
    highlights: [
      "secoursRoles", "donneesAventures", "visionVeritableCouleur", "pvFlottants", "rangeesSansDetails", "mainSecondaireMemoire",
      "reglesPhb22", "echecsCritiques", "abriHauteur", "prisePolyvalente", "deplacementVolontaire", "egideRepos", "sansDasChoix",
      "concentrationLanceur", "preparationHomebrew"
    ],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.41.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.4.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [
      { id: "pvMjMuets" },
      { id: "secoursImport" },
      { id: "phb22Fiches", when: { module: PHB } }
    ],
    checks: [
      { id: "phb3-items", when: { module: PHB, min: "3.0.0" } },
      { id: "data-fixes", when: { module: "dnd-phandelver-below" } },
      { id: "data-fixes", when: { module: "dnd-tomb-annihilation" } },
      { id: "data-fixes", when: { module: "dnd-adventures-faerun" } }
    ]
  },
  {
    version: "0.297.2",
    highlights: ["egideCreation"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.40.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.4.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    version: "0.297.1",
    highlights: ["themeTheatre", "diagnosticSortsLances", "seRelever"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.40.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.4.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    version: "0.297.0",
    highlights: ["themeSuite", "lameDeFeuMainLibre", "fileMjVide", "inspirationDes", "couvertureMonture", "affiniteElementaire"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.40.0", "darsh-loot": "0.24.0", "dnd5e-lumiere": "0.16.1", "darsh-animations": "0.17.0",
        "darsh-homebrew": "0.4.0", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: [{ id: "data-fixes" }, { id: "clean-midi" }]
  },
  {
    version: "0.296.0",
    highlights: ["marteauTonnerre", "reglesSrdAiacos", "faitsLumiere", "diagnosticEffetsInvalides"],
    tested: {
      foundry: "14.371",
      system: "6.1.2",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.39.0", "darsh-loot": "0.23.0", "dnd5e-lumiere": "0.16.0", "darsh-animations": "0.16.4",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: [{ id: "data-fixes" }, { id: "clean-midi" }]
  },
  {
    version: "0.295.0",
    highlights: ["fenetreDegatsDnd5e", "sautVaincus", "pastilleFile", "finDeCombat", "noteGithub"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.39.0", "darsh-loot": "0.23.0", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.4",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "fenetreDegats" }, { id: "sautVaincus" }],
    checks: []
  },
  {
    version: "0.294.0",
    highlights: ["critiquesCibles", "monstresAiacos", "lameDeFeu", "zonesInvocations", "des3d", "liensOrigine"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.38.0", "darsh-loot": "0.22.6", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.4",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: [{ id: "source-links" }]
  },
  {
    version: "0.293.0",
    highlights: ["cheminRapide", "maitreTacticien", "sensLocalise", "sortsNovembre", "reglagesNovembre", "invocationsFactions"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.37.1", "darsh-loot": "0.22.4", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.4",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "auraEffects", when: { module: "auraeffects" } }],
    checks: []
  },
  {
    version: "0.292.0",
    highlights: ["degatsJoueurs", "chanceToucherJoueurs", "tueurMages", "monstresCorrections", "effetsCavaliers"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.37.1", "darsh-loot": "0.22.4", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.4",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    version: "0.291.0",
    highlights: ["fenetres", "sauvagerieChoix", "metamagie", "aptitudesClasses", "objetsSrd2", "rapportBug"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.37.0", "darsh-loot": "0.22.4", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.3",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "sauvagerieQuestion" }],
    checks: [{ id: "data-fixes" }]
  },
  {
    version: "0.290.0",
    highlights: ["potionsMaison", "guide3", "sortsPrepares", "abriDexterite", "objetsSrd", "forceCache"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "3.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.37.0", "darsh-loot": "0.22.3", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.2",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [
      { id: "sortsPrepares" },
      { id: "marteauTonnerre", when: { module: "dnd-dungeon-masters-guide", min: "3.0.0" } }
    ],
    checks: [{ id: "data-fixes" }]
  },
  {
    version: "0.289.0",
    highlights: ["opportunitePourquoi", "avantageManuel", "briquesMonstres"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.36.1", "darsh-loot": "0.22.3", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.2",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    version: "0.288.0",
    highlights: ["bottesPlaces", "lumiereVive", "grillesMonde"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.36.1", "darsh-loot": "0.22.2", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.1",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [],
    checks: []
  },
  {
    version: "0.287.0",
    highlights: ["sensDeclares", "detectionMagie", "tenebresPosees", "champsDeVue", "modesTiers", "optionsSens", "correctifs3"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.36.1", "darsh-loot": "0.22.2", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.1",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "modesTiers" }],
    checks: []
  },
  {
    version: "0.286.0",
    highlights: ["securiteToutes", "cartesMidi", "egideDdb", "vibrations", "ethere", "correctifs2", "italienComplet"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.36.1", "darsh-loot": "0.22.2", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.1",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [
      { id: "lootSecurite2", when: { module: "darsh-loot", below: "0.22.2" } },
      { id: "ddbEgide", when: { module: "ddb-importer" } },
      { id: "vibrations" }
    ],
    checks: [{ id: "data-fixes" }]
  },
  {
    version: "0.285.0",
    highlights: ["securiteRequetes", "lignesParCible", "critiqueAmeliore", "suiteDeSort", "correctifsAiacos"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.36.1", "darsh-loot": "0.22.1", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.1",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "lootSecurite", when: { module: "darsh-loot", below: "0.22.1" } }],
    checks: [{ id: "data-fixes" }]
  },
  {
    version: "0.284.0",
    highlights: ["phb3Fiches", "grille", "furtiviteOff", "teleportations", "mortSansDegats", "avisDebogueur", "italien"],
    tested: {
      foundry: "14.370",
      system: "6.1.1",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.36.1", "darsh-loot": "0.22.0", "dnd5e-lumiere": "0.15.1", "darsh-animations": "0.16.1",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    checks: [{ id: "phb3-items", when: { module: PHB, min: "3.0.0" } }]
  },
  {
    version: "0.283.0",
    highlights: ["dnd61", "antimagie", "phb3", "ravenloft", "multiattaque", "tokensVideo", "doublonsSorts", "ptBR"],
    tested: {
      foundry: "14.370",
      system: "6.1.0",
      books: { [PHB]: "3.0.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0", "dnd-ravenloft-horrors-within": "2.0.0" },
      modules: {
        "darsh-dnd-ui": "0.35.0", "darsh-loot": "0.22.0", "dnd5e-lumiere": "0.15.0", "darsh-animations": "0.16.0",
        "darsh-homebrew": "0.3.2", "darsh-npc": "0.8.0", "darsh-controller": "0.1.0"
      }
    },
    risks: [{ id: "phb3Fiches", when: { module: PHB, min: "3.0.0" } }],
    checks: [
      { id: "phb3-subclasses", when: { module: PHB, min: "3.0.0" } },
      { id: "phb3-items", when: { module: PHB, min: "3.0.0" } },
      { id: "modify-item", when: { system: "6.1.0" } },
      { id: "data-fixes" },
      { id: "magical-effects", when: { system: "6.1.0" } },
      { id: "spell-duplicates" }
    ]
  },
  {
    version: "0.282.1",
    highlights: ["niveauDeLancement", "visionDuDiable"],
    tested: {
      foundry: "14.370",
      system: "6.0.6",
      books: { [PHB]: "2.2.0", "dnd-monster-manual": "1.4.0", "dnd-dungeon-masters-guide": "2.0.0" },
      modules: {}
    }
  }
]);
