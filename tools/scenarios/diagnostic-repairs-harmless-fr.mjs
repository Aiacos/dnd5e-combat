/**
 * §885: diagnostic-repairs-harmless with the GM's client in French (Babele): the compendiums then return translated names and texts, and the
 * items of the sheet bear them. The language is put back at the end; the client reloads twice.
 */
import { play } from "./diagnostic-repairs-harmless.mjs";

const SET = `
const before = game.settings.get("core", "language");
if ( before !== args.lang ) await game.settings.set("core", "language", args.lang);
return { before, babele: !!game.modules.get("babele")?.active };`;

export default {
  name: "diagnostic-repairs-harmless-fr — the same with the French translation: no power given, no container emptied",
  covers: ["module/scripts/runtime/diagnostic/", "module/scripts/core/diagnostic/"],

  async run(ctx) {
    const setLanguage = async lang => {
      const r = await ctx.call("run-script", { code: SET, args: { lang }, waitMs: 30000 });
      const { before, babele } = r?.result ?? r;
      if ( before !== lang ) {
        const boot = await ctx.engine("status");
        await ctx.engine("reload").catch(() => {});   // the page leaves before it answers
        let back = false;
        for ( const until = Date.now() + 120000; !back && (Date.now() < until); ) {
          await new Promise(resolve => setTimeout(resolve, 2000));
          const now = await ctx.engine("status").catch(() => null);
          back = !!now?.ready && (now.bootedAt !== boot.bootedAt);
        }
        if ( !back ) throw new Error("the client did not come back after its reload");
        await new Promise(resolve => setTimeout(resolve, 4000));
      }
      return { before, babele };
    };
    const { before, babele } = await setLanguage("fr");
    if ( before !== "fr" ) ctx.restore(() => setLanguage(before));
    if ( !babele ) { ctx.log("Babele is not active in this world: not applicable"); return; }
    ctx.expect((await ctx.engine("status")).lang === "fr", "the client is in French");
    await play(ctx, { lang: "fr " });
  }
};
