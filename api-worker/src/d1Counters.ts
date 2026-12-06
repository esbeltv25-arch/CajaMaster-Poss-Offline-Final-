/**
 * «CajaMaster IA» counters (questions per minute and per month) in Cloudflare D1, the free
 * database of the Workers plan (100 000 writes and 5 million reads a day at no cost).
 * One question = 2 writes. Expired rows are removed now and then.
 */
import type { RelayCounters } from "../../src/relay/aiRelayCore";

/** The part of the D1 binding this file uses (so tests can pass SQLite). */
export interface D1Like {
  prepare(sql: string): { bind(...v: unknown[]): { first<T = any>(): Promise<T | null>; run(): Promise<unknown> } };
  exec(sql: string): Promise<unknown>;
}

export const COUNTERS_SCHEMA = "CREATE TABLE IF NOT EXISTS counters (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL)";

export function d1Counters(db: D1Like, now: () => number = Date.now): RelayCounters {
  let ready: Promise<unknown> | null = null;
  const init = () => (ready ||= db.exec(COUNTERS_SCHEMA).catch((e) => ((ready = null), Promise.reject(e))));
  return {
    async get(key) {
      await init();
      const r = await db.prepare("SELECT n FROM counters WHERE k = ? AND exp > ?").bind(key, now()).first<{ n: number }>();
      return r ? Number(r.n) : 0;
    },
    async incr(key, ttlSeconds) {
      await init();
      const t = now();
      const r = await db
        .prepare(
          `INSERT INTO counters (k, n, exp) VALUES (?1, 1, ?2)
           ON CONFLICT(k) DO UPDATE SET
             n = CASE WHEN exp <= ?3 THEN 1 ELSE n + 1 END,
             exp = CASE WHEN exp <= ?3 THEN ?2 ELSE exp END
           RETURNING n`
        )
        .bind(key, t + ttlSeconds * 1000, t)
        .first<{ n: number }>();
      if (Math.random() < 0.02) await db.prepare("DELETE FROM counters WHERE exp <= ?").bind(t).run().catch(() => undefined);
      return Number(r?.n || 1);
    },
    async decr(key) {
      await init();
      await db.prepare("UPDATE counters SET n = n - 1 WHERE k = ? AND n > 0").bind(key).run();
    },
  };
}
