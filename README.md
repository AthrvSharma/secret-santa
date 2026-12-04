# Secret Santa Atelier — Give Without Giving Away

A tactile winter Secret Santa platform built with Next.js App Router, Tailwind CSS, React Three Fiber (`Three.js`), GSAP, and a dual-engine PostgreSQL / WAL SQLite backend built for 100+ concurrent players and free serverless deployment.

## Architecture Highlights

- **Dual-Engine Async Database (`src/lib/db.ts`):** Automatically runs on pooled **PostgreSQL (`pg`)** whenever `DATABASE_URL`, `SUPABASE_DB_URL`, or `POSTGRES_URL` is configured (with advisory-lock schema migration and Supabase Supavisor transaction-pooler compatibility), or falls back seamlessly to **WAL SQLite (`better-sqlite3`)** with a serialized write-transaction mutex for zero-config local dev.
- **100+ User Solver (`src/lib/assigner.ts`):** Polynomial-time `O(V · E)` bipartite augmenting-path matching + edge-swap entropy mixing solves 250+ player circles with Do-Not-Match constraints in milliseconds inside transactional batched SQL inserts.
- **Hardened Security (`src/lib/auth.ts`, `src/lib/security.ts`, `src/lib/link-preview.ts`):** Async bcrypt hashing, HMAC-SHA256 timed & versioned sessions, cross-site origin checks, bounded per-IP/user rate limits, security response headers, and DNS/redirect-validated SSRF protection on store link previews.
- **Strict One-Way Secrecy:** Outgoing assignments only query where `santa_user_id = currentUser`; incoming telemetry returns delivery stage and anonymized Elf chat without exposing the giver.

## Free Cloud Deployment (Supabase + Vercel Hobby)

A free-tier PostgreSQL project (`secret-santa-atelier`, ref `ffxlktvguzvkthkcvsip`, region `ap-south-1`) has already been provisioned with all RLS-protected schema migrations applied (`supabase/migrations/`).

1. Open your Supabase project (`https://supabase.com/dashboard/project/ffxlktvguzvkthkcvsip`) → **Connect** → copy the **Transaction Pooler** (`port 6543`) URI.
2. Push this repository to GitHub/GitLab and import it into **Vercel** (Hobby Free plan).
3. Add environment variables in Vercel (see `.env.example`):
   - `DATABASE_URL`: your Supabase Transaction Pooler Postgres URI (with your database password)
   - `SANTA_SESSION_SECRET`: 32+ hex secret (`openssl rand -hex 32`)
   - Optional: `SANTA_SEED_DEMO="false"` to start with an empty production database
4. Deploy! A starter exchange circle (`Winter Atelier Exchange`, host login `admin` / `admin1`) seeds automatically on first request if the database is empty (unless `SANTA_SEED_DEMO=false`), and `GET /api/health` verifies database connectivity.

## Run Locally

Requires Node 22+ (`better-sqlite3` native ABI):

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and sign in with User ID `admin` and password `admin1` (or create a new account).

## Run Verification Tests

```bash
npm run test:assigner
npm run test:backend
```
