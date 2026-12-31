DROP POLICY IF EXISTS "completions are publicly readable" ON public.faucet_quest_completions;
REVOKE SELECT ON public.faucet_quest_completions FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.faucet_quest_completions TO service_role;