import { Peer, type DataConnection } from "peerjs";
import mqtt, { type MqttClient } from "mqtt";
import type {
  SyncConfig,
  DeviceRole,
  SyncConnectionMode,
  SyncConnectionStatus,
  ConnectedDevice,
  SyncNetworkEvent,
  OpenAccount,
  Sale,
  Product,
  Category,
  AppState,
  Expense,
  PaymentStatus,
} from "../types";
import { getPersistentDeviceId } from "../utils/licenseSecurity";
import { getRoomCrypto, sealMessage, openMessage, generateRoomKey, type RoomCrypto } from "./syncCrypto";
import { isNativePlatform, getLocalIp, startSyncServer, stopSyncServer } from "../utils/nativeBridge";
import { digestByDay, differingDays, salesByDay, dayKey, lightSale, chunk, windowStart } from "./salesReconcile";

const getDeviceId = () => getPersistentDeviceId();

const SYNC_CONFIG_KEY = "cajamaster_sync_config_v2";

export interface NetworkInfoResponse {
  port: number;
  localIps: Array<{ name: string; ip: string; internal: boolean }>;
  primaryIp: string;
  hostname?: string;
  platform?: string;
  activeSyncRooms?: number;
  connectedSockets?: number;
  isCloudContainer?: boolean;
}

export interface SyncStats {
  packetsSent: number;
  packetsReceived: number;
  lastSyncTimestamp: number;
  connectedAt?: number;
  reconnectAttempts: number;
  p2pPeersCount?: number;
  mqttConnected?: boolean;
  /** Public brokers currently connected (out of MQTT_BROKERS.length). */
  mqttBrokersConnected?: number;
  /** CajaMaster's own relay (port 443) is connected. */
  relayConnected?: boolean;
  wsConnected?: boolean;
  /** Sales of this terminal not yet confirmed by the Caja Central */
  pendingSales?: number;
  /** Sales only this terminal has (made before pairing); they are not in the Caja Central's report. */
  localOnlySales?: number;
}

type EventCallback<T = any> = (data: T) => void;

function normalizeRole(value: unknown): DeviceRole | null {
  const v = String(value || "").toLowerCase().trim();
  if (!v) return null;
  if (["primary", "host", "server", "master", "caja", "central"].includes(v)) return "primary";
  if (["secondary", "client", "waiter", "camarero", "terminal", "comandero", "slave"].includes(v)) return "secondary";
  return null;
}

function normalizeMode(value: unknown): SyncConnectionMode | null {
  const v = String(value || "").toLowerCase().trim();
  if (v === "local" || v === "wifi" || v === "lan") return "local";
  if (v === "cloud" || v === "internet" || v === "online") return "cloud";
  return null;
}

function isLanHost(host: string): boolean {
  const h = host.replace(/^\w+:\/\//, "").split(/[:/]/)[0];
  return /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h) || h.endsWith(".local");
}

export class MultiDeviceSyncService {
  private config: SyncConfig;
  private status: SyncConnectionStatus = "disconnected";
  private devices: ConnectedDevice[] = [];
  
  // Transports
  private ws: WebSocket | null = null;
  private broadcastChannel: BroadcastChannel | null = null;
  private peer: Peer | null = null;
  private peerConnections: Map<string, DataConnection> = new Map();
  private hostConnection: DataConnection | null = null;
  /** One client per public broker: all devices join all of them, so any broker they share carries the messages. */
  private mqttClients: Array<{ url: string; client: MqttClient }> = [];
  // CajaMaster's own relay (wss on port 443), for networks that block MQTT and WebRTC
  private relayWs: WebSocket | null = null;
  private relayRetryTimer: any = null;
  private relayFailures = 0;
  /** P2P connection id -> device id (from its «join»), to drop stale connections of the same device. */
  private peerDeviceIds = new Map<string, string>();
  
  // Timers
  private reconnectTimer: any = null;
  private heartbeatTimer: any = null;
  private cleanupTimer: any = null;
  private reconnectAttempts = 0;
  private peerRetryTimer: any = null;
  // Incremented on every disconnect(): async callbacks from an old session are ignored
  private sessionGen = 0;
  
  // Message deduplication
  private processedMsgIds = new Set<string>();
  /**
   * Sales made on a terminal that the Caja Central has not confirmed yet («sale:ack»).
   * A message can get lost (phone asleep, network change…); these are sent again while the
   * Caja Central is online, until it confirms them. Kept across restarts.
   */
  private saleOutbox: Map<string, Sale> = MultiDeviceSyncService.loadOutbox();
  /** Sales this Caja Central already received (to confirm resends without announcing them again). */
  private seenSaleIds = new Set<string>();
  private lastOutboxSend = 0;
  /** Last time anything arrived from a Caja Central (any message, pings included). */
  private lastPrimarySeen = 0;
  // ---- Sales reconciliation (see salesReconcile.ts) ----
  /** Reads this device's sales (set by the store). */
  private salesProvider: (() => Sale[]) | null = null;
  /** Terminal: last «sales:digest» sent. */
  private lastDigestSent = 0;
  /** Caja Central: last batch sent per «terminal:day:summary» (avoids answering the same request in a loop). */
  private lastBatchSent = new Map<string, number>();
  /** Terminal: parts of the batches being received, per day. */
  private batchParts = new Map<string, { parts: number; got: Set<number>; ids: Set<string> }>();
  /** Terminal: own sales the Caja Central does not have (e.g. made before pairing). Not in the digest. */
  private localOnlySaleIds: Set<string> = MultiDeviceSyncService.loadLocalOnly();
  /** Message key + public room tag derived from the room key (see syncCrypto). */
  private rc: RoomCrypto | null = null;
  private warnedUnreadable = false;
  
  private stats: SyncStats = {
    packetsSent: 0,
    packetsReceived: 0,
    lastSyncTimestamp: 0,
    reconnectAttempts: 0,
    p2pPeersCount: 0,
    mqttConnected: false,
    wsConnected: false,
  };

  private listeners = {
    status: new Set<EventCallback<SyncConnectionStatus>>(),
    devices: new Set<EventCallback<ConnectedDevice[]>>(),
    remoteAccount: new Set<EventCallback<{ account: OpenAccount; senderName: string; action: string }>>(),
    remoteAccountDelete: new Set<EventCallback<{ accountId: string; senderName: string }>>(),
    remoteSale: new Set<EventCallback<{ sale: Sale; senderName: string }>>(),
    remoteStock: new Set<EventCallback<{ productId: string; stock: number; senderName: string }>>(),
    remoteProduct: new Set<EventCallback<{ product: Product; senderName: string }>>(),
    remoteProductDelete: new Set<EventCallback<{ productId: string; senderName: string }>>(),
    remoteCategories: new Set<EventCallback<{ categories: Category[]; senderName: string }>>(),
    remoteSnapshot: new Set<EventCallback<{ state: AppState; senderName: string }>>(),
    remoteExpense: new Set<EventCallback<{ expense: Expense; senderName: string }>>(),
    remoteExpenseDelete: new Set<EventCallback<{ id: string; senderName: string }>>(),
    remoteSaleAnnul: new Set<EventCallback<{ saleId: string; annul: any; senderName: string }>>(),
    remoteSalePayment: new Set<EventCallback<{ saleId: string; status: PaymentStatus; gatewayReference?: string; senderName: string }>>(),
    remoteSalesBatch: new Set<EventCallback<{ sales: Sale[] }>>(),
    stateRequested: new Set<EventCallback<{ requesterId: string; requesterName: string }>>(),
    toast: new Set<EventCallback<{ message: string; type: "info" | "success" | "warning" }>>(),
  };

  private detectedLocalIp: string = "127.0.0.1";

  constructor() {
    this.config = this.loadConfig();
    this.initBroadcastChannel();
    this.checkUrlParameters();
    this.startPeriodicCleanup();
    this.detectLocalNetwork();
  }

  private async detectLocalNetwork() {
    try {
      const ip = await getLocalIp();
      if (ip && ip !== "127.0.0.1") {
        this.detectedLocalIp = ip;
      }
    } catch {}
  }

  private loadConfig(): SyncConfig {
    try {
      const saved = localStorage.getItem(SYNC_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          enabled: parsed.enabled ?? true,
          role: parsed.role || "primary",
          // Default to cloud if not explicitly set to something else
          connectionMode: parsed.connectionMode || "cloud",
          roomKey: parsed.roomKey || generateRoomKey(),
          deviceName: parsed.deviceName || (parsed.role === "secondary" ? "Terminal Móvil" : "Caja Central"),
          serverHost: parsed.serverHost,
          autoSyncOnChanges: parsed.autoSyncOnChanges ?? true,
        };
      }
    } catch (e) {
      console.error("[SYNC] Error loading config:", e);
    }

