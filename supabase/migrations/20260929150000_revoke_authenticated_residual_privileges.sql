-- Revoke residual privileges from authenticated on existing tables
revoke truncate, trigger, references, maintain on all tables in schema public from authenticated;

-- Revoke residual default privileges on future tables created by postgres in public schema
alter default privileges for role postgres in schema public
  revoke truncate, trigger, references, maintain on tables from authenticated;

alter default privileges in schema public
  revoke truncate, trigger, references, maintain on tables from authenticated;
