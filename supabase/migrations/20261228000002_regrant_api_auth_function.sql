-- Reassert the server-only permission for API and MCP key validation.
-- The API returns 500 with SQLSTATE 42501 when this grant is missing.
revoke all on function public.authenticate_api_key(text, text, integer)
  from public, anon, authenticated;
grant execute on function public.authenticate_api_key(text, text, integer)
  to service_role;

notify pgrst, 'reload schema';
