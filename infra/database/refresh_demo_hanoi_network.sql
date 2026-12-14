\set ON_ERROR_STOP on
-- Incremental refresh for an explicitly selected demo/test database only.
-- Does not reset demo passwords, seed transactions, fares or historical stop times.
BEGIN;
SET LOCAL lock_timeout='15s';
SET LOCAL statement_timeout='1min';
SET LOCAL search_path=metro,public,pg_catalog;
SELECT pg_advisory_xact_lock(73190624011214);
\ir seeds/hanoi_demo_network.sql
COMMIT;
