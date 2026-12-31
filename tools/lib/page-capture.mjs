/**
 * A PNG of a rectangle of a bench page, for the scenarios that show a window (`DAS_CAPTURE_DIR` set; without it, nothing happens):
 * Page.captureScreenshot through the debugging port of the bench's GM Chrome, or of the player's (GM port + 10). Reads, changes nothing.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export async function capturePage(ctx, name, rect, { player=false }={}) {
  const dir = process.env.DAS_CAPTURE_DIR;
  if ( !dir || !rect ) return;
  try {
    const gmPort = process.env.DAS_CAPTURE_CDP ?? { 31426: 9333, 31436: 9334, 31446: 9335 }[new URL(process.env.MCP_URL ?? "http://x").port];
    const port = player ? Number(gmPort) + 10 : gmPort;
    const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const page = targets.find(t => (t.type === "page") && /\/game/.test(t.url));
    if ( !page ) return ctx.log(`capture ${name}: no game page on ${port}`);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const data = await new Promise((resolve, reject) => {
      ws.onmessage = event => { const m = JSON.parse(event.data); if ( m.id === 1 ) (m.result ? resolve(m.result.data) : reject(new Error(JSON.stringify(m.error)))); };
      ws.send(JSON.stringify({ id: 1, method: "Page.captureScreenshot", params: { format: "png", clip: { ...rect, scale: 1 } } }));
    });
    ws.close();
    mkdirSync(dir, { recursive: true });
    const file = join(dir, `${name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    ctx.log(`capture: ${file}`);
  } catch(err) { ctx.log(`capture ${name}: ${err.message}`); }
}
