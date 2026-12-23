/**
 * Where the business data lives on the phone.
 *
 * Up to 1.6.3 everything (products with their photos, sales, closings…) was one JSON text in
 * localStorage, which holds only about 5 MB. Now it is kept in IndexedDB, the phone's internal
 * database for apps, which has no practical limit (it can use a good part of the free space):
 *
 *   store "kv"     → key "state": the whole state WITHOUT product photos (plain object)
 *   store "images" → key = product id, value = the photo (data URL)
 *
 * Photos are stored apart so that a change in a sale does not rewrite every photo again:
 * only photos that are new or changed are written.
 *
 * Start-up: `hydrateStateStorage()` runs BEFORE the app modules load (see main.tsx) and leaves
 * the data in memory, so the store can still read it synchronously (`readStoredState`).
 *
 * Safety rules:
 * - First start with this version: the localStorage data is copied to IndexedDB, read back and
 *   checked; only then is the old copy removed (that frees the 5 MB).
 * - If localStorage holds data at start-up it is newer than IndexedDB (an older app version,
 *   or a start where IndexedDB failed, wrote it): it wins and is migrated again, keeping the
 *   photos already in IndexedDB.
 * - If IndexedDB cannot be opened, the app keeps working with localStorage as before.
 */
export const LEGACY_STATE_KEY = "cajamaster_state_v3";
const DB_NAME = "cajamaster";
const DB_VERSION = 1;
const KV = "kv";
const IMAGES = "images";
const STATE_ID = "state";
const OPEN_TIMEOUT_MS = 4000;

export type StorageBackend = "indexeddb" | "localStorage";

let db: IDBDatabase | null = null;
let backend: StorageBackend = "localStorage";
let cached: any = null; // state read at start-up (with photos), consumed by the store
/** Photos as they are in IndexedDB right now (product id → data URL), to write only changes */
const storedImages = new Map<string, string>();
let migratedFromLocal = false;

export function getStorageBackend(): StorageBackend {
  return backend;
}
export function wasMigratedThisStart(): boolean {
  return migratedFromLocal;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("transaction aborted"));
  });
}

/** Right after an update the WebView restarts while the old page may still be writing: try a few times. */
async function openDbWithRetry(tries = 3): Promise<IDBDatabase> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await openDb();
    } catch (e) {
      last = e;
      if (typeof indexedDB === "undefined") break;
      await new Promise((r) => setTimeout(r, 700 * (i + 1)));
    }
  }
  throw last;
}

// ---------------------------------------------------------------------------
// Start-up log: what happened at each start (kept in localStorage, last 15), for the diagnostics
// ---------------------------------------------------------------------------
export const STORAGE_LOG_KEY = "cajamaster_storage_log";
export type StorageLogEntry = { at: number; backend: StorageBackend; event: string; sales?: number; closings?: number };
function logStart(entry: StorageLogEntry) {
  try {
    const prev = JSON.parse(localStorage.getItem(STORAGE_LOG_KEY) || "[]");
    const list = Array.isArray(prev) ? prev : [];
    localStorage.setItem(STORAGE_LOG_KEY, JSON.stringify([entry, ...list].slice(0, 15)));
  } catch {
    /* ignore */
  }
}
export function readStorageLog(): StorageLogEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_LOG_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const ASIDE_PREFIX = "aside_";
const MAX_ASIDE = 5;
/** Keeps a full copy of the data apart (never shown as current data); only the newest 5 stay. */
async function keepAside(d: IDBDatabase, data: any, reason: string): Promise<void> {
  const tx = d.transaction([KV], "readwrite");
  const store = tx.objectStore(KV);
  store.put({ ...data, _keptAsideAt: Date.now(), _asideReason: reason }, `${ASIDE_PREFIX}${Date.now()}`);
  const keys = (await req(store.getAllKeys())).map(String).filter((k) => k.startsWith(ASIDE_PREFIX)).sort();
  keys.slice(0, Math.max(0, keys.length - MAX_ASIDE)).forEach((k) => store.delete(k));
  await done(tx);
}

