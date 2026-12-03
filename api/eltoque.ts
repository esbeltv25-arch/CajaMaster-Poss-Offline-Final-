// Vercel serverless function: /api/eltoque  (elTOQUE rates for the web/desktop version, see eltoqueRelayCore)
import { eltoqueProxy } from "../src/relay/eltoqueRelayCore.js";

export const config = { maxDuration: 15 };

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).json({ error: "Usa GET" });
  res.setHeader("Cache-Control", "no-store");
  const r = await eltoqueProxy(req.headers?.authorization);
  return res.status(r.status).json(r.body);
}
