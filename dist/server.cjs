var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_http = __toESM(require("http"), 1);
var import_os = __toESM(require("os"), 1);
var import_path = __toESM(require("path"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_ws = require("ws");
var import_vite = require("vite");
var import_genai = require("@google/genai");

// src/utils/licenseFormat.ts
var import_ed25519 = require("@noble/curves/ed25519");
var EPOCH_MS = Date.UTC(2026, 0, 1);
var DAY_MS = 24 * 60 * 60 * 1e3;
var B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
function base32Decode(text) {
  const clean = text.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) return null;
    value = (value << 5 | idx) & 65535;
    bits += 5;
    if (bits >= 8) {
      out.push(value >>> bits - 8 & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}
function hexToBytes(hex) {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.substr(i * 2, 2), 16);
  return out;
}
function normalizeDeviceId(deviceId) {
  return (deviceId || "").trim().toUpperCase();
}
function dateFromExpiryDay(day) {
  return day > 0 ? new Date(EPOCH_MS + (day + 1) * DAY_MS) : null;
}
function formatLicenseExpiry(expiresAt) {
  if (!expiresAt) return "permanente";
  return new Date(expiresAt.getTime() - DAY_MS).toLocaleDateString("es-ES", { timeZone: "UTC" });
}
var AI_CODE_VERSION = 1;
function aiCodeMessage(deviceId, expiryDay, quota) {
  return new TextEncoder().encode(`CAJAMASTER-AI-v1|${normalizeDeviceId(deviceId)}|${expiryDay}|${quota}`);
}
function verifyAiCodeWithKey(publicKeyHex, deviceId, codeText, now = Date.now()) {
  if (!codeText || !codeText.trim()) return { valid: false, reason: "empty" };
  if (!/^[0-9a-fA-F]{64}$/.test(publicKeyHex || "")) return { valid: false, reason: "no_public_key" };
  let body = codeText.toUpperCase().replace(/[\s-]+/g, "");
  if (!body.startsWith("CMIA")) return { valid: false, reason: "format" };
  body = body.slice(4);
  const bytes = base32Decode(body);
  if (!bytes || bytes.length < 69 || bytes[0] !== AI_CODE_VERSION) return { valid: false, reason: "format" };
  const expiryDay = bytes[1] << 8 | bytes[2];
  const quota = bytes[3] << 8 | bytes[4];
  let ok = false;
  try {
    ok = import_ed25519.ed25519.verify(bytes.slice(5, 69), aiCodeMessage(deviceId, expiryDay, quota), hexToBytes(publicKeyHex));
  } catch {
    ok = false;
  }
  if (!ok) return { valid: false, reason: "signature" };
  const expiresAt = dateFromExpiryDay(expiryDay);
  if (expiresAt && now > expiresAt.getTime()) return { valid: false, reason: "expired", expiresAt, monthlyQuota: quota };
  return { valid: true, expiresAt, monthlyQuota: quota };
}

// src/utils/licensePublicKey.ts
var LICENSE_PUBLIC_KEY_HEX = "7223561dfb96a71b6ff4017fb9a364b724153fd05e5167342a0a4163b86a327a";

// src/relay/aiRelayCore.ts
var MAX_PROMPT = 4e4;
var PER_MINUTE = 8;
var memory = /* @__PURE__ */ new Map();
function redisConfig(env) {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}
async function redis(env, cmd) {
  const cfg = redisConfig(env);
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error("contador no disponible");
  return data.result;
}
function envCounters(env) {
  return {
    async get(key) {
      if (redisConfig(env)) return Number(await redis(env, ["GET", key]) || 0);
      const m = memory.get(key);
      return m && m.exp > Date.now() ? m.n : 0;
    },
    async incr(key, ttlSeconds) {
      if (redisConfig(env)) {
        const n = Number(await redis(env, ["INCR", key]));
        if (n === 1) await redis(env, ["EXPIRE", key, ttlSeconds]);
        return n;
      }
      const m = memory.get(key);
      const now = Date.now();
      const cur = m && m.exp > now ? m : { n: 0, exp: now + ttlSeconds * 1e3 };
      cur.n++;
      memory.set(key, cur);
      return cur.n;
    },
    async decr(key) {
      if (redisConfig(env)) await redis(env, ["DECR", key]);
      else {
        const m = memory.get(key);
        if (m && m.n > 0) m.n--;
      }
    }
  };
}
function monthKey(deviceId, now = /* @__PURE__ */ new Date()) {
  return `cmia:${deviceId}:${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}
async function askUpstream(env, system, prompt, json) {
  const key = env.AI_UPSTREAM_API_KEY;
  if (!key) throw Object.assign(new Error("El servicio CajaMaster IA a\xFAn no est\xE1 configurado en el servidor."), { status: 503 });
  const base = (env.AI_UPSTREAM_BASE_URL || "https://api.z.ai/api/paas/v4").replace(/\/+$/, "");
  const models = (env.AI_UPSTREAM_MODELS || "glm-4.7-flash,glm-4.5-flash").split(",").map((m) => m.trim()).filter(Boolean);
  const isZai = /z\.ai|bigmodel/.test(base);
  const messages = [];
  const sys = (system || "") + (json ? "\nResponde SOLO con un objeto JSON v\xE1lido, sin texto adicional." : "");
  if (sys.trim()) messages.push({ role: "system", content: sys.trim() });
  messages.push({ role: "user", content: prompt });
  let lastErr = "sin respuesta";
  for (const model of models) {
    const body = { model, messages, temperature: 0.6, stream: false };
    if (isZai && env.AI_UPSTREAM_THINKING !== "on") body.thinking = { type: "disabled" };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 55e3);
    try {
      const res = await fetch(`${base}/chat/completions`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.error) {
        lastErr = `${model}: ${res.status} ${String(data?.error?.message || "").slice(0, 120)}`;
        continue;
      }
      const text = String(data?.choices?.[0]?.message?.content || "").trim();
      if (text) return { text, model };
      lastErr = `${model}: respuesta vac\xEDa`;
    } catch (e) {
      lastErr = `${model}: ${e?.name === "AbortError" ? "sin respuesta a tiempo" : "sin conexi\xF3n"}`;
    } finally {
      clearTimeout(timer);
    }
  }
  console.error("[CajaMaster IA] upstream failed:", lastErr);
  throw Object.assign(new Error("El servicio de IA no respondi\xF3. Int\xE9ntalo de nuevo en un momento."), { status: 502 });
}
async function handleAiRelay(req, env, publicKeyHex = LICENSE_PUBLIC_KEY_HEX, counters = envCounters(env)) {
  const decr = (key) => counters.decr(key).catch(() => void 0);
  const deviceId = normalizeDeviceId(String(req.deviceId || ""));
  const code = String(req.code || "");
  if (!deviceId || !code) return { status: 400, body: { error: "Falta el ID del dispositivo o el c\xF3digo de CajaMaster IA." } };
  const check = verifyAiCodeWithKey(publicKeyHex, deviceId, code);
  if (!check.valid) {
    const msg = check.reason === "expired" ? `Tu suscripci\xF3n a CajaMaster IA caduc\xF3 el ${formatLicenseExpiry(check.expiresAt)}. Renu\xE9vala con tu proveedor.` : check.reason === "signature" ? "El c\xF3digo de CajaMaster IA no corresponde a este dispositivo." : "El c\xF3digo de CajaMaster IA no es v\xE1lido. C\xF3pialo completo.";
    return { status: 403, body: { error: msg, reason: check.reason } };
  }
  const blocked = (env.AI_BLOCKED_DEVICES || "").split(",").map((d) => normalizeDeviceId(d)).filter(Boolean);
  if (blocked.includes(deviceId)) return { status: 403, body: { error: "Este dispositivo tiene CajaMaster IA desactivado. Contacta con tu proveedor." } };
  const quota = check.monthlyQuota || 0;
  const mk = monthKey(deviceId);
  const info = (used) => ({
    used,
    quota,
    remaining: quota ? Math.max(0, quota - used) : null,
    expires: check.expiresAt ? formatLicenseExpiry(check.expiresAt) : "permanente"
  });
  try {
    if (req.action === "status") {
      return { status: 200, body: { ok: true, ...info(await counters.get(mk)) } };
    }
    const prompt = String(req.prompt || "");
    if (!prompt.trim()) return { status: 400, body: { error: "La pregunta est\xE1 vac\xEDa." } };
    if (prompt.length > MAX_PROMPT) return { status: 413, body: { error: "La consulta es demasiado larga." } };
    const perMin = await counters.incr(`cmia:${deviceId}:min:${Math.floor(Date.now() / 6e4)}`, 120);
    if (perMin > PER_MINUTE) return { status: 429, body: { error: "Demasiadas consultas seguidas. Espera un minuto." } };
    const used = await counters.incr(mk, 40 * 86400);
    if (quota && used > quota) {
      await decr(mk);
      return {
        status: 429,
        body: { error: `Has usado las ${quota} consultas de IA de este mes. Se renuevan el d\xEDa 1 (o ampl\xEDa tu plan con tu proveedor).`, ...info(quota) }
      };
    }
    try {
      const r = await askUpstream(env, String(req.system || ""), prompt, Boolean(req.json));
      return { status: 200, body: { text: r.text, model: r.model, ...info(used) } };
    } catch (e) {
      await decr(mk);
      return { status: e?.status || 502, body: { error: e?.message || "Error del servicio de IA." } };
    }
  } catch (e) {
    console.error("[CajaMaster IA]", e);
    return { status: 500, body: { error: "El servicio CajaMaster IA tuvo un problema. Int\xE9ntalo de nuevo." } };
  }
}
var RELAY_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type"
};

// src/relay/ownerRelayCore.ts
var import_mqtt = __toESM(require("mqtt"), 1);
var OWNER_CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store"
};
var MAX_BOX = 96 * 1024;
var TAG_RE = /^[0-9a-f]{24}$/;
var isBox = (b) => b && b.v === 2 && typeof b.iv === "string" && typeof b.d === "string" && b.iv.length < 64;
function connect(env) {
  const url = env.OWNER_MQTT_URL || "mqtts://broker.hivemq.com:8883";
  return import_mqtt.default.connect(url, {
    clientId: `cmo_h_${Math.random().toString(36).slice(2, 10)}`,
    clean: true,
    connectTimeout: 7e3,
    reconnectPeriod: 0
  });
}
function withClient(env, ms, run) {
  return new Promise((resolve, reject) => {
    const c = connect(env);
    let over = false;
    const end = () => {
      over = true;
      clearTimeout(t);
      try {
        c.end(true);
      } catch {
      }
    };
    const t = setTimeout(() => {
      if (over) return;
      end();
      reject(new Error("timeout"));
    }, ms);
    c.on("error", (e) => {
      if (over) return;
      end();
      reject(e);
    });
    c.on(
      "connect",
      () => run(
        c,
        (v) => {
          if (over) return;
          end();
          resolve(v);
        },
        (e) => {
          if (over) return;
          end();
          reject(new Error(e));
        }
      )
    );
  });
}
async function ownerGet(tag, env) {
  if (!TAG_RE.test(tag)) return { status: 400, body: { error: "tag" } };
  const topic = `cajamaster/owner/${tag}`;
  try {
    const box = await withClient(env, 9e3, (c, done, fail) => {
      let quiet;
      c.on("message", (tp, payload) => {
        if (tp !== topic) return;
        clearTimeout(quiet);
        if (!payload.length) return done(null);
        try {
          const b = JSON.parse(payload.toString());
          done(isBox(b) ? b : null);
        } catch {
          done(null);
        }
      });
      c.subscribe(topic, { qos: 1 }, (err) => {
        if (err) return fail("subscribe");
        quiet = setTimeout(() => done(null), 2500);
      });
    });
    return { status: 200, body: { box } };
  } catch (e) {
    return { status: 502, body: { error: "broker", detail: String(e?.message || e).slice(0, 120) } };
  }
}
async function ownerPost(body, env) {
  const tag = String(body?.tag || "");
  const kind = body?.kind;
  if (!TAG_RE.test(tag)) return { status: 400, body: { error: "tag" } };
  if (kind !== "summary" && kind !== "request" && kind !== "clear") return { status: 400, body: { error: "kind" } };
  let payload = "";
  if (kind !== "clear") {
    if (!isBox(body.box)) return { status: 400, body: { error: "box" } };
    payload = JSON.stringify(body.box);
    if (payload.length > MAX_BOX) return { status: 413, body: { error: "too_big" } };
  }
  const topic = kind === "request" ? `cajamaster/owner/${tag}/req` : `cajamaster/owner/${tag}`;
  try {
    await withClient(env, 9e3, (c, done, fail) => {
      c.publish(topic, payload, { qos: 1, retain: kind !== "request" }, (err) => err ? fail("publish") : done());
    });
    return { status: 200, body: { ok: true } };
  } catch (e) {
    return { status: 502, body: { error: "broker", detail: String(e?.message || e).slice(0, 120) } };
  }
}

// src/relay/eltoqueRelayCore.ts
var ELTOQUE_UPSTREAM = "https://tasas.eltoque.com/v1/trmi";
var serverToken = (env) => String(env?.ELTOQUE_TOKEN || "").trim();
function eltoqueServerKeyStatus(env) {
  return { status: 200, body: { serverKey: Boolean(serverToken(env)) } };
}
async function eltoqueProxy(authorization, env = {}) {
  const sent = String(authorization || "").trim();
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{10,4096})$/.exec(sent);
  const token = m ? m[1] : sent ? "" : serverToken(env);
  if (!token) return { status: 400, body: { error: "Falta la clave de la API de elTOQUE." } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1e4);
  try {
    const res = await fetch(ELTOQUE_UPSTREAM, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: controller.signal
    });
    const body = await res.json().catch(() => ({ error: `Respuesta no v\xE1lida de elTOQUE (${res.status}).` }));
    return { status: res.status, body };
  } catch {
    return { status: 502, body: { error: "No se pudo conectar con elTOQUE desde el servidor." } };
  } finally {
    clearTimeout(timer);
  }
}

// server.ts
var salesDatabase = /* @__PURE__ */ new Map();
var webhookEventLogs = [];
var syncRooms = /* @__PURE__ */ new Map();
var roomSnapshots = /* @__PURE__ */ new Map();
async function startServer() {
  const app = (0, import_express.default)();
  const server = import_http.default.createServer(app);
  const PORT = 3e3;
  app.use(import_express.default.json({ limit: "25mb" }));
  app.use(import_express.default.urlencoded({ extended: true }));
  app.use((req, res, next) => {
    if (req.path.startsWith("/api/")) {
      console.log(`[API] ${req.method} ${req.path}`);
    }
    next();
  });
  const wss = new import_ws.WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    const pathname = request.url ? new URL(request.url, `http://${request.headers.host}`).pathname : "";
    if (pathname === "/api/sync/ws" || pathname === "/api/ws" || pathname === "/ws") {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    } else {
      socket.destroy();
    }
  });
  function broadcastPresence(roomKey) {
    const room = syncRooms.get(roomKey);
    if (!room) return;
    const devices = Array.from(room.values()).map((c) => ({
      deviceId: c.deviceId,
      deviceName: c.deviceName,
      role: c.role,
      mode: c.mode,
      joinedAt: c.joinedAt,
      lastPing: c.lastPing,
      ip: c.ip
    }));
    const message = JSON.stringify({
      type: "presence",
      roomKey,
      devices,
      timestamp: Date.now()
    });
    for (const client of room.values()) {
      if (client.ws.readyState === import_ws.WebSocket.OPEN) {
        try {
          client.ws.send(message);
        } catch (e) {
          console.error("[WS BROADCAST ERROR]", e);
        }
      }
    }
  }
  function broadcastToRoom(roomKey, message, excludeDeviceId) {
    const room = syncRooms.get(roomKey);
    if (!room) return;
    const payload = typeof message === "string" ? message : JSON.stringify(message);
    for (const client of room.values()) {
      if (excludeDeviceId && client.deviceId === excludeDeviceId) continue;
      if (client.ws.readyState === import_ws.WebSocket.OPEN) {
        try {
          client.ws.send(payload);
        } catch (e) {
          console.error("[WS SEND ERROR]", e);
        }
      }
    }
  }
  wss.on("connection", (ws, req) => {
    let clientInfo = null;
    const clientIp = req.socket.remoteAddress || "127.0.0.1";
    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        const { type } = msg;
        switch (type) {
          case "join": {
            const { roomKey = "DEFAULT_ROOM", deviceId, deviceName, role = "secondary", mode = "local" } = msg;
            if (!deviceId) return;
            if (!syncRooms.has(roomKey)) {
              syncRooms.set(roomKey, /* @__PURE__ */ new Map());
            }
            const room = syncRooms.get(roomKey);
            clientInfo = {
              ws,
              deviceId,
              deviceName: deviceName || (role === "primary" ? "Caja Principal" : "Terminal M\xF3vil"),
              role,
              roomKey,
              mode,
              joinedAt: Date.now(),
              lastPing: Date.now(),
              ip: clientIp
            };
            room.set(deviceId, clientInfo);
            console.log(`[WS SYNC] Device joined: ${clientInfo.deviceName} (${deviceId}) [${role}] in room ${roomKey}. Active in room: ${room.size}`);
            ws.send(
              JSON.stringify({
                type: "joined",
                roomKey,
                deviceId,
                role,
                serverTime: Date.now()
              })
            );
            const snapshot = roomSnapshots.get(roomKey);
            if (snapshot && role === "secondary") {
              ws.send(
                JSON.stringify({
                  type: "state:init",
                  roomKey,
                  state: snapshot.state,
                  updatedAt: snapshot.updatedAt,
                  masterDeviceId: snapshot.masterDeviceId
                })
              );
            }
            broadcastPresence(roomKey);
            break;
          }
          case "ping": {
            if (clientInfo) {
              clientInfo.lastPing = Date.now();
              ws.send(JSON.stringify({ type: "pong", timestamp: Date.now() }));
            }
            break;
          }
          case "state:snapshot": {
            if (clientInfo && clientInfo.role === "primary") {
              const { roomKey, state } = msg;
              if (state && roomKey) {
                roomSnapshots.set(roomKey, {
                  state,
                  updatedAt: Date.now(),
                  masterDeviceId: clientInfo.deviceId
                });
                broadcastToRoom(roomKey, {
                  type: "state:snapshot",
                  roomKey,
                  state,
                  senderId: clientInfo.deviceId,
                  senderName: clientInfo.deviceName,
                  senderRole: clientInfo.role,
                  msgId: msg.msgId,
                  timestamp: Date.now()
                }, clientInfo.deviceId);
              }
            }
            break;
          }
          case "sync:event":
          case "order:update":
          case "sale:new":
          case "stock:update":
          case "account:update":
          case "account:delete":
          case "product:update":
          case "product:delete":
          case "category:update": {
            if (clientInfo) {
              const { roomKey } = clientInfo;
              const broadcastPayload = {
                ...msg,
                senderId: clientInfo.deviceId,
                senderName: clientInfo.deviceName,
                senderRole: clientInfo.role,
                timestamp: msg.timestamp || Date.now()
              };
              broadcastToRoom(roomKey, broadcastPayload, clientInfo.deviceId);
            }
            break;
          }
          case "state:request": {
            if (clientInfo) {
              const { roomKey } = clientInfo;
              broadcastToRoom(roomKey, {
                type: "state:request",
                roomKey,
                senderId: clientInfo.deviceId,
                senderName: clientInfo.deviceName,
                senderRole: clientInfo.role,
                requesterId: clientInfo.deviceId,
                requesterName: clientInfo.deviceName,
                timestamp: Date.now()
              }, clientInfo.deviceId);
            }
            break;
          }
          default:
            break;
        }
      } catch (err) {
        console.error("[WS MESSAGE PARSE ERROR]", err);
      }
    });
    ws.on("close", () => {
      if (clientInfo) {
        const { roomKey, deviceId, deviceName } = clientInfo;
        const room = syncRooms.get(roomKey);
        if (room) {
          room.delete(deviceId);
          console.log(`[WS SYNC] Device left: ${deviceName} (${deviceId}) from room ${roomKey}. Remaining: ${room.size}`);
          if (room.size === 0) {
            syncRooms.delete(roomKey);
          } else {
            broadcastPresence(roomKey);
          }
        }
      }
    });
    ws.on("error", (err) => {
      console.error("[WS CLIENT ERROR]", err);
    });
  });
  app.options("/api/ai/chat", (_req, res) => {
    res.set(RELAY_CORS_HEADERS).status(204).end();
  });
  app.post("/api/ai/chat", async (req, res) => {
    const r = await handleAiRelay(req.body || {}, process.env);
    res.set(RELAY_CORS_HEADERS).status(r.status).json(r.body);
  });
  app.options("/api/owner", (_req, res) => {
    res.set(OWNER_CORS_HEADERS).status(204).end();
  });
  app.get("/api/owner", async (req, res) => {
    const r = await ownerGet(String(req.query.tag || ""), process.env);
    res.set(OWNER_CORS_HEADERS).status(r.status).json(r.body);
  });
  app.post("/api/owner", async (req, res) => {
    const r = await ownerPost(req.body || {}, process.env);
    res.set(OWNER_CORS_HEADERS).status(r.status).json(r.body);
  });
  app.get("/api/eltoque", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.query.check) {
      const c = eltoqueServerKeyStatus(process.env);
      res.status(c.status).json(c.body);
      return;
    }
    const r = await eltoqueProxy(req.headers.authorization, process.env);
    res.status(r.status).json(r.body);
  });
  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      serverTime: Date.now(),
      activeTransactions: salesDatabase.size,
      webhookLogsCount: webhookEventLogs.length,
      activeSyncRooms: syncRooms.size,
      connectedSockets: wss.clients.size
    });
  });
  app.get("/api/sync/network-info", (_req, res) => {
    try {
      const interfaces = import_os.default.networkInterfaces();
      const localIps = [];
      for (const name of Object.keys(interfaces)) {
        for (const net of interfaces[name] || []) {
          if (net.family === "IPv4" && !net.internal) {
            const ip = net.address;
            if (ip.startsWith("169.254.")) {
              continue;
            }
            let priority = 10;
            if (ip.startsWith("192.168.")) priority = 1;
            else if (ip.startsWith("172.20.10.")) priority = 1;
            else if (/^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(ip)) priority = 2;
            else if (ip.startsWith("10.")) priority = 3;
            if (name === "en0" || name === "wlan0" || name === "Wi-Fi" || name === "Ethernet") {
              priority -= 0.5;
            }
            localIps.push({ name, ip, internal: false, priority });
          }
        }
      }
      localIps.sort((a, b) => a.priority - b.priority);
      if (localIps.length === 0) {
        localIps.push({ name: "loopback", ip: "127.0.0.1", internal: true, priority: 99 });
      }
      const primaryIp = localIps[0]?.ip || "127.0.0.1";
      const isCloudContainer = Boolean(process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT || import_fs.default.existsSync("/.dockerenv")) || primaryIp.startsWith("172.17.") || primaryIp.startsWith("172.18.") || import_os.default.hostname().length === 12;
      res.json({
        port: PORT,
        localIps: localIps.map(({ name, ip, internal }) => ({ name, ip, internal })),
        primaryIp,
        hostname: import_os.default.hostname(),
        platform: import_os.default.platform(),
        activeSyncRooms: syncRooms.size,
        connectedSockets: wss.clients.size,
        isCloudContainer
      });
    } catch (err) {
      res.status(500).json({ error: "Failed to detect network info", details: err.message });
    }
  });
  app.get("/api/sync/room/:roomKey", (req, res) => {
    const { roomKey } = req.params;
    const room = syncRooms.get(roomKey);
    if (!room) {
      return res.json({
        roomKey,
        active: false,
        deviceCount: 0,
        devices: []
      });
    }
    const devices = Array.from(room.values()).map((c) => ({
      deviceId: c.deviceId,
      deviceName: c.deviceName,
      role: c.role,
      mode: c.mode,
      joinedAt: c.joinedAt,
      lastPing: c.lastPing,
      ip: c.ip
    }));
    return res.json({
      roomKey,
      active: true,
      deviceCount: devices.length,
      devices,
      hasSnapshot: roomSnapshots.has(roomKey)
    });
  });
  app.post("/api/sync/publish", (req, res) => {
    try {
      const { roomKey = "DEFAULT_ROOM", event, senderId, senderName, payload } = req.body;
      if (!event) {
        return res.status(400).json({ error: "Missing event parameter" });
      }
      broadcastToRoom(roomKey, {
        type: event,
        senderId: senderId || "http_client",
        senderName: senderName || "Terminal HTTP",
        payload,
        timestamp: Date.now()
      }, senderId);
      return res.json({ success: true, broadcastedToRoom: roomKey });
    } catch (err) {
      return res.status(500).json({ error: "Publish failed", details: err.message });
    }
  });
  app.get(["/generador", "/generador.html", "/generador-licencias", "/admin-licencia"], (_req, res) => {
    const filePath = import_path.default.join(process.cwd(), "Generador_CajaMaster_POS.html");
    res.sendFile(filePath);
  });
  app.post("/api/sales/sync", (req, res) => {
    try {
      const { sales, syncedAt } = req.body;
      if (!Array.isArray(sales)) {
        return res.status(400).json({ error: "Invalid sales payload. Expected array." });
      }
      const syncedIds = [];
      const updatedStatuses = [];
      for (const sale of sales) {
        if (!sale.id) continue;
        syncedIds.push(sale.id);
        const existing = salesDatabase.get(sale.id);
        const resolvedStatus = existing?.paymentStatus || sale.paymentStatus || sale.estado_pago || (sale.paymentMethod === "cash" ? "COMPLETADO" : "PENDIENTE");
        const record = {
          id: sale.id,
          ticketNumber: sale.ticketNumber || 0,
          ts: sale.ts || Date.now(),
          total: sale.total || 0,
          paymentMethod: sale.paymentMethod || "cash",
          paymentStatus: resolvedStatus,
          estado_pago: resolvedStatus,
          gatewayReference: sale.gatewayReference || existing?.gatewayReference,
          gatewayPayload: sale.gatewayPayload || existing?.gatewayPayload,
          syncedAt: syncedAt || Date.now(),
          raw: sale
        };
        salesDatabase.set(sale.id, record);
        if (existing && existing.paymentStatus !== sale.paymentStatus) {
          updatedStatuses.push({
            id: sale.id,
            status: existing.paymentStatus,
            estado_pago: existing.estado_pago
          });
        }
      }
      console.log(`[SYNC] Synced ${syncedIds.length} sales. Total in database: ${salesDatabase.size}`);
      return res.json({
        success: true,
        syncedCount: syncedIds.length,
        syncedIds,
        updatedStatuses
      });
    } catch (err) {
      console.error("[SYNC ERROR]", err);
      return res.status(500).json({ error: "Failed to sync sales", details: err.message });
    }
  });
  app.get("/api/payments/status/:saleId", (req, res) => {
    const { saleId } = req.params;
    const record = salesDatabase.get(saleId);
    if (!record) {
      return res.status(404).json({
        saleId,
        status: "PENDIENTE",
        estado_pago: "PENDIENTE",
        message: "Transacci\xF3n no encontrada o a\xFAn no sincronizada."
      });
    }
    return res.json({
      saleId: record.id,
      ticketNumber: record.ticketNumber,
      total: record.total,
      paymentMethod: record.paymentMethod,
      status: record.paymentStatus,
      estado_pago: record.estado_pago,
      gatewayReference: record.gatewayReference,
      updatedAt: record.syncedAt
    });
  });
  app.post("/api/payments/transfermovil/webhook", (req, res) => {
    try {
      const payload = req.body;
      const saleId = payload.saleId || payload.sale_id || payload.ref;
      const statusRaw = String(payload.status || "COMPLETADO").toUpperCase();
      const status = statusRaw === "SUCCESS" || statusRaw === "OK" || statusRaw === "COMPLETADO" ? "COMPLETADO" : "FALLIDO";
      const logEntry = {
        id: "wh_tm_" + Date.now(),
        timestamp: Date.now(),
        provider: "Transferm\xF3vil",
        saleId,
        payload,
        actionTaken: `Estado actualizado a ${status}`
      };
      webhookEventLogs.unshift(logEntry);
      if (saleId && salesDatabase.has(saleId)) {
        const current = salesDatabase.get(saleId);
        current.paymentStatus = status;
        current.estado_pago = status;
        current.gatewayReference = payload.transaction_id || payload.authorization_code || current.gatewayReference;
        current.syncedAt = Date.now();
        salesDatabase.set(saleId, current);
        console.log(`[TRANSFERMOVIL WEBHOOK] Sale ${saleId} updated to ${status}`);
      } else if (saleId) {
        salesDatabase.set(saleId, {
          id: saleId,
          ticketNumber: 0,
          ts: Date.now(),
          total: payload.amount || 0,
          paymentMethod: "transfermovil",
          paymentStatus: status,
          estado_pago: status,
          gatewayReference: payload.transaction_id || payload.authorization_code,
          syncedAt: Date.now()
        });
      }
      return res.json({
        received: true,
        provider: "transfermovil",
        saleId,
        new_status: status,
        estado_pago: status
      });
    } catch (err) {
      console.error("[TM WEBHOOK ERROR]", err);
      return res.status(500).json({ error: "Transferm\xF3vil webhook failed", details: err.message });
    }
  });
  app.post("/api/payments/enzona/webhook", (req, res) => {
    try {
      const payload = req.body;
      const saleId = payload.sale_id || payload.saleId || payload.transaction_id;
      const statusCode = payload.status_code || payload.status;
      const isComplete = statusCode === "1111" || statusCode === "COMPLETE" || statusCode === "COMPLETADO" || statusCode === 1111;
      const status = isComplete ? "COMPLETADO" : "FALLIDO";
      const logEntry = {
        id: "wh_ez_" + Date.now(),
        timestamp: Date.now(),
        provider: "EnZona",
        saleId,
        payload,
        actionTaken: `Estado actualizado a ${status}`
      };
      webhookEventLogs.unshift(logEntry);
      if (saleId && salesDatabase.has(saleId)) {
        const current = salesDatabase.get(saleId);
        current.paymentStatus = status;
        current.estado_pago = status;
        current.gatewayReference = payload.transaction_uuid || payload.transaction_id || current.gatewayReference;
        current.syncedAt = Date.now();
        salesDatabase.set(saleId, current);
        console.log(`[ENZONA WEBHOOK] Sale ${saleId} updated to ${status}`);
      } else if (saleId) {
        salesDatabase.set(saleId, {
          id: saleId,
          ticketNumber: 0,
          ts: Date.now(),
          total: payload.amount || 0,
          paymentMethod: "enzona",
          paymentStatus: status,
          estado_pago: status,
          gatewayReference: payload.transaction_uuid || payload.transaction_id,
          syncedAt: Date.now()
        });
      }
      return res.json({
        received: true,
        provider: "enzona",
        saleId,
        new_status: status,
        estado_pago: status
      });
    } catch (err) {
      console.error("[ENZONA WEBHOOK ERROR]", err);
      return res.status(500).json({ error: "EnZona webhook failed", details: err.message });
    }
  });
  app.post("/api/payments/webhook", (req, res) => {
    try {
      const { saleId, provider = "generic", status = "COMPLETADO", estado_pago, transactionId } = req.body;
      const resolvedStatus = estado_pago || status || "COMPLETADO";
      if (saleId) {
        const current = salesDatabase.get(saleId) || {
          id: saleId,
          ticketNumber: 0,
          ts: Date.now(),
          total: 0,
          paymentMethod: provider,
          paymentStatus: resolvedStatus,
          estado_pago: resolvedStatus,
          syncedAt: Date.now()
        };
        current.paymentStatus = resolvedStatus;
        current.estado_pago = resolvedStatus;
        if (transactionId) current.gatewayReference = transactionId;
        current.syncedAt = Date.now();
        salesDatabase.set(saleId, current);
      }
      return res.json({
        success: true,
        saleId,
        status: resolvedStatus,
        estado_pago: resolvedStatus
      });
    } catch (err) {
      return res.status(500).json({ error: "Generic webhook failed", details: err.message });
    }
  });
  app.get("/api/payments/webhook-logs", (_req, res) => {
    res.json({
      total: webhookEventLogs.length,
      logs: webhookEventLogs.slice(0, 50)
    });
  });
  function getGeminiClient(userProvidedKey) {
    const apiKey = userProvidedKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("No hay una clave API de Gemini configurada.");
    }
    return new import_genai.GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  app.post("/api/ai/test-key", async (req, res) => {
    try {
      const userKey = req.headers["x-gemini-api-key"] || req.body.apiKey;
      const ai = getGeminiClient(userKey);
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: "Responde \xFAnicamente OK"
      });
      return res.json({ success: true, text: response.text || "OK" });
    } catch (err) {
      console.error("[GEMINI TEST ERROR]", err);
      return res.status(400).json({ error: err.message || "Error al validar la clave API" });
    }
  });
  app.get("/api/ota/check-version", async (req, res) => {
    try {
      const targetUrl = req.query.url || "https://raw.githubusercontent.com/esbeltv25-arch/CajaMaster-Updates/main/version.json";
      const candidateUrls = [
        targetUrl,
        "https://raw.githubusercontent.com/esbeltv25-arch/CajaMaster-Updates/main/version.json",
        "https://esbeltv25-arch.github.io/CajaMaster-Updates/version.json"
      ];
      for (const u of candidateUrls) {
        try {
          const resp = await fetch(u, {
            headers: {
              "User-Agent": "CajaMaster-POS-OTA-Client",
              "Cache-Control": "no-cache"
            }
          });
          if (resp.ok) {
            const data = await resp.json();
            return res.json({ success: true, url: u, data });
          }
        } catch {
        }
      }
      return res.status(404).json({ success: false, error: "No se pudo obtener versi\xF3n desde el servidor remoto." });
    } catch (e) {
      return res.status(500).json({ success: false, error: e.message || "Error al comprobar versi\xF3n OTA" });
    }
  });
  app.get("/api/ota/download-bundle", async (req, res) => {
    try {
      const targetUrl = req.query.url || "https://raw.githubusercontent.com/esbeltv25-arch/CajaMaster-Updates/main/updates/bundle-v1.3.1.zip";
      const candidateUrls = [
        targetUrl,
        "https://raw.githubusercontent.com/esbeltv25-arch/CajaMaster-Updates/main/updates/bundle-v1.3.1.zip",
        "https://esbeltv25-arch.github.io/CajaMaster-Updates/updates/bundle-v1.3.1.zip"
      ];
      for (const u of candidateUrls) {
        try {
          const resp = await fetch(u, {
            headers: {
              "User-Agent": "CajaMaster-POS-OTA-Client",
              "Cache-Control": "no-cache"
            }
          });
          if (resp.ok) {
            const buffer = Buffer.from(await resp.arrayBuffer());
            res.setHeader("Content-Type", "application/zip");
            res.setHeader("Content-Disposition", "attachment; filename=bundle.zip");
            return res.send(buffer);
          }
        } catch {
        }
      }
      return res.status(404).json({ success: false, error: "No se pudo descargar el paquete .zip remoto" });
    } catch (e) {
      return res.status(500).json({ success: false, error: e.message || "Error al descargar bundle OTA" });
    }
  });
  app.use("/updates", import_express.default.static(import_path.default.join(process.cwd(), "updates")));
  app.get("/api/ota/download-current-zip", (req, res) => {
    try {
      const versionPath = import_path.default.join(process.cwd(), "version.json");
      let currentVersion = "1.3.4";
      if (import_fs.default.existsSync(versionPath)) {
        try {
          const vData = JSON.parse(import_fs.default.readFileSync(versionPath, "utf-8"));
          if (vData.version) currentVersion = vData.version;
        } catch {
        }
      }
      const reqVersion = req.query.version || currentVersion;
      const targetZip = import_path.default.join(process.cwd(), "updates", `bundle-v${reqVersion}.zip`);
      if (import_fs.default.existsSync(targetZip)) {
        res.setHeader("Content-Type", "application/zip");
        res.setHeader("Content-Disposition", `attachment; filename="cajamaster-update-v${reqVersion}.zip"`);
        return res.sendFile(targetZip);
      }
      const updatesDir = import_path.default.join(process.cwd(), "updates");
      if (import_fs.default.existsSync(updatesDir)) {
        const bundles = import_fs.default.readdirSync(updatesDir).filter((f) => f.startsWith("bundle-") && f.endsWith(".zip"));
        if (bundles.length > 0) {
          bundles.sort().reverse();
          const latestFile = import_path.default.join(updatesDir, bundles[0]);
          res.setHeader("Content-Type", "application/zip");
          res.setHeader("Content-Disposition", `attachment; filename="${bundles[0]}"`);
          return res.sendFile(latestFile);
        }
      }
      return res.status(404).json({ error: "No se encontr\xF3 el paquete ZIP compilado." });
    } catch (err) {
      console.error("[DOWNLOAD ZIP ERROR]", err);
      return res.status(500).json({ error: err.message || "Error al descargar paquete ZIP" });
    }
  });
  app.get("/version.json", (_req, res) => {
    const vPath = import_path.default.join(process.cwd(), "version.json");
    if (import_fs.default.existsSync(vPath)) {
      return res.sendFile(vPath);
    }
    return res.status(404).json({ error: "version.json not found" });
  });
  app.post("/api/ai/suggest-product", async (req, res) => {
    try {
      const userKey = req.headers["x-gemini-api-key"] || req.body.apiKey;
      const ai = getGeminiClient(userKey);
      const { prompt, systemInstruction, jsonSchema } = req.body;
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          systemInstruction: systemInstruction || "Eres un asistente experto en inventarios y POS.",
          responseMimeType: jsonSchema ? "application/json" : void 0,
          responseSchema: jsonSchema || void 0
        }
      });
      const text = response.text || "";
      let data = void 0;
      if (jsonSchema) {
        try {
          data = JSON.parse(text);
        } catch {
        }
      }
      return res.json({ text, data });
    } catch (err) {
      console.error("[GEMINI SUGGEST ERROR]", err);
      return res.status(500).json({ error: err.message || "Error al invocar Gemini AI" });
    }
  });
  app.post("/api/ai/analyze-stock", async (req, res) => {
    try {
      const userKey = req.headers["x-gemini-api-key"] || req.body.apiKey;
      const ai = getGeminiClient(userKey);
      const { prompt, systemInstruction } = req.body;
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          systemInstruction: systemInstruction || "Eres un consultor financiero y de inventarios para comercios."
        }
      });
      return res.json({ text: response.text || "" });
    } catch (err) {
      console.error("[GEMINI ANALYZE ERROR]", err);
      return res.status(500).json({ error: err.message || "Error al invocar Gemini AI" });
    }
  });
  app.post("/api/ai/generate-offer", async (req, res) => {
    try {
      const userKey = req.headers["x-gemini-api-key"] || req.body.apiKey;
      const ai = getGeminiClient(userKey);
      const { prompt, systemInstruction } = req.body;
      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents: prompt,
        config: {
          systemInstruction: systemInstruction || "Eres un redactor de ofertas y promociones de ventas para WhatsApp."
        }
      });
      return res.json({ text: response.text || "" });
    } catch (err) {
      console.error("[GEMINI OFFER ERROR]", err);
      return res.status(500).json({ error: err.message || "Error al invocar Gemini AI" });
    }
  });
  if (process.env.NODE_ENV !== "production") {
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path.default.join(process.cwd(), "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(import_path.default.join(distPath, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[CAJAMASTER POS] Full-stack Server running at http://0.0.0.0:${PORT}`);
  });
}
startServer();
//# sourceMappingURL=server.cjs.map