    // Default configuration (Cloud mode by default for zero-config Internet & P2P pairing)
    const randomRoom = generateRoomKey();
    return {
      enabled: true,
      role: "primary",
      connectionMode: "cloud",
      roomKey: randomRoom,
      deviceName: "Caja Central",
      autoSyncOnChanges: true,
    };
  }

  public saveConfig(newConfig: Partial<SyncConfig>) {
    this.config = { ...this.config, ...newConfig };
    try {
      localStorage.setItem(SYNC_CONFIG_KEY, JSON.stringify(this.config));
    } catch (e) {
      console.error("[SYNC] Error saving config:", e);
    }

    if (!this.config.enabled) {
      this.disconnect();
    } else {
      this.reconnect();
    }
  }

  // Alias for compatibility with components calling configure
  public configure(newConfig: Partial<SyncConfig>) {
    this.saveConfig(newConfig);
  }

  public updateConfig(newConfig: Partial<SyncConfig>) {
    this.saveConfig(newConfig);
  }

  public getConfig(): SyncConfig {
    return { ...this.config };
  }

  public getStatus(): SyncConnectionStatus {
    return this.status;
  }

  public getDevices(): ConnectedDevice[] {
    const myId = getDeviceId();
    const selfDevice: ConnectedDevice = {
      deviceId: myId,
      deviceName: this.config.deviceName,
      role: this.config.role,
      mode: this.config.connectionMode,
      joinedAt: this.stats.connectedAt || Date.now(),
      lastPing: Date.now(),
      isSelf: true,
    };

    const now = Date.now();
    // Filter out inactive devices older than 45 seconds (except self)
    const others = this.devices.filter((d) => d.deviceId !== myId && now - d.lastPing < 45000);
    return [selfDevice, ...others];
  }

  public getStats(): SyncStats {
    this.stats.pendingSales = this.saleOutbox?.size || 0;
    return {
      ...this.stats,
      p2pPeersCount: this.countOpenPeers(),
      mqttConnected: this.mqttClients.some((m) => m.client.connected),
      mqttBrokersConnected: this.mqttClients.filter((m) => m.client.connected).length,
      relayConnected: this.relayOpen(),
      localOnlySales: this.localOnlySaleIds.size,
    };
  }

  // Check URL params for instant pairing (e.g. from QR code scan or share link)
  private checkUrlParameters() {
    if (typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      const syncRoom = params.get("syncRoom") || params.get("roomKey") || params.get("room");
      const syncRole = normalizeRole(params.get("syncRole") || params.get("role"));
      const syncHost = params.get("syncHost") || params.get("serverHost") || params.get("host");
      const syncName = params.get("syncName") || params.get("deviceName");
      const syncMode = (params.get("syncMode") || params.get("mode")) as SyncConnectionMode | null;

      if (syncRoom) {
        const update: Partial<SyncConfig> = {
          roomKey: syncRoom.toUpperCase().trim(),
          enabled: true,
        };
        if (syncRole) update.role = syncRole;
        if (syncHost) update.serverHost = syncHost;
        const normalizedMode = normalizeMode(syncMode);
        if (normalizedMode) update.connectionMode = normalizedMode;
        if (syncName) update.deviceName = syncName;
        else if (syncRole === "secondary" && (this.config.deviceName === "Caja Central" || !this.config.deviceName)) {
          update.deviceName = "Terminal " + Math.floor(1 + Math.random() * 9);
        }

        this.saveConfig(update);
        // Clean URL to avoid re-triggering on reload
        const newUrl = window.location.pathname + window.location.hash;
        window.history.replaceState({}, "", newUrl);
        this.emitToast("¡Conectado a la sala " + syncRoom + " mediante enlace de emparejamiento!", "success");
      }
    } catch (e) {
      console.error("[SYNC] Error parsing URL params:", e);
    }
  }

  private initBroadcastChannel() {
    if (typeof window === "undefined" || !("BroadcastChannel" in window)) return;
    try {
      this.broadcastChannel = new BroadcastChannel("cajamaster_local_multidevice_bus");
      this.broadcastChannel.onmessage = (event) => {
        const msg = event.data;
        if (msg && msg.senderId !== getDeviceId()) {
          this.stats.packetsReceived++;
          this.stats.lastSyncTimestamp = Date.now();
          this.handleInboundSyncMessage(msg);
        }
      };
    } catch (e) {
      console.warn("[SYNC] BroadcastChannel not available", e);
    }
  }

  public start() {
    if (!this.config.enabled) {
      this.setStatus("disconnected");
      return;
    }
    this.connect();
  }

  public reconnect() {
    this.disconnect();
    this.start();
  }

  public disconnect() {
    this.sessionGen++;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.peerRetryTimer) clearTimeout(this.peerRetryTimer);
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.peerRetryTimer = null;

    // 1. Close local WebSocket (detach handlers first so its async "close"
    //    event does not schedule a duplicate reconnection)
    if (this.ws) {
      const oldWs = this.ws;
      this.ws = null;
      oldWs.onopen = null;
      oldWs.onmessage = null;
      oldWs.onerror = null;
      oldWs.onclose = null;
      try {
        oldWs.close();
      } catch (e) {}
    }
    this.stats.wsConnected = false;

    // 2. Close WebRTC PeerJS
    if (this.hostConnection) {
      try {
        this.hostConnection.close();
      } catch (e) {}
      this.hostConnection = null;
    }
    for (const conn of this.peerConnections.values()) {
      try {
        conn.close();
      } catch (e) {}
    }
    this.peerConnections.clear();
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch (e) {}
      this.peer = null;
    }
    this.stats.p2pPeersCount = 0;

    // 3. Close Cloud MQTT Client
    for (const { client } of this.mqttClients) {
      try {
        client.end(true);
      } catch (e) {}
    }
    this.mqttClients = [];
    this.closeRelay();
    this.peerDeviceIds.clear();
    this.stats.mqttConnected = false;
    this.stats.mqttBrokersConnected = 0;

    this.setStatus("disconnected");
    this.devices = [];
    this.notifyDevices();
  }

  private connect() {
    if (!this.config.enabled) return;

    this.setStatus("connecting");
    const gen = this.sessionGen;
    // Derive the message key and the public room tag (a fraction of a second, cached per key)
    getRoomCrypto(this.config.roomKey).then(
      (rc) => {
        if (gen !== this.sessionGen || !this.config.enabled) return;
        this.rc = rc;
        this.connectTransports();
      },
      (err) => {
        console.error("[SYNC] No se pudo preparar el cifrado de la sala:", err);
        this.setStatus("error");
      }
    );
  }

  /** Name of the room on the servers: derived from the room key, does not reveal it. */
  private get roomTag(): string {
    return this.rc?.tag || "";
  }

  private connectTransports() {
    // Start heartbeat
    this.startHeartbeat();

    // CONNECT TRANSPORTS BASED ON MODE
    if (this.config.connectionMode === "cloud") {
      // CLOUD / UNIVERSAL MODE:
      // Run WebRTC (PeerJS) AND Public MQTT over WSS in parallel
      this.connectCloudWebRtc();
      this.connectCloudMqtt();
      this.connectRelay(this.sessionGen);
    } else {
      // LOCAL WI-FI MODE:
      // Connect to local Node/Vite server WebSocket
      this.connectLocalWebSocket();
    }
  }

  // ----------------------------------------------------
  // TRANSPORT 1: WEBRTC P2P (PeerJS)
  // ----------------------------------------------------
  private schedulePeerRetry(gen: number, delayMs = 5000) {
    if (this.peerRetryTimer) clearTimeout(this.peerRetryTimer);
    this.peerRetryTimer = setTimeout(() => {
      this.peerRetryTimer = null;
      if (gen !== this.sessionGen || !this.config.enabled || this.config.connectionMode !== "cloud") return;
      if (this.peer) {
        try {
          this.peer.destroy();
        } catch {}
        this.peer = null;
      }
      this.connectCloudWebRtc();
    }, delayMs);
  }

  private connectCloudWebRtc() {
    if (typeof window === "undefined") return;
    const gen = this.sessionGen;
    try {
      const isPrimary = this.config.role === "primary";
      const hostPeerId = `cajamaster-room-${this.roomTag}`;

      // STUN configuration for NAT traversal
      const peerOptions = {
        debug: 0,
        config: {
          iceServers: [
            { urls: "stun:stun.l.google.com:19302" },
            { urls: "stun:stun1.l.google.com:19302" },
            { urls: "stun:stun2.l.google.com:19302" },
            { urls: "stun:stun.cloudflare.com:3478" },
          ],
        },
      };

      if (isPrimary) {
        // Primary Host / Caja Central uses a predictable room peer ID
        const peer = new Peer(hostPeerId, peerOptions);
        this.peer = peer;

        peer.on("open", (id) => {
          if (gen !== this.sessionGen) return;
          console.log("[SYNC-PEER] Host abierto con ID:", id);
          this.stats.connectedAt = Date.now();
          this.setStatus("connected");
        });

        peer.on("connection", (conn) => {
          if (gen !== this.sessionGen) return;
          console.log("[SYNC-PEER] Conexión entrante de terminal:", conn.peer);
          this.setupPeerDataConnection(conn);
        });

        peer.on("disconnected", () => {
          // Lost the signalling server: try to re-register the same ID
          if (gen !== this.sessionGen || peer.destroyed) return;
          try {
            peer.reconnect();
          } catch {}
        });

        peer.on("error", (err: any) => {
          if (gen !== this.sessionGen) return;
          console.warn("[SYNC-PEER] Host peer error:", err?.type || err?.message);
          // "unavailable-id": the previous session of this host (e.g. after an app
          // restart) is still registered on the PeerJS server. It expires in a few
          // seconds, so retry instead of giving up on P2P for the whole session.
          if (err?.type === "unavailable-id" || err?.type === "network" || err?.type === "server-error" || err?.type === "socket-error") {
            this.schedulePeerRetry(gen, 6000);
          }
        });
      } else {
        // Secondary terminal / Camarero / Móvil generates a unique peer ID and connects to Host
        const clientPeerId = `cm-cli-${getDeviceId().slice(0, 6)}-${Math.floor(Math.random() * 100000)}`;
        const peer = new Peer(clientPeerId, peerOptions);
        this.peer = peer;

        peer.on("open", () => {
          if (gen !== this.sessionGen) return;
          console.log("[SYNC-PEER] Cliente abierto. Conectando con Host:", hostPeerId);
          const conn = peer.connect(hostPeerId, { reliable: true });
          this.hostConnection = conn;
          this.setupPeerDataConnection(conn);
          // If the data channel does not open (host offline / NAT), retry later
          setTimeout(() => {
            if (gen === this.sessionGen && this.hostConnection === conn && !conn.open) {
              this.schedulePeerRetry(gen, 1000);
            }
          }, 12000);
        });

        peer.on("disconnected", () => {
          if (gen !== this.sessionGen || peer.destroyed) return;
          try {
            peer.reconnect();
          } catch {}
        });

        peer.on("error", (err: any) => {
          if (gen !== this.sessionGen) return;
          console.warn("[SYNC-PEER] Client peer issue:", err?.type || err);
          // "peer-unavailable": the Caja Central is not online yet -> keep retrying
          this.schedulePeerRetry(gen, 5000);
        });
      }
    } catch (e) {
      console.warn("[SYNC-PEER] Error initializing PeerJS:", e);
    }
  }

  private setupPeerDataConnection(conn: DataConnection) {
    conn.on("open", () => {
      console.log("[SYNC-PEER] Canal de datos WebRTC ABIERTO con:", conn.peer);
      this.peerConnections.set(conn.peer, conn);
      this.stats.p2pPeersCount = this.peerConnections.size;
      this.setStatus("connected");

      // Send JOIN packet immediately
      const joinPayload = {
        type: "join",
        roomKey: this.roomTag,
        deviceId: getDeviceId(),
        deviceName: this.config.deviceName,
        role: this.config.role,
        mode: this.config.connectionMode,
        timestamp: Date.now(),
      };
      this.sendPeerSingle(conn, joinPayload);

      // If secondary, request full initial snapshot
      if (this.config.role === "secondary") {
        setTimeout(() => {
          this.requestFullState();
          this.resendPendingSales(true);
        }, 300);
      }
    });

    conn.on("data", (data: any) => {
      // A device that reconnects opens a new channel: close its old ones so they are not counted twice
      if (data && data.type === "join" && typeof data.deviceId === "string") {
        this.peerDeviceIds.set(conn.peer, data.deviceId);
        for (const [peerId, devId] of this.peerDeviceIds) {
          if (peerId !== conn.peer && devId === data.deviceId) {
            this.peerDeviceIds.delete(peerId);
            const old = this.peerConnections.get(peerId);
            this.peerConnections.delete(peerId);
            try {
              old?.close();
            } catch {}
          }
        }
      }
      this.stats.packetsReceived++;
      this.stats.lastSyncTimestamp = Date.now();
      this.handleInboundSyncMessage(data);
    });

    conn.on("close", () => {
      console.log("[SYNC-PEER] Conexión P2P cerrada con:", conn.peer);
      if (this.peerConnections.get(conn.peer) === conn) this.peerConnections.delete(conn.peer);
      this.peerDeviceIds.delete(conn.peer);
      if (this.hostConnection === conn) {
        this.hostConnection = null;
      }
      this.stats.p2pPeersCount = this.peerConnections.size;
      this.notifyDevices();
      if (this.config.role === "secondary" && this.config.connectionMode === "cloud" && this.config.enabled) {
        this.schedulePeerRetry(this.sessionGen, 4000);
      }
    });

    conn.on("error", (err) => {
      console.warn("[SYNC-PEER] Error en canal de datos P2P:", err);
    });
  }

  private sendPeerSingle(conn: DataConnection, payload: any) {
    if (conn && conn.open) {
      try {
        conn.send(payload);
        this.stats.packetsSent++;
      } catch (e) {
        console.warn("[SYNC-PEER] Error sending to peer:", e);
      }
    }
  }

  // ----------------------------------------------------
  // TRANSPORT 2: CLOUD MQTT RELAY OVER WSS (PORT 443 / 8884)
  // ----------------------------------------------------
  /** Number of distinct open P2P channels (the host channel is also in peerConnections). */
  private countOpenPeers(): number {
    const open = new Set<string>();
    for (const [id, c] of this.peerConnections) if (c.open) open.add(id);
    if (this.hostConnection?.open) open.add(this.hostConnection.peer);
    return open.size;
  }

  /**
   * Public MQTT brokers (secure WebSockets). Every device connects to all of them and publishes
   * to every connected one; messages carry an id, so copies arriving through several brokers are
   * applied once. If one broker is down or blocked on a network, the others keep the relay alive.
   */
  static readonly MQTT_BROKERS = [
    "wss://broker.hivemq.com:8884/mqtt",
    "wss://broker.emqx.io:8084/mqtt",
    "wss://test.mosquitto.org:8081/mqtt",
  ];

  private refreshMqttStats() {
    const n = this.mqttClients.filter((m) => m.client.connected).length;
    this.stats.mqttBrokersConnected = n;
    this.stats.mqttConnected = n > 0;
  }

  private connectCloudMqtt() {
    if (typeof window === "undefined") return;
    const topic = `cajamaster/sync/${this.roomTag}`;
    for (const brokerUrl of MultiDeviceSyncService.MQTT_BROKERS) {
      try {
        const clientId = `cm_${getDeviceId().slice(0, 8)}_${Math.floor(Math.random() * 100000)}`;
        const client = mqtt.connect(brokerUrl, {
          clientId,
          clean: true,
          connectTimeout: 8000,
          reconnectPeriod: 8000,
        });
        this.mqttClients.push({ url: brokerUrl, client });

        client.on("connect", () => {
          console.log("[SYNC-MQTT] Conectado a", brokerUrl, "· tema:", topic);
          this.refreshMqttStats();
          this.stats.connectedAt = this.stats.connectedAt || Date.now();
          this.setStatus("connected");
          client.subscribe(topic, { qos: 0 }, (err) => {
            if (err) return;
            const join = {
              type: "join",
              roomKey: this.roomTag,
              deviceId: getDeviceId(),
              deviceName: this.config.deviceName,
              role: this.config.role,
              mode: this.config.connectionMode,
              timestamp: Date.now(),
            };
            try {
              client.publish(topic, JSON.stringify(join), { qos: 0 });
              this.stats.packetsSent++;
            } catch {}
            if (this.config.role === "secondary") {
              setTimeout(() => {
                this.requestFullState();
                this.resendPendingSales(true);
              }, 400);
            }
          });
        });

        client.on("message", (_t, payload) => {
          try {
            const msg = JSON.parse(payload.toString());
            this.stats.packetsReceived++;
            this.stats.lastSyncTimestamp = Date.now();
            this.handleInboundSyncMessage(msg);
          } catch (e) {
            console.error("[SYNC-MQTT] Error parsing MQTT message:", e);
          }
        });

        client.on("error", (err) => {
          console.warn("[SYNC-MQTT] Problema con", brokerUrl, err?.message || err);
        });
        client.on("close", () => this.refreshMqttStats());
        client.on("offline", () => this.refreshMqttStats());
      } catch (e) {
        console.warn("[SYNC-MQTT] No se pudo iniciar", brokerUrl, e);
      }
    }
  }

  // ----------------------------------------------------
  // CajaMaster relay: wss://api.cajamasterpos.com/sync (port 443)
  // ----------------------------------------------------
  /** Same messages as MQTT (already sealed with the room key); the server copies them to the
   *  other devices of the room. Gets through firewalls that only allow normal web traffic. */
  static readonly RELAY_URL = "wss://api.cajamasterpos.com/sync";

  private relayOpen(): boolean {
    return Boolean(this.relayWs && this.relayWs.readyState === WebSocket.OPEN);
  }

  private closeRelay() {
    if (this.relayRetryTimer) clearTimeout(this.relayRetryTimer);
    this.relayRetryTimer = null;
    const old = this.relayWs;
    this.relayWs = null;
    if (old) {
      old.onopen = old.onmessage = old.onerror = old.onclose = null;
      try {
        old.close();
      } catch {}
    }
  }

  private connectRelay(gen: number) {
    if (typeof window === "undefined" || typeof WebSocket === "undefined" || !this.roomTag) return;
    if (gen !== this.sessionGen || !this.config.enabled || this.config.connectionMode !== "cloud") return;
    this.closeRelay();
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${MultiDeviceSyncService.RELAY_URL}?room=${this.roomTag}`);
    } catch (e) {
      console.warn("[SYNC-RELAY] No se pudo abrir el relé:", e);
      return;
    }
    this.relayWs = ws;
    ws.onopen = () => {
      if (this.relayWs !== ws) return;
      this.relayFailures = 0;
      console.log("[SYNC-RELAY] Conectado al relé de CajaMaster");
      this.stats.connectedAt = this.stats.connectedAt || Date.now();
      this.setStatus("connected");
      try {
        ws.send(
          JSON.stringify({
            type: "join",
            roomKey: this.roomTag,
            deviceId: getDeviceId(),
            deviceName: this.config.deviceName,
            role: this.config.role,
            mode: this.config.connectionMode,
            timestamp: Date.now(),
          })
        );
        this.stats.packetsSent++;
      } catch {}
      if (this.config.role === "secondary") {
        setTimeout(() => {
          this.requestFullState();
          this.resendPendingSales(true);
        }, 400);
      }
    };
    ws.onmessage = (ev) => {
      if (this.relayWs !== ws || typeof ev.data !== "string" || ev.data === "pong") return;
      try {
        const msg = JSON.parse(ev.data);
        this.stats.packetsReceived++;
        this.stats.lastSyncTimestamp = Date.now();
        this.handleInboundSyncMessage(msg);
      } catch (e) {
        console.error("[SYNC-RELAY] Mensaje no válido:", e);
      }
    };
    ws.onerror = () => {
      /* onclose follows */
    };
    ws.onclose = () => {
      if (this.relayWs !== ws) return;
      this.closeRelay();
      // 3 s, 6 s, 12 s… up to 60 s while the network or the server is unreachable
      const delay = Math.min(60000, 3000 * 2 ** Math.min(this.relayFailures, 5));
      this.relayFailures++;
      this.relayRetryTimer = setTimeout(() => this.connectRelay(gen), delay);
    };
  }

  private sendMqttRaw(payload: any) {
    const relayUp = this.relayOpen();
    if (relayUp) {
      try {
        this.relayWs!.send(JSON.stringify(payload));
      } catch (e) {
        console.warn("[SYNC-RELAY] Error al enviar:", e);
      }
    }
    const connected = this.mqttClients.filter((m) => m.client.connected);
    if (!connected.length) {
      if (relayUp) this.stats.packetsSent++;
      return;
    }
    const topic = `cajamaster/sync/${this.roomTag}`;
    const body = JSON.stringify(payload);
    for (const { url, client } of connected) {
      try {
        client.publish(topic, body, { qos: 0 });
      } catch (e) {
        console.warn("[SYNC-MQTT] Error al publicar en", url, e);
      }
    }
    this.stats.packetsSent++;
  }


  private getWebSocketUrl(): string {
    if (typeof window === "undefined") return "";

    if (isNativePlatform()) {
      if (this.config.role === "primary") {
        return "ws://127.0.0.1:8787";
      }
      if (this.config.serverHost) {
        let clean = this.config.serverHost
          .replace(/^https?:\/\//, "")
          .replace(/^wss?:\/\//, "")
          .replace(/\/.*$/, "")
          .trim();
        if (!clean.includes(":")) clean += ":8787";
        // The Android relay accepts any path; the Node server needs /api/sync/ws
        return `ws://${clean}/api/sync/ws`;
      }
      return "ws://127.0.0.1:8787";
    }

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    let host = window.location.host;

    if (this.config.connectionMode === "local" && this.config.serverHost) {
      host = this.config.serverHost.replace(/^https?:\/\//, "").replace(/^wss?:\/\//, "");
    }

    return `${protocol}//${host}/api/sync/ws`;
  }

  private async connectLocalWebSocket() {
    const gen = this.sessionGen;
    if (isNativePlatform() && this.config.role === "primary") {
      try {
        // Idempotent on the native side: an already running relay is kept,
        // so connected terminals are not dropped on reconnects.
        await startSyncServer(8787);
      } catch (err) {
        console.warn("[SYNC] Could not start native sync server:", err);
        this.emitToast("No se pudo iniciar el servidor local (puerto 8787). Reintentando...", "warning");
      }
    }

    const wsUrl = this.getWebSocketUrl();
    if (!wsUrl) return;

    if (gen !== this.sessionGen) return;

    try {
      const socket = new WebSocket(wsUrl);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempts = 0;
        this.stats.wsConnected = true;
        this.stats.connectedAt = Date.now();
        this.setStatus("connected");

        // Send JOIN packet
        const joinPayload = {
          type: "join",
          roomKey: this.roomTag,
          deviceId: getDeviceId(),
          deviceName: this.config.deviceName,
          role: this.config.role,
          mode: this.config.connectionMode,
          timestamp: Date.now(),
        };
        this.sendWsRaw(joinPayload);

        // If secondary, ask primary for initial snapshot
        if (this.config.role === "secondary") {
          setTimeout(() => {
            this.requestFullState();
            this.resendPendingSales(true);
          }, 300);
        }
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        try {
          const msg = JSON.parse(event.data);
          this.stats.packetsReceived++;
          this.stats.lastSyncTimestamp = Date.now();
          this.handleInboundSyncMessage(msg);
        } catch (e) {
          console.error("[SYNC] Error processing incoming WS message:", e);
        }
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.stats.wsConnected = false;
        if (this.config.connectionMode === "local") {
          this.setStatus("disconnected");
          this.scheduleReconnect();
        }
      };

      socket.onerror = (err) => {
        if (this.ws !== socket) return;
        console.warn("[SYNC] WebSocket connection issue:", err);
        if (this.config.connectionMode === "local") {
          this.setStatus("error");
        }
      };
    } catch (e) {
      console.error("[SYNC] Failed to construct WebSocket:", e);
      if (this.config.connectionMode === "local") {
        this.setStatus("error");
        this.scheduleReconnect();
      }
    }
  }

  private sendWsRaw(payload: any) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
        this.stats.packetsSent++;
      } catch (e) {
        console.error("[SYNC] WS send failed:", e);
      }
    }
  }

  private scheduleReconnect() {
    if (!this.config.enabled) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);

    this.reconnectAttempts++;
    this.stats.reconnectAttempts = this.reconnectAttempts;

    const delay = Math.min(1000 * Math.pow(1.5, this.reconnectAttempts), 12000);
    const gen = this.sessionGen;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (gen !== this.sessionGen) return;
      this.connect();
    }, delay);
  }

  private startHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      if (!this.config.enabled) return;

      const pingPayload = {
        type: "ping",
        roomKey: this.roomTag,
        deviceId: getDeviceId(),
        deviceName: this.config.deviceName,
        role: this.config.role,
        mode: this.config.connectionMode,
        timestamp: Date.now(),
      };

      // Broadcast heartbeat over active channels
      this.sendWsRaw(pingPayload);
      this.sendMqttRaw(pingPayload);
      if (this.hostConnection && this.hostConnection.open) {
        this.sendPeerSingle(this.hostConnection, pingPayload);
      }
      for (const peerConn of this.peerConnections.values()) {
        this.sendPeerSingle(peerConn, pingPayload);
      }
      this.resendPendingSales();
      this.sendSalesDigest();
    }, 12000);
  }

  // ----------------------------------------------------
  // Sales that have not reached the Caja Central yet
  // ----------------------------------------------------
  private static readonly OUTBOX_KEY = "cajamaster_sync_sale_outbox_v1";
  private static readonly OUTBOX_MAX = 500;

  private static loadOutbox(): Map<string, Sale> {
    try {
      const arr = JSON.parse(localStorage.getItem(MultiDeviceSyncService.OUTBOX_KEY) || "[]");
      return new Map((Array.isArray(arr) ? arr : []).filter((x: any) => x && x.id).map((x: Sale) => [x.id, x]));
    } catch {
      return new Map();
    }
  }

  private saveOutbox() {
    try {
      if (this.saleOutbox.size === 0) localStorage.removeItem(MultiDeviceSyncService.OUTBOX_KEY);
      else localStorage.setItem(MultiDeviceSyncService.OUTBOX_KEY, JSON.stringify([...this.saleOutbox.values()]));
    } catch {
      /* full storage: the sales stay in memory and are still resent */
    }
  }

  /** Sales of this terminal still waiting for the Caja Central's confirmation. */
  public getPendingSalesCount(): number {
    return this.saleOutbox.size;
  }

  private primaryOnline(): boolean {
    return Date.now() - this.lastPrimarySeen < 45000;
  }

  /** Sends again the unconfirmed sales, while a Caja Central is online (at most every 25 s). */
  /** Is any way to the other devices open right now? */
  private hasTransport(): boolean {
    return Boolean(
      this.mqttClients.some((m) => m.client.connected) ||
        this.relayOpen() ||
        (this.ws && this.ws.readyState === WebSocket.OPEN) ||
        (this.hostConnection && this.hostConnection.open) ||
        this.peerConnections.size > 0
    );
  }

  private resendPendingSales(force = false) {
    if (!this.config.enabled || this.config.role !== "secondary" || this.saleOutbox.size === 0) return;
    if (!this.primaryOnline() || !this.hasTransport()) return;
    if (!force && Date.now() - this.lastOutboxSend < 25000) return;
    this.lastOutboxSend = Date.now();
    // A few at a time, oldest first
    const batch = [...this.saleOutbox.values()].sort((a, b) => a.ts - b.ts).slice(0, 20);
    for (const sale of batch) this.broadcastToAll({ type: "sale:new", sale, resend: true });
  }

  private startPeriodicCleanup() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
    this.cleanupTimer = setInterval(() => {
      const now = Date.now();
      const initialCount = this.devices.length;
      this.devices = this.devices.filter((d) => now - d.lastPing < 45000);
      if (this.devices.length !== initialCount) {
        this.notifyDevices();
      }
    }, 15000);
  }

  // Unified outbound broadcast across all channels
  private broadcastToAll(message: any) {
    if (!this.config.enabled) return;

    // Unique message ID for deduplication across dual transports
    const msgId = `${getDeviceId()}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    this.processedMsgIds.add(msgId);

    const fullMessage = {
      ...message,
      msgId,
      roomKey: this.roomTag,
      senderId: getDeviceId(),
      senderName: this.config.deviceName,
      senderRole: this.config.role,
      senderMode: this.config.connectionMode,
      timestamp: Date.now(),
    };

    // Encrypt: only devices with the room key can read it
    const wire = this.toWire(fullMessage);
    if (!wire) return;

    // 1. Send via WebRTC P2P DataChannels
    if (this.hostConnection && this.hostConnection.open) {
      this.sendPeerSingle(this.hostConnection, wire);
    }
    for (const peerConn of this.peerConnections.values()) {
      this.sendPeerSingle(peerConn, wire);
    }

    // 2. Send via Cloud MQTT Relay
    this.sendMqttRaw(wire);

    // 3. Send via local WebSocket
    this.sendWsRaw(wire);

    // 4. Send via BroadcastChannel to local tabs
    if (this.broadcastChannel) {
      try {
        this.broadcastChannel.postMessage(wire);
        this.stats.packetsSent++;
      } catch (e) {
        console.warn("[SYNC] BroadcastChannel send error:", e);
      }
    }

    this.stats.lastSyncTimestamp = Date.now();
  }

  /**
   * Wire format. Only what the relays need to route a message stays in clear (type, room tag,
   * message id); the content travels sealed with the room key. The full-state snapshot keeps
   * its sealed content under "state", the only field the local relay server stores and forwards
   * (so APKs whose relay predates encryption keep working).
   */
  private toWire(inner: any): any | null {
    if (!this.rc) return null;
    const box = sealMessage(this.rc, inner);
    const base = {
      type: inner.type,
      roomKey: this.rc.tag,
      msgId: inner.msgId,
      senderId: inner.senderId,
      senderRole: inner.senderRole,
      timestamp: inner.timestamp,
    };
    return inner.type === "state:snapshot" ? { ...base, state: { enc: box } } : { ...base, enc: box };
  }

  /** Control messages that carry no business data and may arrive in clear. */
  private static readonly CLEAR_TYPES = new Set(["join", "joined", "ping", "pong", "presence", "state:request"]);

  private handleInboundSyncMessage(wire: any) {
    if (!wire || typeof wire !== "object" || !this.rc) return;

    // Another room (or a device still using the room key in clear)
    if (wire.roomKey && wire.roomKey !== this.rc.tag) return;

    let msg = wire;
    const box = wire.enc || (wire.state && wire.state.enc);
    if (box) {
      const inner = openMessage(this.rc, box);
      if (!inner) {
        if (!this.warnedUnreadable) {
          this.warnedUnreadable = true;
          console.warn("[SYNC] Mensaje que no se puede descifrar con la clave de esta sala: ignorado.");
        }
        return;
      }
      // A relay may re-label the full state as "state:init"
      msg = { ...inner, type: wire.type === "state:init" ? "state:init" : inner.type };
      if (!msg.senderId && wire.senderId) msg.senderId = wire.senderId;
    } else if (!MultiDeviceSyncService.CLEAR_TYPES.has(wire.type)) {
      // Business data in clear (old app version or someone outside the room): never applied
      if (!this.warnedUnreadable) {
        this.warnedUnreadable = true;
        console.warn("[SYNC] Mensaje sin cifrar ignorado (¿dispositivo con una versión antigua?).");
      }
      return;
    }

    const { type, senderId, senderName, senderRole, senderMode, msgId } = msg;

    // Ignore self messages
    if (senderId === getDeviceId() || (!senderId && msg.deviceId === getDeviceId())) return;

    // A Caja Central is online: send it right away any sale it has not confirmed
    if ((senderRole || msg.role) === "primary") {
      const wasAway = !this.primaryOnline();
      this.lastPrimarySeen = Date.now();
      if (wasAway && this.saleOutbox.size) setTimeout(() => this.resendPendingSales(true), 1500);
      if (wasAway) setTimeout(() => this.sendSalesDigest(true), 4000);
    }

    // Deduplication check
    if (msgId) {
      if (this.processedMsgIds.has(msgId)) return;
      this.processedMsgIds.add(msgId);

      // Memory limit for deduplication cache
      if (this.processedMsgIds.size > 800) {
        const iter = this.processedMsgIds.values();
        for (let i = 0; i < 200; i++) {
          const val = iter.next().value;
          if (val) this.processedMsgIds.delete(val);
        }
      }
    }

    // Track/update device presence. Heartbeats («ping») carry deviceId/deviceName/role instead of
    // sender*: without this a terminal never listed the Caja Central in «Equipos Conectados».
    const presenceId = senderId || ((type === "ping" || type === "pong") && msg.deviceId);
    if (presenceId) {
      this.trackDevicePresence(presenceId, senderName || msg.deviceName, senderRole || msg.role, senderMode || msg.mode);
    }

    // If we are Host and receive an order/message, relay to other P2P peers
    if (this.config.role === "primary" && type !== "ping" && type !== "pong" && type !== "presence") {
      for (const peerConn of this.peerConnections.values()) {
        if (peerConn.peer !== senderId) {
          this.sendPeerSingle(peerConn, wire);
        }
      }
    }

    switch (type) {
      case "join": {
        // The same device announces itself once per transport (P2P + each broker): answer once
        const joinKey = String(msg.deviceId || senderId || "");
        const lastJoin = this.lastJoinBySender.get(joinKey) || 0;
        if (joinKey) this.lastJoinBySender.set(joinKey, Date.now());
        if (joinKey && Date.now() - lastJoin < 8000) break;
        // If we are primary and a secondary device joins, immediately send current state snapshot
        if (this.config.role === "primary") {
          this.emitToast(`📱 Terminal conectado: ${senderName || "Nuevo dispositivo"}`, "info");
          setTimeout(() => this.answerStateRequest(joinKey || senderId, senderName || "Terminal"), 200);
        }
        break;
      }

      case "ping": {
        // Heartbeat received, presence already updated
        break;
      }

      case "presence": {
        if (Array.isArray(msg.devices)) {
          for (const d of msg.devices) {
            if (d.deviceId && d.deviceId !== getDeviceId()) {
              this.trackDevicePresence(d.deviceId, d.deviceName, d.role, d.mode);
            }
          }
        }
        break;
      }

      case "state:init":
      case "state:snapshot": {
        // The full state only flows Caja Central -> terminals. A terminal that
        // resets or restores a backup must not overwrite the Caja Central.
        if (this.config.role === "primary") break;
        if (senderRole && senderRole !== "primary") break;
        if (msg.state) {
          this.listeners.remoteSnapshot.forEach((cb) =>
            cb({ state: msg.state, senderName: senderName || "Terminal Central" })
          );
          this.emitToast(`Catálogo y mesas sincronizados desde ${senderName || "Terminal Central"}`, "success");
          // Then check that this terminal has the same sales as the Caja Central
          setTimeout(() => this.sendSalesDigest(true), 2500);
        }
        break;
      }

      case "sales:digest": {
        if (this.config.role === "primary" && msg.days && typeof msg.days === "object") {
          this.answerSalesDigest(String(senderId || ""), msg.days);
        }
        break;
      }

      case "sales:batch": {
        if (this.config.role !== "secondary" || (senderRole && senderRole !== "primary")) break;
        if (msg.to && msg.to !== getDeviceId()) break;
        if (Array.isArray(msg.sales) && typeof msg.day === "string") this.receiveSalesBatch(msg);
        break;
      }

      case "state:request": {
        if (this.config.role === "primary") {
          this.answerStateRequest(String(msg.requesterId || senderId || ""), senderName);
        }
        break;
      }

      case "order:update":
      case "account:update": {
        if (msg.account) {
          this.listeners.remoteAccount.forEach((cb) =>
            cb({ account: msg.account, senderName: senderName || "Terminal", action: msg.action || "updated" })
          );
          this.emitToast(`Pedido actualizado: ${msg.account.name} (por ${senderName || "Terminal"})`, "info");
        }
        break;
      }

      case "account:delete": {
        if (msg.accountId) {
          this.listeners.remoteAccountDelete.forEach((cb) =>
            cb({ accountId: msg.accountId, senderName: senderName || "Terminal" })
          );
          this.emitToast(`Cuenta cerrada desde ${senderName || "Terminal"}`, "info");
        }
        break;
      }

      case "sync:event": {
        if (msg.event === "expense:upsert" && msg.expense && msg.expense.id) {
          this.listeners.remoteExpense.forEach((cb) => cb({ expense: msg.expense, senderName: senderName || "Terminal" }));
        } else if (msg.event === "expense:delete" && msg.expenseId) {
          this.listeners.remoteExpenseDelete.forEach((cb) => cb({ id: msg.expenseId, senderName: senderName || "Terminal" }));
        } else if (msg.event === "sale:annul" && msg.saleId && msg.annul) {
          this.listeners.remoteSaleAnnul.forEach((cb) => cb({ saleId: msg.saleId, annul: msg.annul, senderName: senderName || "Terminal" }));
        } else if (msg.event === "sale:payment" && msg.saleId && typeof msg.status === "string") {
          this.listeners.remoteSalePayment.forEach((cb) =>
            cb({ saleId: msg.saleId, status: msg.status, gatewayReference: msg.gatewayReference, senderName: senderName || "Terminal" })
          );
        }
        break;
      }

      case "expense:upsert": {
        if (msg.expense && msg.expense.id) {
          this.listeners.remoteExpense.forEach((cb) => cb({ expense: msg.expense, senderName: senderName || "Terminal" }));
        }
        break;
      }

      case "expense:delete": {
        if (msg.expenseId) {
          this.listeners.remoteExpenseDelete.forEach((cb) => cb({ id: msg.expenseId, senderName: senderName || "Terminal" }));
        }
        break;
      }

      case "sale:new": {
        if (msg.sale) {
          const sid = msg.sale.id;
          const repeated = sid && this.seenSaleIds.has(sid);
          if (!repeated) {
            if (sid) this.seenSaleIds.add(sid);
            this.listeners.remoteSale.forEach((cb) =>
              cb({ sale: msg.sale, senderName: senderName || "Caja" })
            );
            this.emitToast(`Venta #${msg.sale.ticketNumber} registrada por ${senderName || "Caja"}`, "success");
          }
          // The Caja Central confirms every sale it gets (also repeated ones), so the terminal stops resending it
          if (this.config.role === "primary" && sid) {
            this.broadcastToAll({ type: "sale:ack", saleIds: [sid], to: senderId });
          }
        }
        break;
      }

      case "sale:ack": {
        if (Array.isArray(msg.saleIds) && (!msg.to || msg.to === getDeviceId())) {
          let changed = false;
          for (const id of msg.saleIds) changed = this.saleOutbox.delete(id) || changed;
          if (changed) this.saveOutbox();
        }
        break;
      }

      case "stock:update": {
        if (msg.productId !== undefined && msg.stock !== undefined) {
          this.listeners.remoteStock.forEach((cb) =>
            cb({ productId: msg.productId, stock: msg.stock, senderName: senderName || "Terminal" })
          );
        }
        break;
      }

      case "product:update": {
        if (msg.product) {
          this.listeners.remoteProduct.forEach((cb) =>
            cb({ product: msg.product, senderName: senderName || "Terminal" })
          );
        }
        break;
      }

      case "product:delete": {
        if (msg.productId) {
          this.listeners.remoteProductDelete.forEach((cb) =>
            cb({ productId: msg.productId, senderName: senderName || "Terminal" })
          );
        }
        break;
      }

      case "category:update": {
        if (Array.isArray(msg.categories)) {
          this.listeners.remoteCategories.forEach((cb) =>
            cb({ categories: msg.categories, senderName: senderName || "Terminal" })
          );
        }
        break;
      }

      default:
        break;
    }
  }

  private trackDevicePresence(
    deviceId: string,
    deviceName?: string,
    role?: DeviceRole,
    mode?: SyncConnectionMode
  ) {
    const existingIndex = this.devices.findIndex((d) => d.deviceId === deviceId);
    const updatedDevice: ConnectedDevice = {
      deviceId,
      deviceName: deviceName || (role === "primary" ? "Caja Central" : "Terminal"),
      role: role || "secondary",
      mode: mode || this.config.connectionMode,
      joinedAt: existingIndex >= 0 ? this.devices[existingIndex].joinedAt : Date.now(),
      lastPing: Date.now(),
      isSelf: false,
    };

    if (existingIndex >= 0) {
      this.devices[existingIndex] = updatedDevice;
    } else {
      this.devices.push(updatedDevice);
    }

    this.notifyDevices();
  }

  private setStatus(newStatus: SyncConnectionStatus) {
    if (this.status !== newStatus) {
      this.status = newStatus;
      this.listeners.status.forEach((cb) => cb(newStatus));
    }
  }

  private notifyDevices() {
    const list = this.getDevices();
    this.listeners.devices.forEach((cb) => cb(list));
  }

  private emitToast(message: string, type: "info" | "success" | "warning") {
    this.listeners.toast.forEach((cb) => cb({ message, type }));
  }

  // --- OUTBOUND BROADCAST API ---

  public broadcastAccountUpdate(account: OpenAccount, action: "created" | "updated" = "updated") {
    if (!this.config.autoSyncOnChanges) return;
    this.broadcastToAll({
      type: "account:update",
      action,
      account,
    });
  }

  public broadcastAccountDelete(accountId: string) {
    if (!this.config.autoSyncOnChanges) return;
    this.broadcastToAll({
      type: "account:delete",
      accountId,
    });
  }

  public broadcastNewSale(sale: Sale) {
    if (this.config.enabled && this.config.role === "secondary" && sale?.id) {
      this.saleOutbox.set(sale.id, sale);
      if (this.saleOutbox.size > MultiDeviceSyncService.OUTBOX_MAX) {
        const oldest = [...this.saleOutbox.values()].sort((a, b) => a.ts - b.ts)[0];
        this.saleOutbox.delete(oldest.id);
      }
      this.saveOutbox();
    }
    this.broadcastToAll({
      type: "sale:new",
      sale,
    });
  }

  public broadcastStockUpdate(productId: string, stock: number) {
    this.broadcastToAll({
      type: "stock:update",
      productId,
      stock,
    });
  }

  public broadcastProductUpdate(product: Product) {
    this.broadcastToAll({
      type: "product:update",
      product,
    });
  }

  public broadcastProductDelete(productId: string) {
    this.broadcastToAll({
      type: "product:delete",
      productId,
    });
  }

  public broadcastCategoriesUpdate(categories: Category[]) {
    this.broadcastToAll({
      type: "category:update",
      categories,
    });
  }

  public broadcastExpense(expense: Expense) {
    // Sent as «sync:event»: the relays (Node server and the APK's built-in one) already forward that type
    // The receipt photo is not sent: it stays on this device (and in its backups)
    const { receiptImage: _photo, ...lean } = expense;
    this.broadcastToAll({ type: "sync:event", event: "expense:upsert", expense: lean });
  }

  public broadcastExpenseDelete(id: string) {
    this.broadcastToAll({ type: "sync:event", event: "expense:delete", expenseId: id });
  }

  /** A pending digital payment (Transfermóvil / EnZona) was marked paid or failed on this device. */
  public broadcastSalePayment(saleId: string, status: PaymentStatus, gatewayReference?: string) {
    this.broadcastToAll({ type: "sync:event", event: "sale:payment", saleId, status, ...(gatewayReference ? { gatewayReference } : {}) });
  }

  public broadcastSaleAnnul(saleId: string, annul: { annulledAt: number; annulledBy: string; annulReason: string; refundedCash?: number }) {
    this.broadcastToAll({ type: "sync:event", event: "sale:annul", saleId, annul });
  }

  // ----------------------------------------------------
  // Sales reconciliation: the terminal ends up with the same sales (and annulments) as the Caja Central
  // ----------------------------------------------------
  private static readonly LOCAL_ONLY_KEY = "cajamaster_sync_local_only_v1";
  /** How often a terminal checks its sales against the Caja Central (a few hundred bytes). */
  static readonly DIGEST_EVERY_MS = 180000;

  private static loadLocalOnly(): Set<string> {
    try {
      const arr = JSON.parse(localStorage.getItem(MultiDeviceSyncService.LOCAL_ONLY_KEY) || "[]");
      return new Set(Array.isArray(arr) ? arr.filter((x: any) => typeof x === "string") : []);
    } catch {
      return new Set();
    }
  }

  private saveLocalOnly() {
    try {
      const arr = [...this.localOnlySaleIds].slice(-2000);
      localStorage.setItem(MultiDeviceSyncService.LOCAL_ONLY_KEY, JSON.stringify(arr));
    } catch {}
  }

  /** The store gives read access to the sales (used to build the daily summaries). */
  public setSalesProvider(fn: () => Sale[]) {
    this.salesProvider = fn;
  }

  /** Terminal → Caja Central: one short code per day of the last weeks. */
  public sendSalesDigest(force = false) {
    if (!this.config.enabled || this.config.role !== "secondary" || !this.salesProvider) return;
    if (!this.primaryOnline() || !this.hasTransport()) return;
    const wait = force ? 5000 : MultiDeviceSyncService.DIGEST_EVERY_MS;
    if (Date.now() - this.lastDigestSent < wait) return;
    this.lastDigestSent = Date.now();
    const exclude = new Set<string>([...this.saleOutbox.keys(), ...this.localOnlySaleIds]);
    this.broadcastToAll({ type: "sales:digest", days: digestByDay(this.salesProvider(), exclude) });
  }

  /** Caja Central: sends the sales of every day that differs from the terminal's summary. */
  private answerSalesDigest(terminalId: string, theirDays: Record<string, string>) {
    if (!this.salesProvider || !terminalId) return;
    const mine = this.salesProvider();
    const days = differingDays(digestByDay(mine), theirDays).filter((d) => d >= dayKey(windowStart()));
    if (!days.length) return;
    const byDay = salesByDay(mine);
    const now = Date.now();
    for (const day of days) {
      // Same terminal, same day, same summary as a minute ago: the batch is already on its way
      const key = `${terminalId}:${day}:${theirDays[day] || "-"}`;
      if (now - (this.lastBatchSent.get(key) || 0) < 60000) continue;
      this.lastBatchSent.set(key, now);
      const parts = chunk((byDay.get(day) || []).map(lightSale));
      parts.forEach((sales, part) =>
        this.broadcastToAll({ type: "sales:batch", to: terminalId, day, part, parts: parts.length, sales })
      );
    }
    if (this.lastBatchSent.size > 500) this.lastBatchSent.clear();
  }

  /** Terminal: applies a part of a day's sales; when the day is complete, notes its own extra sales. */
  private receiveSalesBatch(msg: any) {
    const sales: Sale[] = msg.sales.filter((x: any) => x && x.id);
    if (sales.length) this.listeners.remoteSalesBatch.forEach((cb) => cb({ sales }));
    const day: string = msg.day;
    const parts = Math.max(1, Number(msg.parts) || 1);
    const entry = this.batchParts.get(day) || { parts, got: new Set<number>(), ids: new Set<string>() };
    entry.parts = parts;
    entry.got.add(Number(msg.part) || 0);
    for (const x of sales) entry.ids.add(x.id);
    this.batchParts.set(day, entry);
    if (entry.got.size < entry.parts) return;
    this.batchParts.delete(day);
    // Sales of this day that only this terminal has (and are not waiting to be sent): keep them
    // here, but leave them out of the summary so they do not cause a new batch every time
    const local = (this.salesProvider?.() || []).filter((x) => x && x.ts && dayKey(x.ts) === day);
    let changed = false;
    for (const x of local) {
      if (entry.ids.has(x.id)) {
        changed = this.localOnlySaleIds.delete(x.id) || changed;
      } else if (!this.saleOutbox.has(x.id) && !this.localOnlySaleIds.has(x.id)) {
        this.localOnlySaleIds.add(x.id);
        changed = true;
      }
    }
    if (changed) this.saveLocalOnly();
  }

  public onRemoteSalesBatch(cb: EventCallback<{ sales: Sale[] }>): () => void {
    this.listeners.remoteSalesBatch.add(cb);
    return () => this.listeners.remoteSalesBatch.delete(cb);
  }

  public onRemoteSalePayment(cb: EventCallback<{ saleId: string; status: PaymentStatus; gatewayReference?: string; senderName: string }>): () => void {
    this.listeners.remoteSalePayment.add(cb);
    return () => this.listeners.remoteSalePayment.delete(cb);
  }

  public onRemoteSaleAnnul(cb: EventCallback<{ saleId: string; annul: any; senderName: string }>): () => void {
    this.listeners.remoteSaleAnnul.add(cb);
    return () => this.listeners.remoteSaleAnnul.delete(cb);
  }

  public broadcastFullStateSnapshot(state: AppState) {
    this.broadcastToAll({
      type: "state:snapshot",
      state: {
        categories: state.categories,
        products: state.products,
        rates: state.rates,
        openAccounts: state.openAccounts,
        business: state.business,
        ticketSequence: state.ticketSequence,
        deliveries: state.deliveries,
        drivers: state.drivers,
        deliveryAgencies: state.deliveryAgencies,
        agencyPresetsVersion: state.agencyPresetsVersion,
        deliverySequence: state.deliverySequence,
        expenses: (state.expenses || []).map(({ receiptImage: _photo, ...e }) => e),
        rigSettings: state.rigSettings,
      },
    });
    this.emitToast("Catálogo y mesas transmitidos a todos los terminales", "success");
  }

  private lastStateRequest = 0;
  private lastSnapshotFor = new Map<string, number>();

  /** Caja Central: send the full state to a terminal, at most once every 4 s per terminal (join + request arrive together). */
  private answerStateRequest(requesterId: string, requesterName?: string) {
    const key = requesterId || "?";
    if (Date.now() - (this.lastSnapshotFor.get(key) || 0) < 4000) return;
    this.lastSnapshotFor.set(key, Date.now());
    this.listeners.stateRequested.forEach((cb) => cb({ requesterId, requesterName: requesterName || "Terminal" }));
  }
  private lastJoinBySender = new Map<string, number>();

  /** Asks the Caja Central for the full state (at most once every 5 s: several transports may open at once). */
  public requestFullState(force = false) {
    if (!force && Date.now() - this.lastStateRequest < 5000) return;
    this.lastStateRequest = Date.now();
    this.broadcastToAll({
      type: "state:request",
      requesterId: getDeviceId(),
      requesterName: this.config.deviceName,
    });
  }

  // --- SUBSCRIPTIONS ---

  public onStatusChange(cb: EventCallback<SyncConnectionStatus>): () => void {
    this.listeners.status.add(cb);
    cb(this.status);
    return () => this.listeners.status.delete(cb);
  }

  public onDevicesChange(cb: EventCallback<ConnectedDevice[]>): () => void {
    this.listeners.devices.add(cb);
    cb(this.getDevices());
    return () => this.listeners.devices.delete(cb);
  }

  public onRemoteAccount(cb: EventCallback<{ account: OpenAccount; senderName: string; action: string }>): () => void {
    this.listeners.remoteAccount.add(cb);
    return () => this.listeners.remoteAccount.delete(cb);
  }

  public onRemoteAccountDelete(cb: EventCallback<{ accountId: string; senderName: string }>): () => void {
    this.listeners.remoteAccountDelete.add(cb);
    return () => this.listeners.remoteAccountDelete.delete(cb);
  }

  public onRemoteSale(cb: EventCallback<{ sale: Sale; senderName: string }>): () => void {
    this.listeners.remoteSale.add(cb);
    return () => this.listeners.remoteSale.delete(cb);
  }

  public onRemoteStock(cb: EventCallback<{ productId: string; stock: number; senderName: string }>): () => void {
    this.listeners.remoteStock.add(cb);
    return () => this.listeners.remoteStock.delete(cb);
  }

  public onRemoteProduct(cb: EventCallback<{ product: Product; senderName: string }>): () => void {
    this.listeners.remoteProduct.add(cb);
    return () => this.listeners.remoteProduct.delete(cb);
  }

  public onRemoteProductDelete(cb: EventCallback<{ productId: string; senderName: string }>): () => void {
    this.listeners.remoteProductDelete.add(cb);
    return () => this.listeners.remoteProductDelete.delete(cb);
  }

  public onRemoteCategories(cb: EventCallback<{ categories: Category[]; senderName: string }>): () => void {
    this.listeners.remoteCategories.add(cb);
    return () => this.listeners.remoteCategories.delete(cb);
  }

  public onRemoteExpense(cb: EventCallback<{ expense: Expense; senderName: string }>): () => void {
    this.listeners.remoteExpense.add(cb);
    return () => this.listeners.remoteExpense.delete(cb);
  }

  public onRemoteExpenseDelete(cb: EventCallback<{ id: string; senderName: string }>): () => void {
    this.listeners.remoteExpenseDelete.add(cb);
    return () => this.listeners.remoteExpenseDelete.delete(cb);
  }

  public onRemoteSnapshot(cb: EventCallback<{ state: AppState; senderName: string }>): () => void {
    this.listeners.remoteSnapshot.add(cb);
    return () => this.listeners.remoteSnapshot.delete(cb);
  }

  public onStateRequested(cb: EventCallback<{ requesterId: string; requesterName: string }>): () => void {
    this.listeners.stateRequested.add(cb);
    return () => this.listeners.stateRequested.delete(cb);
  }

  public onToast(cb: EventCallback<{ message: string; type: "info" | "success" | "warning" }>): () => void {
    this.listeners.toast.add(cb);
    return () => this.listeners.toast.delete(cb);
  }

  public async fetchNetworkInfo(): Promise<NetworkInfoResponse | null> {
    if (isNativePlatform()) {
      try {
        const ip = await getLocalIp();
        if (ip) {
          this.detectedLocalIp = ip;
          return {
            port: 8787,
            localIps: [{ name: "wlan0", ip, internal: false }],
            primaryIp: ip,
            hostname: "cajamaster-pos",
            platform: "android",
            activeSyncRooms: 1,
            connectedSockets: 1,
            isCloudContainer: false,
          };
        }
      } catch (e) {
        console.warn("[SYNC] Could not fetch native network info", e);
      }
    }

    try {
      const res = await fetch("/api/sync/network-info");
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn("[SYNC] Could not fetch network info from API", e);
    }
    return null;
  }

  public generatePairingLink(role: DeviceRole = "secondary", overrideHost?: string): string {
    if (typeof window === "undefined") return "";

    const room = encodeURIComponent(this.config.roomKey);
    const roleParam = encodeURIComponent(role);
    const mode = this.config.connectionMode;

    if (mode === "cloud") {
      // In cloud mode, the pairing payload is universal and does not depend on local IP
      let origin = window.location.origin;
      if (!origin || origin.includes("localhost") || origin === "null") {
        origin = "https://cajamaster.app";
      }
      return `${origin}/?syncRoom=${room}&syncRole=${roleParam}&syncMode=cloud`;
    }

    // In local Wi-Fi mode:
    let host = overrideHost || this.config.serverHost;
    if (!host && isNativePlatform() && this.detectedLocalIp && this.detectedLocalIp !== "127.0.0.1") {
      host = `${this.detectedLocalIp}:8787`;
    }
    let origin = window.location.origin;
    if (host) {
      const protocol = window.location.protocol === "https:" ? "https:" : "http:";
      origin = `${protocol}//${host.replace(/^https?:\/\//, "")}`;
    }
    const hostParam = encodeURIComponent(host || (isNativePlatform() && this.detectedLocalIp !== "127.0.0.1" ? `${this.detectedLocalIp}:8787` : window.location.host));
    return `${origin}/?syncRoom=${room}&syncRole=${roleParam}&syncHost=${hostParam}&syncMode=local`;
  }

  public getPairingLink(role: DeviceRole = "secondary", overrideHost?: string): string {
    return this.generatePairingLink(role, overrideHost);
  }

  public getConnectedDevices(): ConnectedDevice[] {
    return this.getDevices();
  }

  public onDevicesListChange(cb: EventCallback<ConnectedDevice[]>): () => void {
    return this.onDevicesChange(cb);
  }

  /**
   * Processes a QR code payload scanned from within the application,
   * extracts the roomKey, role, serverHost, deviceName, and connectionMode,
   * configures the local device and immediately connects/synchronizes.
   */
  public pairFromQrCode(qrData: string): {
    success: boolean;
    message: string;
    config?: Partial<SyncConfig>;
    details?: { roomKey: string; serverHost?: string; role: DeviceRole; deviceName?: string; mode?: SyncConnectionMode };
  } {
    if (!qrData || typeof qrData !== "string") {
      return { success: false, message: "Contenido del código QR vacío o inválido." };
    }

    const trimmed = qrData.trim();
    let roomKey = "";
    let role: DeviceRole = "secondary";
    let serverHost: string | undefined = undefined;
    let deviceName: string | undefined = undefined;
    let connectionMode: SyncConnectionMode = "cloud"; // Default to cloud for universal cross-device pairing
    let modeExplicit = false;

    try {
      // 1. Try URL parsing
      if (
        trimmed.includes("?") ||
        trimmed.startsWith("http://") ||
        trimmed.startsWith("https://") ||
        trimmed.includes("syncRoom=") ||
        trimmed.includes("roomKey=") ||
        trimmed.includes("room=")
      ) {
        let queryString = "";
        if (trimmed.includes("?")) {
          queryString = trimmed.substring(trimmed.indexOf("?"));
        } else if (trimmed.includes("&") || trimmed.includes("=")) {
          queryString = `?${trimmed}`;
        }
        const params = new URLSearchParams(queryString);
        const parsedRoom = params.get("syncRoom") || params.get("roomKey") || params.get("room");
        if (parsedRoom) roomKey = parsedRoom;
        const parsedRole = normalizeRole(params.get("syncRole") || params.get("role"));
        if (parsedRole) role = parsedRole;
        const parsedHost = params.get("syncHost") || params.get("serverHost") || params.get("host");
        if (parsedHost) serverHost = parsedHost;
        const parsedName = params.get("syncName") || params.get("deviceName");
        if (parsedName) deviceName = parsedName;
        const parsedMode = normalizeMode(params.get("syncMode") || params.get("mode"));
        if (parsedMode) {
          connectionMode = parsedMode;
          modeExplicit = true;
        } else if (serverHost && isLanHost(serverHost)) {
          connectionMode = "local";
          modeExplicit = true;
        }
      }

      // 2. Try JSON parsing
      if (!roomKey && trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed.roomKey || parsed.room || parsed.syncRoom) {
            roomKey = String(parsed.roomKey || parsed.room || parsed.syncRoom);
            const r = normalizeRole(parsed.role || parsed.syncRole);
            if (r) role = r;
            if (parsed.serverHost || parsed.syncHost || parsed.host) {
              serverHost = String(parsed.serverHost || parsed.syncHost || parsed.host);
            }
            if (parsed.deviceName || parsed.name) deviceName = parsed.deviceName || parsed.name;
            const m = normalizeMode(parsed.connectionMode || parsed.mode || parsed.syncMode);
            if (m) {
              connectionMode = m;
              modeExplicit = true;
            } else if (serverHost && isLanHost(serverHost)) {
              connectionMode = "local";
              modeExplicit = true;
            }
          }
        } catch {
          // not json
        }
      }

      // 3. Fallback: Check if it's a plain room key like "CM-1234"
      if (!roomKey) {
        // "CM-1234@192.168.1.10" or "CM-1234 192.168.1.10[:8787]" -> local Wi-Fi pairing
        const pinWithIp = trimmed.match(/^([a-zA-Z0-9_-]{3,16})\s*[@\s]\s*(\d{1,3}(?:\.\d{1,3}){3}(?::\d{2,5})?)$/);
        if (pinWithIp) {
          roomKey = pinWithIp[1];
          serverHost = pinWithIp[2].includes(":") ? pinWithIp[2] : `${pinWithIp[2]}:8787`;
          connectionMode = "local";
          modeExplicit = true;
        }
      }

      if (!roomKey) {
        if (/^CM-\d{3,6}$/i.test(trimmed)) {
          roomKey = trimmed.toUpperCase();
        } else if (trimmed.toLowerCase().includes("roomkey=")) {
          const match = trimmed.match(/roomkey=([a-zA-Z0-9_-]+)/i);
          if (match) roomKey = match[1];
        } else if (/^[a-zA-Z0-9_-]{3,16}$/.test(trimmed)) {
          roomKey = trimmed.toUpperCase();
        }
      }

      if (!roomKey) {
        return {
          success: false,
          message: "El código escaneado no contiene una clave de sala de CajaMaster reconocida.",
        };
      }

      roomKey = roomKey.toUpperCase().trim();

      // A bare PIN does not say which network to use: keep this device's current
      // mode (and its saved Caja Central IP) instead of silently switching to cloud.
      if (!modeExplicit && !serverHost) {
        connectionMode = this.config.connectionMode;
        if (connectionMode === "local") serverHost = this.config.serverHost;
      }

      // Local Wi-Fi pairing needs the real LAN IP of the Caja Central.
      if (connectionMode === "local") {
        const hostOnly = (serverHost || "").replace(/^\w+:\/\//, "").split(/[:/]/)[0].toLowerCase();
        if (!hostOnly || hostOnly === "localhost" || hostOnly === "127.0.0.1" || hostOnly === "0.0.0.0") {
          return {
            success: false,
            message:
              "Falta la IP de la Caja Central para el modo Wi-Fi local. Conecta la Caja Central a la red Wi-Fi (o activa su hotspot) y regenera el QR, o escribe el PIN con la IP así: CM-1234@192.168.1.10",
          };
        }
      }

      // Determine default name for secondary
      if (!deviceName) {
        if (role === "secondary" && (this.config.deviceName === "Caja Central" || !this.config.deviceName)) {
          deviceName = `Terminal ${Math.floor(1 + Math.random() * 9)}`;
        } else {
          deviceName = this.config.deviceName;
        }
      }

      const update: Partial<SyncConfig> = {
        enabled: true,
        roomKey,
        role,
        // Clear a stale host from a previous local pairing when joining via cloud
        ...(connectionMode === "cloud" && !serverHost ? { serverHost: undefined } : {}),
        deviceName,
        connectionMode,
      };
      if (serverHost) {
        update.serverHost = serverHost;
      }

      this.saveConfig(update);
      this.emitToast(`¡Vinculado con éxito a la sala ${roomKey}!`, "success");

      return {
        success: true,
        message: `¡Vinculado con éxito a la sala ${roomKey}!`,
        config: update,
        details: {
          roomKey,
          serverHost,
          role,
          deviceName,
          mode: connectionMode,
        },
      };
    } catch (e: any) {
      console.error("[SYNC] Error in pairFromQrCode:", e);
      return {
        success: false,
        message: "Error al procesar el código: " + (e?.message || "formato no reconocido"),
      };
    }
  }
}

export const syncService = new MultiDeviceSyncService();