export type AsideCopy = { key: string; at: number; reason: string; sales: number; closings: number; products: number };
/** Copies kept apart automatically (a start that found two different copies of the data). */
export async function listAsideCopies(): Promise<AsideCopy[]> {
  if (!db) return [];
  const tx = db.transaction([KV], "readonly");
  const store = tx.objectStore(KV);
  const keys = (await req(store.getAllKeys())).map(String).filter((k) => k.startsWith(ASIDE_PREFIX));
  const out: AsideCopy[] = [];
  for (const key of keys) {
    const v: any = await req(store.get(key));
    if (!v || typeof v !== "object") continue;
    out.push({
      key,
      at: Number(v._keptAsideAt) || Number(key.slice(ASIDE_PREFIX.length)) || 0,
      reason: String(v._asideReason || "Copia antigua guardada aparte"),
      sales: count(v, "sales"),
      closings: count(v, "closings"),
      products: count(v, "products"),
    });
  }
  return out.sort((a, b) => b.at - a.at);
}
/** The data of one copy kept apart, without its internal marks. */
export async function readAsideCopy(key: string): Promise<any | null> {
  if (!db || !key.startsWith(ASIDE_PREFIX)) return null;
  const v: any = await req(db.transaction([KV], "readonly").objectStore(KV).get(key));
  if (!v || typeof v !== "object") return null;
  const { _keptAsideAt, _asideReason, _savedAt, ...rest } = v;
  return rest;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB no disponible"));
    const timer = setTimeout(() => reject(new Error("IndexedDB no responde")), OPEN_TIMEOUT_MS);
    let r: IDBOpenDBRequest;
    try {
      r = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      clearTimeout(timer);
      return reject(e);
    }
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(KV)) d.createObjectStore(KV);
      if (!d.objectStoreNames.contains(IMAGES)) d.createObjectStore(IMAGES);
    };
    r.onsuccess = () => {
      clearTimeout(timer);
      const d = r.result;
      // Another tab upgrading the database: let it, this one will reload
      d.onversionchange = () => d.close();
      resolve(d);
    };
    r.onerror = () => {
      clearTimeout(timer);
      reject(r.error);
    };
    r.onblocked = () => {
      clearTimeout(timer);
      reject(new Error("IndexedDB bloqueado"));
    };
  });
}

const EXP_PREFIX = "exp:";
const isPhoto = (v: unknown): v is string => typeof v === "string" && v.startsWith("data:");

/** Splits the state: the state without photos, and the photos by product id. */
function split(state: any): { lean: any; images: Map<string, string> } {
  const images = new Map<string, string>();
  const products = Array.isArray(state?.products)
    ? state.products.map((p: any) => {
        if (p && p.id && isPhoto(p.image)) {
          images.set(String(p.id), p.image);
          const { image: _img, ...rest } = p;
          return { ...rest, image: undefined, _hasImage: true };
        }
        return p;
      })
    : state?.products;
  // Expense receipt photos (since 1.6.19): same store, key "exp:<expense id>"
  const expenses = Array.isArray(state?.expenses)
    ? state.expenses.map((e: any) => {
        if (e && e.id && isPhoto(e.receiptImage)) {
          images.set(EXP_PREFIX + String(e.id), e.receiptImage);
          const { receiptImage: _r, ...rest } = e;
          return { ...rest, _hasReceiptImage: true };
        }
        return e;
      })
    : state?.expenses;
  return { lean: { ...state, products, expenses }, images };
}

function join(lean: any, images: Map<string, string>): any {
  if (!lean) return lean;
  const out = { ...lean };
  if (Array.isArray(lean.products)) {
    out.products = lean.products.map((p: any) => {
      if (!p || !p._hasImage) return p;
      const { _hasImage, ...rest } = p;
      const img = images.get(String(p.id));
      return img ? { ...rest, image: img } : rest;
    });
  }
  if (Array.isArray(lean.expenses)) {
    out.expenses = lean.expenses.map((e: any) => {
      if (!e || !e._hasReceiptImage) return e;
      const { _hasReceiptImage, ...rest } = e;
      const img = images.get(EXP_PREFIX + String(e.id));
      return img ? { ...rest, receiptImage: img } : rest;
    });
  }
  return out;
}

async function readAll(d: IDBDatabase): Promise<{ lean: any; images: Map<string, string> }> {
  const tx = d.transaction([KV, IMAGES], "readonly");
  const lean = await req(tx.objectStore(KV).get(STATE_ID));
  const images = new Map<string, string>();
  const store = tx.objectStore(IMAGES);
  const [keys, values] = await Promise.all([req(store.getAllKeys()), req(store.getAll())]);
  keys.forEach((k, i) => {
    if (isPhoto(values[i])) images.set(String(k), values[i] as string);
  });
  return { lean, images };
}

/**
 * Writes the state. Photos: only the new/changed ones are written and the ones of deleted
 * products are removed. Everything in ONE transaction: either all is saved or nothing.
 */
