/**
 * Summons spec (prive/specs/SUMMONS.md), where a summoned creature is taken from, on the compendiums installed on this world (GM
 * page; the engine's `preferredSummonUuid`, the function the summon window and the placement read).
 *  1. A 2014 SRD creature (the Ghoul of `dnd5e.monsters`): the Monster Manual 2024's is taken (SUM-11).
 *  2. Broken links (an id in a pack that does not have it), repaired by id in the first pack that has it: an id in the Monster Manual
 *     and the 2024 SRD → the Monster Manual; an id in the 2024 SRD only (if this world has one) → the 2024 SRD; an id in the Player's
 *     Handbook and not before it → the Player's Handbook; an id only in the 2014 SRD → the 2014 SRD, last (SUM-11, SUM-12).
 *  3. A link that is not broken is kept (SUM-12 contrary).
 * Nothing is written to the world.
 */
const MM = "dnd-monster-manual.actors";
const SRD24 = "dnd5e.actors24";
const SRD14 = "dnd5e.monsters";
const PHB = "dnd-players-handbook.actors";

const PROBE = `
const { preferredSummonUuid } = await import("/modules/dnd5e-combat/scripts/adapter/summons/summons.mjs");
const pack = id => game.packs.get(id);
const ids = id => new Set(pack(id)?.index?.map(e => e._id) ?? []);
const [mm, srd24, srd14, phb] = [ids(args.MM), ids(args.SRD24), ids(args.SRD14), ids(args.PHB)];
const others = game.packs.filter(p => (p.documentName === "Actor") && ![args.MM, args.SRD24, args.SRD14, args.PHB].includes(p.collection));
const elsewhere = id => others.some(p => p.index?.has(id));
const ghoul = pack(args.SRD14)?.index?.find(e => e.name === "Ghoul")?._id ?? null;
const broken = id => \`Compendium.world.no-such-pack.Actor.\${id}\`;
const pick = (set, test) => [...set].find(test) ?? null;
const both = pick(mm, id => srd24.has(id));
const srd24Only = pick(srd24, id => !mm.has(id));
const phbOnly = pick(phb, id => !mm.has(id) && !srd24.has(id));
// An SRD 2014 creature with no 2024 counterpart of the same English name (one with a counterpart is taken from it, SUM-11).
const newer = new Set([args.MM, args.SRD24].flatMap(id => pack(id)?.index?.map(e => e.name.toLowerCase()) ?? []));
const srd14Only = pick(srd14, id => !mm.has(id) && !srd24.has(id) && !phb.has(id) && !elsewhere(id)
  && !newer.has(pack(args.SRD14).index.get(id)?.name?.toLowerCase()));
const out = { installed: { mm: mm.size, srd24: srd24.size, srd14: srd14.size, phb: phb.size } };
if ( ghoul ) out.ghoul = preferredSummonUuid(\`Compendium.\${args.SRD14}.Actor.\${ghoul}\`);
if ( both ) out.both = { id: both, to: preferredSummonUuid(broken(both)) };
if ( srd24Only ) out.srd24Only = { id: srd24Only, to: preferredSummonUuid(broken(srd24Only)) };
if ( phbOnly ) out.phbOnly = { id: phbOnly, to: preferredSummonUuid(broken(phbOnly)) };
if ( srd14Only ) out.srd14Only = { id: srd14Only, name: pack(args.SRD14).index.get(srd14Only)?.name, to: preferredSummonUuid(broken(srd14Only)) };
if ( both ) out.kept = { from: \`Compendium.\${args.SRD24}.Actor.\${both}\`, to: preferredSummonUuid(\`Compendium.\${args.SRD24}.Actor.\${both}\`) };
return out;`;

export default {
  name: "summons spec — where a summoned creature is taken from: Monster Manual first, broken links repaired by id (SUM-11, SUM-12)",

  async run(ctx) {
    const r = (await ctx.call("run-script", { code: PROBE, args: { MM, SRD24, SRD14, PHB }, waitMs: 20000 })).result;
    ctx.log(`packs: ${JSON.stringify(r?.installed)}`);
    if ( !r?.installed?.mm || !r.installed.srd14 ) { ctx.log("the Monster Manual or the 2014 SRD is missing: not applicable"); return; }
    ctx.expect(r.ghoul?.startsWith(`Compendium.${MM}.`), `SUM-11: the 2014 SRD Ghoul is taken from the Monster Manual (${r.ghoul})`);
    ctx.expect(r.both?.to === `Compendium.${MM}.Actor.${r.both?.id}`, `SUM-11, SUM-12: a broken link to an id in both the Monster Manual and the 2024 SRD → the Monster Manual (${r.both?.to})`);
    if ( r.srd24Only ) ctx.expect(r.srd24Only.to === `Compendium.${SRD24}.Actor.${r.srd24Only.id}`, `SUM-11, SUM-12: an id in the 2024 SRD only → the 2024 SRD (${r.srd24Only.to})`);
    else ctx.log("no 2024 SRD creature missing from the Monster Manual on this world: that step is not played");
    ctx.expect(r.phbOnly?.to === `Compendium.${PHB}.Actor.${r.phbOnly?.id}`, `SUM-11, SUM-12: an id in the Player's Handbook and not before it → the Player's Handbook (${r.phbOnly?.to})`);
    ctx.expect(r.srd14Only?.to === `Compendium.${SRD14}.Actor.${r.srd14Only?.id}`, `SUM-11, SUM-12: an id only in the 2014 SRD, with no 2024 creature of its name → the 2014 SRD, last (${r.srd14Only?.name}: ${r.srd14Only?.to})`);
    ctx.expect(r.kept?.to === r.kept?.from, `SUM-12 contrary: a link that is not broken is kept (${r.kept?.to})`);
  }
};
