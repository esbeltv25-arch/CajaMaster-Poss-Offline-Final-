/**
 * Users (sellers / administrators) and work shifts.
 *
 * - Optional: while no user exists the app works as before (no PIN screen).
 * - Each user has a 4–6 digit PIN, stored only as a salted SHA-256 hash.
 * - The active shift (who is working now) signs sales, stock movements and
 *   the Z closing. Closing the Z ends the shift and asks for the next user.
 * - Stored per device (localStorage); not shared through multi-device sync.
 */
import { useSyncExternalStore } from "react";
import { sha256 } from "@noble/hashes/sha256";
import { logAudit } from "./auditLog";

export type UserRole = "admin" | "seller";

export interface AppUser {
  id: string;
  name: string;
  role: UserRole;
  pinHash: string;
  salt: string;
  createdAt: number;
}

export interface ShiftSession {
  userId: string;
  userName: string;
  role: UserRole;
  startedAt: number;
}

const USERS_KEY = "cajamaster_users_v1";
const SESSION_KEY = "cajamaster_session_v1";
const LOCK_SETTINGS_KEY = "cajamaster_lock_settings_v1";
const LOCKED_KEY = "cajamaster_locked_v1";
const ACTIVITY_KEY = "cajamaster_last_activity_v1";

/**
 * Screen lock (extra security). The shift stays open while locked: only the
 * seller on shift (or an administrator) can unlock it with their PIN.
 * - lockOnOpen: ask for the PIN when the app is opened, or when it comes back
 *   after more than BACKGROUND_GRACE_MS in the background.
 * - autoLockMinutes: lock after that many minutes without touching the screen (0 = off).
 */
export interface LockSettings {
  lockOnOpen: boolean;
  autoLockMinutes: number;
}
export const AUTO_LOCK_MAX_MINUTES = 240;
const BACKGROUND_GRACE_MS = 30_000;

export const ROLE_LABELS: Record<UserRole, string> = { admin: "Administrador", seller: "Vendedor" };

const listeners = new Set<() => void>();
let snapshot: { users: AppUser[]; session: ShiftSession | null; locked: boolean; lock: LockSettings } = initialSnapshot();

function initialSnapshot() {
  const users = readUsers();
  const session = readSession();
  const lock = readLockSettings();
  let locked = false;
  if (session && users.length > 0) {
    // Stays locked if the app was closed while locked
    locked = localStorage.getItem(LOCKED_KEY) === "1";
    // Opening the app
    if (lock.lockOnOpen) locked = true;
    // Closing and reopening the app does not skip the inactivity timer
    const last = Number(localStorage.getItem(ACTIVITY_KEY) || 0);
    if (lock.autoLockMinutes > 0 && last > 0 && Date.now() - last >= lock.autoLockMinutes * 60_000) locked = true;
  }
  return { users, session, locked, lock };
}

function readLockSettings(): LockSettings {
  try {
    const v = JSON.parse(localStorage.getItem(LOCK_SETTINGS_KEY) || "{}");
    return {
      lockOnOpen: v.lockOnOpen === true,
      autoLockMinutes: clampMinutes(Number(v.autoLockMinutes) || 0),
    };
  } catch {
    return { lockOnOpen: false, autoLockMinutes: 0 };
  }
}

function clampMinutes(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(AUTO_LOCK_MAX_MINUTES, Math.max(1, Math.round(n)));
}

