import fs from "node:fs/promises";
import path from "node:path";
import { SCHEMA_STATEMENTS } from "./schema";

type Row = Record<string, any>;
type QueryResult = { rows: Row[]; rowCount: number };
type Driver = { query: (sql: string, params?: unknown[]) => Promise<QueryResult> };

const connectionString = (process.env.DATABASE_URL || "").trim();

declare global {
  // eslint-disable-next-line no-var
  var __alFaisalDriver: Driver | null | undefined;
  // eslint-disable-next-line no-var
  var __alFaisalReady: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __alFaisalMigrated: Promise<void> | undefined;
}

async function createDriver(): Promise<Driver> {
  if (connectionString) {
    const { Pool } = await import("pg");
    const pool = new Pool({
      connectionString,
      max: 3,
      ssl: /localhost|127\.0\.0\.1/.test(connectionString)
        ? undefined
        : { rejectUnauthorized: false },
    });
    return {
      query: async (sql: string, params: unknown[] = []) => {
        const res = await pool.query(sql, params as any[]);
        return { rows: res.rows as Row[], rowCount: res.rowCount ?? 0 };
      },
    };
  }

  // No DATABASE_URL: local Postgres in WebAssembly (PGlite), data in ./.data/pg.
  const { PGlite } = await import("@electric-sql/pglite");
  const dir = process.env.PGLITE_DIR || path.join(process.cwd(), ".data", "pg");
  await fs.mkdir(dir, { recursive: true });
  const pg = await PGlite.create(dir);
  return {
    query: async (sql: string, params: unknown[] = []) => {
      const res: any = await pg.query(sql, params as any[]);
      return {
        rows: (res.rows || []) as Row[],
        rowCount: typeof res.affectedRows === "number" ? res.affectedRows : (res.rows || []).length,
      };
    },
  };
}

async function getDriver(): Promise<Driver> {
  if (!globalThis.__alFaisalDriver) {
    globalThis.__alFaisalDriver = await createDriver();
  }
  return globalThis.__alFaisalDriver as Driver;
}

export async function ensureSchema(): Promise<void> {
  if (!globalThis.__alFaisalReady) {
    globalThis.__alFaisalReady = (async () => {
      const driver = await getDriver();
      for (const statement of SCHEMA_STATEMENTS) {
        await driver.query(statement);
      }
    })().catch((err) => {
      globalThis.__alFaisalReady = undefined;
      throw err;
    });
  }
  return globalThis.__alFaisalReady;
}

/**
 * The one-time backfill, after the schema. Kept separate from ensureSchema so
 * queries made *by* the backfill (which go through q) never wait on it.
 */
export async function ensureMigrated(): Promise<void> {
  await ensureSchema();
  if (!globalThis.__alFaisalMigrated) {
    globalThis.__alFaisalMigrated = (async () => {
      const { migrate } = await import("./migrate");
      await migrate();
    })().catch((err) => {
      globalThis.__alFaisalMigrated = undefined;
      throw err;
    });
  }
  return globalThis.__alFaisalMigrated;
}

export async function q<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  await ensureSchema();
  const driver = await getDriver();
  const res = await driver.query(sql, params);
  return res.rows as T[];
}

export async function one<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows.length ? rows[0] : null;
}

export function dbMode(): "postgres" | "pglite" {
  return connectionString ? "postgres" : "pglite";
}
