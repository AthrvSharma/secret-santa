import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import { EMPTY_PREFERENCES } from "./types.ts";

export interface SqliteLikeStatement {
  all(...params: unknown[]): unknown[];
  get(...params: unknown[]): unknown;
  run(...params: unknown[]): { changes: number | bigint };
}

export interface SqliteLikeConn {
  exec(sql: string): void;
  prepare(sql: string): SqliteLikeStatement;
}

export type DbEngine = "postgresql" | "sqlite";

export interface DbQueryRunner {
  readonly engine: DbEngine;
  query<T extends object = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T[]>;
  queryOne<T extends object = Record<string, unknown>>(
    sql: string,
    params?: unknown[]
  ): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
  /**
   * Locks a group row inside an active transaction on PostgreSQL (`FOR UPDATE`).
   * On SQLite the surrounding `BEGIN IMMEDIATE` transaction already holds the write lock.
   */
  forUpdateSuffix(): string;
}

export interface DbHandle extends DbQueryRunner {
  transaction<T>(fn: (tx: DbQueryRunner) => Promise<T>): Promise<T>;
  ping(): Promise<{ ok: boolean; engine: DbEngine; latencyMs: number }>;
}

const DATA_DIR = path.join(process.cwd(), "data");
const DEFAULT_SQLITE_PATH = path.join(DATA_DIR, "santa.db");

declare global {
  // eslint-disable-next-line no-var
  var __santaDbEngine: DbEngine | undefined;
  // eslint-disable-next-line no-var
  var __santaPgPool: Pool | undefined;
  // eslint-disable-next-line no-var
  var __santaSqliteConn: SqliteLikeConn | undefined;
  // eslint-disable-next-line no-var
  var __santaInitPromise: Promise<void> | undefined;
  // eslint-disable-next-line no-var
  var __santaSqliteTxQueue: Promise<unknown> | undefined;
}

export function getPostgresUrl(): string {
  const candidates = [
    process.env.DATABASE_URL,
    process.env.SUPABASE_DB_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_PRISMA_URL,
  ];
  for (const c of candidates) {
    const trimmed = c?.trim();
    if (trimmed) return trimmed;
  }
  return "";
}

export function resolveDbEngine(): DbEngine {
  return getPostgresUrl() ? "postgresql" : "sqlite";
}

/**
 * Converts PostgreSQL positional parameters (`$1`, `$2`, ...) outside single-quoted
 * SQL string literals into standard `?` placeholders and ordered parameter values
 * compatible with `better-sqlite3` (including repeated or out-of-order `$N` bindings).
 */
export function prepareSqlForSqlite(
  sql: string,
  params: unknown[] = []
): { sql: string; params: unknown[] } {
  let out = "";
  const orderedParams: unknown[] = [];
  let inSingleQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      out += ch;
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "'";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
      }
      continue;
    }

    if (!inSingleQuote && ch === "$") {
      let j = i + 1;
      while (j < sql.length && sql[j] >= "0" && sql[j] <= "9") {
        j++;
      }
      if (j > i + 1) {
        const idx = Number(sql.slice(i + 1, j)) - 1;
        out += "?";
        orderedParams.push(params[idx]);
        i = j - 1;
        continue;
      }
    }

    out += ch;
  }

  return { sql: out, params: orderedParams };
}

function shouldUseSslForPostgres(connectionString: string): boolean | { rejectUnauthorized: boolean } {
  try {
    const parsed = new URL(connectionString);
    const sslmode = parsed.searchParams.get("sslmode")?.toLowerCase();
    if (sslmode === "disable") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host.endsWith(".local")
    ) {
      return sslmode === "require" || sslmode === "verify-full"
        ? { rejectUnauthorized: false }
        : false;
    }
    return { rejectUnauthorized: false };
  } catch {
    return { rejectUnauthorized: false };
  }
}

