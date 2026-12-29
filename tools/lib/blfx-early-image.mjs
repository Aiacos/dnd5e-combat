/**
 * BLFX's own macro for Bigby's Hand (`bigbysHandSummon`, 3.6.3) changes the image of a summoned token a few milliseconds after its
 * creation. While the core is still drawing that token for the first time it has no mesh, and its image transition logs an error
 * (« #updatePadding … reading 'texture' »); the token then wears the right image all the same (traced 2026-12-22 and 2026-12-29). A race:
 * the same scenario holds or fails with the time the first drawing takes. DAS writes nothing there.
 *
 * `watchEarlyImages(ctx)` → `errors()`: the errors of the GM's console since the last call, without as many of those as BLFX images put on
 * a token without a mesh since then. Any other error stays, the same one caused by another module's image (DAS · Animations' included) too.
 */
export async function watchEarlyImages(ctx) {
  const gm = async code => (await ctx.call("run-script", { code, args: {}, waitMs: 20000 })).result;
  await gm(`window.dasEarlyImages = [];
    window.dasEarlyHook = Hooks.on("updateToken", (doc, changes) => {
      if ( changes.texture?.src && doc.object && !doc.object.mesh ) window.dasEarlyImages.push(changes.texture.src);
    }); return true;`);
  ctx.restore(() => gm(`Hooks.off("updateToken", window.dasEarlyHook); delete window.dasEarlyHook; delete window.dasEarlyImages; return true;`));
  return async () => {
    const early = await gm("return window.dasEarlyImages.splice(0);");
    if ( early.length ) ctx.log(`image put on a token not drawn yet: ${early.join(", ")}`);
    let blfx = early.filter(src => src.startsWith("modules/blfx-")).length;
    return (await ctx.clientErrors()).filter(e => !(/reading 'texture'\)[\s\S]*#updatePadding/.test(e.message ?? e.text) && (blfx-- > 0)));
  };
}
