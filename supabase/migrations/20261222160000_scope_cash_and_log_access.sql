-- Apply the venue and approval rules used for daily reports to cash reports, logs and helper functions.

CREATE OR REPLACE FUNCTION public.can_access_venue(p_venue_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.users u
    WHERE u.id = (SELECT auth.uid())
      AND u.approved
      AND (u.role = 'owner'::user_role OR p_venue_id = ANY (u.venue_ids))
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_access_venue(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_venue(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS cash_reports_access ON public.cash_reports;
CREATE POLICY cash_reports_access ON public.cash_reports
  FOR ALL TO authenticated
  USING (public.can_access_venue(venue_id))
  WITH CHECK (public.can_access_venue(venue_id));

DROP POLICY IF EXISTS cash_report_lines_access ON public.cash_report_lines;
CREATE POLICY cash_report_lines_access ON public.cash_report_lines
  FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.cash_reports r
    WHERE r.id = cash_report_id AND public.can_access_venue(r.venue_id)
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.cash_reports r
    WHERE r.id = cash_report_id AND public.can_access_venue(r.venue_id)
  ));

-- Looser duplicate of p_withdrawals_read / p_withdrawals_write
DROP POLICY IF EXISTS p_withdrawals_access ON public.report_withdrawals;

-- These checked the role but not whether the account is still approved
DROP POLICY IF EXISTS p_audit_logs_read ON public.audit_logs;
CREATE POLICY p_audit_logs_read ON public.audit_logs
  FOR SELECT TO authenticated USING (public.current_user_is_admin_or_owner());

DROP POLICY IF EXISTS p_password_reset_logs_select_admin ON public.password_reset_logs;
CREATE POLICY p_password_reset_logs_select_admin ON public.password_reset_logs
  FOR SELECT TO authenticated USING (public.current_user_is_admin_or_owner());

DROP POLICY IF EXISTS p_field_defs_write ON public.field_definitions;
CREATE POLICY p_field_defs_write ON public.field_definitions
  FOR ALL TO authenticated
  USING (public.current_user_is_admin_or_owner())
  WITH CHECK (public.current_user_is_admin_or_owner());

-- Run with the caller's own access, so only their venues' figures are returned
ALTER FUNCTION public.fn_prev_day_cash(uuid, date) SECURITY INVOKER;
ALTER FUNCTION public.fn_prev_day_total_cash(uuid, date) SECURITY INVOKER;

REVOKE EXECUTE ON FUNCTION public.can_write_report_lines(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_write_report_lines(uuid) TO authenticated, service_role;

-- Only the server writes password logs
DO $$
DECLARE
  fn regprocedure;
BEGIN
  FOR fn IN
    SELECT p.oid::regprocedure
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('log_password_change', 'log_password_reset_completed', 'log_password_reset_request')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END
$$;
