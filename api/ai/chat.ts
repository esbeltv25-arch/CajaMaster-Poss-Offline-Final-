// Vercel serverless function: POST /api/ai/chat  («CajaMaster IA» subscription relay)
import { handleAiRelay, RELAY_CORS_HEADERS } from "../../src/relay/aiRelayCore.js";

export const config = { maxDuration: 60 };

export default async function handler(req: any, res: any) {
  for (const [k, v] of Object.entries(RELAY_CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Usa POST" });
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  const r = await handleAiRelay(body || {}, process.env);
  return res.status(r.status).json(r.body);
}
