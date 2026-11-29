// Renders a few still frames to out/stills/ for a quick visual check.
import path from "path";
import fs from "fs";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
const frames = (process.argv[2] || "60,160,280,360,470,620,800,920,1080,1250,1400").split(",").map(Number);
const browserExecutable = process.env.CHROME_PATH || null;
const serveUrl = await bundle({ entryPoint: path.resolve("src/index.ts") });
const composition = await selectComposition({ serveUrl, id: process.env.COMP || "PromoVertical", browserExecutable });
fs.mkdirSync("out/stills", { recursive: true });
for (const frame of frames) {
  await renderStill({ composition, serveUrl, frame, output: `out/stills/f${String(frame).padStart(4, "0")}.png`, browserExecutable, scale: 0.5 });
  console.log("frame", frame);
}
