-- SETUP TEMPLATE ONLY: apply manually to a separate identity registry database.
-- Do not add this file to the application's deploy.sql or seed real identities.
-- Give the API's registry account SELECT only on this table, plus schema USAGE.
CREATE SCHEMA IF NOT EXISTS identity_registry;
CREATE TABLE identity_registry.citizens (
    citizen_id varchar(12) PRIMARY KEY CHECK (citizen_id ~ '^[0-9]{12}$'),
    full_name varchar(200) NOT NULL,
    birth_date date NOT NULL
);
