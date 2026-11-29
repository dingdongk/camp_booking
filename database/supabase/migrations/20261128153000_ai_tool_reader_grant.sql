-- The initial schema creates `ai_tool_reader` and grants it the read-only AI tool surface
-- (public_campsites, campsite_availability()), but Supabase's own role-creation hook only grants
-- it to `postgres` as ADMIN (so `postgres` can hand it to others) - not WITH SET, so the backend's
-- own connection (which authenticates as `postgres`) could not actually `SET LOCAL ROLE
-- ai_tool_reader` to use it (discovered via a real `permission denied to set role` error while
-- implementing WP19 - see .claude/todolist/wp19-ai-tool-catalog.md).
grant ai_tool_reader to postgres with set true;