function readUsers(): AppUser[] {
  try {
    const v = JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function readSession(): ShiftSession | null {
  try {
    const v = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    return v && v.userId ? v : null;
  } catch {
    return null;
  }
}

function commit(
  users: AppUser[],
  session: ShiftSession | null,
  locked: boolean = snapshot.locked,
  lock: LockSettings = snapshot.lock
) {
  // Without an open shift there is nothing to lock
  if (!session || users.length === 0) locked = false;
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
    if (locked) localStorage.setItem(LOCKED_KEY, "1");
    else localStorage.removeItem(LOCKED_KEY);
    localStorage.setItem(LOCK_SETTINGS_KEY, JSON.stringify(lock));
  } catch {}
  snapshot = { users, session, locked, lock };
  listeners.forEach((l) => l());
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hashPin(pin: string, salt: string): string {
  return toHex(sha256(new TextEncoder().encode(`cajamaster-pin|${salt}|${pin}`)));
}

export function isValidPin(pin: string): boolean {
  return /^\d{4,6}$/.test(pin);
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------
export function getUsers(): AppUser[] {
  return snapshot.users;
}

export function usersEnabled(): boolean {
  return snapshot.users.length > 0;
}

export function getSession(): ShiftSession | null {
  // A session whose user was deleted is not valid
  const s = snapshot.session;
  if (s && !snapshot.users.some((u) => u.id === s.userId)) return null;
  return s;
}

/** Name to sign actions with: the active user, or the given fallback. */
export function currentUserName(fallback: string): string {
  return getSession()?.userName || fallback;
}

export function isAdminSession(): boolean {
  // Without users everyone acts as administrator (previous behaviour)
  if (!usersEnabled()) return true;
  return getSession()?.role === "admin";
}

/**
 * A seller is on shift: the app hides the owner areas (Ajustes, IPVE, reports, backups,
 * sync settings) and the Stock screen becomes read-only (no prices, costs or edits).
 */
export function isSellerSession(): boolean {
  return usersEnabled() && getSession()?.role === "seller";
}

/** Tabs a seller cannot open. */
export const SELLER_BLOCKED_TABS = ["reportes", "ajustes"] as const;

/** React hook: true while a seller (not an administrator) is on shift. */
export function useIsSeller(): boolean {
  const snap = useUserSession();
  if (snap.users.length === 0 || !snap.session) return false;
  return snap.users.some((u) => u.id === snap.session!.userId) && snap.session.role === "seller";
}

// ---------------------------------------------------------------------------
// Wrong-PIN protection: after MAX_FREE_ATTEMPTS wrong PINs in a row the keypad
// waits (30 s, then doubling up to 15 min). Kept in localStorage so closing the
// app does not reset it. A correct PIN resets the counter.
// ---------------------------------------------------------------------------
const PIN_GUARD_KEY = "cajamaster_pin_guard_v1";
export const MAX_FREE_ATTEMPTS = 5;
const BASE_WAIT_MS = 30_000;
const MAX_WAIT_MS = 15 * 60_000;

interface PinGuard {
  fails: number;
  until: number;
}

function readGuard(): PinGuard {
  try {
    const v = JSON.parse(localStorage.getItem(PIN_GUARD_KEY) || "{}");
    return { fails: Number(v.fails) || 0, until: Number(v.until) || 0 };
  } catch {
    return { fails: 0, until: 0 };
  }
}

function writeGuard(g: PinGuard) {
  try {
    if (g.fails <= 0) localStorage.removeItem(PIN_GUARD_KEY);
    else localStorage.setItem(PIN_GUARD_KEY, JSON.stringify(g));
  } catch {}
}

/** Milliseconds left before another PIN can be tried (0 = can try now). */
export function pinWaitMs(now = Date.now()): number {
  return Math.max(0, readGuard().until - now);
}

function registerPinFailure(now = Date.now(), triedFor = ""): string {
  const g = readGuard();
  const fails = g.fails + 1;
  let until = 0;
  if (fails >= MAX_FREE_ATTEMPTS) {
    const step = fails - MAX_FREE_ATTEMPTS; // 0, 1, 2…
    until = now + Math.min(MAX_WAIT_MS, BASE_WAIT_MS * 2 ** step);
  }
  writeGuard({ fails, until });
  if (until) {
    logAudit(
      "pin_bloqueado",
      `${fails} PIN incorrectos seguidos${triedFor ? ` (${triedFor})` : ""} · espera de ${formatWait(until - now)}`,
      "Sin identificar"
    );
  }
  if (until) return `Demasiados intentos. Espera ${formatWait(until - now)} y vuelve a probar.`;
  const left = MAX_FREE_ATTEMPTS - fails;
  if (left > 2) return "";
  return left === 1 ? " Te queda 1 intento antes de una espera." : ` Te quedan ${left} intentos antes de una espera.`;
}

function resetPinFailures() {
  writeGuard({ fails: 0, until: 0 });
}

export function formatWait(ms: number): string {
  const s = Math.ceil(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
}

function waitError(): string | null {
  const w = pinWaitMs();
  return w > 0 ? `Demasiados intentos. Espera ${formatWait(w)} y vuelve a probar.` : null;
}

/** React hook: re-renders when users or the active shift change. */
export function useUserSession() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot
  );
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------
export function createUser(input: { name: string; role: UserRole; pin: string }): { ok: boolean; error?: string; user?: AppUser } {
  const name = input.name.trim();
  if (name.length < 2) return { ok: false, error: "Escribe el nombre (mínimo 2 letras)." };
  if (!isValidPin(input.pin)) return { ok: false, error: "El PIN debe tener entre 4 y 6 números." };
  const users = getUsers();
  if (users.some((u) => u.name.toLowerCase() === name.toLowerCase())) {
    return { ok: false, error: "Ya existe un usuario con ese nombre." };
  }
  // The first user is always an administrator, so nobody gets locked out
  const role: UserRole = users.length === 0 ? "admin" : input.role;
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes);
  const user: AppUser = {
    id: "usr_" + Date.now().toString(36) + "_" + toHex(saltBytes.slice(0, 3)),
    name,
    role,
    salt,
    pinHash: hashPin(input.pin, salt),
    createdAt: Date.now(),
  };
  const next = [...users, user];
  logAudit("usuario_creado", `${name} · ${ROLE_LABELS[role]}`, getSession()?.userName || name);
  // Creating the first user starts their shift right away
  commit(next, users.length === 0 ? sessionFor(user) : snapshot.session);
  return { ok: true, user };
}

export function deleteUser(id: string): { ok: boolean; error?: string } {
  const users = getUsers();
  const target = users.find((u) => u.id === id);
  if (!target) return { ok: false, error: "Usuario no encontrado." };
  const admins = users.filter((u) => u.role === "admin");
  if (target.role === "admin" && admins.length === 1 && users.length > 1) {
    return { ok: false, error: "No puedes borrar el único administrador mientras existan otros usuarios." };
  }
  const next = users.filter((u) => u.id !== id);
  logAudit("usuario_eliminado", `${target.name} · ${ROLE_LABELS[target.role]}`, getSession()?.userName || "—");
  const session = snapshot.session?.userId === id ? null : snapshot.session;
  commit(next, session);
  return { ok: true };
}

export function changePin(id: string, pin: string): { ok: boolean; error?: string } {
  if (!isValidPin(pin)) return { ok: false, error: "El PIN debe tener entre 4 y 6 números." };
  const next = getUsers().map((u) => (u.id === id ? { ...u, pinHash: hashPin(pin, u.salt) } : u));
  const who = getUsers().find((u) => u.id === id);
  if (who) logAudit("pin_cambiado", `PIN de ${who.name}`, getSession()?.userName || "—");
  commit(next, snapshot.session);
  return { ok: true };
}

export function verifyPin(user: AppUser, pin: string): boolean {
  return hashPin(pin, user.salt) === user.pinHash;
}

function sessionFor(user: AppUser): ShiftSession {
  return { userId: user.id, userName: user.name, role: user.role, startedAt: Date.now() };
}

/** Starts the shift of `userId` if the PIN is correct. */
export function startShift(userId: string, pin: string): { ok: boolean; error?: string } {
  const user = getUsers().find((u) => u.id === userId);
  if (!user) return { ok: false, error: "Usuario no encontrado." };
  const blocked = waitError();
  if (blocked) return { ok: false, error: blocked };
  if (!verifyPin(user, pin)) {
    const extra = registerPinFailure(Date.now(), `al entrar como ${user.name}`);
    return { ok: false, error: extra.startsWith("Demasiados") ? extra : "PIN incorrecto." + extra };
  }
  resetPinFailures();
  commit(getUsers(), sessionFor(user), false);
  markActivity(true);
  return { ok: true };
}

/** Ends the active shift (the PIN screen appears again). */
export function endShift() {
  commit(getUsers(), null, false);
}

// ---------------------------------------------------------------------------
// Screen lock
// ---------------------------------------------------------------------------
export function getLockSettings(): LockSettings {
  return snapshot.lock;
}

export function saveLockSettings(next: Partial<LockSettings>): LockSettings {
  const lock: LockSettings = {
    lockOnOpen: next.lockOnOpen ?? snapshot.lock.lockOnOpen,
    autoLockMinutes: clampMinutes(next.autoLockMinutes ?? snapshot.lock.autoLockMinutes),
  };
  commit(snapshot.users, snapshot.session, snapshot.locked, lock);
  markActivity(true);
  return lock;
}

export function isLocked(): boolean {
  return snapshot.locked && Boolean(getSession());
}

/** Locks the screen keeping the shift open (manual "Bloquear" button or timers). */
export function lockNow() {
  if (!getSession()) return;
  commit(snapshot.users, snapshot.session, true);
}

/** Unlocks with the PIN of the user on shift or of any administrator. */
export function unlockShift(pin: string): { ok: boolean; error?: string } {
  const session = getSession();
  if (!session) return { ok: true };
  const blocked = waitError();
  if (blocked) return { ok: false, error: blocked };
  const allowed = getUsers().filter((u) => u.id === session.userId || u.role === "admin");
  if (!allowed.some((u) => verifyPin(u, pin))) {
    const extra = registerPinFailure(Date.now(), `al desbloquear el turno de ${session.userName}`);
    return {
      ok: false,
      error: extra.startsWith("Demasiados")
        ? extra
        : `PIN incorrecto. Usa el PIN de ${session.userName} o de un administrador.` + extra,
    };
  }
  resetPinFailures();
  commit(snapshot.users, snapshot.session, false);
  markActivity(true);
  return { ok: true };
}

let lastActivity = 0;
let lastActivitySaved = 0;
/** Until when leaving the app is expected (camera, file picker) and must not lock it. */
let outsideAllowedUntil = 0;

/**
 * Call right before opening another app on purpose (system camera, photo picker):
 * coming back within `maxMinutes` does not lock the screen and counts as activity.
 */
export function allowLeavingApp(maxMinutes = 10) {
  outsideAllowedUntil = Date.now() + maxMinutes * 60_000;
  markActivity(true);
}

/** The camera / picker came back: normal locking rules apply again. */
export function leftAppDone() {
  outsideAllowedUntil = 0;
  markActivity(true);
}

function saveActivity() {
  lastActivitySaved = Date.now();
  try {
    localStorage.setItem(ACTIVITY_KEY, String(lastActivity));
  } catch {}
}

/** Records a touch on the screen (the inactivity timer starts again). */
function markActivity(force = false) {
  lastActivity = Date.now();
  // Persist at most every 10 s (touch events are frequent)
  if (force || lastActivity - lastActivitySaved > 10_000) saveActivity();
}

/**
 * Starts watching screen activity for the automatic lock. Call once (App).
 * Returns a cleanup function.
 */
export function startLockWatcher(): () => void {
  // Keep counting from the last real touch: closing and reopening the app does not reset the timer
  if (!lastActivity) {
    const stored = Number(localStorage.getItem(ACTIVITY_KEY) || 0);
    if (stored > 0 && stored <= Date.now()) lastActivity = stored;
    else markActivity(true);
  }
  let hiddenAt = 0;
  const onActivity = () => {
    // Touching the app again ends a camera / picker exception that never reported back (cancelled)
    outsideAllowedUntil = 0;
    if (!snapshot.locked) markActivity();
  };
  const check = () => {
    if (snapshot.locked || !getSession() || Date.now() < outsideAllowedUntil) return;
    const mins = snapshot.lock.autoLockMinutes;
    if (mins > 0 && Date.now() - lastActivity >= mins * 60_000) lockNow();
  };
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      hiddenAt = Date.now();
      saveActivity();
      return;
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (Date.now() < outsideAllowedUntil) {
      // Back from the camera or the photo picker opened by the app itself (one time only)
      outsideAllowedUntil = 0;
      markActivity(true);
      return;
    }
    if (snapshot.lock.lockOnOpen && away >= BACKGROUND_GRACE_MS) lockNow();
    else check();
  };
  const events = ["pointerdown", "keydown", "touchstart", "wheel"] as const;
  events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
  document.addEventListener("visibilitychange", onVisibility);
  const timer = window.setInterval(check, 15_000);
  return () => {
    events.forEach((e) => window.removeEventListener(e, onActivity));
    document.removeEventListener("visibilitychange", onVisibility);
    window.clearInterval(timer);
  };
}
