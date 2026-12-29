/**
 * Pact of the Blade (SPEC §16.45). World `ravenloft`: Kaalisti (Burden-Bearer, Silvered Battleaxe). The window's choice
 * is passed automatically (`enchantItem`, `pactDamage`); the summon from the compendium requires a click (outside the scenario).
 *  1. Radiant pact on Burden-Bearer: the enchantment sets the radiant type (alone), offers Charisma to the weapon's
 *     attacks (the highest modifier is used), and renames the weapon "… (pact weapon)".
 *  2. New pact on the Axe: the Burden-Bearer link falls.
 * Not applicable without Kaalisti. Removes the enchantments at the end.
 */
const MODULE_ID = "dnd5e-combat";
const PROFILE = "QElum2XYhYUYQ5l2";
const ACTIVITY = "8MSXmrGSgc6xHotB";
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

export default {
  name: "Pacte de la lame — type choisi, Charisme, un seul pacte",

  async run(ctx) {
    const { tokens } = await ctx.scene();
    if ( !tokens.some(t => t.name === "Kaalisti") ) { ctx.log("Kaalisti absent: not applicable"); return; }
    const warlock = await ctx.token("Kaalisti");
    const actor = async () => ctx.call("get-actor", { actorId: warlock.actorId });
    const weapons = (await actor()).items.filter(i => i.type === "weapon" && i.system?.type?.value !== "natural");
    const [first, second] = weapons;
    ctx.expect(!!first && !!second, `two weapons (${weapons.map(w => w.name).join(", ")})`);
    if ( !first || !second ) return;
    const uuidOf = w => `Actor.${warlock.actorId}.Item.${w._id}`;
    const pactEffects = async w => ((await actor()).items.find(i => i._id === w._id)?.effects ?? []).filter(e => e.flags?.dnd5e?.enchantmentProfile === PROFILE);
    ctx.restore(async () => {
      for ( const w of [first, second] ) for ( const e of await pactEffects(w) ) {
        await ctx.call("remove-embedded-effect", { uuid: uuidOf(w), effectId: e._id }).catch(() => {});
      }
    });
    const pact = (weapon, pactDamage) => ctx.use({ tokenId: warlock.id, identifier: "pact-of-the-blade", activityId: ACTIVITY,
      usageConfig: { enchantmentProfile: PROFILE, [MODULE_ID]: { enchantItem: uuidOf(weapon), pactDamage } } });

    // 1. Radiant pact.
    const used = await pact(first, "radiant");
    ctx.expect(used.used, "Forge Pact Weapon used");
    await pause(3000);
    const [ench] = await pactEffects(first);
    ctx.expect(!!ench, `${first.name}: link set (${ench?.name})`);
    const changes = ench?.system?.changes ?? ench?.changes ?? [];
    const types = changes.filter(c => c.key === "system.damage.base.types");
    ctx.expect((types.length === 1) && (types[0].type === "override") && (types[0].value === "radiant"), `damage type: radiant only (${JSON.stringify(types.map(c => `${c.type}:${c.value}`))})`);
    ctx.expect(changes.some(c => (c.key === "activities[attack].attack.abilities") && (c.value === "cha")), "Charisma offered to the weapon's attacks");
    const renamed = (await actor()).items.find(i => i._id === first._id)?.name ?? "";
    ctx.log(`name of the weapon: ${renamed}`);
    ctx.expect(/arme de pacte|pact weapon/i.test(changes.find(c => c.key === "name")?.value ?? ""), "name: « (arme de pacte) »");

    // 2. A single pact.
    await pact(second, null);
    await pause(3000);
    ctx.expect((await pactEffects(second)).length === 1, `${second.name}: link set (normal type)`);
    ctx.expect(!(await pactEffects(first)).length, `${first.name}: the old link is gone`);
  }
};