function normalizePostgresUrl(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    // Strip pooler query hints node-postgres doesn't understand natively
    url.searchParams.delete("pgbouncer");
    url.searchParams.delete("connection_limit");
    // Explicit `ssl` option in Pool already enforces TLS on remote hosts;
    // stripping legacy alias sslmode avoids pg-connection-string stderr warnings.
    const sslmode = url.searchParams.get("sslmode")?.toLowerCase();
    if (sslmode === "prefer" || sslmode === "require" || sslmode === "verify-ca") {
      url.searchParams.delete("sslmode");
    }
    return url.toString();
  } catch {
    return connectionString;
  }
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    avatar_color TEXT NOT NULL,
    bio_preferences TEXT NOT NULL DEFAULT '{}',
    token_version INTEGER NOT NULL DEFAULT 1,
    role TEXT NOT NULL DEFAULT 'member',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    invite_code TEXT UNIQUE NOT NULL,
    budget_cap TEXT NOT NULL DEFAULT '$35',
    exchange_date TEXT NOT NULL DEFAULT '2026-12-24',
    description TEXT NOT NULL DEFAULT '',
    host_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    draw_status TEXT NOT NULL DEFAULT 'open' CHECK (draw_status IN ('open', 'drawn')),
    drawn_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS group_members (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TEXT NOT NULL,
    UNIQUE (group_id, user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS exclusions (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_a_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_b_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    bidirectional INTEGER NOT NULL DEFAULT 1,
    UNIQUE (group_id, user_a_id, user_b_id)
  )`,
  `CREATE TABLE IF NOT EXISTS assignments (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    santa_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    revealed_at TEXT,
    gift_status TEXT NOT NULL DEFAULT 'planning' CHECK (gift_status IN ('planning', 'purchased', 'wrapped', 'shipped')),
    UNIQUE (group_id, santa_user_id),
    UNIQUE (group_id, recipient_user_id)
  )`,
  `CREATE TABLE IF NOT EXISTS wishlist_items (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    product_url TEXT,
    preview_title TEXT,
    preview_image TEXT,
    preview_domain TEXT,
    price_text TEXT,
    notes TEXT,
    priority TEXT NOT NULL DEFAULT 'nice' CHECK (priority IN ('must', 'nice', 'dream')),
    claimed_by_santa INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS elf_messages (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
    sender_role TEXT NOT NULL CHECK (sender_role IN ('santa', 'giftee')),
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS app_kv (
    k TEXT PRIMARY KEY,
    v TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  // Indexes tuned for 100+ participants & high concurrency
  `CREATE INDEX IF NOT EXISTS idx_groups_host ON groups (host_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_group_members_user ON group_members (user_id, group_id)`,
  `CREATE INDEX IF NOT EXISTS idx_group_members_group_joined ON group_members (group_id, joined_at)`,
  `CREATE INDEX IF NOT EXISTS idx_exclusions_group ON exclusions (group_id)`,
  `CREATE INDEX IF NOT EXISTS idx_exclusions_user_a ON exclusions (user_a_id)`,
  `CREATE INDEX IF NOT EXISTS idx_exclusions_user_b ON exclusions (user_b_id)`,
  `CREATE INDEX IF NOT EXISTS idx_assignments_group_santa ON assignments (group_id, santa_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_assignments_group_rec ON assignments (group_id, recipient_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_assignments_santa ON assignments (santa_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_assignments_rec ON assignments (recipient_user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_wishlist_group_user_prio ON wishlist_items (group_id, user_id, priority, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist_items (user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_elf_messages_group ON elf_messages (group_id)`,
  `CREATE INDEX IF NOT EXISTS idx_elf_messages_assign_created ON elf_messages (assignment_id, created_at ASC)`,
];

async function seedDemoDataIfEmpty(runner: DbQueryRunner): Promise<void> {
  if (process.env.SANTA_SEED_DEMO === "false") return;

  const row = await runner.queryOne<{ count: number | string }>(
    "SELECT COUNT(*) AS count FROM users"
  );
  if (Number(row?.count ?? 0) > 0) return;

  const now = new Date().toISOString();
  const passwordHash = await bcrypt.hash("winter2026", 10);

  const demoUsers = [
    {
      id: "demo-alice",
      name: "Alice Mercer",
      email: "alice@atelier.test",
      avatarColor: "#e11d48",
      prefs: {
        ...EMPTY_PREFERENCES,
        shirtSize: "Women's M",
        shoeSize: "US 8",
        favoriteTreats: "Dark sea-salt chocolate, matcha lattes",
        allergies: "Walnuts & hazelnuts",
        dislikes: "Strong floral perfumes",
        deliveryNote: "Leave with building concierge",
      },
    },
    {
      id: "demo-marcus",
      name: "Marcus Vance",
      email: "marcus@atelier.test",
      avatarColor: "#10b981",
      prefs: {
        ...EMPTY_PREFERENCES,
        shirtSize: "Men's L",
        shoeSize: "US 10.5",
        favoriteTreats: "Single-origin pour-over coffee, spicy ramen",
        allergies: "None",
        dislikes: "Novelty mugs",
        deliveryNote: "Desk 4B in design studio",
      },
    },
    {
      id: "demo-elena",
      name: "Elena Rostova",
      email: "elena@atelier.test",
      avatarColor: "#f59e0b",
      prefs: {
        ...EMPTY_PREFERENCES,
        shirtSize: "Women's S",
        shoeSize: "US 7",
        favoriteTreats: "Earl Grey tea, pistachio macarons",
        allergies: "Shellfish",
        dislikes: "Neon colors",
        deliveryNote: "Hand off at holiday dinner",
      },
    },
    {
      id: "demo-liam",
      name: "Liam Chen",
      email: "liam@atelier.test",
      avatarColor: "#38bdf8",
      prefs: {
        ...EMPTY_PREFERENCES,
        shirtSize: "Unisex M",
        shoeSize: "US 9.5",
        favoriteTreats: "Cold brew, sourdough pastries",
        allergies: "Dairy sensitive",
        dislikes: "Scented candles",
        deliveryNote: "Front porch drop-off works great",
      },
    },
  ];

  for (const u of demoUsers) {
    await runner.execute(
      `INSERT INTO users (id, name, email, password_hash, avatar_color, bio_preferences, token_version, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, $7)
       ON CONFLICT (id) DO NOTHING`,
      [
        u.id,
        u.name,
        u.email,
        passwordHash,
        u.avatarColor,
        JSON.stringify(u.prefs),
        now,
      ]
    );
  }

  const groupId = "demo-group-atelier";
  await runner.execute(
    `INSERT INTO groups (id, name, invite_code, budget_cap, exchange_date, description, host_user_id, draw_status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'open', $8)
     ON CONFLICT (id) DO NOTHING`,
    [
      groupId,
      "Winter Atelier Exchange",
      "WINTER26",
      "$40",
      "2026-12-24",
      "Add your favorite product links & gift hints! When everyone is ready, the host runs the random Secret Santa draw.",
      "demo-alice",
      now,
    ]
  );

  for (const u of demoUsers) {
    await runner.execute(
      `INSERT INTO group_members (id, group_id, user_id, joined_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (group_id, user_id) DO NOTHING`,
      [crypto.randomUUID(), groupId, u.id, now]
    );
  }

  const demoItems = [
    {
      userId: "demo-alice",
      title: "Fellow Carter Move Travel Mug (12oz Matte Black)",
      url: "https://fellowproducts.com/products/carter-move-mug",
      domain: "fellowproducts.com",
      price: "$32",
      notes: "Matte Black or Stone Blue, 12oz size",
      priority: "must",
    },
    {
      userId: "demo-alice",
      title: "Leuchtturm1917 A5 Dotted Hardcover Notebook",
      url: "https://www.leuchtturm1917.us/notebook-classic.html",
      domain: "leuchtturm1917.us",
      price: "$24",
      notes: "Forest Green or Sage cover, dotted grid",
      priority: "nice",
    },
    {
      userId: "demo-marcus",
      title: "Hario V60 Ceramic Coffee Dripper 02",
      url: "https://www.hario-usa.com/products/v60-ceramic-coffee-dripper",
      domain: "hario-usa.com",
      price: "$28",
      notes: "White or Matte Black ceramic",
      priority: "must",
    },
    {
      userId: "demo-marcus",
      title: "Keychron PBT Double-Shot Keycap Set",
      url: "https://www.keychron.com/collections/keycaps",
      domain: "keychron.com",
      price: "$39",
      notes: "Retro or neutral dark colorway",
      priority: "dream",
    },
    {
      userId: "demo-elena",
      title: "Rishi Tea Organic Masala Chai & Matcha Tin Set",
      url: "https://rishi-tea.com/collections/tea",
      domain: "rishi-tea.com",
      price: "$30",
      notes: "Loose leaf preferred over sachets",
      priority: "must",
    },
    {
      userId: "demo-liam",
      title: "Orbitkey Leather Key Organizer",
      url: "https://www.orbitkey.com/collections/key-organiser",
      domain: "orbitkey.com",
      price: "$38",
      notes: "Espresso Brown or Midnight",
      priority: "must",
    },
  ];

  for (const item of demoItems) {
    await runner.execute(
      `INSERT INTO wishlist_items
        (id, group_id, user_id, title, product_url, preview_title, preview_image, preview_domain, price_text, notes, priority, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        crypto.randomUUID(),
        groupId,
        item.userId,
        item.title,
        item.url,
        item.title,
        null,
        item.domain,
        item.price,
        item.notes,
        item.priority,
        now,
      ]
    );
  }
}

async function ensureAdminAccount(runner: DbQueryRunner): Promise<void> {
  const configuredAdminPw = process.env.SANTA_ADMIN_PASSWORD?.trim();
  const isProdRuntime =
    process.env.VERCEL === "1" || process.env.NODE_ENV === "production";
  const allowDevDefaultAdmin = !isProdRuntime || process.env.SANTA_SEED_DEMO === "true";
  const adminPassword =
    configuredAdminPw || (allowDevDefaultAdmin ? "admin1" : "");

  if (!adminPassword) {
    console.warn(
      "[auth] SANTA_ADMIN_PASSWORD is not configured in production; admin bootstrap skipped."
    );
    return;
  }

  const existingAdmin = await runner.queryOne<{
    id: string;
    role: string | null;
    password_hash: string;
    token_version: number | null;
  }>(
    "SELECT id, role, password_hash, token_version FROM users WHERE id = $1",
    ["admin"]
  );
  const now = new Date().toISOString();

  if (!existingAdmin) {
    const adminHash = await bcrypt.hash(adminPassword, 10);
    await runner.execute(
      `INSERT INTO users (id, name, email, password_hash, avatar_color, bio_preferences, token_version, role, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, 'admin', $7)
       ON CONFLICT (id) DO NOTHING`,
      [
        "admin",
        "Atelier Admin",
        "admin@atelier.test",
        adminHash,
        "#9E1621",
        JSON.stringify({
          ...EMPTY_PREFERENCES,
          shirtSize: "Unisex M",
          shoeSize: "US 9",
          favoriteTreats: "Artisanal dark chocolate, espresso",
          allergies: "None",
          dislikes: "Plastic trinkets",
          deliveryNote: "Front desk reception",
        }),
        now,
      ]
    );
  } else {
    if (existingAdmin.role !== "admin") {
      await runner.execute("UPDATE users SET role = 'admin' WHERE id = $1", ["admin"]);
    }
    if (
      configuredAdminPw &&
      !(await bcrypt.compare(configuredAdminPw, existingAdmin.password_hash))
    ) {
      const nextHash = await bcrypt.hash(configuredAdminPw, 10);
      await runner.execute(
        "UPDATE users SET password_hash = $1, token_version = $2 WHERE id = $3",
        [nextHash, Number(existingAdmin.token_version ?? 1) + 1, "admin"]
      );
    }
  }

  if (process.env.SANTA_SEED_DEMO === "false") return;

  // Ensure admin belongs to a seeded open/ready circle with full host privileges
  const existingGroup = await runner.queryOne<{
    id: string;
    host_user_id: string;
    draw_status: string;
  }>(
    "SELECT id, host_user_id, draw_status FROM groups WHERE id = $1",
    ["demo-group-atelier"]
  );

  if (existingGroup) {
    const adminMembership = await runner.queryOne<{ id: string }>(
      "SELECT id FROM group_members WHERE group_id = $1 AND user_id = $2",
      [existingGroup.id, "admin"]
    );

    if (!adminMembership) {
      await runner.execute(
        `INSERT INTO group_members (id, group_id, user_id, joined_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (group_id, user_id) DO NOTHING`,
        [crypto.randomUUID(), existingGroup.id, "admin", now]
      );
      await runner.execute(
        "UPDATE groups SET host_user_id = $1 WHERE id = $2",
        ["admin", existingGroup.id]
      );
      // If a prior test draw ran before admin existed, reopen cleanly so admin has all host controls ready
      if (existingGroup.draw_status === "drawn") {
        await runner.execute("DELETE FROM assignments WHERE group_id = $1", [
          existingGroup.id,
        ]);
        await runner.execute(
          "UPDATE groups SET draw_status = 'open', drawn_at = NULL WHERE id = $1",
          [existingGroup.id]
        );
      }
      await runner.execute(
        `INSERT INTO wishlist_items
          (id, group_id, user_id, title, product_url, preview_title, preview_image, preview_domain, price_text, notes, priority, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          crypto.randomUUID(),
          existingGroup.id,
          "admin",
          "Kinto Travel Tumbler (500ml Coyote)",
          "https://kinto-usa.com/products/travel-tumbler-500ml",
          "Kinto Travel Tumbler (500ml Coyote)",
          null,
          "kinto-usa.com",
          "$38",
          "Insulated stainless steel",
          "must",
          now,
        ]
      );
    }
  }
}

function makePgRunner(client: Pool | PoolClient): DbQueryRunner {
  return {
    engine: "postgresql",
    async query<T extends object>(sql: string, params: unknown[] = []) {
      const res = await client.query<T & QueryResultRow>(sql, params);
      return res.rows as T[];
    },
    async queryOne<T extends object>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = await client.query<T & QueryResultRow>(sql, params);
      return (res.rows[0] as T | undefined) ?? null;
    },
    async execute(sql: string, params: unknown[] = []) {
      const res = await client.query(sql, params);
      return { rowCount: res.rowCount ?? 0 };
    },
    forUpdateSuffix() {
      return "FOR UPDATE";
    },
  };
}

function makeSqliteRunner(conn: SqliteLikeConn): DbQueryRunner {
  return {
    engine: "sqlite",
    async query<T extends object>(sql: string, params: unknown[] = []) {
      const prepared = prepareSqlForSqlite(sql, params);
      const rows = conn.prepare(prepared.sql).all(...prepared.params);
      return rows.map((r) => ({ ...(r as object) })) as T[];
    },
    async queryOne<T extends object>(
      sql: string,
      params: unknown[] = []
    ) {
      const prepared = prepareSqlForSqlite(sql, params);
      const row = conn.prepare(prepared.sql).get(...prepared.params);
      return row ? ({ ...(row as object) } as T) : null;
    },
    async execute(sql: string, params: unknown[] = []) {
      const prepared = prepareSqlForSqlite(sql, params);
      const info = conn.prepare(prepared.sql).run(...prepared.params);
      return { rowCount: Number(info.changes) };
    },
    forUpdateSuffix() {
      return "";
    },
  };
}

async function getPgPool(): Promise<Pool> {
  if (global.__santaPgPool) return global.__santaPgPool;
  const rawUrl = getPostgresUrl();
  if (!rawUrl) {
    throw new Error("PostgreSQL connection URL is not configured.");
  }
  const { Pool: PgPool } = await import("pg");
  const pool = new PgPool({
    connectionString: normalizePostgresUrl(rawUrl),
    ssl: shouldUseSslForPostgres(rawUrl),
    // Tuned for free serverless plans (Supabase Supavisor / Neon / Render Free)
    max: Number(process.env.PG_POOL_MAX ?? 10) || 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: true,
  });

  pool.on("error", (err) => {
    console.error("Postgres pool idle client error:", err);
  });

  global.__santaPgPool = pool;
  return pool;
}

async function getSqliteConn(): Promise<SqliteLikeConn> {
  if (global.__santaSqliteConn) return global.__santaSqliteConn;

  if (
    process.env.VERCEL === "1" &&
    process.env.SANTA_ALLOW_EPHEMERAL_SQLITE !== "true"
  ) {
    throw new Error(
      "DATABASE_URL is missing in serverless deployment. Configure a PostgreSQL connection string (e.g., Supabase or Neon free tier) in your environment variables."
    );
  }

  const sqlitePath = process.env.SANTA_SQLITE_PATH?.trim() || DEFAULT_SQLITE_PATH;
  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });

  try {
    const { default: Database } = await import("better-sqlite3");
    const db = new Database(sqlitePath);
    db.pragma("journal_mode = WAL");
    db.pragma("synchronous = NORMAL");
    db.pragma("foreign_keys = ON");
    db.pragma("busy_timeout = 5000");
    db.pragma("cache_size = -16000");
    db.pragma("temp_store = MEMORY");

    global.__santaSqliteConn = db;
    return db;
  } catch (err) {
    // Fallback cleanly to Node 22+ built-in `node:sqlite` if native `better-sqlite3`
    // was compiled against a different NODE_MODULE_VERSION on the developer's machine.
    try {
      const getBuiltin = (
        process as unknown as { getBuiltinModule?: (id: string) => unknown }
      ).getBuiltinModule;
      const mod = getBuiltin?.("node:sqlite") as
        | { DatabaseSync?: new (file: string) => SqliteLikeConn }
        | undefined;
      if (!mod?.DatabaseSync) {
        throw err;
      }
      const db = new mod.DatabaseSync(sqlitePath);
      db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA synchronous = NORMAL;
        PRAGMA foreign_keys = ON;
        PRAGMA busy_timeout = 5000;
        PRAGMA cache_size = -16000;
        PRAGMA temp_store = MEMORY;
      `);
      global.__santaSqliteConn = db;
      return db;
    } catch {
      throw err;
    }
  }
}

async function initPostgres(pool: Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Advisory lock prevents concurrent cold-start schema/seed races on Postgres
    await client.query("SELECT pg_advisory_xact_lock(72491025)");
    const runner = makePgRunner(client);
    for (const stmt of SCHEMA_STATEMENTS) {
      await runner.execute(stmt);
    }
    await runner.execute(
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 1`
    );
    await runner.execute(
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'member'`
    );
    await runner.execute(
      `UPDATE users SET role = 'admin' WHERE id = 'admin' AND role <> 'admin'`
    );
    // Lock down Supabase Data API (PostgREST) access while keeping server-pool queries intact
    await runner.execute(`
      DO $$
      DECLARE
        t text;
      BEGIN
        FOREACH t IN ARRAY ARRAY[
          'users', 'groups', 'group_members', 'exclusions',
          'assignments', 'wishlist_items', 'elf_messages', 'app_kv'
        ]
        LOOP
          EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', t);
          END IF;
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
            EXECUTE format('REVOKE ALL ON TABLE public.%I FROM authenticated', t);
          END IF;
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')
             AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
            EXECUTE format('DROP POLICY IF EXISTS "Deny public Data API access" ON public.%I', t);
            EXECUTE format(
              'CREATE POLICY "Deny public Data API access" ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
              t
            );
          END IF;
        END LOOP;
      END
      $$;
    `);
    await seedDemoDataIfEmpty(runner);
    await ensureAdminAccount(runner);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}

async function initSqlite(conn: SqliteLikeConn): Promise<void> {
  const runner = makeSqliteRunner(conn);
  conn.exec("BEGIN IMMEDIATE");
  try {
    for (const stmt of SCHEMA_STATEMENTS) {
      conn.exec(stmt);
    }
    const cols = conn.prepare("PRAGMA table_info(users)").all() as Array<{
      name: string;
    }>;
    if (!cols.some((c) => c.name === "token_version")) {
      conn.exec(
        "ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1"
      );
    }
    if (!cols.some((c) => c.name === "role")) {
      conn.exec(
        "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'member'"
      );
    }
    conn.exec("UPDATE users SET role = 'admin' WHERE id = 'admin' AND role <> 'admin'");
    conn.exec("COMMIT");
  } catch (err) {
    conn.exec("ROLLBACK");
    throw err;
  }
  await seedDemoDataIfEmpty(runner);
  await ensureAdminAccount(runner);
}

async function ensureInitialized(): Promise<void> {
  const engine = resolveDbEngine();
  if (global.__santaDbEngine && global.__santaDbEngine !== engine) {
    global.__santaInitPromise = undefined;
  }
  global.__santaDbEngine = engine;

  if (!global.__santaInitPromise) {
    global.__santaInitPromise = (async () => {
      if (engine === "postgresql") {
        const pool = await getPgPool();
        await initPostgres(pool);
      } else {
        const conn = await getSqliteConn();
        await initSqlite(conn);
      }
    })().catch((err) => {
      global.__santaInitPromise = undefined;
      throw err;
    });
  }

  return global.__santaInitPromise;
}

export async function getDb(): Promise<DbHandle> {
  await ensureInitialized();
  const engine = resolveDbEngine();

  if (engine === "postgresql") {
    const pool = await getPgPool();
    const runner = makePgRunner(pool);
    return {
      ...runner,
      async transaction<T>(fn: (tx: DbQueryRunner) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const txRunner = makePgRunner(client);
          const result = await fn(txRunner);
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw err;
        } finally {
          client.release();
        }
      },
      async ping() {
        const start = performance.now();
        await pool.query("SELECT 1");
        return {
          ok: true,
          engine: "postgresql",
          latencyMs: Math.round((performance.now() - start) * 100) / 100,
        };
      },
    };
  }

  const conn = await getSqliteConn();
  const runner = makeSqliteRunner(conn);

  return {
    ...runner,
    async transaction<T>(fn: (tx: DbQueryRunner) => Promise<T>): Promise<T> {
      const prev = global.__santaSqliteTxQueue ?? Promise.resolve();
      let releaseNext!: () => void;
      const next = new Promise<void>((resolve) => {
        releaseNext = resolve;
      });
      global.__santaSqliteTxQueue = prev.then(() => next, () => next);

      await prev;
      try {
        conn.exec("BEGIN IMMEDIATE");
        try {
          const result = await fn(runner);
          conn.exec("COMMIT");
          return result;
        } catch (err) {
          try {
            conn.exec("ROLLBACK");
          } catch {
            // ignore rollback error
          }
          throw err;
        }
      } finally {
        releaseNext();
      }
    },
    async ping() {
      const start = performance.now();
      conn.prepare("SELECT 1").get();
      return {
        ok: true,
        engine: "sqlite",
        latencyMs: Math.round((performance.now() - start) * 100) / 100,
      };
    },
  };
}
