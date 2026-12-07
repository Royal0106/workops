-- Creates/updates the application role and the dev + test databases on a NATIVE PostgreSQL install.
-- Run as a superuser; the app password is passed in, never stored here:
--   psql -h 127.0.0.1 -U postgres -v app_password='...' -f scripts/setup-local-postgres.sql
-- (Docker users don't need this: docker compose creates both databases.)
\set ON_ERROR_STOP on
SELECT CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'workops_user')
            THEN format('ALTER ROLE workops_user WITH LOGIN CREATEDB PASSWORD %L', :'app_password')
            ELSE format('CREATE ROLE workops_user WITH LOGIN CREATEDB PASSWORD %L', :'app_password') END \gexec
SELECT 'CREATE DATABASE workops OWNER workops_user'
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'workops') \gexec
SELECT 'CREATE DATABASE workops_test OWNER workops_user'
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'workops_test') \gexec
SELECT datname, pg_get_userbyid(datdba) AS owner FROM pg_database WHERE datname LIKE 'workops%' ORDER BY 1;
