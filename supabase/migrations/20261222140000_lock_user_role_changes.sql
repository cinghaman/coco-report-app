-- Users must not be able to change their own role, approval or venues.
--
-- The app writes to public.users only through the service role (which bypasses
-- RLS), except for the super admin approval flow. That keeps its own policy,
-- p_users_super_admin_approve, so every other write policy can go.

DROP POLICY IF EXISTS p_users_self_update ON public.users;
DROP POLICY IF EXISTS p_users_self_insert ON public.users;
DROP POLICY IF EXISTS p_users_admin_insert ON public.users;
DROP POLICY IF EXISTS p_users_admin_update ON public.users;
DROP POLICY IF EXISTS p_users_admin_delete ON public.users;

-- These SECURITY DEFINER functions bypass RLS and do not check the caller, so
-- only the service role may run them.
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'upsert_user_profile',
        'update_user_profile',
        'get_pending_users',
        'get_analytics_data',
        'get_daily_analytics_data',
        'get_venue_analytics_breakdown'
      )
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END
$$;
