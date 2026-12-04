-- Explicit deny-all RLS policies for PostgREST roles (anon, authenticated)
-- while server-side Postgres pooler credentials maintain direct access.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'users', 'groups', 'group_members', 'exclusions',
    'assignments', 'wishlist_items', 'elf_messages', 'app_kv'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Deny public Data API access" ON public.%I', t);
    EXECUTE format(
      'CREATE POLICY "Deny public Data API access" ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)',
      t
    );
  END LOOP;
END
$$;