async function writeAll(d: IDBDatabase, state: any): Promise<void> {
  const { lean, images } = split(state);
  lean._savedAt = Date.now();
  const tx = d.transaction([KV, IMAGES], "readwrite");
  const imgStore = tx.objectStore(IMAGES);
  const written: Array<[string, string]> = [];
  const removed: string[] = [];
  images.forEach((img, id) => {
    if (storedImages.get(id) !== img) {
      imgStore.put(img, id);
      written.push([id, img]);
    }
  });
  storedImages.forEach((_img, id) => {
    if (!images.has(id)) {
      imgStore.delete(id);
      removed.push(id);
    }
  });
  tx.objectStore(KV).put(lean, STATE_ID);
  await done(tx);
  written.forEach(([id, img]) => storedImages.set(id, img));
  removed.forEach((id) => storedImages.delete(id));
}

function readLegacy(): any | null {
  try {
    const raw = localStorage.getItem(LEGACY_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

const count = (s: any, k: string) => (Array.isArray(s?.[k]) ? s[k].length : 0);

/** Loads the saved data into memory. Call once, before the app modules are imported. */
export async function hydrateStateStorage(): Promise<void> {
  const legacy = readLegacy();
  try {
    db = await openDbWithRetry();
    const { lean, images } = await readAll(db);
    images.forEach((v, k) => storedImages.set(k, v));
    const fromDb = lean ? join(lean, images) : null;

    // Which copy is the good one when both exist?
    // - No data in IndexedDB yet: first start of this version → migrate localStorage.
    // - localStorage written by THIS code (fallback start, has _savedAt) and newer → it wins.
    // - localStorage written by an OLDER app version (no _savedAt): it started empty after a
    //   downgrade, so it only wins if it holds at least as many records; otherwise it is kept
    //   aside in IndexedDB (never thrown away) and the IndexedDB data stays.
    const records = (s: any) => count(s, "sales") + count(s, "closings") + count(s, "products") + count(s, "movements");
    // A copy that has fewer closings or sales than IndexedDB never replaces it, however new it is:
    // a start that could not open IndexedDB (e.g. right after an update) may have saved a poorer copy.
    const losesRecords = (a: any, b: any) => count(a, "closings") < count(b, "closings") || count(a, "sales") < count(b, "sales");
    let legacyWins = false;
    if (legacy) {
      if (!lean) legacyWins = true;
      else if (losesRecords(legacy, fromDb)) legacyWins = false;
      else if (typeof legacy._savedAt === "number") legacyWins = legacy._savedAt > (lean._savedAt || 0);
      else legacyWins = records(legacy) >= records(fromDb);
      if (!legacyWins) {
        await keepAside(db, legacy, "Copia de reserva (localStorage) que tenía menos datos").catch(() => {});
        try {
          localStorage.removeItem(LEGACY_STATE_KEY);
        } catch {
          /* ignore */
        }
        console.warn("[Storage] Copia antigua de localStorage guardada aparte; se mantienen los datos de IndexedDB.");
      }
    }

    if (legacy && legacyWins) {
      // Data in localStorage is newer (first start of this version, or written by an older
      // version / a start without IndexedDB). Keep the photos IndexedDB already has.
      // The IndexedDB data is kept apart first, so nothing is ever lost.
      if (fromDb) await keepAside(db, fromDb, "Datos que había antes de usar la copia de reserva").catch(() => {});
      const merged = {
        ...legacy,
        products: Array.isArray(legacy.products)
          ? legacy.products.map((p: any) => (p && !isPhoto(p.image) && images.has(String(p.id)) && p.image === undefined ? { ...p, image: images.get(String(p.id)) } : p))
          : legacy.products,
      };
      await writeAll(db, merged);
      // Read back and check before removing the old copy
      const check = await readAll(db);
      const back = join(check.lean, check.images);
      const ok =
        back &&
        count(back, "products") === count(merged, "products") &&
        count(back, "sales") === count(merged, "sales") &&
        count(back, "closings") === count(merged, "closings") &&
        (back.products || []).filter((p: any) => isPhoto(p?.image)).length ===
          (merged.products || []).filter((p: any) => isPhoto(p?.image)).length;
      if (!ok) throw new Error("La comprobación de la copia en IndexedDB no coincide");
      try {
        localStorage.removeItem(LEGACY_STATE_KEY);
      } catch {
        /* ignore */
      }
      migratedFromLocal = true;
      cached = merged;
      console.info(
        `[Storage] Datos pasados a IndexedDB: ${count(merged, "products")} productos, ${count(merged, "sales")} ventas.`
      );
    } else {
      cached = fromDb;
    }
    backend = "indexeddb";
    logStart({ at: Date.now(), backend, event: legacy ? (legacyWins ? "Copia de reserva usada" : "Copia de reserva apartada") : "Normal", sales: count(cached, "sales"), closings: count(cached, "closings") });
    // Ask the browser not to clear this data when the phone is short of space
    try {
      void navigator.storage?.persist?.();
    } catch {
      /* ignore */
    }
  } catch (err) {
    console.warn("[Storage] IndexedDB no disponible; se usa localStorage:", err);
    db = null;
    backend = "localStorage";
    cached = legacy;
    logStart({ at: Date.now(), backend, event: "No se pudo abrir IndexedDB: " + String((err as any)?.message || err), sales: count(legacy, "sales"), closings: count(legacy, "closings") });
    if (typeof window !== "undefined" && typeof indexedDB !== "undefined") {
      setTimeout(() => {
        try {
          window.alert(
            "⚠️ No se pudieron leer los datos guardados de este teléfono.\n\n" +
              "Cierra CajaMaster del todo (quítala de las apps recientes) y ábrela de nuevo ANTES de vender o cerrar caja."
          );
        } catch {
          /* ignore */
        }
      }, 0);
    }
  }
}

/** The state loaded at start-up (with photos), or null if there is none. */
export function readStoredState(): any | null {
  const s = cached;
  cached = null; // free the memory: the store keeps its own copy
  if (s && typeof s === "object") {
    const { _savedAt, ...rest } = s;
    return rest;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Saving: one write at a time; changes made meanwhile are saved right after.
// ---------------------------------------------------------------------------
let writing = false;
let pending: any = null;
let onError: ((err: unknown) => void) | null = null;

export function onStorageError(fn: (err: unknown) => void) {
  onError = fn;
}

async function drain() {
  if (writing) return;
  writing = true;
  try {
    while (pending) {
      const s = pending;
      pending = null;
      if (db) {
        try {
          await writeAll(db, s);
        } catch (err) {
          console.error("[Storage] Error guardando en IndexedDB:", err);
          onError?.(err);
        }
      }
    }
  } finally {
    writing = false;
  }
}

/** Saves the whole state (photos included). Returns when it is on disk. */
export function saveState(state: any): Promise<void> {
  if (backend === "indexeddb" && db) {
    pending = state;
    return drain();
  }
  try {
    localStorage.setItem(LEGACY_STATE_KEY, JSON.stringify({ ...state, _savedAt: Date.now() }));
  } catch (err) {
    onError?.(err);
  }
  return Promise.resolve();
}

/** Deletes all saved business data (Ajustes → reiniciar datos). */
export async function clearStoredState(): Promise<void> {
  try {
    localStorage.removeItem(LEGACY_STATE_KEY);
  } catch {
    /* ignore */
  }
  if (db) {
    const tx = db.transaction([KV, IMAGES], "readwrite");
    tx.objectStore(KV).delete(STATE_ID);
    tx.objectStore(IMAGES).clear();
    await done(tx).catch(() => {});
    storedImages.clear();
  }
}

/** Approximate space used by the app's data (IndexedDB + localStorage), in bytes. */
export async function storageUsage(): Promise<{ usage: number | null; quota: number | null }> {
  try {
    const est = await navigator.storage?.estimate?.();
    return { usage: est?.usage ?? null, quota: est?.quota ?? null };
  } catch {
    return { usage: null, quota: null };
  }
}

// ---------------------------------------------------------------------------
// Extra values in the "kv" store (e.g. the copy saved just before a restore).
// They are kept as text so they never mix with the state or its photos.
// ---------------------------------------------------------------------------
const EXTRA_PREFIX = "extra:";

/** Saves an extra text value (IndexedDB, or localStorage when IndexedDB is not available). */
export async function putExtra(key: string, value: string | null): Promise<void> {
  if (db) {
    const tx = db.transaction([KV], "readwrite");
    if (value === null) tx.objectStore(KV).delete(EXTRA_PREFIX + key);
    else tx.objectStore(KV).put(value, EXTRA_PREFIX + key);
    await done(tx);
    return;
  }
  if (value === null) localStorage.removeItem("cajamaster_" + EXTRA_PREFIX + key);
  else localStorage.setItem("cajamaster_" + EXTRA_PREFIX + key, value);
}

/** Reads an extra text value, or null. */
export async function getExtra(key: string): Promise<string | null> {
  try {
    if (db) {
      const tx = db.transaction([KV], "readonly");
      const v = await req(tx.objectStore(KV).get(EXTRA_PREFIX + key));
      return typeof v === "string" ? v : null;
    }
    return localStorage.getItem("cajamaster_" + EXTRA_PREFIX + key);
  } catch {
    return null;
  }
}
