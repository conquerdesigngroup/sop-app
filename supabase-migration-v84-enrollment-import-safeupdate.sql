-- =============================================================================
-- Migration v84 — Sync rosters fails with "UPDATE requires a WHERE clause"
-- =============================================================================
--
-- Supabase loads pg_safeupdate for every request that comes through the API
-- (the authenticator role's session_preload_libraries). It refuses any UPDATE
-- or DELETE without a WHERE clause, even on a temp table inside a function.
-- admin_enrollment_import (v74) fills its name keys with
--
--     update _ei_name set key = public.portal_enrollment_name_key(name);
--
-- so Portal Manager → Classes → Sync rosters failed on every preview with
-- "UPDATE requires a WHERE clause". Running the function from the SQL editor
-- (postgres, no safeupdate) worked, which is how it went unnoticed.
--
-- The fix adds `where true` to that one statement. Nothing else in the
-- function changes, so the plan hash, every rule and the result shape are
-- exactly v74's. It rewrites the live definition rather than repeating the
-- 1000-line body here, so it cannot drift from what is deployed.
-- =============================================================================

do $$
declare
  v_def text := pg_get_functiondef('public.admin_enrollment_import'::regproc);
  v_old text := 'update _ei_name set key = public.portal_enrollment_name_key(name);';
  v_new text := 'update _ei_name set key = public.portal_enrollment_name_key(name) where true;';
begin
  if position(v_new in v_def) > 0 then
    raise notice 'v84 already applied';
    return;
  end if;
  if position(v_old in v_def) = 0 then
    raise exception 'admin_enrollment_import does not contain the expected statement; not changed';
  end if;
  execute replace(v_def, v_old, v_new);
end $$;
