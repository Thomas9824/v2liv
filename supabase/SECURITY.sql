-- Run in the Supabase SQL editor before inviting additional users.
-- Existing rows are assigned to the single Auth user marked as the V2Liv owner.
BEGIN;

GRANT USAGE ON SCHEMA public TO authenticated;

ALTER TABLE public.livraisons
  ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.planning
  ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.geocode_cache
  ADD COLUMN IF NOT EXISTS user_id uuid;

DO $$
DECLARE
  owner_id uuid;
  owner_count integer;
  has_unowned_rows boolean;
BEGIN
  SELECT
    EXISTS (SELECT 1 FROM public.livraisons WHERE user_id IS NULL)
    OR EXISTS (SELECT 1 FROM public.planning WHERE user_id IS NULL)
    OR EXISTS (SELECT 1 FROM public.geocode_cache WHERE user_id IS NULL)
  INTO has_unowned_rows;

  IF has_unowned_rows THEN
    SELECT count(*)
    INTO owner_count
    FROM auth.users
    WHERE raw_app_meta_data ->> 'v2liv_role' = 'owner';

    IF owner_count <> 1 THEN
      RAISE EXCEPTION
        'Cannot assign existing V2Liv data: expected exactly one Auth user with app_metadata.v2liv_role=owner, found %',
        owner_count;
    END IF;

    SELECT id
    INTO owner_id
    FROM auth.users
    WHERE raw_app_meta_data ->> 'v2liv_role' = 'owner';

    UPDATE public.livraisons SET user_id = owner_id WHERE user_id IS NULL;
    UPDATE public.planning SET user_id = owner_id WHERE user_id IS NULL;
    UPDATE public.geocode_cache SET user_id = owner_id WHERE user_id IS NULL;
  END IF;
END
$$;

ALTER TABLE public.livraisons
  ALTER COLUMN user_id SET DEFAULT auth.uid(),
  ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.planning
  ALTER COLUMN user_id SET DEFAULT auth.uid(),
  ALTER COLUMN user_id SET NOT NULL;
ALTER TABLE public.geocode_cache
  ALTER COLUMN user_id SET DEFAULT auth.uid(),
  ALTER COLUMN user_id SET NOT NULL;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'livraisons',
    'planning',
    'geocode_cache'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_constraint
      WHERE conrelid = format('public.%I', table_name)::regclass
        AND conname = format('v2liv_%s_user_id_fkey', table_name)
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE',
        table_name,
        format('v2liv_%s_user_id_fkey', table_name)
      );
    END IF;
  END LOOP;
END
$$;

CREATE INDEX IF NOT EXISTS livraisons_user_id_idx
  ON public.livraisons (user_id);
CREATE INDEX IF NOT EXISTS planning_user_id_idx
  ON public.planning (user_id);
CREATE INDEX IF NOT EXISTS geocode_cache_user_id_idx
  ON public.geocode_cache (user_id);

REVOKE ALL PRIVILEGES ON TABLE
  public.livraisons,
  public.planning,
  public.geocode_cache
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.livraisons,
  public.planning
TO authenticated;

GRANT SELECT ON TABLE public.geocode_cache TO authenticated;

DO $$
DECLARE
  table_name text;
  sequence_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['livraisons', 'planning'] LOOP
    sequence_name := pg_get_serial_sequence(
      format('public.%I', table_name),
      'id'
    );
    IF sequence_name IS NOT NULL THEN
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON SEQUENCE %s FROM PUBLIC, anon, authenticated',
        sequence_name::regclass
      );
      EXECUTE format(
        'GRANT USAGE, SELECT ON SEQUENCE %s TO authenticated',
        sequence_name::regclass
      );
    END IF;
  END LOOP;
END
$$;

DO $$
DECLARE
  table_name text;
  user_check constant text := 'user_id = auth.uid()';
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'livraisons',
    'planning',
    'geocode_cache'
  ] LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',
      table_name
    );
    EXECUTE format(
      'ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',
      table_name
    );
    EXECUTE format('DROP POLICY IF EXISTS v2liv_owner_access ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS v2liv_owner_guard ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS v2liv_user_access ON public.%I', table_name);
    EXECUTE format('DROP POLICY IF EXISTS v2liv_user_guard ON public.%I', table_name);
    EXECUTE format(
      'CREATE POLICY v2liv_user_access ON public.%I AS PERMISSIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
      table_name,
      user_check,
      user_check
    );
    EXECUTE format(
      'CREATE POLICY v2liv_user_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
      table_name,
      user_check,
      user_check
    );
  END LOOP;
END
$$;

COMMIT;
