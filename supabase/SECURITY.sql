BEGIN;

GRANT USAGE ON SCHEMA public TO authenticated;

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
  owner_check constant text :=
    '(auth.jwt() -> ''app_metadata'' ->> ''v2liv_role'') = ''owner''';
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
    EXECUTE format(
      'DROP POLICY IF EXISTS v2liv_owner_access ON public.%I',
      table_name
    );
    EXECUTE format(
      'DROP POLICY IF EXISTS v2liv_owner_guard ON public.%I',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY v2liv_owner_access ON public.%I AS PERMISSIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
      table_name,
      owner_check,
      owner_check
    );
    EXECUTE format(
      'CREATE POLICY v2liv_owner_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',
      table_name,
      owner_check,
      owner_check
    );
  END LOOP;
END
$$;

COMMIT;
