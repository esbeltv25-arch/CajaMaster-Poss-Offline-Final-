// Vercel serverless function: /api/eltoque  (elTOQUE rates for the web/desktop version, see eltoqueRelayCore)
import { eltoqueProxy, eltoqueServerKeyStatus } from "../src/relay/eltoqueRelayCore.js";

export const config = { maxDuration: 15 };

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") return res.status(405).json({ error: "Usa GET" });
  res.setHeader("Cache-Control", "no-store");
  if (req.query?.check) {
    const c = eltoqueServerKeyStatus(process.env);
    return res.status(c.status).json(c.body);
  }
  const r = await eltoqueProxy(req.headers?.authorization, process.env);
  return res.status(r.status).json(r.body);
}
