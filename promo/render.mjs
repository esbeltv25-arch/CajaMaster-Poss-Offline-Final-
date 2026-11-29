// Renders the promo videos to out/*.mp4 without opening the studio.
//   node render.mjs            -> all compositions
//   node render.mjs PromoVertical
import path from "path";
import fs from "fs";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

const only = process.argv[2];
// Uses a local Chrome Headless Shell when CHROME_PATH is set (otherwise Remotion downloads its own).
const browserExecutable = process.env.CHROME_PATH || null;
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
fs.mkdirSync("out", { recursive: true });
for (const id of only ? [only] : ["AnuncioA", "AnuncioB", "PromoVertical"]) {
  const composition = await selectComposition({ serveUrl, id, browserExecutable });
  const outputLocation = `out/CajaMaster-${id}.mp4`;
  console.log(`Renderizando ${id} (${composition.durationInFrames} fotogramas)…`);
  await renderMedia({
    composition,
    serveUrl,
    codec: "h264",
    crf: 18,
    outputLocation,
    browserExecutable,
    chromiumOptions: { gl: "swangle" },
    onProgress: ({ progress }) => process.stdout.write(`\r${Math.round(progress * 100)} %`),
  });
  console.log(`\n✅ ${outputLocation}`);
}
