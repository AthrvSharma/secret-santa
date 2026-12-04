-- Initial Secret Santa Atelier schema (Supabase / PostgreSQL)
-- Server-only tables: RLS enabled + anon/authenticated privileges revoked
-- so Supabase Data API (PostgREST) cannot access private Secret Santa rows.

CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  bio_preferences TEXT NOT NULL DEFAULT '{}',
  token_version INTEGER NOT NULL DEFAULT 1,
  role TEXT NOT NULL DEFAULT 'member',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  budget_cap TEXT NOT NULL DEFAULT '$35',
  exchange_date TEXT NOT NULL DEFAULT '2026-12-24',
  description TEXT NOT NULL DEFAULT '',
  host_user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  draw_status TEXT NOT NULL DEFAULT 'open' CHECK (draw_status IN ('open', 'drawn')),
  drawn_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.group_members (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL,
  UNIQUE (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.exclusions (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_a_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  user_b_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  bidirectional INTEGER NOT NULL DEFAULT 1,
  UNIQUE (group_id, user_a_id, user_b_id)
);

CREATE TABLE IF NOT EXISTS public.assignments (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  santa_user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  revealed_at TEXT,
  gift_status TEXT NOT NULL DEFAULT 'planning' CHECK (gift_status IN ('planning', 'purchased', 'wrapped', 'shipped')),
  UNIQUE (group_id, santa_user_id),
  UNIQUE (group_id, recipient_user_id)
);

CREATE TABLE IF NOT EXISTS public.wishlist_items (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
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
);

CREATE TABLE IF NOT EXISTS public.elf_messages (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
  assignment_id TEXT NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('santa', 'giftee')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.app_kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Indexes tuned for 100+ participants & high concurrency
CREATE INDEX IF NOT EXISTS idx_groups_host ON public.groups (host_user_id);
CREATE INDEX IF NOT EXISTS idx_group_members_user ON public.group_members (user_id, group_id);
CREATE INDEX IF NOT EXISTS idx_group_members_group_joined ON public.group_members (group_id, joined_at);
CREATE INDEX IF NOT EXISTS idx_exclusions_group ON public.exclusions (group_id);
CREATE INDEX IF NOT EXISTS idx_exclusions_user_a ON public.exclusions (user_a_id);
CREATE INDEX IF NOT EXISTS idx_exclusions_user_b ON public.exclusions (user_b_id);
CREATE INDEX IF NOT EXISTS idx_assignments_group_santa ON public.assignments (group_id, santa_user_id);
CREATE INDEX IF NOT EXISTS idx_assignments_group_rec ON public.assignments (group_id, recipient_user_id);
CREATE INDEX IF NOT EXISTS idx_assignments_santa ON public.assignments (santa_user_id);
CREATE INDEX IF NOT EXISTS idx_assignments_rec ON public.assignments (recipient_user_id);
CREATE INDEX IF NOT EXISTS idx_wishlist_group_user_prio ON public.wishlist_items (group_id, user_id, priority, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wishlist_user ON public.wishlist_items (user_id);
CREATE INDEX IF NOT EXISTS idx_elf_messages_group ON public.elf_messages (group_id);
CREATE INDEX IF NOT EXISTS idx_elf_messages_assign_created ON public.elf_messages (assignment_id, created_at ASC);

-- Lockdown Supabase public Data API (PostgREST) while server pool keeps direct access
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
  END LOOP;
END
$$;
