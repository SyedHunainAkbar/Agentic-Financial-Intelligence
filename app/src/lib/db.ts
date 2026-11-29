import "server-only";
import { Pool, type QueryResultRow } from "pg";

// Two pools, two database roles. The app role can read and submit requests or
// reviews; the MCP role can only read. Connection strings never reach the browser.
const g = globalThis as unknown as { __afiPools?: Record<string, Pool> };
g.__afiPools ??= {};

function pool(kind: "app" | "mcp"): Pool {
  const url = kind === "app" ? process.env.AFI_APP_DATABASE_URL : process.env.AFI_MCP_DATABASE_URL ?? process.env.AFI_APP_DATABASE_URL;
  if (!url) throw new DbNotConfigured();
  if (!g.__afiPools![kind]) {
    const local = /localhost|127\.0\.0\.1|\/tmp/.test(url);
    g.__afiPools![kind] = new Pool({
      connectionString: url,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 8_000,
      ssl: local ? undefined : { rejectUnauthorized: false }
    });
  }
  return g.__afiPools![kind];
}

export class DbNotConfigured extends Error {
  constructor() { super("Database connection is not configured (set AFI_APP_DATABASE_URL)."); }
}

// A connection timeout or reset is usually transient (serverless cold start,
// pooler recycling a socket). Retry once after a short backoff before failing.
function isTransient(e: unknown): boolean {
  const err = e as { code?: string; message?: string };
  const code = err?.code ?? "";
  if (["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "EPIPE", "57P01", "08006", "08003", "08000", "XX000"].includes(code)) return true;
  return /timeout|connection terminated|reset by peer|server closed the connection/i.test(err?.message ?? "");
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function q<T extends QueryResultRow = QueryResultRow>(sql: string, params: unknown[] = [], kind: "app" | "mcp" = "app"): Promise<T[]> {
  try {
    const r = await pool(kind).query<T>(sql, params);
    return r.rows;
  } catch (e) {
    if (!isTransient(e)) throw e;
    await sleep(300);
    const r = await pool(kind).query<T>(sql, params);
    return r.rows;
  }
}

export const PRIMARY_EXPERIMENT = process.env.AFI_PRIMARY_EXPERIMENT ?? "EXP_20261123_1529_4f073c";
