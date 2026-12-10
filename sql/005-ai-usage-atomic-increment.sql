-- Bonnie Wee Plot: make the AI free-tier counter server-controlled
-- Run this in the Supabase SQL Editor AFTER the application version that
-- calls `increment_ai_usage()` is live in production.
--
-- DEPLOY ORDER MATTERS. Older application code increments the counter with a
-- direct upsert, which relies on the two policies dropped below. Applying
-- this file while that code is still serving makes every free-tier request
-- answer with an error after the model call. The newer code calls the
-- function and falls back to the old upsert only while the function is
-- missing, so: ship the code first, then run this file.
--
-- Background: sql/003-ai-usage.sql let a signed-in user INSERT and UPDATE
-- their own ai_usage row. The same Clerk "supabase" JWT is available in the
-- browser, so a user could PATCH request_count back to 0 (or below) and lift
-- the monthly cap on the server-side Gemini key. The read-then-upsert
-- increment was also racy: parallel requests at count 29 all passed.
--
-- After this file, end users can only SELECT their own row. The only write
-- path is the function below, which can only ever add one to the caller's
-- own counter for the current month.

-- 1. Atomic increment, scoped to the caller. Takes no arguments on purpose:
--    the user id comes from the JWT and the month from the database clock
--    (UTC, matching currentYearMonth() in src/lib/supabase/ai-usage.ts), so a
--    direct RPC call from the browser cannot target another user or month.
--    Calling it directly only spends the caller's own quota.
CREATE OR REPLACE FUNCTION public.increment_ai_usage()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id text := auth.jwt() ->> 'sub';
  v_year_month text := to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM');
  v_count integer;
BEGIN
  IF v_user_id IS NULL OR v_user_id = '' THEN
    RAISE EXCEPTION 'increment_ai_usage requires an authenticated user'
      USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.ai_usage AS u (user_id, year_month, request_count, updated_at)
  VALUES (v_user_id, v_year_month, 1, now())
  ON CONFLICT (user_id, year_month)
  DO UPDATE SET request_count = u.request_count + 1, updated_at = now()
  RETURNING u.request_count INTO v_count;

  RETURN v_count;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_ai_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_ai_usage() TO authenticated;

-- 2. Close the direct write path.
DROP POLICY IF EXISTS "Users can insert own ai_usage" ON public.ai_usage;
DROP POLICY IF EXISTS "Users can update own ai_usage" ON public.ai_usage;

-- 3. Undo any counter that was pushed below zero while the write path was
--    open. Rows reset to exactly 0 mid-month cannot be told apart from
--    legitimate ones and are left alone; they roll over next month.
UPDATE public.ai_usage SET request_count = 0 WHERE request_count < 0;

-- Make PostgREST pick the new function up straight away rather than on its
-- next schema-cache refresh.
NOTIFY pgrst, 'reload schema';
