// Vercel serverless function: /api/owner  («Dueño a distancia» over HTTPS when MQTT is blocked)
import { ownerGet, ownerPost, OWNER_CORS_HEADERS } from "../src/relay/ownerRelayCore.js";

export const config = { maxDuration: 20 };

export default async function handler(req: any, res: any) {
  for (const [k, v] of Object.entries(OWNER_CORS_HEADERS)) res.setHeader(k, v);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method === "GET") {
    const r = await ownerGet(String(req.query?.tag || ""), process.env);
    return res.status(r.status).json(r.body);
  }
  if (req.method === "POST") {
    let body = req.body;
    if (typeof body === "string") {
      try {
        body = JSON.parse(body);
      } catch {
        body = {};
      }
    }
    const r = await ownerPost(body || {}, process.env);
    return res.status(r.status).json(r.body);
  }
  return res.status(405).json({ error: "Usa GET o POST" });
}
